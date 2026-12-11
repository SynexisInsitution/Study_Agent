/**
 * accessRoutes.js
 *
 * Page-range permission sections + per-user grants (with Assign/See mode) +
 * scoped chat context. Mounted in Route.js AFTER the global verifyToken.
 *
 *   mode "assign" → section pages are parsed; student can chat about them.
 *   mode "full"   → same as assign + the student can read that page range of the PDF.
 *   mode "see"    → (legacy) student can view the section's topics read-only; not parsed.
 *
 * Assigned-users management (add/revoke emails + assignment email) stays on the
 * existing /files/:id/assign and /files/:id/revoke routes. This router owns the
 * SECTION and GRANT layer plus the caller's scope resolution.
 *
 * The JWT carries `email` (see Auth/auth.js), so req.user.email is reliable.
 */

import express from "express";
import mongoose from "mongoose";
import UserFile from "../models/userFile.js";
import PermissionSection from "../models/permissionSection.js";
import SectionGrant from "../models/sectionGrant.js";
import Topic from "../models/topic.js";
import { buildConceptEdges } from "../services/knowledgeGraphService.js";
import { getScopedGraphContext } from "../services/scopedRetrievalService.js";
import { parseSection } from "../services/sectionParseService.js";
import { getFileBuffer } from "../services/s3Service.js";
import { ensureTotalPages } from "../services/pageCount.js";
import { detectSections } from "../services/sectionImportService.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import { paginate } from "../middleware/paginate.js";
import { PDFDocument } from "pdf-lib";

const router = express.Router();

// ─────────────────────────── helpers ───────────────────────────

async function loadFile(fileId) {
  if (!mongoose.isValidObjectId(fileId)) return null;
  return UserFile.findById(fileId).select("_id userId fileName assignedTo s3Key totalPages").lean();
}

const VALID_MODES = new Set(["assign", "see", "full"]);
const normalizeMode = (m) => (VALID_MODES.has(m) ? m : "assign");

function callerEmail(req) {
  return req.user?.email ? String(req.user.email).toLowerCase() : null;
}

function isOwnerOf(file, req) {
  return String(file.userId) === String(req.user.userId);
}

function requireOwner(file, req, res) {
  if (!isOwnerOf(file, req)) {
    res.status(403).json({ success: false, error: "Only the file owner can do that" });
    return false;
  }
  return true;
}

/**
 * Resolve the caller's scope for a file, server-side.
 * Returns { isOwner, sections:[{_id,title,pageStart,pageEnd,mode}], grant }.
 *   - Owner ⇒ every section, mode "assign" (owner can always read the PDF).
 *   - Granted user ⇒ only their granted sections, each with its mode.
 */
async function resolveCallerScope(file, req) {
  if (isOwnerOf(file, req)) {
    const sections = await PermissionSection.find({ fileId: String(file._id) })
      .sort({ order: 1 })
      .lean();
    return {
      isOwner: true,
      sections: sections.map((s) => ({ ...s, mode: "assign" })),
      grant: null,
    };
  }

  const email = callerEmail(req);
  const grant = await SectionGrant.findOne({
    fileId: String(file._id),
    status: "active",
    $or: [
      ...(email ? [{ grantedToEmail: email }] : []),
      { grantedToUserId: String(req.user.userId) },
    ],
  }).lean();

  if (!grant) return { isOwner: false, sections: [], grant: null };

  const ids = (grant.sections || []).map((s) => s.sectionId);
  const modeById = new Map((grant.sections || []).map((s) => [String(s.sectionId), s.mode]));
  const sections = await PermissionSection.find({ _id: { $in: ids } }).lean();

  return {
    isOwner: false,
    sections: sections.map((s) => ({ ...s, mode: modeById.get(String(s._id)) || "assign" })),
    grant,
  };
}

// Only chat-enabled ("assign" / "full") sections are parsed into chat.
const CHAT_MODES = new Set(["assign", "full"]);
const assignRanges = (sections) =>
  sections
    .filter((s) => CHAT_MODES.has(s.mode))
    .map((s) => ({ pageStart: s.pageStart, pageEnd: s.pageEnd }));

