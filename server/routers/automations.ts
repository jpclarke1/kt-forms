import { z } from "zod";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import * as db from "../db";

// Message template router
export const messageTemplatesRouter = router({
  getAll: adminProcedure.query(async () => {
    return db.getAllMessageTemplates();
  }),

  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const template = await db.getMessageTemplateById(input.id);
      if (!template) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Template not found" });
      }
      return template;
    }),

  create: adminProcedure
    .input(z.object({
      name: z.string().min(1),
      type: z.enum(["appointment_reminder_forms_incomplete", "appointment_reminder_forms_complete", "recall", "custom"]),
      content: z.string().min(1),
      language: z.enum(["en", "es"]).default("en"),
      isDefault: z.boolean().default(false),
      isActive: z.boolean().default(true),
    }))
    .mutation(async ({ input, ctx }) => {
      return db.createMessageTemplate({
        ...input,
        createdBy: ctx.user.id,
      });
    }),

  update: adminProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      content: z.string().min(1).optional(),
      language: z.enum(["en", "es"]).optional(),
      isDefault: z.boolean().optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      return db.updateMessageTemplate(id, data);
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await db.deleteMessageTemplate(input.id);
      return { success: true };
    }),
});

// Reminder settings router
export const reminderSettingsRouter = router({
  getAll: adminProcedure.query(async () => {
    return db.getAllReminderSettings();
  }),

  get: adminProcedure
    .input(z.object({ locationId: z.number().optional() }))
    .query(async ({ input }) => {
      return db.getReminderSettings(input.locationId);
    }),

  save: adminProcedure
    .input(z.object({
      locationId: z.number().nullable().optional(),
      reminderDays: z.string().min(1), // "3,2,1"
      reminderTime: z.string().default("09:00"),
      templateIdFormsIncomplete: z.number().nullable().optional(),
      templateIdFormsComplete: z.number().nullable().optional(),
      templateIdFormsIncompleteEs: z.number().nullable().optional(),
      templateIdFormsCompleteEs: z.number().nullable().optional(),
      isEnabled: z.boolean().default(true),
      sendSms: z.boolean().default(true),
      sendEmail: z.boolean().default(false),
    }))
    .mutation(async ({ input }) => {
      return db.createOrUpdateReminderSettings(input);
    }),
});

