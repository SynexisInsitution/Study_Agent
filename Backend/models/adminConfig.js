import mongoose from "mongoose";

/**
 * Admin-panel data for an Institution.
 *
 * AdminRole     – named permission set (RBAC). System roles are seeded per institution.
 * AdminMember   – who can open the admin panel, and with which role.
 * Batch         – institution-owned cohort: students, assigned teachers, one faculty advisor.
 * InstitutionSettings – white-label branding, email config + templates, integrations.
 * AdminChannel / AdminMessage – staff ↔ batch chat inside the admin panel.
 */

export const PERMISSIONS = [
  "dashboard.view",
  "students.view", "students.manage",
  "teachers.view", "teachers.manage",
  "teachers.invite", // Suggested by Claude: invite teachers + staff join code (HOD gets it without full teachers.manage)
  "batches.view", "batches.manage",
  "departments.view", "departments.manage",
  "roles.manage",
  "branding.manage",
  "email.manage",
  "integrations.manage",
  "chat.use",
];

export const SYSTEM_ROLES = [
  { key: "owner", name: "Owner", permissions: PERMISSIONS },
  { key: "admin", name: "Admin", permissions: PERMISSIONS.filter((p) => p !== "roles.manage") },
  {
    key: "hod",
    name: "Head of Department",
    // Suggested by Claude: HOD can manage their own department and invite teachers into it (spec §1, §3, §6)
    permissions: ["dashboard.view", "departments.view", "departments.manage", "students.view", "students.manage", "teachers.view", "teachers.invite", "batches.view", "batches.manage", "chat.use"],
  },
  {
    key: "faculty_advisor",
    name: "Faculty Advisor",
    permissions: ["dashboard.view", "students.view", "students.manage", "teachers.view", "batches.view", "chat.use"],
  },
  { key: "viewer", name: "Viewer", permissions: ["dashboard.view", "students.view", "teachers.view", "batches.view"] },
];

/**
 * What an institution teacher may do in the teacher app. Independent teachers
 * (no institutionId) are never restricted.
 */
export const TEACHER_PERMISSIONS = [
  "classrooms.create",   // create classrooms
  "classrooms.delete",   // delete classrooms
  "groups.manage",       // create / edit / delete their own student groups
  "classrooms.direct",   // add students straight to a classroom (otherwise only through linked groups)
  "students.external",   // add emails that aren't in the institution's student list
];

export const TEACHER_ROLES = [
  { key: "faculty_advisor_teacher", name: "Faculty Advisor", description: "Advises assigned classes and manages batches; students join classrooms through groups.",
    permissions: ["classrooms.create", "classrooms.delete", "groups.manage", "students.external"] },
  { key: "teacher", name: "Teacher", description: "Creates classrooms and groups; students join classrooms through groups.",
    permissions: ["classrooms.create", "classrooms.delete", "groups.manage", "students.external"] },
];

const adminRoleSchema = new mongoose.Schema(
  {
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", required: true, index: true },
    key: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, default: "", maxlength: 300 },
    permissions: { type: [String], default: [] },
    system: { type: Boolean, default: false },
    scope: { type: String, enum: ["admin", "teacher"], default: "admin" },
  },
  { timestamps: true }
);
adminRoleSchema.index({ institutionId: 1, key: 1 }, { unique: true });

const adminMemberSchema = new mongoose.Schema(
  {
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    userId: { type: String, default: null }, // filled on first admin-panel login
    roleId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminRole", required: true },
    addedBy: { type: String, default: null },
  },
  { timestamps: true }
);
adminMemberSchema.index({ institutionId: 1, email: 1 }, { unique: true });
adminMemberSchema.index({ email: 1 });

const departmentSchema = new mongoose.Schema(
  {
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: { type: String, trim: true, default: "", maxlength: 40 },
    durationYears: { type: Number, default: 4, min: 1, max: 6 },
    hodId: { type: String, default: null },
    description: { type: String, default: "", maxlength: 500 },
    joinCode: { type: String, default: null }, // Suggested by Claude: department staff join code (HOD)
  },
  { timestamps: true }
);
departmentSchema.index({ institutionId: 1, name: 1 }, { unique: true });
departmentSchema.index({ joinCode: 1 }, { unique: true, partialFilterExpression: { joinCode: { $type: "string" } } });

