CREATE TYPE "public"."action_type" AS ENUM('create', 'update', 'delete', 'send', 'complete', 'status_change', 'view', 'login', 'logout', 'login_failed');--> statement-breakpoint
CREATE TYPE "public"."age_group" AS ENUM('all', 'pediatric', 'adult');--> statement-breakpoint
CREATE TYPE "public"."appointment_status" AS ENUM('scheduled', 'completed', 'cancelled', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."check_in_method" AS ENUM('kiosk_forms', 'sent_to_phone');--> statement-breakpoint
CREATE TYPE "public"."completion_status" AS ENUM('not_started', 'partial', 'completed');--> statement-breakpoint
CREATE TYPE "public"."consent_type" AS ENUM('pediatric', 'adult', 'hipaa', 'financial', 'treatment');--> statement-breakpoint
CREATE TYPE "public"."contact_type" AS ENUM('email', 'phone', 'both');--> statement-breakpoint
CREATE TYPE "public"."delivery_status" AS ENUM('pending', 'sent', 'delivered', 'failed');--> statement-breakpoint
CREATE TYPE "public"."demographic_type" AS ENUM('none', 'patient_full_name', 'patient_first_name', 'patient_middle_name', 'patient_last_name', 'patient_middle_initial', 'patient_dob', 'patient_gender');--> statement-breakpoint
CREATE TYPE "public"."entity_type" AS ENUM('patient', 'appointment', 'form', 'form_session', 'auth', 'system');--> statement-breakpoint
CREATE TYPE "public"."field_type" AS ENUM('text', 'checkbox', 'radio', 'signature', 'date', 'initials', 'number', 'phone', 'ssn');--> statement-breakpoint
CREATE TYPE "public"."file_type" AS ENUM('pdf', 'docx');--> statement-breakpoint
CREATE TYPE "public"."form_link_sent_via" AS ENUM('sms', 'email', 'manual_copy');--> statement-breakpoint
CREATE TYPE "public"."form_status" AS ENUM('sent', 'viewed', 'completed', 'flagged');--> statement-breakpoint
CREATE TYPE "public"."form_type" AS ENUM('consent', 'intake', 'medical_history', 'hipaa', 'financial', 'screening');--> statement-breakpoint
CREATE TYPE "public"."gender" AS ENUM('male', 'female');--> statement-breakpoint
CREATE TYPE "public"."interaction_type" AS ENUM('message_sent', 'form_sent', 'patient_viewed', 'chat_opened', 'call_made', 'note_added');--> statement-breakpoint
CREATE TYPE "public"."kiosk_status" AS ENUM('checked_in', 'forms_in_progress', 'forms_completed', 'sent_to_phone');--> statement-breakpoint
CREATE TYPE "public"."language" AS ENUM('en', 'es');--> statement-breakpoint
CREATE TYPE "public"."message_direction" AS ENUM('inbound', 'outbound');--> statement-breakpoint
CREATE TYPE "public"."message_template_type" AS ENUM('appointment_reminder_forms_incomplete', 'appointment_reminder_forms_complete', 'recall', 'custom');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('form_flagged', 'consent_expiring', 'form_completed', 'reminder_sent', 'critical_alert');--> statement-breakpoint
CREATE TYPE "public"."packet_type" AS ENUM('full_well', 'consents_only', 'none');--> statement-breakpoint
CREATE TYPE "public"."recall_patient_status" AS ENUM('pending', 'sent', 'responded', 'scheduled', 'completed', 'opted_out');--> statement-breakpoint
CREATE TYPE "public"."recall_type" AS ENUM('physical_due', 'follow_up_due', 'vaccination_due', 'custom');--> statement-breakpoint
CREATE TYPE "public"."relationship" AS ENUM('self', 'mother', 'father', 'guardian', 'grandparent', 'sibling', 'other');--> statement-breakpoint
CREATE TYPE "public"."selection_mode" AS ENUM('single', 'multi');--> statement-breakpoint
CREATE TYPE "public"."sent_message_type" AS ENUM('appointment_reminder', 'recall', 'form_link', 'manual', 'system');--> statement-breakpoint
CREATE TYPE "public"."sent_via" AS ENUM('email', 'sms', 'both');--> statement-breakpoint
CREATE TYPE "public"."session_status" AS ENUM('pending', 'in_progress', 'completed', 'expired');--> statement-breakpoint
CREATE TYPE "public"."sms_message_type" AS ENUM('initial', 'reminder');--> statement-breakpoint
CREATE TYPE "public"."sms_opt_out_method" AS ENUM('patient_request', 'admin_action');--> statement-breakpoint
CREATE TYPE "public"."sms_status" AS ENUM('pending', 'sent', 'delivered', 'failed');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TYPE "public"."visit_type" AS ENUM('well_visit', 'sick_visit', 'follow_up', 'shot_visit', 'telehealth', 'other', 'no_forms');--> statement-breakpoint
CREATE TABLE "appointment_reminder_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"appointmentId" integer NOT NULL,
	"daysBefore" integer NOT NULL,
	"sentMessageId" integer,
	"formsCompleted" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"locationId" integer,
	"visitTypeId" integer,
	"appointmentDate" timestamp NOT NULL,
	"appointmentTime" varchar(10),
	"visitCode" varchar(50) NOT NULL,
	"visitType" "visit_type" NOT NULL,
	"status" "appointment_status" DEFAULT 'scheduled' NOT NULL,
	"formSessionId" integer,
	"notes" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"entityType" "entity_type" NOT NULL,
	"entityId" integer,
	"action" "action_type" NOT NULL,
	"changes" text,
	"userId" integer,
	"userName" varchar(255),
	"metadata" text,
	"ipAddress" varchar(45),
	"userAgent" text,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clinic_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"clinic_name" varchar(255) DEFAULT 'Modulo Pediatrics' NOT NULL,
	"clinic_phone_number" varchar(20) DEFAULT '(626) 555-0100' NOT NULL,
	"clinic_email" varchar(320),
	"clinic_logo_url" text,
	"clinic_primary_color" varchar(7) DEFAULT '#2563eb',
	"clinic_address" text,
	"clinic_website" varchar(255),
	"forms_message_template_en" text,
	"forms_message_template_es" text,
	"forms_email_subject_en" varchar(255),
	"forms_email_subject_es" varchar(255),
	"forms_email_template_en" text,
	"forms_email_template_es" text,
	"email_header_html" text,
	"email_footer_html" text,
	"email_styles_css" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "completed_form_pdfs" (
	"id" serial PRIMARY KEY NOT NULL,
	"sessionId" integer NOT NULL,
	"documentId" integer NOT NULL,
	"s3Key" varchar(500) NOT NULL,
	"s3Url" text NOT NULL,
	"generatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consent_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"consentType" "consent_type" NOT NULL,
	"signedAt" timestamp NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"signNowDocumentId" varchar(100),
	"isValid" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_information" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"contactType" "contact_type" NOT NULL,
	"email" varchar(320),
	"phone" varchar(20),
	"relationship" "relationship" DEFAULT 'self' NOT NULL,
	"isPrimary" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_completion_status" (
	"id" serial PRIMARY KEY NOT NULL,
	"sessionId" integer NOT NULL,
	"documentId" integer NOT NULL,
	"status" "completion_status" DEFAULT 'not_started' NOT NULL,
	"totalFields" integer DEFAULT 0 NOT NULL,
	"requiredFields" integer DEFAULT 0 NOT NULL,
	"filledFields" integer DEFAULT 0 NOT NULL,
	"filledRequiredFields" integer DEFAULT 0 NOT NULL,
	"lastSavedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_fields" (
	"id" serial PRIMARY KEY NOT NULL,
	"documentId" integer NOT NULL,
	"fieldType" "field_type" NOT NULL,
	"fieldName" varchar(100) NOT NULL,
	"label" varchar(200),
	"placeholder" varchar(200),
	"groupName" varchar(100),
	"pageNumber" integer DEFAULT 1 NOT NULL,
	"positionX" integer NOT NULL,
	"positionY" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"fontSize" integer DEFAULT 12,
	"isRequired" boolean DEFAULT false NOT NULL,
	"defaultValue" text,
	"validationPattern" varchar(255),
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"defaultToSigningDate" boolean DEFAULT false NOT NULL,
	"defaultChecked" boolean DEFAULT false NOT NULL,
	"demographicType" "demographic_type" DEFAULT 'none',
	"selectionMode" "selection_mode" DEFAULT 'single',
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_group_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"documentGroupId" integer NOT NULL,
	"documentId" integer NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(200) NOT NULL,
	"description" text,
	"language" "language" DEFAULT 'en' NOT NULL,
	"isConsent" boolean DEFAULT false NOT NULL,
	"ageGroup" "age_group" DEFAULT 'all' NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdBy" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(200) NOT NULL,
	"description" text,
	"fileType" "file_type" NOT NULL,
	"originalFileName" varchar(255) NOT NULL,
	"s3Key" varchar(500) NOT NULL,
	"s3Url" text NOT NULL,
	"pageCount" integer DEFAULT 1 NOT NULL,
	"language" "language" DEFAULT 'en' NOT NULL,
	"isTemplate" boolean DEFAULT false NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdBy" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "form_link_sends" (
	"id" serial PRIMARY KEY NOT NULL,
	"appointmentId" integer NOT NULL,
	"sessionId" integer NOT NULL,
	"sentBy" integer NOT NULL,
	"sentVia" "form_link_sent_via" NOT NULL,
	"recipientPhone" varchar(20),
	"recipientEmail" varchar(320),
	"contactId" integer,
	"deliveryStatus" "delivery_status" DEFAULT 'pending' NOT NULL,
	"deliveryStatusUpdatedAt" timestamp,
	"sentAt" timestamp DEFAULT now() NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "form_packets" (
	"id" serial PRIMARY KEY NOT NULL,
	"visitTypeId" integer NOT NULL,
	"documentGroupId" integer NOT NULL,
	"isDefault" boolean DEFAULT false NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "forms_sent" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"appointmentId" integer NOT NULL,
	"packetType" "packet_type" NOT NULL,
	"language" "language" DEFAULT 'en' NOT NULL,
	"status" "form_status" DEFAULT 'sent' NOT NULL,
	"sentVia" "sent_via" NOT NULL,
	"signNowDocumentGroupId" varchar(100),
	"signNowInviteId" varchar(100),
	"signNowInviteLink" text,
	"flagged" boolean DEFAULT false NOT NULL,
	"flagReason" text,
	"reminderCount" integer DEFAULT 0 NOT NULL,
	"lastReminderSentAt" timestamp,
	"sentAt" timestamp DEFAULT now() NOT NULL,
	"viewedAt" timestamp,
	"completedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "goto_oauth_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"accountKey" varchar(100) NOT NULL,
	"accessToken" text NOT NULL,
	"refreshToken" text NOT NULL,
	"tokenType" varchar(50) DEFAULT 'Bearer' NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"scope" text,
	"lastRefreshedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "goto_oauth_tokens_accountKey_unique" UNIQUE("accountKey")
);
--> statement-breakpoint
CREATE TABLE "invite_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"token" varchar(64) NOT NULL,
	"createdById" integer NOT NULL,
	"roleId" integer,
	"expiresAt" timestamp NOT NULL,
	"usedAt" timestamp,
	"usedById" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "invite_links_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "kiosk_check_ins" (
	"id" serial PRIMARY KEY NOT NULL,
	"kioskSessionId" integer NOT NULL,
	"patientId" integer NOT NULL,
	"appointmentId" integer NOT NULL,
	"formSessionId" integer,
	"checkInMethod" "check_in_method" NOT NULL,
	"phoneNumberUsed" varchar(20),
	"contactId" integer,
	"status" "kiosk_status" DEFAULT 'checked_in' NOT NULL,
	"checkedInAt" timestamp DEFAULT now() NOT NULL,
	"completedAt" timestamp
);
--> statement-breakpoint
CREATE TABLE "kiosk_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"locationId" integer NOT NULL,
	"sessionToken" varchar(64) NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"lastActivityAt" timestamp DEFAULT now() NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL,
	CONSTRAINT "kiosk_sessions_sessionToken_unique" UNIQUE("sessionToken")
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"address" varchar(255) NOT NULL,
	"city" varchar(100) NOT NULL,
	"state" varchar(2) DEFAULT 'CA' NOT NULL,
	"zipCode" varchar(10) NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"type" "message_template_type" NOT NULL,
	"content" text NOT NULL,
	"language" "language" DEFAULT 'en' NOT NULL,
	"isDefault" boolean DEFAULT false NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdBy" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"externalId" varchar(128) NOT NULL,
	"patientId" integer NOT NULL,
	"contactId" integer,
	"phoneNumber" varchar(20) NOT NULL,
	"direction" "message_direction" NOT NULL,
	"content" text NOT NULL,
	"status" varchar(32),
	"sentByUserId" integer,
	"sentByUserName" varchar(255),
	"timestamp" timestamp NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "messages_externalId_unique" UNIQUE("externalId")
);
--> statement-breakpoint
CREATE TABLE "modulo_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"manusOpenId" varchar(64) NOT NULL,
	"moduloUserId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"provider" varchar(50) NOT NULL,
	"accessToken" text NOT NULL,
	"refreshToken" text,
	"tokenType" varchar(50) DEFAULT 'Bearer' NOT NULL,
	"expiresAt" timestamp,
	"scope" text,
	"accountKey" varchar(100),
	"organizerId" varchar(100),
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"token" varchar(64) NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"usedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_tokens_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "patient_form_responses" (
	"id" serial PRIMARY KEY NOT NULL,
	"sessionId" integer NOT NULL,
	"documentId" integer NOT NULL,
	"fieldId" integer NOT NULL,
	"fieldValue" text,
	"signatureData" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient_form_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"appointmentId" integer,
	"documentGroupId" integer NOT NULL,
	"accessToken" varchar(64) NOT NULL,
	"status" "session_status" DEFAULT 'pending' NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"startedAt" timestamp,
	"completedAt" timestamp,
	"flagged" boolean DEFAULT false NOT NULL,
	"flagReason" text,
	"ipAddress" varchar(45),
	"userAgent" text,
	"adoptedSignature" text,
	"adoptedInitials" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "patient_form_sessions_accessToken_unique" UNIQUE("accessToken")
);
--> statement-breakpoint
CREATE TABLE "patients" (
	"id" serial PRIMARY KEY NOT NULL,
	"firstName" varchar(100) NOT NULL,
	"middleName" varchar(100),
	"lastName" varchar(100) NOT NULL,
	"dateOfBirth" date NOT NULL,
	"gender" "gender" NOT NULL,
	"preferredLanguage" "language" DEFAULT 'en' NOT NULL,
	"defaultLocationId" integer,
	"isActive" boolean DEFAULT true NOT NULL,
	"smsOptOut" boolean DEFAULT false NOT NULL,
	"smsOptOutAt" timestamp,
	"smsOptOutMethod" "sms_opt_out_method",
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "permissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" varchar(100) NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" text,
	"category" varchar(50) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "permissions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "recall_campaign_patients" (
	"id" serial PRIMARY KEY NOT NULL,
	"campaignId" integer NOT NULL,
	"patientId" integer NOT NULL,
	"status" "recall_patient_status" DEFAULT 'pending' NOT NULL,
	"attemptsCount" integer DEFAULT 0 NOT NULL,
	"lastSentAt" timestamp,
	"nextSendAt" timestamp,
	"dueDate" timestamp,
	"notes" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recall_campaigns" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" text,
	"recallType" "recall_type" NOT NULL,
	"templateId" integer,
	"templateIdEs" integer,
	"frequencyDays" integer,
	"maxAttempts" integer DEFAULT 3 NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdBy" integer,
	"targetVisitTypeId" integer,
	"monthsSinceLastVisit" integer,
	"checkScheduledAppointment" boolean DEFAULT false,
	"scheduledVisitTypeId" integer,
	"excludeIfScheduled" boolean DEFAULT true,
	"minAgeMonths" integer,
	"maxAgeMonths" integer,
	"locationIds" text,
	"sendSms" boolean DEFAULT true NOT NULL,
	"sendEmail" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reminder_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"locationId" integer,
	"reminderDays" varchar(50) NOT NULL,
	"reminderTime" varchar(10) DEFAULT '09:00' NOT NULL,
	"templateIdFormsIncomplete" integer,
	"templateIdFormsComplete" integer,
	"templateIdFormsIncompleteEs" integer,
	"templateIdFormsCompleteEs" integer,
	"sendSms" boolean DEFAULT true NOT NULL,
	"sendEmail" boolean DEFAULT false NOT NULL,
	"isEnabled" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"roleId" integer NOT NULL,
	"permissionId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(50) NOT NULL,
	"description" text,
	"isSystem" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "roles_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "sent_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"patientId" integer NOT NULL,
	"appointmentId" integer,
	"campaignId" integer,
	"messageType" "sent_message_type" NOT NULL,
	"phoneNumber" varchar(20) NOT NULL,
	"messageContent" text NOT NULL,
	"templateId" integer,
	"status" "sms_status" DEFAULT 'pending' NOT NULL,
	"gotoMessageId" varchar(100),
	"errorMessage" text,
	"sentAt" timestamp,
	"sentBy" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_document_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"sessionId" integer NOT NULL,
	"documentGroupId" integer NOT NULL,
	"addedBy" integer,
	"addedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signnow_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"templateId" varchar(100) NOT NULL,
	"templateName" varchar(200) NOT NULL,
	"formType" "form_type" NOT NULL,
	"language" "language" DEFAULT 'en' NOT NULL,
	"visitTypes" jsonb NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "signnow_templates_templateId_unique" UNIQUE("templateId")
);
--> statement-breakpoint
CREATE TABLE "sms_delivery" (
	"id" serial PRIMARY KEY NOT NULL,
	"formsSentId" integer NOT NULL,
	"phoneNumber" varchar(20) NOT NULL,
	"messageType" "sms_message_type" NOT NULL,
	"gotoMessageId" varchar(100),
	"status" "sms_status" DEFAULT 'pending' NOT NULL,
	"errorMessage" text,
	"sentAt" timestamp DEFAULT now() NOT NULL,
	"deliveredAt" timestamp
);
--> statement-breakpoint
CREATE TABLE "system_notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" "notification_type" NOT NULL,
	"title" varchar(200) NOT NULL,
	"message" text NOT NULL,
	"relatedPatientId" integer,
	"relatedFormId" integer,
	"isRead" boolean DEFAULT false NOT NULL,
	"notifiedOwner" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_patient_interactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"patientId" integer NOT NULL,
	"interactionType" "interaction_type" NOT NULL,
	"notes" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"openId" varchar(64) NOT NULL,
	"name" text,
	"email" varchar(320),
	"passwordHash" varchar(255),
	"loginMethod" varchar(64),
	"role" "user_role" DEFAULT 'user' NOT NULL,
	"roleId" integer,
	"isActive" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"lastSignedIn" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_openId_unique" UNIQUE("openId")
);
--> statement-breakpoint
CREATE TABLE "visit_types" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" varchar(50) NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" text,
	"category" "visit_type" DEFAULT 'well_visit' NOT NULL,
	"isActive" boolean DEFAULT true NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "visit_types_code_unique" UNIQUE("code")
);