// Recall campaigns router
export const recallCampaignsRouter = router({
  getAll: adminProcedure.query(async () => {
    return db.getAllRecallCampaigns();
  }),

  getActive: protectedProcedure.query(async () => {
    return db.getActiveRecallCampaigns();
  }),

  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const campaign = await db.getRecallCampaignById(input.id);
      if (!campaign) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found" });
      }
      return campaign;
    }),

  create: adminProcedure
    .input(z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      recallType: z.enum(["physical_due", "follow_up_due", "vaccination_due", "custom"]),
      templateId: z.number().nullable().optional(),
      templateIdEs: z.number().nullable().optional(),
      frequencyDays: z.number().nullable().optional(),
      maxAttempts: z.number().default(3),
      isActive: z.boolean().default(true),
      // Enhanced campaign settings
      targetVisitTypeId: z.number().nullable().optional(),
      monthsSinceLastVisit: z.number().nullable().optional(),
      checkScheduledAppointment: z.boolean().default(false),
      scheduledVisitTypeId: z.number().nullable().optional(),
      excludeIfScheduled: z.boolean().default(true),
      minAgeMonths: z.number().nullable().optional(),
      maxAgeMonths: z.number().nullable().optional(),
      locationIds: z.string().nullable().optional(), // JSON array of location IDs
      // Notification channel settings
      sendSms: z.boolean().default(true),
      sendEmail: z.boolean().default(false),
    }))
    .mutation(async ({ input, ctx }) => {
      return db.createRecallCampaign({
        ...input,
        createdBy: ctx.user.id,
      });
    }),

  update: adminProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      description: z.string().optional(),
      recallType: z.enum(["physical_due", "follow_up_due", "vaccination_due", "custom"]).optional(),
      templateId: z.number().nullable().optional(),
      templateIdEs: z.number().nullable().optional(),
      frequencyDays: z.number().nullable().optional(),
      maxAttempts: z.number().optional(),
      isActive: z.boolean().optional(),
      // Enhanced campaign settings
      targetVisitTypeId: z.number().nullable().optional(),
      monthsSinceLastVisit: z.number().nullable().optional(),
      checkScheduledAppointment: z.boolean().optional(),
      scheduledVisitTypeId: z.number().nullable().optional(),
      excludeIfScheduled: z.boolean().optional(),
      minAgeMonths: z.number().nullable().optional(),
      maxAgeMonths: z.number().nullable().optional(),
      locationIds: z.string().nullable().optional(),
      // Notification channel settings
      sendSms: z.boolean().optional(),
      sendEmail: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      return db.updateRecallCampaign(id, data);
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await db.deleteRecallCampaign(input.id);
      return { success: true };
    }),

  // Get all visit types for campaign configuration
  getVisitTypes: adminProcedure.query(async () => {
    return db.getAllVisitTypesForCampaign();
  }),

  // Get eligible patients for a campaign based on criteria
  getEligiblePatients: adminProcedure
    .input(z.object({ campaignId: z.number() }))
    .query(async ({ input }) => {
      return db.getEligiblePatientsForRecallCampaign(input.campaignId);
    }),

  // Get eligible patient count (preview)
  getEligiblePatientCount: adminProcedure
    .input(z.object({ campaignId: z.number() }))
    .query(async ({ input }) => {
      return db.getEligiblePatientCountForRecallCampaign(input.campaignId);
    }),

  // Add eligible patients to campaign in bulk
  addEligiblePatients: adminProcedure
    .input(z.object({ campaignId: z.number() }))
    .mutation(async ({ input }) => {
      const eligible = await db.getEligiblePatientsForRecallCampaign(input.campaignId);
      const patientIds = eligible.map(e => e.patient.id);
      const addedCount = await db.addPatientsToRecallCampaignBulk(input.campaignId, patientIds);
      return { addedCount, totalEligible: eligible.length };
    }),

  // Campaign patients management
  getPatients: adminProcedure
    .input(z.object({ campaignId: z.number() }))
    .query(async ({ input }) => {
      return db.getRecallCampaignPatients(input.campaignId);
    }),

  addPatient: adminProcedure
    .input(z.object({
      campaignId: z.number(),
      patientId: z.number(),
      dueDate: z.date().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      return db.addPatientToRecallCampaign({
        campaignId: input.campaignId,
        patientId: input.patientId,
        dueDate: input.dueDate,
        notes: input.notes,
        status: "pending",
        attemptsCount: 0,
      });
    }),

  removePatient: adminProcedure
    .input(z.object({
      campaignId: z.number(),
      patientId: z.number(),
    }))
    .mutation(async ({ input }) => {
      await db.removePatientFromRecallCampaign(input.campaignId, input.patientId);
      return { success: true };
    }),

  updatePatientStatus: adminProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(["pending", "sent", "responded", "scheduled", "completed", "opted_out"]),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      await db.updateRecallCampaignPatient(input.id, {
        status: input.status,
        notes: input.notes,
      });
      return { success: true };
    }),
});

// Sent messages router
export const sentMessagesRouter = router({
  getAll: adminProcedure
    .input(z.object({ limit: z.number().default(100) }))
    .query(async ({ input }) => {
      return db.getAllSentMessages(input.limit);
    }),

  getByPatient: protectedProcedure
    .input(z.object({
      patientId: z.number(),
      limit: z.number().default(50),
    }))
    .query(async ({ input }) => {
      return db.getPatientSentMessages(input.patientId, input.limit);
    }),
});