// ─────────────────────── overview (owner console) ───────────────────────

router.get("/access/:fileId/overview", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });

    const isOwner = isOwnerOf(file, req);

    // Non-owner ⇒ read-only "your access" view.
    if (!isOwner) {
      const scope = await resolveCallerScope(file, req);
      // Suggested by Claude: no sections and not shared with me → don't reveal the doc
      const me = String(req.user.email || "").toLowerCase();
      if (!scope.sections.length && !(file.assignedTo || []).includes(me)) return res.status(403).json({ success: false, error: "You don't have access to this document" });
      return res.json({
        success: true,
        isOwner: false,
        fileName: file.fileName,
        mySections: scope.sections.map((s) => ({
          _id: s._id, title: s.title, pageStart: s.pageStart, pageEnd: s.pageEnd, mode: s.mode,
        })),
      });
    }

    const [sections, grants] = await Promise.all([
      PermissionSection.find({ fileId: String(file._id) }).sort({ order: 1 }).lean(),
      SectionGrant.find({ fileId: String(file._id), status: "active" }).lean(),
    ]);

    // Shape grants keyed by email → { sectionId: mode }
    const grantByEmail = {};
    for (const g of grants) {
      grantByEmail[g.grantedToEmail] = {};
      for (const s of g.sections || []) grantByEmail[g.grantedToEmail][String(s.sectionId)] = s.mode;
    }

    res.json({
      success: true,
      isOwner: true,
      fileName: file.fileName,
      assignedTo: file.assignedTo || [],
      sections,
      grantByEmail,
    });
  } catch (err) {
    console.error("[access] overview:", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────── permission sections ───────────────────────

router.post("/access/:fileId/sections", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });
    if (!requireOwner(file, req, res)) return;

    const { title, pageStart, pageEnd, order } = req.body || {};
    if (!title || !Number(pageStart) || !Number(pageEnd)) {
      return res.status(400).json({ success: false, error: "title, pageStart, pageEnd required" });
    }
    if (Number(pageEnd) < Number(pageStart)) {
      return res.status(400).json({ success: false, error: "pageEnd must be >= pageStart" });
    }
    const totalPages = await ensureTotalPages(file);
    if (totalPages && Number(pageEnd) > totalPages) {
      return res.status(400).json({ success: false, error: `This PDF has only ${totalPages} pages` });
    }

    const section = await PermissionSection.create({
      fileId: String(file._id),
      userId: String(req.user.userId),
      title: String(title),
      pageStart: Number(pageStart),
      pageEnd: Number(pageEnd),
      order: Number(order) || 0,
      parseStatus: "unparsed", // teacher starts parsing with the Parse button
      parseProgress: 0,
    });
    res.json({ success: true, section });
  } catch (err) {
    console.error("[access] create section:", err.message);
    if (!res.headersSent) res.status(500).json({ success: false, error: err.message });
  }
});

