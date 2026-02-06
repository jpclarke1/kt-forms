import { serial, integer, pgEnum, pgTable, text, timestamp, varchar, boolean, date, json, jsonb, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// ============================================
// POSTGRESQL ENUMS (must be declared outside tables)
// ============================================

export const userRoleEnum = pgEnum("user_role", ["user", "admin"]);
export const genderEnum = pgEnum("gender", ["male", "female"]);
export const languageEnum = pgEnum("language", ["en", "es"]);
export const smsOptOutMethodEnum = pgEnum("sms_opt_out_method", ["patient_request", "admin_action"]);
export const contactTypeEnum = pgEnum("contact_type", ["email", "phone", "both"]);
export const relationshipEnum = pgEnum("relationship", ["self", "mother", "father", "guardian", "grandparent", "sibling", "other"]);
export const visitTypeEnum = pgEnum("visit_type", ["well_visit", "sick_visit", "follow_up", "shot_visit", "telehealth", "other", "no_forms"]);
export const appointmentStatusEnum = pgEnum("appointment_status", ["scheduled", "completed", "cancelled", "no_show"]);
export const packetTypeEnum = pgEnum("packet_type", ["full_well", "consents_only", "none"]);
export const formStatusEnum = pgEnum("form_status", ["sent", "viewed", "completed", "flagged"]);
export const sentViaEnum = pgEnum("sent_via", ["email", "sms", "both"]);
export const consentTypeEnum = pgEnum("consent_type", ["pediatric", "adult", "hipaa", "financial", "treatment"]);
export const formTypeEnum = pgEnum("form_type", ["consent", "intake", "medical_history", "hipaa", "financial", "screening"]);
export const notificationTypeEnum = pgEnum("notification_type", ["form_flagged", "consent_expiring", "form_completed", "reminder_sent", "critical_alert"]);
export const smsMessageTypeEnum = pgEnum("sms_message_type", ["initial", "reminder"]);
export const smsStatusEnum = pgEnum("sms_status", ["pending", "sent", "delivered", "failed"]);
export const fileTypeEnum = pgEnum("file_type", ["pdf", "docx"]);
export const fieldTypeEnum = pgEnum("field_type", ["text", "checkbox", "radio", "signature", "date", "initials", "number", "phone", "ssn", "button", "upload"]);
export const demographicTypeEnum = pgEnum("demographic_type", [
  "none",
  "patient_full_name",
  "patient_first_name",
  "patient_last_name",
  "patient_dob",
  "patient_gender"
]);
export const selectionModeEnum = pgEnum("selection_mode", ["single", "multi"]);
export const scoringMethodEnum = pgEnum("scoring_method", ["sum", "average", "max", "min", "count"]);
export const ageGroupEnum = pgEnum("age_group", ["all", "pediatric", "adult"]);
export const sessionStatusEnum = pgEnum("session_status", ["pending", "in_progress", "completed", "expired"]);
export const completionStatusEnum = pgEnum("completion_status", ["not_started", "partial", "completed"]);
export const messageDirectionEnum = pgEnum("message_direction", ["inbound", "outbound"]);
export const formLinkSentViaEnum = pgEnum("form_link_sent_via", ["sms", "email", "manual_copy"]);
export const deliveryStatusEnum = pgEnum("delivery_status", ["pending", "sent", "delivered", "failed"]);
export const messageTemplateTypeEnum = pgEnum("message_template_type", [
  "appointment_reminder_forms_incomplete",
  "appointment_reminder_forms_complete",
  "recall",
  "custom"
]);
export const recallTypeEnum = pgEnum("recall_type", [
  "physical_due",
  "follow_up_due",
  "vaccination_due",
  "custom"
]);
export const recallPatientStatusEnum = pgEnum("recall_patient_status", [
  "pending",
  "sent",
  "responded",
  "scheduled",
  "completed",
  "opted_out"
]);
export const sentMessageTypeEnum = pgEnum("sent_message_type", [
  "appointment_reminder",
  "recall",
  "form_link",
  "manual",
  "system"
]);
export const entityTypeEnum = pgEnum("entity_type", ["patient", "appointment", "form", "form_session", "auth", "system"]);
export const actionTypeEnum = pgEnum("action_type", ["create", "update", "delete", "send", "complete", "status_change", "view", "login", "logout", "login_failed"]);
export const interactionTypeEnum = pgEnum("interaction_type", [
  "message_sent",
  "form_sent",
  "patient_viewed",
  "chat_opened",
  "call_made",
  "note_added"
]);
export const checkInMethodEnum = pgEnum("check_in_method", ["kiosk_forms", "sent_to_phone"]);
export const kioskStatusEnum = pgEnum("kiosk_status", ["checked_in", "forms_in_progress", "forms_completed", "sent_to_phone"]);
export const smsQueueStatusEnum = pgEnum("sms_queue_status", ["pending", "processing", "sent", "failed", "cancelled"]);

// ============================================
// TABLES
// ============================================

/**
 * Core user table backing auth flow.
 */
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  passwordHash: varchar("passwordHash", { length: 255 }), // For standalone auth
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: userRoleEnum("role").default("user").notNull(), // Legacy field, kept for compatibility
  roleId: integer("roleId"), // References roles table - null means use legacy role field
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Roles table - defines user roles (Admin, User, custom roles)
 */
export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 50 }).notNull().unique(),
  description: text("description"),
  isSystem: boolean("isSystem").default(false).notNull(), // System roles cannot be deleted
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type Role = typeof roles.$inferSelect;
export type InsertRole = typeof roles.$inferInsert;

/**
 * Permissions table - defines granular permissions
 */
export const permissions = pgTable("permissions", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 100 }).notNull().unique(), // e.g., "settings.view", "documents.upload"
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  category: varchar("category", { length: 50 }).notNull(), // e.g., "settings", "documents", "patients"
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Permission = typeof permissions.$inferSelect;
export type InsertPermission = typeof permissions.$inferInsert;

/**
 * Role-Permission junction table
 */
