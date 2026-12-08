import express from "express";
import { adminContext } from "./admin/shared.js";
import publicRoutes from "./admin/publicRoutes.js";
import overviewRoutes from "./admin/overview.js";
import teacherRoutes from "./admin/teachers.js";
import studentRoutes from "./admin/students.js";
import batchRoutes from "./admin/batches.js";
import rolesAndSettingsRoutes from "./admin/rolesAndSettings.js";
import usageAndAiRoutes from "./admin/usageAndAi.js";
import channelRoutes from "./admin/channels.js";
import departmentRoutes from "./admin/departments.js";

const router = express.Router();

// Teacher / student facing (no adminContext)
router.use(publicRoutes);

// Admin panel routes (/api/admin/*)
router.use("/admin", adminContext);
router.use(overviewRoutes);
router.use(teacherRoutes);
router.use(studentRoutes);
router.use(batchRoutes);
router.use(rolesAndSettingsRoutes);
router.use(usageAndAiRoutes);
router.use(channelRoutes);
router.use(departmentRoutes);

export default router;