// Import sections: detect page ranges from the PDF (bookmarks, else headings
// found by text extraction). Only allowed while the doc has no sections.
// Creates "unparsed" sections — nothing is parsed here.
router.post("/access/:fileId/sections/import", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });
    if (!requireOwner(file, req, res)) return;
    if (await PermissionSection.exists({ fileId: String(file._id) })) {
      return res.status(409).json({ success: false, error: "This doc already has sections" });
    }
    const { sections, source } = await detectSections(await getFileBuffer(file.s3Key));
    if (!sections.length) {
      return res.status(422).json({ success: false, error: "Couldn't find chapters or headings in this PDF (it may be scanned). Add sections manually." });
    }
    const created = await PermissionSection.insertMany(sections.map((x, i) => ({
      fileId: String(file._id), userId: String(req.user.userId),
      title: x.title, pageStart: x.pageStart, pageEnd: x.pageEnd, order: i,
      parseStatus: "unparsed", parseProgress: 0,
    })));
    res.json({ success: true, source, sections: created });
  } catch (err) {
    console.error("[access] import sections:", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Merge 2+ continuous, UNPARSED sections into one. Body: { sectionIds: [], title? }
// Classroom access moves to the new section (highest mode wins).
router.post("/access/:fileId/sections/merge", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });
    if (!requireOwner(file, req, res)) return;
    const ids = [...new Set((req.body?.sectionIds || []).map(String))];
    if (ids.length < 2) return res.status(400).json({ success: false, error: "Pick at least two sections" });
    const secs = await PermissionSection.find({ _id: { $in: ids }, fileId: String(file._id) }).sort({ pageStart: 1 }).lean();
    if (secs.length !== ids.length) return res.status(404).json({ success: false, error: "Some sections were not found" });
    if (secs.some((x) => (x.parseStatus || "unparsed") !== "unparsed")) {
      return res.status(400).json({ success: false, error: "Only sections that haven't been parsed can be merged" });
    }
    for (let i = 1; i < secs.length; i++) {
      if (secs[i].pageStart > secs[i - 1].pageEnd + 1) {
        return res.status(400).json({ success: false, error: "Sections must be continuous (no page gap between them)" });
      }
    }
    const title = String(req.body?.title || "").trim() || secs[0].title;
    const merged = await PermissionSection.create({
      fileId: String(file._id), userId: String(req.user.userId), title,
      pageStart: secs[0].pageStart, pageEnd: Math.max(...secs.map((x) => x.pageEnd)),
      order: Math.min(...secs.map((x) => x.order || 0)), parseStatus: "unparsed", parseProgress: 0,
    });

    // Move classroom access to the merged section.
    const RANK = { see: 1, assign: 2, full: 3 };
    const assigns = await ClassDocAssignment.find({ fileId: String(file._id), "sections.sectionId": { $in: ids } });
    for (const a of assigns) {
      const hit = a.sections.filter((x) => ids.includes(String(x.sectionId)));
      const mode = hit.reduce((m, x) => (RANK[x.mode] > RANK[m] ? x.mode : m), "see");
      a.sections = [...a.sections.filter((x) => !ids.includes(String(x.sectionId))), { sectionId: merged._id, mode }];
      a.overrides = (a.overrides || []).filter((o) => !ids.includes(String(o.sectionId)));
    }
    if (assigns.length) await ClassDocAssignment.bulkWrite(assigns.map((a) => ({ updateOne: { filter: { _id: a._id }, update: { $set: { sections: a.sections, overrides: a.overrides } } } })));
    const grants = await SectionGrant.find({ fileId: String(file._id), "sections.sectionId": { $in: ids } });
    for (const g of grants) {
      const hit = g.sections.filter((x) => ids.includes(String(x.sectionId)));
      const mode = hit.reduce((m, x) => (RANK[x.mode] > (RANK[m] || 0) ? x.mode : m), hit[0].mode);
      g.sections = [...g.sections.filter((x) => !ids.includes(String(x.sectionId))), { sectionId: merged._id, mode }];
    }
    if (grants.length) await SectionGrant.bulkWrite(grants.map((g) => ({ updateOne: { filter: { _id: g._id }, update: { $set: { sections: g.sections } } } })));
    await PermissionSection.deleteMany({ _id: { $in: ids } });
    res.json({ success: true, section: merged });
  } catch (err) {
    console.error("[access] merge sections:", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Manually re-parse a section (retry after a failure, or after fixing pages).
router.post("/access/:fileId/sections/:sectionId/reparse", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });
    if (!requireOwner(file, req, res)) return;

    const section = await PermissionSection.findOne({
      _id: req.params.sectionId,
      fileId: String(file._id),
    }).lean();
    if (!section) return res.status(404).json({ success: false, error: "Section not found" });

    await PermissionSection.updateOne(
      { _id: section._id },
      { parseStatus: "parsing", parseProgress: 0, parseError: null }
    );
    res.json({ success: true });

    parseSection(section._id).catch((e) =>
      console.error(`[access] section ${section._id} re-parse failed:`, e.message)
    );
  } catch (err) {
    console.error("[access] reparse section:", err.message);
    if (!res.headersSent) res.status(500).json({ success: false, error: err.message });
  }
});

