import express from "express";
import StudentGroup from "../../models/studentGroup.js";
import User from "../../models/user.js";
import EvaluationSession from "../../evaluation/evaluationSession.js";
import ChatSession from "../../models/chatSession.js";
import { TeacherInvite } from "../../models/institution.js";
import {
  AdminMember, Batch, InstitutionSettings, InstitutionStudent, instOwner,
} from "../../models/adminConfig.js";
import {
  wrap, can, batchScope, scopedTeacherSet, hodScopeData, pct, mean, classVivaScope,
} from "./shared.js";

const router = express.Router();

/* ---------------- Me / overview ---------------- */

router.get("/admin/me", wrap(async (req, res) => {
  const { institution, role } = req.admin;
  const settings = await InstitutionSettings.findOne({ institutionId: institution._id }).select("branding").lean();
  res.json({
    success: true,
    user: { _id: req.dbUser._id, name: req.dbUser.name, email: req.dbUser.email, profilePicture: req.dbUser.profilePicture },
    institution: { _id: institution._id, name: institution.name },
    role: { _id: role._id, key: role.key, name: role.name },
    permissions: role.permissions,
    branding: settings?.branding || null,
  });
}));

router.get("/admin/overview", can("dashboard.view"), wrap(async (req, res) => {
  const { institution } = req.admin;
  const iid = institution._id;
  const hodScope = req.admin.isHodOnly ? await hodScopeData(req) : null;
  const bFilter = hodScope ? hodScope.batchFilter : batchScope(req);
  const [batches, allowedTeachers] = await Promise.all([
    Batch.find({ ...bFilter, archived: false }).select("-students").lean(),
    req.admin.isAdvisorOnly || req.admin.isHodOnly ? scopedTeacherSet(req) : null,
  ]);
  const faGroupIds = req.admin.isAdvisorOnly ? [...new Set(batches.flatMap((b) => (b.groupIds || []).map(String)))] : null;
  const allBatchGroupIds = [...new Set(batches.flatMap((b) => (b.groupIds || []).map(String)))];

  const [students, groups, pendingInvites, adminCount, batchGroups, dirEmails] = await Promise.all([
    req.admin.isAdvisorOnly
      ? (faGroupIds.length
          ? StudentGroup.find({ _id: { $in: faGroupIds } }).select("members.email").lean().then((gs) => {
              const emails = [...new Set(gs.flatMap((g) => (g.members || []).map((m) => m.email)))];
              return emails.length ? InstitutionStudent.countDocuments({ institutionId: iid, email: { $in: emails } }) : 0;
            })
          : Promise.resolve(0))
      : hodScope
        ? InstitutionStudent.countDocuments({
            institutionId: iid,
            $or: [
              { departmentId: { $in: hodScope.dids } },
              ...(hodScope.emails.length ? [{ email: { $in: hodScope.emails } }] : []),
            ],
          })
        : InstitutionStudent.countDocuments({ institutionId: iid }),
    req.admin.isAdvisorOnly
      ? Promise.resolve(faGroupIds.length)
      : hodScope
        ? Promise.resolve(hodScope.groupIds.length)
        : StudentGroup.countDocuments({ ownerId: instOwner(iid), kind: "group" }),
    req.admin.perms.has("teachers.manage")
      ? TeacherInvite.countDocuments({ institutionId: iid, status: "pending" })
      : Promise.resolve(0),
    AdminMember.countDocuments({ institutionId: iid }),
    allBatchGroupIds.length
      ? StudentGroup.find({ _id: { $in: allBatchGroupIds } }).select("members.email").lean()
      : Promise.resolve([]),
    req.admin.isAdvisorOnly
      ? Promise.resolve([])
      : hodScope
        ? InstitutionStudent.find({
            institutionId: iid,
            $or: [
              { departmentId: { $in: hodScope.dids } },
              ...(hodScope.emails.length ? [{ email: { $in: hodScope.emails } }] : []),
            ],
          }).select("email").lean().then((rows) => rows.map((r) => r.email))
        : InstitutionStudent.find({ institutionId: iid }).select("email").lean().then((rows) => rows.map((r) => r.email)),
  ]);

  const groupEmailMap = new Map(batchGroups.map((g) => [String(g._id), (g.members || []).map((m) => String(m.email || "").toLowerCase()).filter(Boolean)]));
  const scopedEmailSet = new Set([
    ...dirEmails.map((e) => String(e || "").toLowerCase()).filter(Boolean),
    ...batchGroups.flatMap((g) => (g.members || []).map((m) => String(m.email || "").toLowerCase()).filter(Boolean)),
  ]);
  const scopedEmails = [...scopedEmailSet];

  const DAY = 864e5;
  const now = Date.now();
  const fourteenDaysAgo = new Date(now - 13 * DAY);
  fourteenDaysAgo.setHours(0, 0, 0, 0);

  let vivaScopeFilter = { workspaceId: String(iid) };
  if (req.admin.isAdvisorOnly || req.admin.isHodOnly) {
    const scopes = await Promise.all(batches.map((b) => classVivaScope({ ...b, institutionId: iid })));
    const orFilters = scopes.flatMap((sc) => sc.filter?.$or || []);
    vivaScopeFilter = orFilters.length ? { $or: orFilters } : null;
  }

  const [sessions, scopedUsers] = scopedEmails.length && vivaScopeFilter
    ? await Promise.all([
        EvaluationSession.find({ ...vivaScopeFilter, userEmail: { $in: scopedEmails }, status: "completed", maxScore: { $gt: 0 } })
          .select("userEmail totalScore maxScore completedAt createdAt")
          .sort({ completedAt: -1 })
          .limit(5000)
          .lean(),
        User.find({ email: { $in: scopedEmails } }).select("_id").lean(),
      ])
    : [[], []];

  const scopedUserIds = scopedUsers.map((u) => String(u._id));
  const recentChats = scopedUserIds.length
    ? await ChatSession.find({
        userId: { $in: scopedUserIds },
        workspaceId: String(iid),
        updatedAt: { $gte: fourteenDaysAgo },
      }).select("updatedAt").lean()
    : [];

  // 14-day engagement series
  const dailyMap = new Map();
  const daily = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now - (13 - i) * DAY);
    const key = d.toISOString().slice(0, 10);
    const row = { date: key, vivas: 0, chats: 0 };
    dailyMap.set(key, row);
    return row;
  });

  const perStudent = new Map();
  for (const s of sessions) {
    const p = pct(s);
    const when = new Date(s.completedAt || s.createdAt);
    const key = when.toISOString().slice(0, 10);
    if (dailyMap.has(key)) dailyMap.get(key).vivas++;
    const em = String(s.userEmail || "").toLowerCase();
    if (em && p != null) {
      if (!perStudent.has(em)) perStudent.set(em, []);
      perStudent.get(em).push(p);
    }
  }
  for (const c of recentChats) {
    const key = new Date(c.updatedAt).toISOString().slice(0, 10);
    if (dailyMap.has(key)) dailyMap.get(key).chats++;
  }

  // 8-week average viva score trend
  const weeklyTrend = Array.from({ length: 8 }, (_, i) => {
    const from = now - (8 - i) * 7 * DAY;
    const to = from + 7 * DAY;
    const vals = sessions
      .filter((s) => {
        const ms = +new Date(s.completedAt || s.createdAt);
        return ms >= from && ms < to;
      })
      .map(pct)
      .filter((v) => v != null);
    const label = i === 7 ? "This wk" : new Date(from).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return { label, avg: mean(vals) };
  });

  // 5-band score distribution (per student average)
  const studentAvgs = [...perStudent.values()].map((arr) => mean(arr)).filter((v) => v != null);
  const bands = [
    ["0–39%", 0, 40],
    ["40–59%", 40, 60],
    ["60–74%", 60, 75],
    ["75–89%", 75, 90],
    ["90–100%", 90, 101],
  ];
  const distribution = bands.map(([band, lo, hi]) => ({
    band,
    count: studentAvgs.filter((v) => v >= lo && v < hi).length,
  }));

  // Per-class breakdown
  const classBreakdown = batches.slice(0, 8).map((b) => {
    const bEmails = new Set((b.groupIds || []).flatMap((gid) => groupEmailMap.get(String(gid)) || []));
    const bSessions = sessions.filter((s) => bEmails.has(String(s.userEmail || "").toLowerCase()));
    return {
      _id: b._id,
      name: b.name,
      students: bEmails.size,
      vivas: bSessions.length,
      avgScore: mean(bSessions.map(pct)),
    };
  });

  res.json({
    success: true,
    stats: {
      teachers: allowedTeachers ? allowedTeachers.size : institution.teachers.length,
      students,
      groups,
      courses: batches.reduce((sum, b) => sum + (b.subjects?.length || 0), 0),
      batches: batches.length,
      pendingInvites,
      admins: adminCount + institution.admins.length,
      batchesWithoutAdvisor: batches.filter((b) => !b.advisorId).length,
      avgScore: mean(sessions.map(pct)),
      vivasTotal: sessions.length,
    },
    daily,
    weeklyTrend,
    distribution,
    classBreakdown,
    recentBatches: batches.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5)
      .map((b) => ({ _id: b._id, name: b.name, groups: b.groupIds.length, teachers: b.teacherIds.length, advisorId: b.advisorId })),
  });
}));

export default router;