const batchSchema = new mongoose.Schema(
  {
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", required: true, index: true },
    departmentId: { type: String, default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: { type: String, trim: true, default: "", maxlength: 40 },
    year: { type: String, trim: true, default: "" },
    description: { type: String, default: "", maxlength: 500 },
    teacherIds: { type: [String], default: [] }, // institution teachers assigned to this batch
    advisorId: { type: String, default: null }, // faculty advisor (a teacher) who maintains the batch
    // Teaching assignments: which teacher teaches which subject, its credits and duration
    subjects: {
      type: [{
        teacherId: { type: String, default: "" },
        subject: { type: String, required: true, trim: true, maxlength: 120 },
        subjectCode: { type: String, trim: true, default: "", maxlength: 40 },
        credits: { type: Number, default: null, min: 0, max: 50 },
        hoursPerWeek: { type: Number, default: null, min: 0, max: 80 },
        startDate: { type: Date, default: null },
        endDate: { type: Date, default: null },
      }],
      default: [],
    },
    // Students join a batch only through groups (StudentGroup owned by the institution)
    groupIds: { type: [String], default: [] },
    // Legacy: direct roster from the first version; no longer written
    students: {
      type: [{ _id: false, name: { type: String, default: "" }, email: { type: String, required: true, lowercase: true, trim: true } }],
      default: [],
    },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true }
);
batchSchema.index({ institutionId: 1, name: 1 }, { unique: true });
batchSchema.index({ groupIds: 1 });

// Institution student directory — any number of students; grouped via StudentGroup
const institutionStudentSchema = new mongoose.Schema(
  {
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", required: true, index: true },
    name: { type: String, trim: true, default: "" },
    email: { type: String, required: true, lowercase: true, trim: true },
    rollNo: { type: String, trim: true, default: "" },
    departmentId: { type: String, default: null, index: true },
    year: { type: Number, default: null, min: 1, max: 6 },
    addedBy: { type: String, default: null },
    // invited = added by an admin, hasn't signed in yet; active = has a Synexis account
    status: { type: String, enum: ["invited", "active"], default: "invited" },
    source: { type: String, enum: ["admin", "join_request"], default: "admin" },
    invitedAt: { type: Date, default: Date.now },
    joinedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
institutionStudentSchema.index({ institutionId: 1, email: 1 }, { unique: true });

const templateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true }, // e.g. teacher_invite, student_invite
    name: { type: String, required: true },
    subject: { type: String, default: "" },
    html: { type: String, default: "" },
    enabled: { type: Boolean, default: true },
  },
  { _id: false }
);

const settingsSchema = new mongoose.Schema(
  {
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", required: true, unique: true },
    branding: {
      appName: { type: String, default: "Synexis" },
      logoUrl: { type: String, default: "" },
      faviconUrl: { type: String, default: "" },
      primaryColor: { type: String, default: "#c4622d" },
      accentColor: { type: String, default: "#f0a447" },
      supportEmail: { type: String, default: "" },
      customDomain: { type: String, default: "" },
      hidePoweredBy: { type: Boolean, default: false },
    },
    email: {
      provider: { type: String, enum: ["default", "ses"], default: "default" }, // SES wired later
      fromName: { type: String, default: "" },
      fromEmail: { type: String, default: "" },
      replyTo: { type: String, default: "" },
      sesRegion: { type: String, default: "" },
    },
    templates: { type: [templateSchema], default: [] },
    // Students request to join with this code (shown on the Join requests page)
    joinCode: { type: String, default: null, index: true },
    integrations: {
      // Controls data flow to the student app
      studentSelfSignup: { type: Boolean, default: false },
      allowIndependentTeachers: { type: Boolean, default: true },
      sharedContentLibrary: { type: Boolean, default: false },
      webhookUrl: { type: String, default: "" },
      allowedEmailDomains: { type: [String], default: [] },
    },
  },
  { timestamps: true }
);