router.delete("/access/:fileId/sections/:sectionId", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });
    if (!requireOwner(file, req, res)) return;

    await PermissionSection.deleteOne({ _id: req.params.sectionId, fileId: String(file._id) });
    // Drop the topics/chunks that were parsed for this section.
    await Topic.deleteMany({ sectionId: req.params.sectionId });
    // Pull the section out of every grant.
    await SectionGrant.updateMany(
      { fileId: String(file._id) },
      { $pull: { sections: { sectionId: req.params.sectionId } } }
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────── grants ───────────────────────────

// Set a user's section permissions. Body: { email, sections: [{ sectionId, mode }] }
router.post("/access/:fileId/grants", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });
    if (!requireOwner(file, req, res)) return;

    const { email, sections } = req.body || {};
    if (!email || !Array.isArray(sections)) {
      return res.status(400).json({ success: false, error: "email and sections[] required" });
    }

    // Keep only sections that belong to this file; normalize mode.
    const owned = await PermissionSection.find({ fileId: String(file._id) }).select("_id").lean();
    const ownedIds = new Set(owned.map((s) => String(s._id)));
    const clean = sections
      .filter((s) => s && ownedIds.has(String(s.sectionId)))
      .map((s) => ({
        sectionId: s.sectionId,
        mode: normalizeMode(s.mode),
      }));

    const grant = await SectionGrant.findOneAndUpdate(
      { fileId: String(file._id), grantedToEmail: String(email).toLowerCase().trim() },
      {
        fileId: String(file._id),
        grantedToEmail: String(email).toLowerCase().trim(),
        sections: clean,
        grantedBy: String(req.user.userId),
        status: "active",
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );

    res.json({ success: true, grant });
  } catch (err) {
    console.error("[access] create grant:", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/access/:fileId/grants/bulk — save many users' permissions at once.
// Body: { grants: [{ email, sections: [{ sectionId, mode }] }] }
// Each entry REPLACES that user's section list (same semantics as /grants).
router.post("/access/:fileId/grants/bulk", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });
    if (!requireOwner(file, req, res)) return;

    const { grants } = req.body || {};
    if (!Array.isArray(grants) || !grants.length) {
      return res.status(400).json({ success: false, error: "grants[] required" });
    }
    if (grants.length > 2000) {
      return res.status(400).json({ success: false, error: "Too many users in one request (max 2000)" });
    }

    const fileId = String(file._id);
    const owned = await PermissionSection.find({ fileId }).select("_id").lean();
    const ownedIds = new Set(owned.map((s) => String(s._id)));

    const ops = [];
    for (const g of grants) {
      const email = String(g?.email || "").toLowerCase().trim();
      if (!email || !Array.isArray(g.sections)) continue;
      const clean = g.sections
        .filter((s) => s && ownedIds.has(String(s.sectionId)))
        .map((s) => ({ sectionId: s.sectionId, mode: normalizeMode(s.mode) }));
      ops.push({
        updateOne: {
          filter: { fileId, grantedToEmail: email },
          update: {
            $set: { sections: clean, grantedBy: String(req.user.userId), status: "active" },
            $setOnInsert: { fileId, grantedToEmail: email },
          },
          upsert: true,
        },
      });
    }
    if (!ops.length) return res.status(400).json({ success: false, error: "No valid grants" });

    const result = await SectionGrant.bulkWrite(ops, { ordered: false });
    res.json({
      success: true,
      saved: ops.length,
      upserted: result.upsertedCount ?? 0,
      modified: result.modifiedCount ?? 0,
    });
  } catch (err) {
    console.error("[access] bulk grants:", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/access/:fileId/grants", paginate("grants"), async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });
    if (!requireOwner(file, req, res)) return;

    const grants = await SectionGrant.find({ fileId: String(file._id) })
      .populate("sections.sectionId", "title pageStart pageEnd")
      .lean();
    res.json({ success: true, grants });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete("/access/:fileId/grants/:grantId", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });
    if (!requireOwner(file, req, res)) return;

    await SectionGrant.updateOne(
      { _id: req.params.grantId, fileId: String(file._id) },
      { $set: { status: "revoked" } }
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────── caller scope + graph ───────────────────────

// What sections can the CALLER access, and at what mode? (owner ⇒ full)
router.get("/access/:fileId/my-scope", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });

    const scope = await resolveCallerScope(file, req);
    res.json({
      success: true,
      isOwner: scope.isOwner,
      hasAccess: scope.isOwner || !!scope.grant,
      sections: scope.sections.map((s) => ({
        _id: s._id, title: s.title, pageStart: s.pageStart, pageEnd: s.pageEnd, mode: s.mode,
      })),
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/access/:fileId/graph/build", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });
    if (!requireOwner(file, req, res)) return;

    const useLlm = Boolean(req.body?.useLlm);
    const stats = await buildConceptEdges(String(file._id), { useLlm });
    res.json({ success: true, stats });
  } catch (err) {
    console.error("[access] graph build:", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────── section PDF viewer ───────────────────────

// Tiny in-process cache of extracted section PDFs (key: section id + range).
const sectionPdfCache = new Map();
const SECTION_PDF_CACHE_MAX = 30;

/**
 * GET /api/access/:fileId/sections/:sectionId/pdf
 * Streams a NEW PDF containing only that section's page range. Allowed for the
 * owner and for users granted the section in "full" mode. The original file /
 * its S3 URL is never exposed to students.
 */
router.get("/access/:fileId/sections/:sectionId/pdf", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });

    const scope = await resolveCallerScope(file, req);
    const section = scope.sections.find((s) => String(s._id) === String(req.params.sectionId));
    if (!section || (!scope.isOwner && section.mode !== "full")) {
      return res.status(403).json({ success: false, error: "You are not allowed to read these pages" });
    }

    const cacheKey = `${section._id}:${section.pageStart}-${section.pageEnd}`;
    let bytes = sectionPdfCache.get(cacheKey);
    if (!bytes) {
      const src = await PDFDocument.load(await getFileBuffer(file.s3Key), { ignoreEncryption: true });
      const total = src.getPageCount();
      const start = Math.max(1, section.pageStart);
      const end = Math.min(total, section.pageEnd);
      if (start > end) return res.status(400).json({ success: false, error: "Section pages are outside the document" });

      const out = await PDFDocument.create();
      const indices = Array.from({ length: end - start + 1 }, (_, i) => start - 1 + i);
      const pages = await out.copyPages(src, indices);
      pages.forEach((p) => out.addPage(p));
      out.setTitle(`${file.fileName} — ${section.title} (pp. ${start}–${end})`);
      bytes = Buffer.from(await out.save());

      sectionPdfCache.set(cacheKey, bytes);
      if (sectionPdfCache.size > SECTION_PDF_CACHE_MAX) {
        sectionPdfCache.delete(sectionPdfCache.keys().next().value);
      }
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", bytes.length);
    res.setHeader("Content-Disposition", `inline; filename="section-${section.pageStart}-${section.pageEnd}.pdf"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.end(bytes);
  } catch (err) {
    console.error("[access] section pdf FAILED:", err?.stack || err);
    res.status(500).json({ success: false, error: `Could not load these pages: ${err?.message || err}` });
  }
});

// Scoped chat context — only chat-enabled ("assign" / "full") sections are parsed.
router.post("/access/:fileId/scoped-context", async (req, res) => {
  try {
    const file = await loadFile(req.params.fileId);
    if (!file) return res.status(404).json({ success: false, error: "File not found" });

    const { message } = req.body || {};
    if (!message) return res.status(400).json({ success: false, error: "message required" });

    const scope = await resolveCallerScope(file, req);
    if (!scope.isOwner && !scope.grant) {
      return res.status(403).json({ success: false, error: "No access to this file" });
    }

    const context = await getScopedGraphContext(
      message,
      String(file._id),
      assignRanges(scope.sections), // parse only Assign-mode pages
      { limit: 6, prereqCap: 3 }
    );
    res.json({ success: true, context });
  } catch (err) {
    console.error("[access] scoped-context:", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
