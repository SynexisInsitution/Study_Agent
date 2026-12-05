import { AsyncLocalStorage } from "node:async_hooks";
import mongoose from "mongoose";
import { propagateAttributes } from "@langfuse/tracing";

/**
 * Workspaces: a teacher works in "Personal" (their own, independent space) or inside
 * one of the institutions they belong to. The teacher app sends the current one as the
 * `X-Workspace` header ("personal" or an institution id).
 *
 *   workspaceId = null      → Personal (also matches older records with no field)
 *   workspaceId = "<instId>" → that institution
 *
 * The scoping plugin below tags and filters a teacher's OWN records automatically:
 * any query whose owner field equals the signed-in user gets `workspaceId = current`,
 * and new records owned by them are created in the current workspace. Queries that
 * aren't "my own records" (student views, admin views with $in, by _id) are untouched.
 */
const als = new AsyncLocalStorage();
const memberCache = new Map(); // `${uid}|${instId}` → { at, ok }
const TTL = 60_000;

export const currentContext = () => als.getStore() || null;
/** null = Personal, otherwise the institution id (string). */
export const currentWorkspace = () => als.getStore()?.ws ?? null;
export const invalidateWorkspaceCache = (uid) => {
  for (const k of memberCache.keys()) if (!uid || k.startsWith(`${uid}|`)) memberCache.delete(k);
};

async function isMember(uid, instId) {
  const key = `${uid}|${instId}`;
  const hit = memberCache.get(key);
  if (hit && hit.at > Date.now() - TTL) return hit.ok;
  const Institution = mongoose.models.Institution;
  const ok = !!(Institution && (await Institution.exists({ _id: instId, $or: [{ "teachers.userId": uid }, { admins: uid }] })));
  memberCache.set(key, { at: Date.now(), ok });
  return ok;
}

async function studentBelongs(email, instId) {
  const key = `s:${email}|${instId}`;
  const hit = memberCache.get(key);
  if (hit && hit.at > Date.now() - TTL) return hit.ok;
  const m = mongoose.models;
  const ok = !!((m.InstitutionStudent && (await m.InstitutionStudent.exists({ institutionId: instId, email })))
    || (m.StudentGroup && (await m.StudentGroup.exists({ workspaceId: String(instId), "members.email": email }))));
  memberCache.set(key, { at: Date.now(), ok });
  return ok;
}

/**
 * Express middleware (after verifyToken): resolves the workspace and runs the request inside it.
 *   Teachers/admins: X-Workspace = "personal" | <institutionId>  → scopes their own records.
 *   Students:        X-Workspace = "all" | "personal" | <institutionId> → only narrows class lists
 *                    (students don't own class data, so the scoping plugin stays off for them).
 */
export async function workspaceContext(req, res, next) {
  const uid = req.user?.userId ? String(req.user.userId) : null;
  const email = String(req.user?.email || "").toLowerCase();
  const header = String(req.headers["x-workspace"] || "").trim();
  const isStudent = req.user?.role === "student";
  let ws = null;
  let studentWs = "all";
  try {
    if (isStudent) {
      if (header === "personal") studentWs = "personal";
      else if (mongoose.isValidObjectId(header) && email && (await studentBelongs(email, header))) studentWs = header;
    } else if (uid && header && header !== "personal" && mongoose.isValidObjectId(header) && (await isMember(uid, header))) {
      ws = header;
    }
  } catch (e) {
    console.warn("[workspace] membership check failed:", e.message);
  }
  req.workspace = ws;
  req.studentWorkspace = studentWs === "all" ? null : studentWs === "personal" ? "personal" : studentWs;
  // Langfuse: tag AI traces with the workspace so token usage can be split by it
  const tags = [req.user?.role, `ws:${isStudent ? studentWs : ws || "personal"}`].filter(Boolean);
  als.run({ uid, ws, studentWs }, () => {
    try { propagateAttributes({ tags }, () => next()); } catch { next(); }
  });
}

/** Extra filter for a student's class lists: {} for "all", else that workspace's classes. */
export function studentClassFilter() {
  const sw = als.getStore()?.studentWs;
  if (!sw || sw === "all") return {};
  return { workspaceId: sw === "personal" ? null : sw };
}

/** Run code inside a given workspace (scripts, background work). */
export const runInWorkspace = (uid, ws, fn) => als.run({ uid: uid ? String(uid) : null, ws: ws ?? null }, fn);

const QUERY_HOOKS = ["find", "findOne", "countDocuments", "findOneAndUpdate", "findOneAndDelete", "updateOne", "updateMany", "deleteOne", "deleteMany", "distinct"];

/**
 * Mongoose plugin. `ownerField` = "ownerId" | "userId".
 * Adds `workspaceId` and scopes the signed-in user's own records to the current workspace.
 */
export function workspaceScope(schema, { ownerField = "ownerId" } = {}) {
  schema.add({ workspaceId: { type: String, default: null, index: true } });

  const isOwnQuery = (filter, ctx) => {
    const v = filter?.[ownerField];
    return ctx?.uid && (typeof v === "string" || v instanceof mongoose.Types.ObjectId) && String(v) === ctx.uid && !("workspaceId" in filter);
  };

  schema.pre(QUERY_HOOKS, function () {
    const ctx = als.getStore();
    if (!ctx || this.getOptions?.()?.allWorkspaces) return;
    const f = this.getFilter();
    if (isOwnQuery(f, ctx)) this.where({ workspaceId: ctx.ws ?? null });
  });

  schema.pre("aggregate", function () {
    const ctx = als.getStore();
    if (!ctx) return;
    const first = this.pipeline()[0];
    if (first?.$match && isOwnQuery(first.$match, ctx)) first.$match.workspaceId = ctx.ws ?? null;
  });

  schema.pre("validate", function () {
    const ctx = als.getStore();
    if (!ctx || !this.isNew) return;
    if (this.workspaceId == null && String(this[ownerField]) === ctx.uid && ctx.ws) this.workspaceId = ctx.ws;
  });

}
