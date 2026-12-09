import express from "express";
import StudentGroup from "../../models/studentGroup.js";
import {  TeacherInvite } from "../../models/institution.js";
import {
 AdminMember, Batch, InstitutionSettings, InstitutionStudent, instOwner,
} from "../../models/adminConfig.js";
import { wrap, can, batchScope, 
  scopedTeacherSet, hodScopeData,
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
  const hodScope = req.admin.isHodOnly ? await hodScopeData(req) : null;
  const bFilter = hodScope ? hodScope.batchFilter : batchScope(req);
  const [batches, allowedTeachers] = await Promise.all([
    Batch.find({ ...bFilter, archived: false }).select("-students").lean(),
    req.admin.isAdvisorOnly || req.admin.isHodOnly ? scopedTeacherSet(req) : null,
  ]);
  const faGroupIds = req.admin.isAdvisorOnly ? [...new Set(batches.flatMap((b) => (b.groupIds || []).map(String)))] : null;
  const [students, groups, pendingInvites, adminCount] = await Promise.all([
    req.admin.isAdvisorOnly
      ? (faGroupIds.length
          // Suggested by Claude: count the same way as the Students tab (directory students in the advised class's groups)
          ? StudentGroup.find({ _id: { $in: faGroupIds } }).select("members.email").lean().then((gs) => {
              const emails = [...new Set(gs.flatMap((g) => (g.members || []).map((m) => m.email)))];
              return emails.length ? InstitutionStudent.countDocuments({ institutionId: institution._id, email: { $in: emails } }) : 0;
            })
          : Promise.resolve(0))
      : hodScope
        ? InstitutionStudent.countDocuments({
            institutionId: institution._id,
            $or: [
              { departmentId: { $in: hodScope.dids } },
              ...(hodScope.emails.length ? [{ email: { $in: hodScope.emails } }] : []),
            ],
          })
        : InstitutionStudent.countDocuments({ institutionId: institution._id }),
    req.admin.isAdvisorOnly
      ? Promise.resolve(faGroupIds.length)
      : hodScope
        ? Promise.resolve(hodScope.groupIds.length)
        : StudentGroup.countDocuments({ ownerId: instOwner(institution._id), kind: "group" }),
    req.admin.perms.has("teachers.manage")
      ? TeacherInvite.countDocuments({ institutionId: institution._id, status: "pending" })
      : Promise.resolve(0),
    AdminMember.countDocuments({ institutionId: institution._id }),
  ]);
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
    },
    recentBatches: batches.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5)
      .map((b) => ({ _id: b._id, name: b.name, groups: b.groupIds.length, teachers: b.teacherIds.length, advisorId: b.advisorId })),
  });
}));


export default router;
