import express from "express";
import mongoose from "mongoose";
import StudentGroup from "../models/studentGroup.js";
import Promotion from "../models/promotion.js";
import ClassDocAssignment from "../models/classDocAssignment.js";
import UserFile from "../models/userFile.js";
import { requireRole } from "../middleware/requireRole.js";
import { notify, actorName } from "../services/notify.js";
import { syncDocAccess } from "./teacherDocRoutes.js";
import { responseCache } from "../services/cache.js";
import Notification from "../models/notification.js";

/**
 * Round pipelines (recruitment / interview rounds).
 * Each round is a real classroom; all rounds share `pipelineId` (= Round 1's _id).
 * A Promotion records who moved from one round to the next, with a snapshot of
 * their rank and score at that moment.
 */
const router = express.Router();
const isTeacher = requireRole("teacher", "institution_admin");
const isId = (id) => mongoose.Types.ObjectId.isValid(String(id || ""));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PROMOTE = 1000;

// POST /api/teacher/classrooms/:id/promote
// body: {
//   students: [{ email, name?, rank?, overallPct? }],
//   target: { mode: "new", name } | { mode: "existing", classId },
//   copyDocs?: boolean (default true), note?: string,
//   criteria?: { rankFrom?, rankTo?, minScore?, manual? }
// }
router.post("/teacher/classrooms/:id/promote", isTeacher, async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid classroom id" });
    const source = await StudentGroup.findOne({ _id: req.params.id, ownerId: teacherId, kind: { $ne: "group" } });
    if (!source) return res.status(404).json({ success: false, message: "Classroom not found" });

    // ── who: only real members of the source class, de-duplicated
    const memberOf = new Map(source.members.map((m) => [m.email, m]));
    const seen = new Set();
    const students = (Array.isArray(req.body?.students) ? req.body.students : [])
      .map((s) => ({ ...s, email: String(s?.email || "").trim().toLowerCase() }))
      .filter((s) => EMAIL_RE.test(s.email) && memberOf.has(s.email) && !seen.has(s.email) && seen.add(s.email))
      .map((s) => ({
        email: s.email,
        name: String(s.name || memberOf.get(s.email)?.name || ""),
        rank: Number.isFinite(Number(s.rank)) ? Number(s.rank) : null,
        overallPct: Number.isFinite(Number(s.overallPct)) ? Number(s.overallPct) : null,
      }));
    if (!students.length) return res.status(400).json({ success: false, message: "Select at least one student from this classroom" });
    if (students.length > MAX_PROMOTE) return res.status(400).json({ success: false, message: `At most ${MAX_PROMOTE} students per promotion` });

    // ── pipeline: the source becomes Round 1 the first time it is promoted from
    const pipelineId = source.pipelineId || String(source._id);
    const fromRound = source.round || 1;
    if (!source.pipelineId) { source.pipelineId = pipelineId; source.round = fromRound; await source.save(); }

    // ── where: a new classroom for the next round, or an existing classroom in this pipeline
    const target = req.body?.target || {};
    let dest;
    let created = false;
    if (target.mode === "existing") {
      if (!isId(target.classId)) return res.status(400).json({ success: false, message: "Choose a classroom" });
      dest = await StudentGroup.findOne({ _id: target.classId, ownerId: teacherId, kind: { $ne: "group" }, archived: { $ne: true } });
      if (!dest) return res.status(404).json({ success: false, message: "Target classroom not found" });
      if (String(dest._id) === String(source._id)) return res.status(400).json({ success: false, message: "Pick a different classroom" });
      if (dest.pipelineId && dest.pipelineId !== pipelineId) {
        return res.status(409).json({ success: false, message: "That classroom belongs to another pipeline" });
      }
      if (!dest.pipelineId) { dest.pipelineId = pipelineId; dest.round = fromRound + 1; }
    } else {
      const name = String(target.name || "").trim().slice(0, 120) || `${source.name} — Round ${fromRound + 1}`;
      try {
        dest = await StudentGroup.create({
          ownerId: teacherId,
          name,
          description: String(req.body?.note || "").trim().slice(0, 500) || `Round ${fromRound + 1} of ${source.name}`,
          members: [],
          kind: "classroom",
          pipelineId,
          round: fromRound + 1,
        });
        created = true;
      } catch (e) {
        if (e?.code === 11000) return res.status(409).json({ success: false, message: "You already have a classroom with this name" });
        throw e;
      }
    }

    // ── add members (skip those already in the target)
    const have = new Set(dest.members.map((m) => m.email));
    const added = students.filter((s) => !have.has(s.email));
    dest.members.push(...added.map((s) => ({ name: s.name, email: s.email })));
    dest.markModified("members");
    await dest.save();

    // ── copy the source's docs (same sections/modes; per-student overrides are not copied)
    if (req.body?.copyDocs !== false) {
      const assigns = await ClassDocAssignment.find({ detachedAt: null, groupId: String(source._id), teacherId }).lean();
      if (assigns.length) {
        await ClassDocAssignment.bulkWrite(assigns.map((a) => ({
          updateOne: {
            filter: { fileId: a.fileId, groupId: String(dest._id) },
            update: { $setOnInsert: { teacherId, fileId: a.fileId, groupId: String(dest._id), sections: a.sections, overrides: [] } },
            upsert: true,
          },
        })), { ordered: false });
        const files = await UserFile.find({ _id: { $in: assigns.map((a) => a.fileId) }, userId: teacherId });
        await Promise.all(files.map((f) => syncDocAccess(f, teacherId, added.map((s) => s.email)).catch((e) => console.error("promote doc sync:", e.message))));
      }
    }

    // ── invite the promoted students
    if (added.length) {
      const by = await actorName(teacherId);
      await notify(added.map((s) => s.email), {
        type: "class_invite", status: "pending", actorName: by,
        title: `${by} moved you to ${dest.name}`,
        body: String(req.body?.note || "").trim() || `You've been selected for Round ${dest.round}.`,
        link: "/student",
        data: { groupId: String(dest._id), groupName: dest.name },
      });
    }

    const c = req.body?.criteria || {};
    const num = (v) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : null);
    const promotion = await Promotion.create({
      ownerId: teacherId,
      pipelineId,
      fromClassId: String(source._id),
      toClassId: String(dest._id),
      fromRound,
      toRound: dest.round,
      criteria: { rankFrom: num(c.rankFrom), rankTo: num(c.rankTo), minScore: num(c.minScore), manual: !!c.manual },
      note: String(req.body?.note || "").trim().slice(0, 500),
      students,
    });

    // cached dashboards (student overview/docs) must show the new class right away
    responseCache.clear().catch(() => {});

    res.status(201).json({
      success: true,
      created,
      classroom: { _id: String(dest._id), name: dest.name, round: dest.round, pipelineId },
      promoted: students.length,
      added: added.length,
      alreadyThere: students.length - added.length,
      promotionId: String(promotion._id),
    });
  } catch (err) {
    console.error("POST /teacher/classrooms/:id/promote:", err);
    res.status(500).json({ success: false, message: "Could not promote students" });
  }
});