const channelSchema = new mongoose.Schema(
  {
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    kind: { type: String, enum: ["staff", "batch"], default: "staff" },
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", default: null },
    lastMessageAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const messageSchema = new mongoose.Schema(
  {
    channelId: { type: mongoose.Schema.Types.ObjectId, ref: "AdminChannel", required: true, index: true },
    senderId: { type: String, required: true },
    senderName: { type: String, default: "" },
    text: { type: String, required: true, maxlength: 4000 },
  },
  { timestamps: true }
);
messageSchema.index({ channelId: 1, createdAt: -1 });

const m = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
export const AdminRole = m("AdminRole", adminRoleSchema);
export const AdminMember = m("AdminMember", adminMemberSchema);
export const Batch = m("Batch", batchSchema);
export const InstitutionStudent = m("InstitutionStudent", institutionStudentSchema);
export const InstitutionSettings = m("InstitutionSettings", settingsSchema);
export const AdminChannel = m("AdminChannel", channelSchema);
export const AdminMessage = m("AdminMessage", messageSchema);

/** StudentGroup.ownerId for groups owned by an institution (teachers use their userId). */
// A student asking to join an institution (by join code)
const joinRequestSchema = new mongoose.Schema(
  {
    // "institution": asking to join an institution (as a student or a teacher)
    // "teacher":     a student asking to join an individual teacher
    kind: { type: String, enum: ["institution", "teacher"], default: "institution", index: true },
    role: { type: String, enum: ["student", "teacher"], default: "student" },
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", default: null, index: true },
    teacherId: { type: String, default: null, index: true },
    classId: { type: String, default: null }, // class code → the class asked for
    userId: { type: String, required: true },
    name: { type: String, default: "" },
    email: { type: String, required: true, lowercase: true, trim: true },
    message: { type: String, default: "", maxlength: 500 },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
joinRequestSchema.index({ institutionId: 1, email: 1, status: 1 });

// Batch stream — announcements only
const batchAnnouncementSchema = new mongoose.Schema(
  {
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", required: true, index: true },
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", required: true, index: true },
    authorId: { type: String, required: true },
    authorName: { type: String, default: "" },
    title: { type: String, default: "", maxlength: 200 },
    text: { type: String, required: true, maxlength: 5000 },
    pinned: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// Personal code a teacher shares so students can ask to join them
const teacherCodeSchema = new mongoose.Schema(
  { userId: { type: String, required: true, unique: true }, code: { type: String, required: true, unique: true } },
  { timestamps: true }
);

// "Ask Synexis" — admin AI assistant conversations (separate from staff channels)
const adminAiChatSchema = new mongoose.Schema(
  {
    institutionId: { type: mongoose.Schema.Types.ObjectId, ref: "Institution", required: true, index: true },
    userId: { type: String, required: true, index: true },
    title: { type: String, default: "New question", maxlength: 120 },
    messages: {
      type: [{ _id: false, role: { type: String, enum: ["user", "assistant"] }, content: String, at: { type: Date, default: Date.now } }],
      default: [],
    },
  },
  { timestamps: true }
);

export const Department = m("Department", departmentSchema);
export const AdminAiChat = m("AdminAiChat", adminAiChatSchema);
export const JoinRequest = m("JoinRequest", joinRequestSchema);
export const TeacherCode = m("TeacherCode", teacherCodeSchema);
export const BatchAnnouncement = m("BatchAnnouncement", batchAnnouncementSchema);

export const instOwner = (institutionId) => `inst:${institutionId}`;

export const DEFAULT_TEMPLATES = [
  {
    key: "teacher_invite",
    name: "Teacher invitation",
    subject: "{{inviterName}} invited you to {{institutionName}}",
    html: "<p>Hi,</p><p>{{inviterName}} invited you to join <b>{{institutionName}}</b> on {{appName}}.</p><p><a href=\"{{link}}\">Accept invitation</a></p>",
  },
  {
    key: "student_invite",
    name: "Student added to batch",
    subject: "You've been added to {{batchName}}",
    html: "<p>Hi {{studentName}},</p><p>You've been added to <b>{{batchName}}</b> at {{institutionName}}.</p><p><a href=\"{{link}}\">Open {{appName}}</a></p>",
  },
  {
    key: "assignment",
    name: "New assignment",
    subject: "New assignment: {{title}}",
    html: "<p>Hi {{studentName}},</p><p>{{teacherName}} shared <b>{{title}}</b> with you.</p><p><a href=\"{{link}}\">View</a></p>",
  },
  {
    key: "viva_scheduled",
    name: "Viva scheduled",
    subject: "Viva scheduled: {{title}} on {{date}}",
    html: "<p>Hi {{studentName}},</p><p>{{teacherName}} scheduled a viva on <b>{{title}}</b> for <b>{{date}}</b>.</p><p>Revise the sections shared with you and join from {{appName}} on time.</p><p><a href=\"{{link}}\">Open viva</a></p>",
  },
  {
    key: "viva_result",
    name: "Viva result",
    subject: "Your viva result: {{title}}",
    html: "<p>Hi {{studentName}},</p><p>Your viva on <b>{{title}}</b> has been evaluated. Score: <b>{{score}}</b>.</p><p><a href=\"{{link}}\">See the full report</a></p>",
  },
  {
    key: "announcement",
    name: "Announcement",
    subject: "{{batchName}}: {{title}}",
    html: "<p>Hi {{studentName}},</p><p><b>{{title}}</b></p><p>{{message}}</p><p>— {{teacherName}}, {{institutionName}}</p><p><a href=\"{{link}}\">Open in {{appName}}</a></p>",
  },
  {
    key: "notification",
    name: "General notification",
    subject: "{{title}}",
    html: "<p>Hi {{studentName}},</p><p>{{message}}</p><p><a href=\"{{link}}\">Open {{appName}}</a></p>",
  },
];