export const rolePermissions = pgTable("role_permissions", {
  id: serial("id").primaryKey(),
  roleId: integer("roleId").notNull(),
  permissionId: integer("permissionId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type RolePermission = typeof rolePermissions.$inferSelect;
export type InsertRolePermission = typeof rolePermissions.$inferInsert;

/**
 * Invite links table - single-use invite tokens for new user registration
 */
export const inviteLinks = pgTable("invite_links", {
  id: serial("id").primaryKey(),
  token: varchar("token", { length: 64 }).notNull().unique(),
  createdById: integer("createdById").notNull(), // User who created the invite
  roleId: integer("roleId"), // Role to assign to new user (null = default User role)
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"), // Null if not yet used
  usedById: integer("usedById"), // User who redeemed the invite
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type InviteLink = typeof inviteLinks.$inferSelect;
export type InsertInviteLink = typeof inviteLinks.$inferInsert;

/**
 * Password reset tokens table - for forgot password flow
 */
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull(),
  token: varchar("token", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"), // Null if not yet used
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type InsertPasswordResetToken = typeof passwordResetTokens.$inferInsert;

/**
 * Audit logs table - tracks all changes to patients, appointments, and forms
 * HIPAA Compliance: Extended to track PHI access (views), login/logout events, and failed logins
 */
export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  entityType: entityTypeEnum("entityType").notNull(),
  entityId: integer("entityId"), // ID of the entity (null for auth events)
  action: actionTypeEnum("action").notNull(),
  changes: text("changes"), // JSON string describing what changed (old value -> new value)
  userId: integer("userId"), // User who made the change (null for system actions or failed logins)
  userName: varchar("userName", { length: 255 }), // Denormalized for easy display
  metadata: text("metadata"), // Additional context (e.g., patient name, IP address for auth events)
  ipAddress: varchar("ipAddress", { length: 45 }), // IPv4 or IPv6 address for auth events
  userAgent: text("userAgent"), // Browser/client info for auth events
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  entityIdx: index("idx_audit_logs_entity").on(table.entityType, table.entityId),
  userIdIdx: index("idx_audit_logs_user_id").on(table.userId),
  createdAtIdx: index("idx_audit_logs_created_at").on(table.createdAt),
}));

export type AuditLog = typeof auditLogs.$inferSelect;
export type InsertAuditLog = typeof auditLogs.$inferInsert;

/**
 * Audit log archives table - tracks archived audit log batches stored in S3
 * Used for HIPAA compliance: maintains record of archived data location
 */
export const auditLogArchives = pgTable("audit_log_archives", {
  id: serial("id").primaryKey(),
  s3Key: varchar("s3Key", { length: 500 }).notNull(), // S3 key where archive is stored
  startDate: timestamp("startDate").notNull(), // Earliest log date in archive
  endDate: timestamp("endDate").notNull(), // Latest log date in archive
  recordCount: integer("recordCount").notNull(), // Number of records archived
  originalSizeBytes: integer("originalSizeBytes").notNull(), // Size before compression
  compressedSizeBytes: integer("compressedSizeBytes").notNull(), // Size after gzip
  archivedAt: timestamp("archivedAt").defaultNow().notNull(),
  archivedByUserId: integer("archivedByUserId"), // User who triggered archive (null for scheduled)
  retentionYears: integer("retentionYears").default(7).notNull(), // HIPAA default: 7 years
  deleteAfter: timestamp("deleteAfter"), // When this archive can be deleted
}, (table) => ({
  s3KeyIdx: index("idx_audit_log_archives_s3_key").on(table.s3Key),
  dateRangeIdx: index("idx_audit_log_archives_date_range").on(table.startDate, table.endDate),
}));

export type AuditLogArchive = typeof auditLogArchives.$inferSelect;
export type InsertAuditLogArchive = typeof auditLogArchives.$inferInsert;

/**
 * Modulo sessions table - links Manus user to Modulo user for hybrid auth
 */
export const moduloSessions = pgTable("modulo_sessions", {
  id: serial("id").primaryKey(),
  manusOpenId: varchar("manusOpenId", { length: 64 }).notNull(), // Manus user openId
  moduloUserId: integer("moduloUserId").notNull(), // Modulo user id
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
});

export type ModuloSession = typeof moduloSessions.$inferSelect;
export type InsertModuloSession = typeof moduloSessions.$inferInsert;

/**
 * Patients table - core patient demographics
 */
export const patients = pgTable("patients", {
  id: serial("id").primaryKey(),
  patientId: varchar("patientId", { length: 50 }), // Optional external/MRN ID for disambiguation
  firstName: varchar("firstName", { length: 100 }).notNull(),
  lastName: varchar("lastName", { length: 100 }).notNull(),
  dateOfBirth: date("dateOfBirth", { mode: 'string' }).notNull(),
  gender: genderEnum("gender"),
  preferredLanguage: languageEnum("preferredLanguage").default("en").notNull(),
  defaultLocationId: integer("defaultLocationId"), // Patient's default/home location
  isActive: boolean("isActive").default(true).notNull(),
  // SMS Opt-out fields for legal compliance
  smsOptOut: boolean("smsOptOut").default(false).notNull(), // Whether patient has opted out of SMS
  smsOptOutAt: timestamp("smsOptOutAt"), // When the opt-out occurred
  smsOptOutMethod: smsOptOutMethodEnum("smsOptOutMethod"), // How the opt-out was initiated
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  namesIdx: index("idx_patients_names").on(table.lastName, table.firstName),
  dobIdx: index("idx_patients_dob").on(table.dateOfBirth),
  isActiveIdx: index("idx_patients_is_active").on(table.isActive),
  patientIdIdx: index("idx_patients_patient_id").on(table.patientId),
}));

export type Patient = typeof patients.$inferSelect;
export type InsertPatient = typeof patients.$inferInsert;

/**
 * Contact information for patients (email, phone)
 */
export const contactInformation = pgTable("contact_information", {
  id: serial("id").primaryKey(),
  patientId: integer("patientId").notNull(),
  contactType: contactTypeEnum("contactType").notNull(),
  email: varchar("email", { length: 320 }),
  phone: varchar("phone", { length: 20 }), // E.164 format: +1XXXXXXXXXX
  relationship: relationshipEnum("relationship").default("self").notNull(),
  isPrimary: boolean("isPrimary").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  patientIdIdx: index("idx_contact_information_patient_id").on(table.patientId),
  phoneIdx: index("idx_contact_information_phone").on(table.phone),
}));

export type ContactInformation = typeof contactInformation.$inferSelect;
export type InsertContactInformation = typeof contactInformation.$inferInsert;

/**
 * Appointments table - tracks scheduled visits
 */
export const appointments = pgTable("appointments", {
  id: serial("id").primaryKey(),
  patientId: integer("patientId").notNull(),
  locationId: integer("locationId"),
  visitTypeId: integer("visitTypeId"), // Reference to visit_types table
  appointmentDate: timestamp("appointmentDate").notNull(),
  appointmentTime: varchar("appointmentTime", { length: 10 }), // Time in HH:MM format (24h)
  visitCode: varchar("visitCode", { length: 50 }).notNull(),
  visitType: visitTypeEnum("visitType").notNull(),
  status: appointmentStatusEnum("status").default("scheduled").notNull(),
  formSessionId: integer("formSessionId"), // Link to the form session for this appointment
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  patientIdIdx: index("idx_appointments_patient_id").on(table.patientId),
  dateIdx: index("idx_appointments_date").on(table.appointmentDate),
  statusIdx: index("idx_appointments_status").on(table.status),
  patientDateIdx: index("idx_appointments_patient_date").on(table.patientId, table.appointmentDate),
  locationIdx: index("idx_appointments_location_id").on(table.locationId),
}));

export type Appointment = typeof appointments.$inferSelect;
export type InsertAppointment = typeof appointments.$inferInsert;

/**
 * Forms sent tracking - tracks all form packets sent to patients
 */
export const formsSent = pgTable("forms_sent", {
  id: serial("id").primaryKey(),
  patientId: integer("patientId").notNull(),
  appointmentId: integer("appointmentId").notNull(),
  packetType: packetTypeEnum("packetType").notNull(),
  language: languageEnum("language").default("en").notNull(),
  status: formStatusEnum("status").default("sent").notNull(),
  sentVia: sentViaEnum("sentVia").notNull(),
  signNowDocumentGroupId: varchar("signNowDocumentGroupId", { length: 100 }),
  signNowInviteId: varchar("signNowInviteId", { length: 100 }),
  signNowInviteLink: text("signNowInviteLink"),
  flagged: boolean("flagged").default(false).notNull(),
  flagReason: text("flagReason"),
  reminderCount: integer("reminderCount").default(0).notNull(),
  lastReminderSentAt: timestamp("lastReminderSentAt"),
  sentAt: timestamp("sentAt").defaultNow().notNull(),
  viewedAt: timestamp("viewedAt"),
  completedAt: timestamp("completedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  patientIdIdx: index("idx_forms_sent_patient_id").on(table.patientId),
  appointmentIdIdx: index("idx_forms_sent_appointment_id").on(table.appointmentId),
  statusIdx: index("idx_forms_sent_status").on(table.status),
}));

export type FormsSent = typeof formsSent.$inferSelect;
export type InsertFormsSent = typeof formsSent.$inferInsert;