// POST /api/teacher/classrooms/:id/demote   body: { emails: string[] }
// Sends students back: removes them from this round (Round 2+ only). They stay
// in the parent round, where they show as "withdrawn"; their doc access from
// this class is revoked and pending invites to it are withdrawn.
router.post("/teacher/classrooms/:id/demote", isTeacher, async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid classroom id" });
    const cls = await StudentGroup.findOne({ _id: req.params.id, ownerId: teacherId, kind: { $ne: "group" } });
    if (!cls) return res.status(404).json({ success: false, message: "Classroom not found" });
    if (!cls.pipelineId || (cls.round || 1) < 2) {
      return res.status(400).json({ success: false, message: "Only students in Round 2 or later can be demoted" });
    }

    const wanted = new Set((Array.isArray(req.body?.emails) ? req.body.emails : []).map((e) => String(e).trim().toLowerCase()));
    const removed = cls.members.filter((m) => wanted.has(m.email)).map((m) => m.email);
    if (!removed.length) return res.status(400).json({ success: false, message: "Select students from this round" });

    cls.members = cls.members.filter((m) => !wanted.has(m.email));
    cls.markModified("members");
    await cls.save();

    // revoke doc access that came from this class (other classes still count)
    const assigns = await ClassDocAssignment.find({ detachedAt: null, groupId: String(cls._id) }).select("fileId").lean();
    if (assigns.length) {
      const files = await UserFile.find({ _id: { $in: assigns.map((a) => a.fileId) }, userId: teacherId });
      await Promise.all(files.map((f) => syncDocAccess(f, teacherId, removed).catch((e) => console.error("demote doc sync:", e.message))));
    }
    // pending invites to this round are withdrawn; tell the students
    await Notification.deleteMany({ email: { $in: removed }, type: "class_invite", status: "pending", "data.groupId": String(cls._id) });
    const by = await actorName(teacherId);
    await notify(removed, { type: "class_removed", actorName: by, title: `You were moved out of ${cls.name}`, link: "/student", data: { groupId: String(cls._id), groupName: cls.name } });

    responseCache.clear().catch(() => {});
    res.json({ success: true, demoted: removed.length });
  } catch (err) {
    console.error("POST /teacher/classrooms/:id/demote:", err);
    res.status(500).json({ success: false, message: "Could not demote students" });
  }
});