// Combined automations router
export const automationsRouter = router({
  templates: messageTemplatesRouter,
  reminders: reminderSettingsRouter,
  recalls: recallCampaignsRouter,
  messages: sentMessagesRouter,
  
  // Get placeholder fields for template editing
  getPlaceholderFields: adminProcedure.query(async () => {
    return [
      { key: "[patient_name]", description: "Patient's full name", example: "Emma Rodriguez" },
      { key: "[patient_first_name]", description: "Patient's first name", example: "Emma" },
      { key: "[appointment_date]", description: "Formatted appointment date", example: "January 15, 2026" },
      { key: "[appointment_time]", description: "Formatted appointment time", example: "10:30 AM" },
      { key: "[location]", description: "Location name", example: "Pasadena" },
      { key: "[location_address]", description: "Full location address", example: "123 Main St, Pasadena, CA" },
      { key: "[form_link]", description: "Form completion link", example: "https://..." },
      { key: "[days_until]", description: "Days until appointment", example: "3" },
      { key: "[visit_type]", description: "Type of visit", example: "Well Visit" },
      { key: "[clinic_name]", description: "Clinic name", example: "Modulo Pediatrics" },
      { key: "[clinic_phone]", description: "Clinic phone number", example: "(555) 123-4567" },
    ];
  }),

  // Preview a template with sample data
  previewTemplate: adminProcedure
    .input(z.object({
      content: z.string(),
      language: z.enum(["en", "es"]).default("en"),
    }))
    .query(async ({ input }) => {
      const clinicSettings = await db.getClinicSettings();
      
      const sampleData = {
        "[patient_name]": "Emma Rodriguez",
        "[patient_first_name]": "Emma",
        "[appointment_date]": input.language === "es" ? "15 de enero de 2026" : "January 15, 2026",
        "[appointment_time]": "10:30 AM",
        "[location]": "Pasadena",
        "[location_address]": "123 Main St, Pasadena, CA 91101",
        "[form_link]": "https://modulo.manus.space/forms/abc123",
        "[days_until]": "3",
        "[visit_type]": input.language === "es" ? "Visita de bienestar" : "Well Visit",
        "[clinic_name]": clinicSettings.clinicName,
        "[clinic_phone]": clinicSettings.clinicPhoneNumber,
      };

      let preview = input.content;
      for (const [key, value] of Object.entries(sampleData)) {
        preview = preview.replace(new RegExp(key.replace(/[[\]]/g, "\\$&"), "g"), value);
      }
      return { preview };
    }),

  // Initialize default templates
  initializeDefaults: adminProcedure.mutation(async ({ ctx }) => {
    const existingTemplates = await db.getAllMessageTemplates();
    if (existingTemplates.length > 0) {
      return { message: "Templates already exist", created: 0 };
    }

    const defaultTemplates = [
      {
        name: "Appointment Reminder - Forms Incomplete (English)",
        type: "appointment_reminder_forms_incomplete" as const,
        language: "en" as const,
        isDefault: true,
        content: `Hi [patient_first_name]! This is a reminder about your appointment at [location] on [appointment_date] at [appointment_time].

Please complete your forms before your visit: [form_link]

Questions? Call us at [clinic_phone].`,
      },
      {
        name: "Appointment Reminder - Forms Complete (English)",
        type: "appointment_reminder_forms_complete" as const,
        language: "en" as const,
        isDefault: true,
        content: `Hi [patient_first_name]! This is a reminder about your appointment at [location] on [appointment_date] at [appointment_time].

Thank you for completing your forms! We look forward to seeing you.

Questions? Call us at [clinic_phone].`,
      },
      {
        name: "Appointment Reminder - Forms Incomplete (Spanish)",
        type: "appointment_reminder_forms_incomplete" as const,
        language: "es" as const,
        isDefault: true,
        content: `¡Hola [patient_first_name]! Este es un recordatorio de su cita en [location] el [appointment_date] a las [appointment_time].

Por favor complete sus formularios antes de su visita: [form_link]

¿Preguntas? Llámenos al [clinic_phone].`,
      },
      {
        name: "Appointment Reminder - Forms Complete (Spanish)",
        type: "appointment_reminder_forms_complete" as const,
        language: "es" as const,
        isDefault: true,
        content: `¡Hola [patient_first_name]! Este es un recordatorio de su cita en [location] el [appointment_date] a las [appointment_time].

¡Gracias por completar sus formularios! Esperamos verle pronto.

¿Preguntas? Llámenos al [clinic_phone].`,
      },
      {
        name: "Recall - Physical Due (English)",
        type: "recall" as const,
        language: "en" as const,
        isDefault: true,
        content: `Hi [patient_first_name]! It's time for your annual physical at [clinic_name]. Please call us at [clinic_phone] to schedule your appointment.`,
      },
      {
        name: "Recall - Physical Due (Spanish)",
        type: "recall" as const,
        language: "es" as const,
        isDefault: true,
        content: `¡Hola [patient_first_name]! Es hora de su examen físico anual en [clinic_name]. Por favor llámenos al [clinic_phone] para programar su cita.`,
      },
    ];

    let created = 0;
    for (const template of defaultTemplates) {
      await db.createMessageTemplate({
        ...template,
        isActive: true,
        createdBy: ctx.user.id,
      });
      created++;
    }

    return { message: "Default templates created", created };
  }),
});