/**
 * Consent history - tracks consent validity (365 days)
 */
export const consentHistory = pgTable("consent_history", {
  id: serial("id").primaryKey(),
  patientId: integer("patientId").notNull(),
  consentType: consentTypeEnum("consentType").notNull(),
  signedAt: timestamp("signedAt").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  signNowDocumentId: varchar("signNowDocumentId", { length: 100 }),
  isValid: boolean("isValid").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  patientIdIdx: index("idx_consent_history_patient_id").on(table.patientId),
  expiresAtIdx: index("idx_consent_history_expires_at").on(table.expiresAt),
}));

export type ConsentHistory = typeof consentHistory.$inferSelect;
export type InsertConsentHistory = typeof consentHistory.$inferInsert;

/**
 * SignNow templates - stores template IDs for different form types
 */
export const signNowTemplates = pgTable("signnow_templates", {
  id: serial("id").primaryKey(),
  templateId: varchar("templateId", { length: 100 }).notNull().unique(),
  templateName: varchar("templateName", { length: 200 }).notNull(),
  formType: formTypeEnum("formType").notNull(),
  language: languageEnum("language").default("en").notNull(),
  visitTypes: jsonb("visitTypes").$type<string[]>().notNull(), // Array of visit types this template applies to
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type SignNowTemplate = typeof signNowTemplates.$inferSelect;
export type InsertSignNowTemplate = typeof signNowTemplates.$inferInsert;

/**
 * System notifications - tracks alerts and notifications
 */
export const systemNotifications = pgTable("system_notifications", {
  id: serial("id").primaryKey(),
  type: notificationTypeEnum("type").notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  message: text("message").notNull(),
  relatedPatientId: integer("relatedPatientId"),
  relatedFormId: integer("relatedFormId"),
  isRead: boolean("isRead").default(false).notNull(),
  notifiedOwner: boolean("notifiedOwner").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type SystemNotification = typeof systemNotifications.$inferSelect;
export type InsertSystemNotification = typeof systemNotifications.$inferInsert;

/**
 * SMS delivery tracking
 */
export const smsDelivery = pgTable("sms_delivery", {
  id: serial("id").primaryKey(),
  formsSentId: integer("formsSentId").notNull(),
  phoneNumber: varchar("phoneNumber", { length: 20 }).notNull(),
  messageType: smsMessageTypeEnum("messageType").notNull(),
  gotoMessageId: varchar("gotoMessageId", { length: 100 }),
  status: smsStatusEnum("status").default("pending").notNull(),
  errorMessage: text("errorMessage"),
  sentAt: timestamp("sentAt").defaultNow().notNull(),
  deliveredAt: timestamp("deliveredAt"),
}, (table) => ({
  formsSentIdIdx: index("idx_sms_delivery_forms_sent_id").on(table.formsSentId),
}));

export type SmsDelivery = typeof smsDelivery.$inferSelect;
export type InsertSmsDelivery = typeof smsDelivery.$inferInsert;

/**
 * Practice locations
 */
export const locations = pgTable("locations", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  address: varchar("address", { length: 255 }), // Optional for telehealth locations
  city: varchar("city", { length: 100 }), // Optional for telehealth locations
  state: varchar("state", { length: 2 }).default("CA"),
  zipCode: varchar("zipCode", { length: 10 }), // Optional for telehealth locations
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type Location = typeof locations.$inferSelect;
export type InsertLocation = typeof locations.$inferInsert;

/**
 * OAuth tokens for external integrations (GoTo, etc.)
 */
export const oauthTokens = pgTable("oauth_tokens", {
  id: serial("id").primaryKey(),
  provider: varchar("provider", { length: 50 }).notNull(), // 'goto', 'signnow', etc.
  accessToken: text("accessToken").notNull(),
  refreshToken: text("refreshToken"),
  tokenType: varchar("tokenType", { length: 50 }).default("Bearer").notNull(),
  expiresAt: timestamp("expiresAt"),
  scope: text("scope"),
  accountKey: varchar("accountKey", { length: 100 }),
  organizerId: varchar("organizerId", { length: 100 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type OAuthToken = typeof oauthTokens.$inferSelect;
export type InsertOAuthToken = typeof oauthTokens.$inferInsert;

// Relations
export const patientsRelations = relations(patients, ({ one, many }) => ({
  contacts: many(contactInformation),
  appointments: many(appointments),
  formsSent: many(formsSent),
  consents: many(consentHistory),
  defaultLocation: one(locations, {
    fields: [patients.defaultLocationId],
    references: [locations.id],
  }),
}));

export const contactInformationRelations = relations(contactInformation, ({ one }) => ({
  patient: one(patients, {
    fields: [contactInformation.patientId],
    references: [patients.id],
  }),
}));

export const appointmentsRelations = relations(appointments, ({ one, many }) => ({
  patient: one(patients, {
    fields: [appointments.patientId],
    references: [patients.id],
  }),
  location: one(locations, {
    fields: [appointments.locationId],
    references: [locations.id],
  }),
  formsSent: many(formsSent),
}));

export const locationsRelations = relations(locations, ({ many }) => ({
  appointments: many(appointments),
}));

export const formsSentRelations = relations(formsSent, ({ one, many }) => ({
  patient: one(patients, {
    fields: [formsSent.patientId],
    references: [patients.id],
  }),
  appointment: one(appointments, {
    fields: [formsSent.appointmentId],
    references: [appointments.id],
  }),
  smsDeliveries: many(smsDelivery),
}));

export const consentHistoryRelations = relations(consentHistory, ({ one }) => ({
  patient: one(patients, {
    fields: [consentHistory.patientId],
    references: [patients.id],
  }),
}));

export const smsDeliveryRelations = relations(smsDelivery, ({ one }) => ({
  formsSent: one(formsSent, {
    fields: [smsDelivery.formsSentId],
    references: [formsSent.id],
  }),
}));

// ============================================
// DOCUMENT MANAGEMENT SYSTEM TABLES
// ============================================

/**
 * Visit types - configurable visit types for the practice
 */
export const visitTypes = pgTable("visit_types", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 50 }).notNull().unique(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  category: visitTypeEnum("category").default("well_visit").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  sortOrder: integer("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type VisitType = typeof visitTypes.$inferSelect;
export type InsertVisitType = typeof visitTypes.$inferInsert;

/**
 * Documents - uploaded PDF/DOCX files
 */
export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  description: text("description"),
  fileType: fileTypeEnum("fileType").notNull(),
  originalFileName: varchar("originalFileName", { length: 255 }).notNull(),
  s3Key: varchar("s3Key", { length: 500 }).notNull(),
  s3Url: text("s3Url").notNull(),
  pageCount: integer("pageCount").default(1).notNull(),
  language: languageEnum("language").default("en").notNull(),
  isTemplate: boolean("isTemplate").default(false).notNull(), // Is this a reusable template?
  isActive: boolean("isActive").default(true).notNull(),
  editorHelpLink: text("editorHelpLink"), // Optional link to help/reference PDF for the editor
  createdBy: integer("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type Document = typeof documents.$inferSelect;
export type InsertDocument = typeof documents.$inferInsert;

/**
 * Document fields - mapped fields on documents (text, checkbox, radio, signature, date)
 */
export const documentFields = pgTable("document_fields", {
  id: serial("id").primaryKey(),
  documentId: integer("documentId").notNull(),
  fieldType: fieldTypeEnum("fieldType").notNull(),
  fieldName: varchar("fieldName", { length: 100 }).notNull(),
  label: varchar("label", { length: 200 }),
  placeholder: varchar("placeholder", { length: 200 }),
  questionGroupName: varchar("questionGroupName", { length: 100 }), // For grouping radio/checkbox options (controls selection mode)
  scoringGroupName: varchar("scoringGroupName", { length: 100 }), // For grouping multiple questions for score aggregation
  pageNumber: integer("pageNumber").default(1).notNull(),
  positionX: integer("positionX").notNull(), // X position in pixels
  positionY: integer("positionY").notNull(), // Y position in pixels
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  fontSize: integer("fontSize").default(12), // Font size in points for text fields
  isRequired: boolean("isRequired").default(false).notNull(),
  defaultValue: text("defaultValue"),
  validationPattern: varchar("validationPattern", { length: 255 }), // Regex for validation
  sortOrder: integer("sortOrder").default(0).notNull(),
  // Autofill options
  defaultToSigningDate: boolean("defaultToSigningDate").default(false).notNull(), // For date fields: auto-fill with signing date
  defaultChecked: boolean("defaultChecked").default(false).notNull(), // For checkbox/radio: pre-checked state
  demographicType: demographicTypeEnum("demographicType").default("none"), // For auto-filling from patient demographics
  selectionMode: selectionModeEnum("selectionMode").default("single"), // For radio/checkbox groups: single-select or multi-select
  scoreValue: integer("scoreValue"), // Score value this field contributes when selected (for scoring)
  linkUrl: text("linkUrl"), // URL for button fields
  // Upload field options
  acceptedFileTypes: text("acceptedFileTypes"), // JSON array of accepted MIME types, e.g. ["application/pdf", "image/jpeg", "image/png"]
  maxFileSize: integer("maxFileSize"), // Max file size in bytes (default 10MB = 10485760)
  maxFiles: integer("maxFiles"), // Max number of files allowed (default 5)
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  documentIdIdx: index("idx_document_fields_document_id").on(table.documentId),
  documentPageIdx: index("idx_document_fields_document_page").on(table.documentId, table.pageNumber),
}));

export type DocumentField = typeof documentFields.$inferSelect;
export type InsertDocumentField = typeof documentFields.$inferInsert;

/**
 * Document scoring configurations - scoring settings for field groups
 * Enables automatic score calculation from grouped fields (radio, checkbox, number)
 */
export const documentScoringConfigs = pgTable("document_scoring_configs", {
  id: serial("id").primaryKey(),
  documentId: integer("documentId").notNull(),
  scoringGroupName: varchar("scoringGroupName", { length: 100 }).notNull(), // The scoring group to aggregate
  scoringEnabled: boolean("scoringEnabled").default(false).notNull(),
  scoringMethod: scoringMethodEnum("scoringMethod").default("sum").notNull(),
  scoreOutputFieldName: varchar("scoreOutputFieldName", { length: 255 }), // Field name to display calculated score
  interpretationOutputFieldName: varchar("interpretationOutputFieldName", { length: 255 }), // Field name to display interpretation label
  scoringRanges: text("scoringRanges"), // JSON: [{min: number, max: number, label: string}]
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  documentIdIdx: index("idx_document_scoring_configs_document_id").on(table.documentId),
  documentGroupIdx: index("idx_document_scoring_configs_document_group").on(table.documentId, table.scoringGroupName),
}));

export type DocumentScoringConfig = typeof documentScoringConfigs.$inferSelect;
export type InsertDocumentScoringConfig = typeof documentScoringConfigs.$inferInsert;

/**
 * Document groups - groups of documents that form a packet
 */
export const documentGroups = pgTable("document_groups", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  description: text("description"),
  language: languageEnum("language").default("en").notNull(),
  isConsent: boolean("isConsent").default(false).notNull(), // If true, this is a consent form group (auto-added yearly)
  ageGroup: ageGroupEnum("ageGroup").default("all").notNull(), // For consent groups: pediatric (under 18), adult (18+), or all
  isActive: boolean("isActive").default(true).notNull(),
  createdBy: integer("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type DocumentGroup = typeof documentGroups.$inferSelect;
export type InsertDocumentGroup = typeof documentGroups.$inferInsert;

/**
 * Document group items - documents within a group
 */
export const documentGroupItems = pgTable("document_group_items", {
  id: serial("id").primaryKey(),
  documentGroupId: integer("documentGroupId").notNull(),
  documentId: integer("documentId").notNull(),
  sortOrder: integer("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  groupIdIdx: index("idx_document_group_items_group_id").on(table.documentGroupId),
  documentIdIdx: index("idx_document_group_items_document_id").on(table.documentId),
}));

export type DocumentGroupItem = typeof documentGroupItems.$inferSelect;
export type InsertDocumentGroupItem = typeof documentGroupItems.$inferInsert;

/**
 * Form packets - visit type to document group mappings
 */
export const formPackets = pgTable("form_packets", {
  id: serial("id").primaryKey(),
  visitTypeId: integer("visitTypeId").notNull(),
  documentGroupId: integer("documentGroupId").notNull(),
  isDefault: boolean("isDefault").default(false).notNull(), // Default packet for this visit type
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  visitTypeIdIdx: index("idx_form_packets_visit_type_id").on(table.visitTypeId),
  documentGroupIdIdx: index("idx_form_packets_document_group_id").on(table.documentGroupId),
}));

export type FormPacket = typeof formPackets.$inferSelect;
export type InsertFormPacket = typeof formPackets.$inferInsert;

/**
 * Patient form sessions - generated form links for patients
 */
export const patientFormSessions = pgTable("patient_form_sessions", {
  id: serial("id").primaryKey(),
  patientId: integer("patientId").notNull(),
  appointmentId: integer("appointmentId"),
  documentGroupId: integer("documentGroupId").notNull(),
  accessToken: varchar("accessToken", { length: 64 }).notNull().unique(), // Unique token for the form link
  status: sessionStatusEnum("status").default("pending").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  startedAt: timestamp("startedAt"),
  completedAt: timestamp("completedAt"),
  flagged: boolean("flagged").default(false).notNull(),
  flagReason: text("flagReason"),
  ipAddress: varchar("ipAddress", { length: 45 }),
  userAgent: text("userAgent"),
  adoptedSignature: text("adoptedSignature"), // Base64 signature data adopted by patient
  adoptedInitials: text("adoptedInitials"), // Base64 initials data adopted by patient
  pageInitials: text("pageInitials"), // JSON object storing page initials: { "docId-pageNum": "base64data" }
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  patientIdIdx: index("idx_patient_form_sessions_patient_id").on(table.patientId),
  appointmentIdIdx: index("idx_patient_form_sessions_appointment_id").on(table.appointmentId),
  statusIdx: index("idx_patient_form_sessions_status").on(table.status),
  documentGroupIdIdx: index("idx_patient_form_sessions_document_group_id").on(table.documentGroupId),
}));

export type PatientFormSession = typeof patientFormSessions.$inferSelect;
export type InsertPatientFormSession = typeof patientFormSessions.$inferInsert;

/**
 * Patient form responses - filled field values
 */
export const patientFormResponses = pgTable("patient_form_responses", {
  id: serial("id").primaryKey(),
  sessionId: integer("sessionId").notNull(),
  documentId: integer("documentId").notNull(),
  fieldId: integer("fieldId").notNull(),
  fieldValue: text("fieldValue"),
  signatureData: text("signatureData"), // Base64 signature image for signature fields
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  sessionIdIdx: index("idx_patient_form_responses_session_id").on(table.sessionId),
  sessionDocumentIdx: index("idx_patient_form_responses_session_document").on(table.sessionId, table.documentId),
  fieldIdIdx: index("idx_patient_form_responses_field_id").on(table.fieldId),
}));

export type PatientFormResponse = typeof patientFormResponses.$inferSelect;
export type InsertPatientFormResponse = typeof patientFormResponses.$inferInsert;

/**
 * Patient file uploads - files uploaded by patients via upload fields
 * Stored in S3 and linked to form sessions. Appended to final PDF.
 */
export const patientFileUploads = pgTable("patient_file_uploads", {
  id: serial("id").primaryKey(),
  sessionId: integer("sessionId").notNull(),
  documentId: integer("documentId").notNull(),
  fieldId: integer("fieldId").notNull(),
  originalFileName: varchar("originalFileName", { length: 255 }).notNull(),
  mimeType: varchar("mimeType", { length: 100 }).notNull(),
  fileSize: integer("fileSize").notNull(), // File size in bytes
  s3Key: varchar("s3Key", { length: 500 }).notNull(),
  s3Url: text("s3Url").notNull(),
  sortOrder: integer("sortOrder").default(0).notNull(), // Order for multi-file uploads
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  sessionIdIdx: index("idx_patient_file_uploads_session_id").on(table.sessionId),
  sessionFieldIdx: index("idx_patient_file_uploads_session_field").on(table.sessionId, table.fieldId),
  fieldIdIdx: index("idx_patient_file_uploads_field_id").on(table.fieldId),
}));

export type PatientFileUpload = typeof patientFileUploads.$inferSelect;
export type InsertPatientFileUpload = typeof patientFileUploads.$inferInsert;

/**
 * Completed form PDFs - generated PDFs with filled data
 */
export const completedFormPdfs = pgTable("completed_form_pdfs", {
  id: serial("id").primaryKey(),
  sessionId: integer("sessionId").notNull(),
  documentId: integer("documentId").notNull(),
  s3Key: varchar("s3Key", { length: 500 }).notNull(),
  s3Url: text("s3Url").notNull(),
  generatedAt: timestamp("generatedAt").defaultNow().notNull(),
  // ECW upload tracking
  uploadedToEcw: boolean("uploadedToEcw").default(false).notNull(),
  uploadedBy: integer("uploadedBy"),
  uploadedByName: varchar("uploadedByName", { length: 255 }),
  uploadedAt: timestamp("uploadedAt"),
}, (table) => ({
  sessionIdIdx: index("idx_completed_form_pdfs_session_id").on(table.sessionId),
  sessionDocumentIdx: index("idx_completed_form_pdfs_session_document").on(table.sessionId, table.documentId),
  uploadedToEcwIdx: index("idx_completed_form_pdfs_uploaded").on(table.uploadedToEcw),
}));

export type CompletedFormPdf = typeof completedFormPdfs.$inferSelect;
export type InsertCompletedFormPdf = typeof completedFormPdfs.$inferInsert;

/**
 * Document completion status - tracks per-document completion within a session
 * Allows tracking partial completion (some fields filled) vs full completion
 */
export const documentCompletionStatus = pgTable("document_completion_status", {
  id: serial("id").primaryKey(),
  sessionId: integer("sessionId").notNull(),
  documentId: integer("documentId").notNull(),
  status: completionStatusEnum("status").default("not_started").notNull(),
  totalFields: integer("totalFields").default(0).notNull(), // Total number of fields in document
  requiredFields: integer("requiredFields").default(0).notNull(), // Number of required fields
  filledFields: integer("filledFields").default(0).notNull(), // Number of fields with values
  filledRequiredFields: integer("filledRequiredFields").default(0).notNull(), // Number of required fields with values
  lastSavedAt: timestamp("lastSavedAt"), // Last auto-save timestamp
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  sessionIdIdx: index("idx_document_completion_status_session_id").on(table.sessionId),
  sessionDocumentIdx: index("idx_document_completion_status_session_document").on(table.sessionId, table.documentId),
}));

export type DocumentCompletionStatus = typeof documentCompletionStatus.$inferSelect;
export type InsertDocumentCompletionStatus = typeof documentCompletionStatus.$inferInsert;

// Document Management Relations
export const documentsRelations = relations(documents, ({ many, one }) => ({
  fields: many(documentFields),
  groupItems: many(documentGroupItems),
  scoringConfigs: many(documentScoringConfigs),
  createdByUser: one(users, {
    fields: [documents.createdBy],
    references: [users.id],
  }),
}));

export const documentFieldsRelations = relations(documentFields, ({ one }) => ({
  document: one(documents, {
    fields: [documentFields.documentId],
    references: [documents.id],
  }),
}));

export const documentScoringConfigsRelations = relations(documentScoringConfigs, ({ one }) => ({
  document: one(documents, {
    fields: [documentScoringConfigs.documentId],
    references: [documents.id],
  }),
  // Note: scoreOutputFieldName and interpretationOutputFieldName are stored as field names (not IDs)
  // to avoid issues when fields are deleted and recreated during save
}));

export const documentGroupsRelations = relations(documentGroups, ({ many, one }) => ({
  items: many(documentGroupItems),
  packets: many(formPackets),
  sessions: many(patientFormSessions),
  createdByUser: one(users, {
    fields: [documentGroups.createdBy],
    references: [users.id],
  }),
}));

export const documentGroupItemsRelations = relations(documentGroupItems, ({ one }) => ({
  group: one(documentGroups, {
    fields: [documentGroupItems.documentGroupId],
    references: [documentGroups.id],
  }),
  document: one(documents, {
    fields: [documentGroupItems.documentId],
    references: [documents.id],
  }),
}));

export const visitTypesRelations = relations(visitTypes, ({ many }) => ({
  packets: many(formPackets),
}));

export const formPacketsRelations = relations(formPackets, ({ one }) => ({
  visitType: one(visitTypes, {
    fields: [formPackets.visitTypeId],
    references: [visitTypes.id],
  }),
  documentGroup: one(documentGroups, {
    fields: [formPackets.documentGroupId],
    references: [documentGroups.id],
  }),
}));

export const patientFormSessionsRelations = relations(patientFormSessions, ({ one, many }) => ({
  patient: one(patients, {
    fields: [patientFormSessions.patientId],
    references: [patients.id],
  }),
  appointment: one(appointments, {
    fields: [patientFormSessions.appointmentId],
    references: [appointments.id],
  }),
  documentGroup: one(documentGroups, {
    fields: [patientFormSessions.documentGroupId],
    references: [documentGroups.id],
  }),
  responses: many(patientFormResponses),
  completedPdfs: many(completedFormPdfs),
}));

export const patientFormResponsesRelations = relations(patientFormResponses, ({ one }) => ({
  session: one(patientFormSessions, {
    fields: [patientFormResponses.sessionId],
    references: [patientFormSessions.id],
  }),
  document: one(documents, {
    fields: [patientFormResponses.documentId],
    references: [documents.id],
  }),
  field: one(documentFields, {
    fields: [patientFormResponses.fieldId],
    references: [documentFields.id],
  }),
}));

export const completedFormPdfsRelations = relations(completedFormPdfs, ({ one }) => ({
  session: one(patientFormSessions, {
    fields: [completedFormPdfs.sessionId],
    references: [patientFormSessions.id],
  }),
  document: one(documents, {
    fields: [completedFormPdfs.documentId],
    references: [documents.id],
  }),
}));


/**
 * Messages table - stores SMS messages locally for faster loading and sender tracking
 */
export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  externalId: varchar("externalId", { length: 128 }).notNull().unique(), // GoTo message ID
  patientId: integer("patientId").notNull(), // References patients table
  contactId: integer("contactId"), // References patientContacts table
  phoneNumber: varchar("phoneNumber", { length: 20 }).notNull(), // Phone number involved
  direction: messageDirectionEnum("direction").notNull(),
  content: text("content").notNull(),
  status: varchar("status", { length: 32 }), // sent, delivered, read, failed
  sentByUserId: integer("sentByUserId"), // User who sent the message (for outbound)
  sentByUserName: varchar("sentByUserName", { length: 255 }), // Cached user name
  timestamp: timestamp("timestamp").notNull(), // When the message was sent/received
  dismissedAt: timestamp("dismissedAt"), // When notification was dismissed (null = not dismissed)
  dismissedByUserId: integer("dismissedByUserId"), // User who dismissed the notification
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  patientIdIdx: index("idx_messages_patient_id").on(table.patientId),
  timestampIdx: index("idx_messages_timestamp").on(table.timestamp),
  patientTimestampIdx: index("idx_messages_patient_timestamp").on(table.patientId, table.timestamp),
  phoneNumberIdx: index("idx_messages_phone_number").on(table.phoneNumber),
}));

export type Message = typeof messages.$inferSelect;
export type InsertMessage = typeof messages.$inferInsert;

export const messagesRelations = relations(messages, ({ one }) => ({
  patient: one(patients, {
    fields: [messages.patientId],
    references: [patients.id],
  }),
  contact: one(contactInformation, {
    fields: [messages.contactId],
    references: [contactInformation.id],
  }),
  sentByUser: one(users, {
    fields: [messages.sentByUserId],
    references: [users.id],
  }),
  dismissedByUser: one(users, {
    fields: [messages.dismissedByUserId],
    references: [users.id],
  }),
}));


/**
 * Form link sends - tracks every time a form link is sent for an appointment
 * This allows tracking resends without creating duplicate sessions
 */
export const formLinkSends = pgTable("form_link_sends", {
  id: serial("id").primaryKey(),
  appointmentId: integer("appointmentId").notNull(),
  sessionId: integer("sessionId").notNull(), // References patient_form_sessions
  sentBy: integer("sentBy").notNull(), // User who sent it
  sentVia: formLinkSentViaEnum("sentVia").notNull(),
  recipientPhone: varchar("recipientPhone", { length: 20 }), // Phone number if SMS
  recipientEmail: varchar("recipientEmail", { length: 320 }), // Email if email
  contactId: integer("contactId"), // Reference to contact_information
  deliveryStatus: deliveryStatusEnum("deliveryStatus").default("pending").notNull(),
  deliveryStatusUpdatedAt: timestamp("deliveryStatusUpdatedAt"),
  sentAt: timestamp("sentAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  appointmentIdIdx: index("idx_form_link_sends_appointment_id").on(table.appointmentId),
  sessionIdIdx: index("idx_form_link_sends_session_id").on(table.sessionId),
}));

export type FormLinkSend = typeof formLinkSends.$inferSelect;
export type InsertFormLinkSend = typeof formLinkSends.$inferInsert;

/**
 * Session document groups - allows multiple document groups per session
 * This enables adding extra forms to an existing appointment's form link
 */
export const sessionDocumentGroups = pgTable("session_document_groups", {
  id: serial("id").primaryKey(),
  sessionId: integer("sessionId").notNull(), // References patient_form_sessions
  documentGroupId: integer("documentGroupId").notNull(),
  addedBy: integer("addedBy"), // User who added this group
  addedAt: timestamp("addedAt").defaultNow().notNull(),
}, (table) => ({
  sessionIdIdx: index("idx_session_document_groups_session_id").on(table.sessionId),
  documentGroupIdIdx: index("idx_session_document_groups_document_group_id").on(table.documentGroupId),
}));

export type SessionDocumentGroup = typeof sessionDocumentGroups.$inferSelect;
export type InsertSessionDocumentGroup = typeof sessionDocumentGroups.$inferInsert;

// Relations for new tables
export const formLinkSendsRelations = relations(formLinkSends, ({ one }) => ({
  appointment: one(appointments, {
    fields: [formLinkSends.appointmentId],
    references: [appointments.id],
  }),
  session: one(patientFormSessions, {
    fields: [formLinkSends.sessionId],
    references: [patientFormSessions.id],
  }),
  sentByUser: one(users, {
    fields: [formLinkSends.sentBy],
    references: [users.id],
  }),
  contact: one(contactInformation, {
    fields: [formLinkSends.contactId],
    references: [contactInformation.id],
  }),
}));

export const sessionDocumentGroupsRelations = relations(sessionDocumentGroups, ({ one }) => ({
  session: one(patientFormSessions, {
    fields: [sessionDocumentGroups.sessionId],
    references: [patientFormSessions.id],
  }),
  documentGroup: one(documentGroups, {
    fields: [sessionDocumentGroups.documentGroupId],
    references: [documentGroups.id],
  }),
  addedByUser: one(users, {
    fields: [sessionDocumentGroups.addedBy],
    references: [users.id],
  }),
}));


// ============================================
// AUTOMATED MESSAGING SYSTEM TABLES
// ============================================

/**
 * Message templates - customizable templates for automated messages
 */
export const messageTemplates = pgTable("message_templates", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  type: messageTemplateTypeEnum("type").notNull(),
  content: text("content").notNull(), // Supports placeholders
  language: languageEnum("language").default("en").notNull(),
  isDefault: boolean("isDefault").default(false).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdBy: integer("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type MessageTemplate = typeof messageTemplates.$inferSelect;
export type InsertMessageTemplate = typeof messageTemplates.$inferInsert;

/**
 * Reminder settings - global configuration for appointment reminders
 */
export const reminderSettings = pgTable("reminder_settings", {
  id: serial("id").primaryKey(),
  locationId: integer("locationId"), // NULL means all locations
  reminderDays: varchar("reminderDays", { length: 50 }).notNull(), // Comma-separated: "3,2,1"
  reminderTime: varchar("reminderTime", { length: 10 }).default("09:00").notNull(), // Time to send reminders (HH:MM)
  templateIdFormsIncomplete: integer("templateIdFormsIncomplete"), // Template when forms not done
  templateIdFormsComplete: integer("templateIdFormsComplete"), // Template when forms done
  templateIdFormsIncompleteEs: integer("templateIdFormsIncompleteEs"), // Spanish template
  templateIdFormsCompleteEs: integer("templateIdFormsCompleteEs"), // Spanish template
  // Notification channel settings
  sendSms: boolean("sendSms").default(true).notNull(), // Send SMS reminders
  sendEmail: boolean("sendEmail").default(false).notNull(), // Send email reminders
  isEnabled: boolean("isEnabled").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type ReminderSettings = typeof reminderSettings.$inferSelect;
export type InsertReminderSettings = typeof reminderSettings.$inferInsert;

/**
 * Recall campaigns - configurable recall campaigns
 */
export const recallCampaigns = pgTable("recall_campaigns", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  recallType: recallTypeEnum("recallType").notNull(),
  templateId: integer("templateId"), // English template
  templateIdEs: integer("templateIdEs"), // Spanish template
  frequencyDays: integer("frequencyDays"), // Days between recalls (NULL = one-time)
  maxAttempts: integer("maxAttempts").default(3).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdBy: integer("createdBy"),
  
  // Enhanced campaign settings
  targetVisitTypeId: integer("targetVisitTypeId"), // Specific visit type to check for last appointment
  monthsSinceLastVisit: integer("monthsSinceLastVisit"), // Months since last appointment of target type
  checkScheduledAppointment: boolean("checkScheduledAppointment").default(false), // Check if patient has upcoming appointment
  scheduledVisitTypeId: integer("scheduledVisitTypeId"), // Visit type to check for scheduled appointments
  excludeIfScheduled: boolean("excludeIfScheduled").default(true), // Exclude patients who already have appointment scheduled
  
  // Age range filters
  minAgeMonths: integer("minAgeMonths"), // Minimum age in months (NULL = no minimum)
  maxAgeMonths: integer("maxAgeMonths"), // Maximum age in months (NULL = no maximum)
  
  // Location filter
  locationIds: text("locationIds"), // JSON array of location IDs to filter by (NULL = all locations)
  
  // Notification channel settings
  sendSms: boolean("sendSms").default(true).notNull(), // Send SMS recalls
  sendEmail: boolean("sendEmail").default(false).notNull(), // Send email recalls
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type RecallCampaign = typeof recallCampaigns.$inferSelect;
export type InsertRecallCampaign = typeof recallCampaigns.$inferInsert;

/**
 * Recall campaign patients - tracks patients in recall campaigns
 */
export const recallCampaignPatients = pgTable("recall_campaign_patients", {
  id: serial("id").primaryKey(),
  campaignId: integer("campaignId").notNull(),
  patientId: integer("patientId").notNull(),
  status: recallPatientStatusEnum("status").default("pending").notNull(),
  attemptsCount: integer("attemptsCount").default(0).notNull(),
  lastSentAt: timestamp("lastSentAt"),
  nextSendAt: timestamp("nextSendAt"),
  dueDate: timestamp("dueDate"), // When the patient is due
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  campaignIdIdx: index("idx_recall_campaign_patients_campaign_id").on(table.campaignId),
  patientIdIdx: index("idx_recall_campaign_patients_patient_id").on(table.patientId),
  statusIdx: index("idx_recall_campaign_patients_status").on(table.status),
}));

export type RecallCampaignPatient = typeof recallCampaignPatients.$inferSelect;
export type InsertRecallCampaignPatient = typeof recallCampaignPatients.$inferInsert;

/**
 * Sent messages - tracks all sent messages for history and audit
 */
export const sentMessages = pgTable("sent_messages", {
  id: serial("id").primaryKey(),
  patientId: integer("patientId").notNull(),
  appointmentId: integer("appointmentId"), // NULL for non-appointment messages
  campaignId: integer("campaignId"), // NULL for non-recall messages
  messageType: sentMessageTypeEnum("messageType").notNull(),
  phoneNumber: varchar("phoneNumber", { length: 20 }).notNull(),
  messageContent: text("messageContent").notNull(),
  templateId: integer("templateId"),
  status: smsStatusEnum("status").default("pending").notNull(),
  gotoMessageId: varchar("gotoMessageId", { length: 100 }), // GoTo API message ID
  errorMessage: text("errorMessage"),
  sentAt: timestamp("sentAt"),
  sentBy: integer("sentBy"), // NULL for automated messages
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  patientIdIdx: index("idx_sent_messages_patient_id").on(table.patientId),
  appointmentIdIdx: index("idx_sent_messages_appointment_id").on(table.appointmentId),
  campaignIdIdx: index("idx_sent_messages_campaign_id").on(table.campaignId),
  createdAtIdx: index("idx_sent_messages_created_at").on(table.createdAt),
}));

export type SentMessage = typeof sentMessages.$inferSelect;
export type InsertSentMessage = typeof sentMessages.$inferInsert;

/**
 * Appointment reminder log - tracks which reminders have been sent
 */
export const appointmentReminderLog = pgTable("appointment_reminder_log", {
  id: serial("id").primaryKey(),
  appointmentId: integer("appointmentId").notNull(),
  daysBefore: integer("daysBefore").notNull(), // Which reminder day (3, 2, 1, etc.)
  sentMessageId: integer("sentMessageId"),
  formsCompleted: boolean("formsCompleted").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  appointmentIdIdx: index("idx_appointment_reminder_log_appointment_id").on(table.appointmentId),
}));

export type AppointmentReminderLog = typeof appointmentReminderLog.$inferSelect;
export type InsertAppointmentReminderLog = typeof appointmentReminderLog.$inferInsert;

/**
 * GoTo OAuth tokens - stores OAuth tokens for automated API access
 */
export const gotoOAuthTokens = pgTable("goto_oauth_tokens", {
  id: serial("id").primaryKey(),
  accountKey: varchar("accountKey", { length: 100 }).notNull().unique(), // Unique identifier for the account
  accessToken: text("accessToken").notNull(),
  refreshToken: text("refreshToken").notNull(),
  tokenType: varchar("tokenType", { length: 50 }).default("Bearer").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  scope: text("scope"),
  lastRefreshedAt: timestamp("lastRefreshedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type GotoOAuthToken = typeof gotoOAuthTokens.$inferSelect;
export type InsertGotoOAuthToken = typeof gotoOAuthTokens.$inferInsert;

// Automated Messaging Relations
export const messageTemplatesRelations = relations(messageTemplates, ({ one }) => ({
  createdByUser: one(users, {
    fields: [messageTemplates.createdBy],
    references: [users.id],
  }),
}));

export const reminderSettingsRelations = relations(reminderSettings, ({ one }) => ({
  location: one(locations, {
    fields: [reminderSettings.locationId],
    references: [locations.id],
  }),
  templateFormsIncomplete: one(messageTemplates, {
    fields: [reminderSettings.templateIdFormsIncomplete],
    references: [messageTemplates.id],
  }),
  templateFormsComplete: one(messageTemplates, {
    fields: [reminderSettings.templateIdFormsComplete],
    references: [messageTemplates.id],
  }),
}));

export const recallCampaignsRelations = relations(recallCampaigns, ({ one, many }) => ({
  template: one(messageTemplates, {
    fields: [recallCampaigns.templateId],
    references: [messageTemplates.id],
  }),
  patients: many(recallCampaignPatients),
  createdByUser: one(users, {
    fields: [recallCampaigns.createdBy],
    references: [users.id],
  }),
}));

export const recallCampaignPatientsRelations = relations(recallCampaignPatients, ({ one }) => ({
  campaign: one(recallCampaigns, {
    fields: [recallCampaignPatients.campaignId],
    references: [recallCampaigns.id],
  }),
  patient: one(patients, {
    fields: [recallCampaignPatients.patientId],
    references: [patients.id],
  }),
}));

export const sentMessagesRelations = relations(sentMessages, ({ one }) => ({
  patient: one(patients, {
    fields: [sentMessages.patientId],
    references: [patients.id],
  }),
  appointment: one(appointments, {
    fields: [sentMessages.appointmentId],
    references: [appointments.id],
  }),
  campaign: one(recallCampaigns, {
    fields: [sentMessages.campaignId],
    references: [recallCampaigns.id],
  }),
  template: one(messageTemplates, {
    fields: [sentMessages.templateId],
    references: [messageTemplates.id],
  }),
  sentByUser: one(users, {
    fields: [sentMessages.sentBy],
    references: [users.id],
  }),
}));

export const appointmentReminderLogRelations = relations(appointmentReminderLog, ({ one }) => ({
  appointment: one(appointments, {
    fields: [appointmentReminderLog.appointmentId],
    references: [appointments.id],
  }),
  sentMessage: one(sentMessages, {
    fields: [appointmentReminderLog.sentMessageId],
    references: [sentMessages.id],
  }),
}));


export const clinicSettings = pgTable("clinic_settings", {
  id: serial("id").primaryKey(),
  clinicName: varchar("clinic_name", { length: 255 }).default("Modulo Pediatrics").notNull(),
  clinicPhoneNumber: varchar("clinic_phone_number", { length: 20 }).default("(626) 555-0100").notNull(),
  clinicEmail: varchar("clinic_email", { length: 320 }),
  // Clinic branding
  clinicLogoUrl: text("clinic_logo_url"), // URL to clinic logo image
  clinicPrimaryColor: varchar("clinic_primary_color", { length: 7 }).default("#2563eb"), // Hex color for email branding
  clinicAddress: text("clinic_address"), // Clinic address for email footer
  clinicWebsite: varchar("clinic_website", { length: 255 }), // Clinic website URL
  // SMS message templates
  formsMessageTemplateEn: text("forms_message_template_en"),
  formsMessageTemplateEs: text("forms_message_template_es"),
  // Email templates (plain text - legacy)
  formsEmailSubjectEn: varchar("forms_email_subject_en", { length: 255 }),
  formsEmailSubjectEs: varchar("forms_email_subject_es", { length: 255 }),
  formsEmailTemplateEn: text("forms_email_template_en"),
  formsEmailTemplateEs: text("forms_email_template_es"),
  // Rich HTML email templates
  emailHeaderHtml: text("email_header_html"), // Custom HTML header with logo
  emailFooterHtml: text("email_footer_html"), // Custom HTML footer with contact info
  emailStylesCss: text("email_styles_css"), // Custom CSS for email styling
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type ClinicSettings = typeof clinicSettings.$inferSelect;
export type InsertClinicSettings = typeof clinicSettings.$inferInsert;

export const clinicSettingsRelations = relations(clinicSettings, () => ({}));


/**
 * User-Patient Interactions - tracks when users interact with patients
 * Used to show "Recent Communications" on the dashboard
 */
export const userPatientInteractions = pgTable("user_patient_interactions", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull(),
  patientId: integer("patientId").notNull(),
  interactionType: interactionTypeEnum("interactionType").notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("idx_user_patient_interactions_user_id").on(table.userId),
  patientIdIdx: index("idx_user_patient_interactions_patient_id").on(table.patientId),
  userCreatedAtIdx: index("idx_user_patient_interactions_user_created").on(table.userId, table.createdAt),
}));

export type UserPatientInteraction = typeof userPatientInteractions.$inferSelect;
export type InsertUserPatientInteraction = typeof userPatientInteractions.$inferInsert;

export const userPatientInteractionsRelations = relations(userPatientInteractions, ({ one }) => ({
  user: one(users, {
    fields: [userPatientInteractions.userId],
    references: [users.id],
  }),
  patient: one(patients, {
    fields: [userPatientInteractions.patientId],
    references: [patients.id],
  }),
}));


/**
 * Kiosk sessions - tracks active kiosk mode sessions
 * Staff logs in, selects location, then patients check in
 */
export const kioskSessions = pgTable("kiosk_sessions", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull(), // Staff member who started the kiosk
  locationId: integer("locationId").notNull(), // Location the kiosk is set to
  sessionToken: varchar("sessionToken", { length: 64 }).notNull().unique(), // Token for kiosk session
  isActive: boolean("isActive").default(true).notNull(),
  lastActivityAt: timestamp("lastActivityAt").defaultNow().notNull(), // For timeout tracking
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  expiresAt: timestamp("expiresAt").notNull(), // Session expiration (e.g., end of day)
}, (table) => ({
  locationIdIdx: index("idx_kiosk_sessions_location_id").on(table.locationId),
  isActiveIdx: index("idx_kiosk_sessions_is_active").on(table.isActive),
}));

export type KioskSession = typeof kioskSessions.$inferSelect;
export type InsertKioskSession = typeof kioskSessions.$inferInsert;

export const kioskSessionsRelations = relations(kioskSessions, ({ one }) => ({
  user: one(users, {
    fields: [kioskSessions.userId],
    references: [users.id],
  }),
  location: one(locations, {
    fields: [kioskSessions.locationId],
    references: [locations.id],
  }),
}));

/**
 * Kiosk patient check-ins - tracks patient check-ins at kiosk
 */
export const kioskCheckIns = pgTable("kiosk_check_ins", {
  id: serial("id").primaryKey(),
  kioskSessionId: integer("kioskSessionId").notNull(), // Which kiosk session
  patientId: integer("patientId").notNull(),
  appointmentId: integer("appointmentId").notNull(),
  formSessionId: integer("formSessionId"), // Link to patient_form_sessions if forms started
  checkInMethod: checkInMethodEnum("checkInMethod").notNull(),
  phoneNumberUsed: varchar("phoneNumberUsed", { length: 20 }), // If sent to phone
  contactId: integer("contactId"), // Contact used if sent to phone
  status: kioskStatusEnum("status").default("checked_in").notNull(),
  checkedInAt: timestamp("checkedInAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
}, (table) => ({
  kioskSessionIdIdx: index("idx_kiosk_check_ins_kiosk_session_id").on(table.kioskSessionId),
  patientIdIdx: index("idx_kiosk_check_ins_patient_id").on(table.patientId),
  appointmentIdIdx: index("idx_kiosk_check_ins_appointment_id").on(table.appointmentId),
  checkedInAtIdx: index("idx_kiosk_check_ins_checked_in_at").on(table.checkedInAt),
}));

export type KioskCheckIn = typeof kioskCheckIns.$inferSelect;
export type InsertKioskCheckIn = typeof kioskCheckIns.$inferInsert;

export const kioskCheckInsRelations = relations(kioskCheckIns, ({ one }) => ({
  kioskSession: one(kioskSessions, {
    fields: [kioskCheckIns.kioskSessionId],
    references: [kioskSessions.id],
  }),
  patient: one(patients, {
    fields: [kioskCheckIns.patientId],
    references: [patients.id],
  }),
  appointment: one(appointments, {
    fields: [kioskCheckIns.appointmentId],
    references: [appointments.id],
  }),
  formSession: one(patientFormSessions, {
    fields: [kioskCheckIns.formSessionId],
    references: [patientFormSessions.id],
  }),
  contact: one(contactInformation, {
    fields: [kioskCheckIns.contactId],
    references: [contactInformation.id],
  }),
}));

// ============================================
// SMS QUEUE SYSTEM
// ============================================

/**
 * SMS Queue - queued SMS messages for rate-limited delivery
 * GoTo API has 10 req/sec limit; queue ensures compliant sending
 */
export const smsQueue = pgTable("sms_queue", {
  id: serial("id").primaryKey(),
  phoneNumber: varchar("phoneNumber", { length: 20 }).notNull(),
  message: text("message").notNull(),
  status: smsQueueStatusEnum("status").default("pending").notNull(),
  priority: integer("priority").default(5).notNull(), // 1=highest, 10=lowest
  retryCount: integer("retryCount").default(0).notNull(),
  maxRetries: integer("maxRetries").default(3).notNull(),
  lastError: text("lastError"),
  gotoMessageId: varchar("gotoMessageId", { length: 100 }),
  // Context for tracking
  patientId: integer("patientId"),
  formsSentId: integer("formsSentId"),
  appointmentId: integer("appointmentId"),
  messageType: varchar("messageType", { length: 50 }), // 'form_link', 'reminder', 'recall', 'manual'
  // Timestamps
  scheduledAt: timestamp("scheduledAt").defaultNow().notNull(), // When to send (for delayed sends)
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  processedAt: timestamp("processedAt"),
  sentAt: timestamp("sentAt"),
}, (table) => ({
  statusIdx: index("idx_sms_queue_status").on(table.status),
  scheduledAtIdx: index("idx_sms_queue_scheduled_at").on(table.scheduledAt),
  priorityStatusIdx: index("idx_sms_queue_priority_status").on(table.priority, table.status),
}));

export type SmsQueueItem = typeof smsQueue.$inferSelect;
export type InsertSmsQueueItem = typeof smsQueue.$inferInsert;

export const smsQueueRelations = relations(smsQueue, ({ one }) => ({
  patient: one(patients, {
    fields: [smsQueue.patientId],
    references: [patients.id],
  }),
  appointment: one(appointments, {
    fields: [smsQueue.appointmentId],
    references: [appointments.id],
  }),
}));