// GET /api/teacher/classrooms/:id/pipeline
// → this class's place in its pipeline, every round's classroom, the promotion
//   history, and per-student "reached" info for students of THIS class.
router.get("/teacher/classrooms/:id/pipeline", isTeacher, async (req, res) => {
  try {
    const teacherId = String(req.dbUser._id);
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid classroom id" });
    const cls = await StudentGroup.findOne({ _id: req.params.id, ownerId: teacherId }).select("name pipelineId round members").lean();
    if (!cls) return res.status(404).json({ success: false, message: "Classroom not found" });
    if (!cls.pipelineId) return res.json({ success: true, pipeline: null });

    const [classes, promotions] = await Promise.all([
      StudentGroup.find({ ownerId: teacherId, pipelineId: cls.pipelineId })
        .select("name round archived members.email").sort({ round: 1, createdAt: 1 }).lean(),
      Promotion.find({ ownerId: teacherId, pipelineId: cls.pipelineId }).sort({ createdAt: 1 }).lean(),
    ]);
    const byId = new Map(classes.map((c) => [String(c._id), c]));
    const membersOf = new Map(classes.map((c) => [String(c._id), new Set(c.members.map((m) => m.email))]));

    // For each student of this class: highest round they're currently in, and any
    // promotion they were later removed from ("withdrawn").
    const reached = {};
    for (const m of cls.members) {
      let best = null;
      const withdrawn = [];
      for (const p of promotions) {
        if (p.toRound <= (cls.round || 1)) continue;
        if (!p.students.some((s) => s.email === m.email)) continue;
        const stillIn = membersOf.get(p.toClassId)?.has(m.email);
        if (stillIn) { if (!best || p.toRound > best.round) best = { round: p.toRound, classId: p.toClassId, className: byId.get(p.toClassId)?.name || "" }; }
        else withdrawn.push(p.toRound);
      }
      reached[m.email] = { round: best?.round ?? (cls.round || 1), classId: best?.classId || null, className: best?.className || null, withdrawn };
    }

    // How this class's own students got here (for the Round N banner + chips)
    const incoming = promotions.filter((p) => p.toClassId === String(cls._id));
    const origin = {};
    for (const p of incoming) for (const s of p.students) origin[s.email] = { fromRound: p.fromRound, fromClassId: p.fromClassId, fromClassName: byId.get(p.fromClassId)?.name || "", rank: s.rank, overallPct: s.overallPct };

    res.json({
      success: true,
      pipeline: {
        pipelineId: cls.pipelineId,
        round: cls.round || 1,
        rounds: classes.map((c) => ({ _id: String(c._id), name: c.name, round: c.round || 1, students: c.members.length, archived: !!c.archived, current: String(c._id) === String(cls._id) })),
        promotions: promotions.map((p) => ({
          _id: String(p._id), fromClassId: p.fromClassId, toClassId: p.toClassId,
          fromClassName: byId.get(p.fromClassId)?.name || "(deleted)", toClassName: byId.get(p.toClassId)?.name || "(deleted)",
          fromRound: p.fromRound, toRound: p.toRound, count: p.students.length,
          criteria: p.criteria, note: p.note, createdAt: p.createdAt,
        })),
        reached,
        origin,
      },
    });
  } catch (err) {
    console.error("GET /teacher/classrooms/:id/pipeline:", err);
    res.status(500).json({ success: false, message: "Could not load pipeline" });
  }
});

export default router;
