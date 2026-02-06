import { COOKIE_NAME } from "../shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, adminProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { v4 as uuidv4 } from 'uuid';
import { getConsentType } from "../shared/visitCodes";
import { sql } from "drizzle-orm";
import * as db from "./db";
import { Location } from "../drizzle/schema";

/**
 * Format full address from location object
 * Combines address, city, state, zipCode into a single formatted string
 */
function formatLocationAddress(location: Location | null | undefined): string {
  if (!location) return '';

  const parts: string[] = [];
  if (location.address) parts.push(location.address);

  // Build city, state ZIP portion
  const cityStateZip: string[] = [];
  if (location.city) cityStateZip.push(location.city);
  if (location.state) {
    if (location.zipCode) {
      cityStateZip.push(`${location.state} ${location.zipCode}`);
    } else {
      cityStateZip.push(location.state);
    }
  } else if (location.zipCode) {
    cityStateZip.push(location.zipCode);
  }

  if (cityStateZip.length > 0) {
    parts.push(cityStateZip.join(', '));
  }

  return parts.join(', ');
}
import { formsService } from "./services/formsService";
import { consentService } from "./services/consentService";
import { sendPasswordResetEmail, sendFormLinkEmail } from "./services/emailService";
// SignNow integration removed - using internal document system
import { initializeScheduledJobs, stopScheduledJobs, getJobStatus, manualTriggers, restartScheduledJobs } from "./jobs/scheduledJobs";
import {
  loginWithPassword,
  registerWithInvite,
  generatePasswordResetToken,
  resetPasswordWithToken,
  validateInviteToken,
  verifyToken,
  getUserById,
  setUserPassword,
  createModuloSession,
  getModuloSession
} from "./services/standaloneAuth";
import { getGoToAuthUrl, isGoToConnected, disconnectGoTo, sendSmsWithOAuth, getConversationsWithOAuth, getMessagesWithOAuth, getAllMessagesWithOAuth, GoToMessage } from "./integrations/gotoOAuth";
import { archiveOldAuditLogs, archiveAllOldLogs, getArchiveStats, listArchives, getArchiveDownloadUrl } from "./services/auditArchivalService";
import { getQueueStatus as getSmsQueueStatus, retryFailedMessages as retrySmsMessages, cancelQueuedMessage, getFailedMessages as getFailedSmsMessages, processQueue as processSmsQueueNow, queueSms } from "./services/smsQueueService";
// Lazy load dropbox client to reduce cold start time
// import { dropboxClient } from "./integrations/dropboxClient";

// Lazy load helper for dropbox client
let dropboxClientInstance: any = null;
async function getDropboxClient() {
  if (!dropboxClientInstance) {
    const module = await import('./integrations/dropboxClient');
    dropboxClientInstance = module.dropboxClient;
  }
  return dropboxClientInstance;
}
import {
  visitTypesRouter,
  documentsRouter,
  documentFieldsRouter,
  scoringConfigsRouter,
  documentGroupsRouter,
  formPacketsRouter,
  patientFormSessionsRouter,
  appointmentsRouter,
  completedFormsRouter
} from "./routers/documentManagement";
import { automationsRouter } from "./routers/automations";
import { 
  ALL_VISIT_CODES, 
  WELL_VISIT_CODES, 
  SICK_VISIT_CODES, 
  NO_FORMS_CODES,
  determinePacketType,
  formatPhoneE164
} from "../shared/visitCodes";

// NOTE: Scheduled jobs are initialized in server/_core/index.ts for local development only
// Vercel serverless functions are ephemeral and don't support persistent scheduled jobs

export const appRouter = router({
  system: systemRouter,

  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      // HIPAA Compliance: Log logout event before clearing session
      if (ctx.user) {
        const ipAddress = ctx.req.headers['x-forwarded-for']?.toString().split(',')[0] || 
                          ctx.req.socket?.remoteAddress || 
                          'unknown';
        const userAgent = ctx.req.headers['user-agent'] || 'unknown';
        await db.logLogoutEvent(
          ctx.user.id,
          ctx.user.name || ctx.user.email || 'Unknown',
          ipAddress,
          userAgent
        );
      }
      
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      ctx.res.clearCookie('standalone_auth_token', { ...cookieOptions, maxAge: -1 });

      return { success: true } as const;
    }),
    
    // Standalone auth endpoints
    login: publicProcedure
      .input(z.object({
        email: z.string().email(),
        password: z.string().min(1),
      }))
      .mutation(async ({ input, ctx }) => {
        // Get IP address and user agent for audit logging
        const ipAddress = ctx.req.headers['x-forwarded-for']?.toString().split(',')[0] || 
                          ctx.req.socket?.remoteAddress || 
                          'unknown';
        const userAgent = ctx.req.headers['user-agent'] || 'unknown';
        
        const result = await loginWithPassword(input.email, input.password);
        if (result.success && result.user) {
          // HIPAA Compliance: Log successful login
          await db.logLoginEvent(
            result.user.id,
            result.user.name || result.user.email || 'Unknown',
            ipAddress,
            userAgent
          );
          
          // If user is logged into Manus, create a Modulo session linked to their Manus account
          const manusUser = ctx.user;
          if (manusUser && manusUser.openId) {
            await createModuloSession(manusUser.openId, result.user.id);
          }
          // Also set the standalone cookie as fallback
          if (result.token) {
            const cookieOptions = getSessionCookieOptions(ctx.req);
            ctx.res.cookie('standalone_auth_token', result.token, {
              ...cookieOptions,
              maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
            });
          }
        } else {
          // HIPAA Compliance: Log failed login attempt
          await db.logFailedLoginEvent(
            input.email,
            result.error || 'Invalid credentials',
            ipAddress,
            userAgent
          );
        }
        return result;
      }),
    
    register: publicProcedure
      .input(z.object({
        inviteToken: z.string(),
        name: z.string().min(1),
        email: z.string().email(),
        password: z.string().min(8, 'Password must be at least 8 characters'),
      }))
      .mutation(async ({ input, ctx }) => {
        const result = await registerWithInvite(
          input.inviteToken,
          input.name,
          input.email,
          input.password
        );
        if (result.success && result.token) {
          // Set auth cookie
          const cookieOptions = getSessionCookieOptions(ctx.req);
          ctx.res.cookie('standalone_auth_token', result.token, {
            ...cookieOptions,
            maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
          });
        }
        return result;
      }),
    
    validateInvite: publicProcedure
      .input(z.object({ token: z.string() }))
      .query(async ({ input }) => {
        return validateInviteToken(input.token);
      }),
    
    forgotPassword: publicProcedure
      .input(z.object({ email: z.string().email() }))
      .mutation(async ({ input }) => {
        const result = await generatePasswordResetToken(input.email);

        // Send the password reset email if a token was generated
        if (result.success && result.token) {
          const user = await db.getUserByEmail(input.email);
          await sendPasswordResetEmail(input.email, result.token, user?.name);
        }

        return {
          success: true,
          message: 'If an account exists with this email, a password reset link has been sent.',
        };
      }),
    
    resetPassword: publicProcedure
      .input(z.object({
        token: z.string(),
        password: z.string().min(8, 'Password must be at least 8 characters'),
      }))
      .mutation(async ({ input }) => {
        return resetPasswordWithToken(input.token, input.password);
      }),
    
    // Get current user - check Modulo session (linked to Manus) first, then standalone token
    meStandalone: publicProcedure.query(async ({ ctx }) => {
      // First check if there's a Modulo session linked to the Manus user
      const manusUser = ctx.user;
      if (manusUser && manusUser.openId) {
        const moduloUser = await getModuloSession(manusUser.openId);
        if (moduloUser && moduloUser.isActive) {
          return {
            id: moduloUser.id,
            openId: moduloUser.openId,
            name: moduloUser.name,
            email: moduloUser.email,
            role: moduloUser.role,
          };
        }
      }
      
      // Fallback to standalone token cookie
      const token = ctx.req.cookies?.standalone_auth_token;
      if (!token) return null;
      
      const payload = verifyToken(token);
      if (!payload) return null;
      
      const user = await getUserById(payload.userId);
      if (!user || !user.isActive) return null;
      
      return {
        id: user.id,
        openId: user.openId,
        name: user.name,
        email: user.email,
        role: user.role,
      };
    }),
  }),

  // ============ PATIENT MANAGEMENT ============
  patients: router({
    create: protectedProcedure
      .input(z.object({
        patientId: z.string().min(1, "MRN is required").max(50).regex(/^\d+$/, "MRN must contain only numbers"), // Required MRN
        firstName: z.string().min(1),
        lastName: z.string().min(1),
        dateOfBirth: z.string(),
        gender: z.enum(['male', 'female']),
        preferredLanguage: z.enum(['en', 'es']).default('en'),
        email: z.string().email().optional(),
        phone: z.string().optional(),
        defaultLocationId: z.number().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        // Parse date string to Date object
        // The date input is in YYYY-MM-DD format, parse it without timezone conversion
        const dobDate = input.dateOfBirth; // Already a string in YYYY-MM-DD format
        
        // Check for existing patient
        const existing = await db.getPatientByNameAndDob(
          input.firstName,
          input.lastName,
          dobDate
        );
        
        if (existing) {
          throw new Error('Patient with this name and date of birth already exists');
        }

        // Create patient with default location if provided
        const patient = await db.createPatient({
          patientId: input.patientId,
          firstName: input.firstName,
          lastName: input.lastName,
          dateOfBirth: dobDate,
          gender: input.gender,
          preferredLanguage: input.preferredLanguage,
          defaultLocationId: input.defaultLocationId || null,
        });

        // Create contact info if provided
        if (input.email || input.phone) {
          await db.createContactInfo({
            patientId: patient.id,
            contactType: input.email && input.phone ? 'both' : input.email ? 'email' : 'phone',
            email: input.email || null,
            phone: input.phone ? formatPhoneE164(input.phone) : null,
            isPrimary: true,
          });
        }

        // Log patient creation
        await db.logPatientAction(
          patient.id,
          'create',
          {
            patientId: input.patientId ? { new: input.patientId } : undefined,
            firstName: { new: input.firstName },
            lastName: { new: input.lastName },
            dateOfBirth: { new: dobDate },
            gender: { new: input.gender },
            preferredLanguage: { new: input.preferredLanguage },
          },
          ctx.user?.id || null,
          ctx.user?.name || null,
          `${input.firstName} ${input.lastName}`
        );

        return patient;
      }),

    // Check for potential duplicate patients before creation
    checkDuplicates: protectedProcedure
      .input(z.object({
        firstName: z.string().min(1),
        lastName: z.string().min(1),
        dateOfBirth: z.string().optional(),
        mrn: z.string().optional(),
      }))
      .query(async ({ input }) => {
        const duplicates = await db.findPotentialDuplicates(
          input.firstName,
          input.lastName,
          input.dateOfBirth,
          input.mrn
        );
        return duplicates;
      }),

    // Find all duplicate patients in the database (admin function)
    findAllDuplicates: protectedProcedure
      .query(async () => {
        const nameDobDuplicates = await db.findAllDuplicatePatients();
        const mrnDuplicates = await db.findDuplicateMRNs();
        return {
          byNameAndDob: nameDobDuplicates,
          byMrn: mrnDuplicates,
          totalNameDobDuplicates: nameDobDuplicates.reduce((sum, d) => sum + d.count, 0),
          totalMrnDuplicates: mrnDuplicates.reduce((sum, d) => sum + d.count, 0),
        };
      }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const patient = await db.getPatientById(input.id);
        if (!patient) {
          throw new Error('Patient not found');
        }
        
        // HIPAA Compliance: Log PHI access
        if (ctx.user) {
          await db.logPatientView(
            input.id,
            ctx.user.id,
            ctx.user.name || ctx.user.email || 'Unknown',
            `${patient.firstName} ${patient.lastName}`
          );
        }
        
        const contacts = await db.getContactsByPatientId(input.id);
        const appointments = await db.getAppointmentsByPatientId(input.id);
        const consents = await db.getConsentsByPatientId(input.id);
        
        // Get default location if set
        let defaultLocation = null;
        if (patient.defaultLocationId) {
          defaultLocation = await db.getLocationById(patient.defaultLocationId);
        }
        
        // Get SMS opt-out status
        const smsOptOutStatus = await db.getPatientSmsOptOutStatus(input.id);
        
        return {
          ...patient,
          contacts,
          appointments,
          consents,
          defaultLocation,
          smsOptOut: smsOptOutStatus?.optedOut ?? false,
          smsOptOutAt: smsOptOutStatus?.optOutAt ?? null,
          smsOptOutMethod: smsOptOutStatus?.optOutMethod ?? null,
        };
      }),

    search: protectedProcedure
      .input(z.object({ query: z.string() }))
      .query(async ({ input }) => {
        if (input.query.length < 2) {
          return [];
        }
        return db.searchPatients(input.query);
      }),

    list: protectedProcedure.query(async () => {
      const start = Date.now();
      const result = await db.getAllPatients();
      console.log(`[DB] patients.list took ${Date.now() - start}ms, returned ${result.length} patients`);
      return result;
    }),

    listPaginated: protectedProcedure
      .input(z.object({
        page: z.number().min(1).default(1),
        pageSize: z.number().min(1).max(100).default(25),
        sortField: z.enum(['patientId', 'name', 'dateOfBirth', 'age', 'language', 'updatedAt']).default('updatedAt'),
        sortDirection: z.enum(['asc', 'desc']).default('desc'),
        languageFilter: z.string().optional(),
        locationFilter: z.string().optional(),
        isActive: z.boolean().default(true),
      }))
      .query(async ({ input }) => {
        const start = Date.now();
        const result = await db.getPaginatedPatients(input);
        console.log(`[DB] patients.listPaginated took ${Date.now() - start}ms, page ${input.page}, returned ${result.patients.length}/${result.totalCount} patients`);
        return result;
      }),

    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        patientId: z.string().max(50).regex(/^\d+$/, "MRN must contain only numbers").nullable().optional(), // Optional external/MRN ID
        firstName: z.string().min(1).optional(),
        lastName: z.string().min(1).optional(),
        dateOfBirth: z.string().optional(),
        gender: z.enum(['male', 'female']).optional(),
        preferredLanguage: z.enum(['en', 'es']).optional(),
        defaultLocationId: z.number().nullable().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { id, ...updates } = input;

        // Get current patient data for change tracking
        const currentPatient = await db.getPatientById(id);

        const filteredUpdates: Record<string, any> = {};
        const changes: Record<string, { old?: any; new?: any }> = {};

        if (updates.patientId !== undefined) {
          filteredUpdates.patientId = updates.patientId;
          if (currentPatient?.patientId !== updates.patientId) {
            changes.patientId = { old: currentPatient?.patientId, new: updates.patientId };
          }
        }
        if (updates.firstName !== undefined) {
          filteredUpdates.firstName = updates.firstName;
          if (currentPatient?.firstName !== updates.firstName) {
            changes.firstName = { old: currentPatient?.firstName, new: updates.firstName };
          }
        }
        if (updates.lastName !== undefined) {
          filteredUpdates.lastName = updates.lastName;
          if (currentPatient?.lastName !== updates.lastName) {
            changes.lastName = { old: currentPatient?.lastName, new: updates.lastName };
          }
        }
        if (updates.dateOfBirth !== undefined) {
          filteredUpdates.dateOfBirth = updates.dateOfBirth;
          if (currentPatient?.dateOfBirth !== updates.dateOfBirth) {
            changes.dateOfBirth = { old: currentPatient?.dateOfBirth, new: updates.dateOfBirth };
          }
        }
        if (updates.gender !== undefined) {
          filteredUpdates.gender = updates.gender;
          if (currentPatient?.gender !== updates.gender) {
            changes.gender = { old: currentPatient?.gender, new: updates.gender };
          }
        }
        if (updates.preferredLanguage !== undefined) {
          filteredUpdates.preferredLanguage = updates.preferredLanguage;
          if (currentPatient?.preferredLanguage !== updates.preferredLanguage) {
            changes.preferredLanguage = { old: currentPatient?.preferredLanguage, new: updates.preferredLanguage };
          }
        }
        if (updates.defaultLocationId !== undefined) {
          filteredUpdates.defaultLocationId = updates.defaultLocationId;
          if (currentPatient?.defaultLocationId !== updates.defaultLocationId) {
            changes.defaultLocationId = { old: currentPatient?.defaultLocationId, new: updates.defaultLocationId };
          }
        }
        
        await db.updatePatient(id, filteredUpdates);
        const updated = await db.getPatientById(id);

        // If DOB changed, check if consent type changed (adult ↔ pediatric)
        // and invalidate consents of the wrong type
        if (changes.dateOfBirth && currentPatient?.dateOfBirth && updates.dateOfBirth) {
          // Pass dateOfBirth directly - getConsentType handles both Date and string types
          const oldConsentType = getConsentType(currentPatient.dateOfBirth);
          const newConsentType = getConsentType(updates.dateOfBirth);

          if (oldConsentType !== newConsentType) {
            // Invalidate consents of the OLD type (now incorrect for this patient)
            const invalidatedCount = await db.invalidateConsentsByType(id, oldConsentType);
            if (invalidatedCount > 0) {
              // Add note to changes for audit log
              changes.consentTypeChanged = {
                old: oldConsentType,
                new: newConsentType,
                invalidatedConsents: invalidatedCount
              };
            }
          }
        }

        // Log patient update if there were changes
        if (Object.keys(changes).length > 0) {
          await db.logPatientAction(
            id,
            'update',
            changes,
            ctx.user?.id || null,
            ctx.user?.name || null,
            `${updated?.firstName} ${updated?.lastName}`
          );
        }

        return updated;
      }),

    addContact: protectedProcedure
      .input(z.object({
        patientId: z.number(),
        contactType: z.enum(['email', 'phone', 'both']),
        email: z.string().email().optional(),
        phone: z.string().optional(),
        relationship: z.enum(['self', 'mother', 'father', 'guardian', 'grandparent', 'sibling', 'other']).default('self'),
        isPrimary: z.boolean().default(false),
      }))
      .mutation(async ({ input }) => {
        return db.createContactInfo({
          patientId: input.patientId,
          contactType: input.contactType,
          email: input.email || null,
          phone: input.phone ? formatPhoneE164(input.phone) : null,
          relationship: input.relationship,
          isPrimary: input.isPrimary,
        });
      }),

    updateContact: protectedProcedure
      .input(z.object({
        contactId: z.number(),
        contactType: z.enum(['email', 'phone', 'both']).optional(),
        email: z.string().email().optional(),
        phone: z.string().optional(),
        relationship: z.enum(['self', 'mother', 'father', 'guardian', 'grandparent', 'sibling', 'other']).optional(),
        isPrimary: z.boolean().optional(),
      }))
      .mutation(async ({ input }) => {
        const { contactId, ...updates } = input;
        // Format phone if provided
        if (updates.phone) {
          updates.phone = formatPhoneE164(updates.phone);
        }
        return db.updateContactInfo(contactId, updates);
      }),

    deleteContact: protectedProcedure
      .input(z.object({
        contactId: z.number(),
      }))
      .mutation(async ({ input }) => {
        await db.deleteContactInfo(input.contactId);
        return { success: true };
      }),

    inactivate: protectedProcedure
      .input(z.object({
        id: z.number(),
      }))
      .mutation(async ({ input, ctx }) => {
        const patient = await db.getPatientById(input.id);
        await db.setPatientActiveStatus(input.id, false);
        
        // Log patient inactivation
        await db.logPatientAction(
          input.id,
          'update',
          { isActive: { old: true, new: false } },
          ctx.user?.id || null,
          ctx.user?.name || null,
          patient ? `${patient.firstName} ${patient.lastName}` : undefined
        );
        
        return { success: true };
      }),

    reactivate: protectedProcedure
      .input(z.object({
        id: z.number(),
      }))
      .mutation(async ({ input, ctx }) => {
        const patient = await db.getPatientById(input.id);
        await db.setPatientActiveStatus(input.id, true);
        
        // Log patient reactivation
        await db.logPatientAction(
          input.id,
          'update',
          { isActive: { old: false, new: true } },
          ctx.user?.id || null,
          ctx.user?.name || null,
          patient ? `${patient.firstName} ${patient.lastName}` : undefined
        );
        
        return { success: true };
      }),

    listInactive: protectedProcedure.query(async () => {
      const start = Date.now();
      const result = await db.getInactivePatients();
      console.log(`[DB] patients.listInactive took ${Date.now() - start}ms, returned ${result.length} patients`);
      return result;
    }),
    
    // SMS Opt-out management
    setSmsOptOut: protectedProcedure
      .input(z.object({
        patientId: z.number(),
        optOut: z.boolean(),
      }))
      .mutation(async ({ input }) => {
        await db.setPatientSmsOptOut(input.patientId, input.optOut, 'admin_action');
        return { success: true };
      }),
    
    getSmsOptOutStatus: protectedProcedure
      .input(z.object({ patientId: z.number() }))
      .query(async ({ input }) => {
        return db.getPatientSmsOptOutStatus(input.patientId);
      }),
    
    // Bulk import patients from CSV data (admin only)
    bulkImport: protectedProcedure
      .input(z.object({
        rows: z.array(z.object({
          patient_id: z.string().regex(/^\d+$/, "MRN must contain only numbers"),
          first_name: z.string(),
          last_name: z.string(),
          date_of_birth: z.string(),
          gender: z.string(),
          preferred_language: z.string().optional(),
          default_facility: z.string().optional(), // Location name to map to defaultLocationId
          // Primary contact
          contact_relationship: z.string().optional(),
          contact_phone: z.string().optional(),
          contact_email: z.string().optional(),
          // Secondary contact
          secondary_relationship: z.string().optional(),
          secondary_phone: z.string().optional(),
          secondary_email: z.string().optional(),
        })),
      }))
      .mutation(async ({ ctx, input }) => {
        // Admin only - bulk operations are restricted (check via roles table)
        const isAdmin = await db.userIsAdmin(ctx.user!.id);
        if (!isAdmin) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Bulk import is restricted to administrators only' });
        }
        // Check permission
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'patients.create');
        if (!hasPermission) {
          throw new Error('Permission denied: patients.create required');
        }
        return db.bulkImportPatients(input.rows);
      }),

    // Bulk export patients with pagination for large datasets (admin only)
    bulkExport: protectedProcedure
      .input(z.object({
        offset: z.number().default(0),
        limit: z.number().default(10000),
        includeInactive: z.boolean().default(false),
      }))
      .query(async ({ ctx, input }) => {
        // Admin only - bulk operations are restricted (check via roles table)
        const isAdmin = await db.userIsAdmin(ctx.user!.id);
        if (!isAdmin) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Bulk export is restricted to administrators only' });
        }
        // Check permission
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'patients.view');
        if (!hasPermission) {
          throw new Error('Permission denied: patients.view required');
        }
        return db.bulkExportPatients(input.offset, input.limit, input.includeInactive);
      }),
    
    // Get total patient count for progress tracking
    count: protectedProcedure
      .input(z.object({
        includeInactive: z.boolean().default(false),
      }))
      .query(async ({ input }) => {
        return db.getPatientCount(input.includeInactive);
      }),
  }),

  // ============ APPOINTMENTS ============
  appointments: router({
    create: protectedProcedure
      .input(z.object({
        patientId: z.number(),
        appointmentDate: z.string(), // Keep as string to preserve time info
        visitCode: z.string(),
        locationId: z.number(), // Required - appointments must have a location
        notes: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        // Parse the appointment date and extract time
        const appointmentDateObj = new Date(input.appointmentDate);
        // Extract time in HH:MM format (24-hour)
        const hours = appointmentDateObj.getHours().toString().padStart(2, '0');
        const minutes = appointmentDateObj.getMinutes().toString().padStart(2, '0');
        const appointmentTime = `${hours}:${minutes}`;

        // Determine visit type from visit code
        const packetInfo = determinePacketType(input.visitCode, null);

        // Look up the visit type to get the ID and name
        const visitTypeRecord = await db.getVisitTypeByCode(input.visitCode);

        const appointment = await db.createAppointment({
          patientId: input.patientId,
          locationId: input.locationId,
          visitTypeId: visitTypeRecord?.id || null,
          appointmentDate: appointmentDateObj,
          appointmentTime, // Store the time separately
          visitCode: visitTypeRecord?.name || input.visitCode,
          visitType: packetInfo.visitType,
          status: 'scheduled',
          notes: input.notes || null,
        });
        
        // Get patient name for metadata
        const patient = await db.getPatientById(input.patientId);
        
        // Log appointment creation
        await db.logAppointmentAction(
          appointment.id,
          'create',
          {
            patientId: { new: input.patientId },
            appointmentDate: { new: appointmentDateObj.toISOString() },
            appointmentTime: { new: appointmentTime },
            visitCode: { new: input.visitCode },
            locationId: { new: input.locationId },
          },
          ctx.user?.id || null,
          ctx.user?.name || null,
          {
            patientId: input.patientId,
            patientName: patient ? `${patient.firstName} ${patient.lastName}` : undefined,
            appointmentDate: appointmentDateObj.toISOString(),
          }
        );
        
        return appointment;
      }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return db.getAppointmentById(input.id);
      }),

    upcoming: protectedProcedure
      .input(z.object({ days: z.number().default(7) }))
      .query(async ({ input }) => {
        return db.getUpcomingAppointments(input.days);
      }),

    byPatient: protectedProcedure
      .input(z.object({ patientId: z.number() }))
      .query(async ({ input }) => {
        return db.getAppointmentsByPatientId(input.patientId);
      }),

    listByLocation: protectedProcedure
      .input(z.object({ 
        locationId: z.number(),
        date: z.string().optional(), // YYYY-MM-DD format
      }))
      .query(async ({ input }) => {
        return db.getAppointmentsByLocation(input.locationId, input.date);
      }),
  }),

  // ============ FORMS MANAGEMENT ============
  forms: router({
    send: protectedProcedure
      .input(z.object({
        patientId: z.number(),
        appointmentId: z.number(),
        language: z.enum(['en', 'es']).default('en'),
        sendVia: z.enum(['email', 'sms', 'both']),
        contactId: z.number().optional(), // Optional: specify which contact to send to
      }))
      .mutation(async ({ input, ctx }) => {
        const patient = await db.getPatientById(input.patientId);
        if (!patient) {
          throw new Error('Patient not found');
        }

        const appointment = await db.getAppointmentById(input.appointmentId);
        if (!appointment) {
          throw new Error('Appointment not found');
        }

        const contacts = await db.getContactsByPatientId(input.patientId);
        
        // If contactId is specified, use that contact; otherwise use primary or first contact
        let selectedContact;
        if (input.contactId) {
          selectedContact = contacts.find(c => c.id === input.contactId);
          if (!selectedContact) {
            throw new Error('Specified contact not found');
          }
        } else {
          selectedContact = contacts.find(c => c.isPrimary) || contacts[0];
        }
        
        if (!selectedContact) {
          throw new Error('No contact information found for patient');
        }

        const result = await formsService.sendForms({
          patient,
          appointment,
          contactInfo: selectedContact,
          language: input.language,
          sendVia: input.sendVia,
        });
        
        // Log form sending - log against the appointment
        await db.logAppointmentAction(
          input.appointmentId,
          'send',
          {
            sendVia: { new: input.sendVia },
            language: { new: input.language },
          },
          ctx.user?.id || null,
          ctx.user?.name || null,
          {
            patientId: input.patientId,
            patientName: `${patient.firstName} ${patient.lastName}`,
            appointmentId: input.appointmentId,
          }
        );
        
        return result;
      }),

    preview: protectedProcedure
      .input(z.object({
        visitCode: z.string(),
        patientId: z.number(),
        language: z.enum(['en', 'es']).default('en'),
      }))
      .query(async ({ input }) => {
        // Get visit type and associated documents
        const visitType = await db.getVisitTypeByCode(input.visitCode);
        if (!visitType) {
          return { documents: [], packetType: 'none' as const, visitCategory: 'unknown' as const, consentStatus: null, consentDocuments: [] };
        }
        
        // Get patient to check DOB for age-appropriate consents
        const patient = await db.getPatientById(input.patientId);
        const patientDob = patient?.dateOfBirth || null;
        
        // Check patient's consent status - applies to ALL visit types
        const consents = await db.getConsentsByPatientId(input.patientId);
        const now = new Date();
        const validConsent = consents.find((c: any) => c.isValid && c.expiresAt && new Date(c.expiresAt) > now);
        
        const consentStatus = validConsent ? {
          isValid: true,
          expiresAt: validConsent.expiresAt,
          daysUntilExpiry: Math.ceil((new Date(validConsent.expiresAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
          message: `Annual consents are current (expire in ${Math.ceil((new Date(validConsent.expiresAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))} days).`
        } : {
          isValid: false,
          expiresAt: null,
          daysUntilExpiry: -1,
          message: 'Annual consents are due and will be included with forms.'
        };
        
        // Get consent documents if consent is expired (for ANY visit type including shots)
        // Use patient DOB to get age-appropriate consent group (pediatric vs adult)
        let consentDocuments: Array<{ id: number; name: string; category: string }> = [];
        let consentGroupMissing = false;
        if (!validConsent) {
          const consentDocGroup = await db.getConsentDocumentGroup(patientDob ? new Date(patientDob) : null);
          if (consentDocGroup) {
            const consentGroupItems = await db.getGroupItems(consentDocGroup.id);
            consentDocuments = consentGroupItems.map((item: any) => ({
              id: item.document.id,
              name: item.document.name,
              category: item.document.category,
            }));
          } else {
            // No consent group configured for this age group
            consentGroupMissing = true;
          }
        }
        
        // For shot visits - RECOMMEND consent forms if due (no other forms)
        // There is no such thing as "no forms" if consents are due
        if (visitType.category === 'no_forms' || visitType.category === 'shot_visit') {
          if (validConsent) {
            // Consents are current - truly no forms needed
            return {
              documents: [],
              packetType: 'none' as const,
              visitCategory: visitType.category as any,
              consentStatus: {
                ...consentStatus,
                message: `Annual consents are current (expire in ${consentStatus.daysUntilExpiry} days). No forms needed for this visit.`
              },
              consentDocuments: []
            };
          } else {
            // Consents are due - recommend consent forms even for shot visits
            return {
              documents: consentDocuments,
              packetType: consentDocuments.length > 0 ? 'consents_only' as const : 'none' as const,
              visitCategory: visitType.category as any,
              consentStatus: {
                ...consentStatus,
                message: consentGroupMissing 
                  ? 'Annual consents are due but no consent group is configured for this patient\'s age group.'
                  : 'Annual consents are due. Consent forms are recommended for this visit.'
              },
              consentDocuments
            };
          }
        }
        
        // For sick visits - ONLY consent forms if due, no other forms
        if (visitType.category === 'sick_visit') {
          if (validConsent) {
            return {
              documents: [],
              packetType: 'none' as const,
              visitCategory: 'sick_visit' as const,
              consentStatus: {
                ...consentStatus,
                message: `Annual consents are current (expire in ${consentStatus.daysUntilExpiry} days). No forms needed for this sick visit.`
              },
              consentDocuments: []
            };
          } else {
            return {
              documents: consentDocuments,
              packetType: 'consents_only' as const,
              visitCategory: 'sick_visit' as const,
              consentStatus: {
                ...consentStatus,
                message: 'Annual consents are due. Consent forms will be sent for this sick visit.'
              },
              consentDocuments
            };
          }
        }
        
        // For well visits and other types, get the standard form packet
        // Pass patient DOB to filter by age group (pediatric vs adult)
        const formPackets = await db.getFormPacketsByVisitType(visitType.id, patientDob ? new Date(patientDob) : null);

        // Smart packet selection: prefer packet matching the requested language,
        // then fall back to default packet, then fall back to English, then first packet
        let packet = formPackets.find(p => p.documentGroup?.language === input.language);
        if (!packet) {
          packet = formPackets.find(p => p.isDefault);
        }
        if (!packet) {
          packet = formPackets.find(p => p.documentGroup?.language === 'en') || formPackets[0];
        }

        if (!packet) {
          // No form packet configured - but still check if consents are due
          if (!validConsent && consentDocuments.length > 0) {
            return {
              documents: consentDocuments,
              packetType: 'consents_only' as const,
              visitCategory: visitType.category as any,
              consentStatus: {
                ...consentStatus,
                message: 'No form packet configured for this visit type, but annual consents are due.'
              },
              consentDocuments
            };
          }
          return { documents: [], packetType: 'none' as const, visitCategory: visitType.category as any, consentStatus, consentDocuments: [] };
        }
        
        // Get documents in the packet's document group
        const groupItems = await db.getGroupItems(packet.documentGroupId);
        const standardDocuments = groupItems.map((item: any) => ({
          id: item.document.id,
          name: item.document.name,
          category: item.document.category,
        }));
        
        // Combine standard documents with consent documents if consent is expired
        // Consent documents are auto-added to ANY visit type when expired
        const allDocuments = !validConsent && consentDocuments.length > 0
          ? [...standardDocuments, ...consentDocuments.filter(cd => !standardDocuments.some(sd => sd.id === cd.id))]
          : standardDocuments;
        
        return {
          documents: allDocuments,
          packetType: !validConsent && consentDocuments.length > 0 ? 'standard_with_consents' as const : 'standard' as const,
          visitCategory: visitType.category as any,
          consentStatus: !validConsent ? {
            ...consentStatus,
            message: 'Annual consents are due and will be included with the standard forms.'
          } : consentStatus,
          consentDocuments: !validConsent ? consentDocuments : []
        };
      }),

    pending: protectedProcedure
      .input(z.object({
        page: z.number().default(1),
        pageSize: z.number().default(25),
        locationId: z.number().optional(),
      }).optional())
      .query(async ({ input }) => {
        return db.getPendingForms(input);
      }),

    flagged: protectedProcedure
      .input(z.object({
        page: z.number().default(1),
        pageSize: z.number().default(25),
        locationId: z.number().optional(),
      }).optional())
      .query(async ({ input }) => {
        return db.getFlaggedForms(input);
      }),

    recentlyCompleted: protectedProcedure
      .input(z.object({
        page: z.number().default(1),
        pageSize: z.number().default(25),
        locationId: z.number().optional(),
      }).optional())
      .query(async ({ input }) => {
        return db.getRecentlyCompletedForms(input);
      }),

    toggleFlag: protectedProcedure
      .input(z.object({
        id: z.number(),
        flagged: z.boolean(),
        reason: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        await db.toggleFormFlag(input.id, input.flagged, input.reason);
        return { success: true };
      }),

    checkStatus: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return formsService.checkFormStatus(input.id);
      }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const form = await db.getFormsSentById(input.id);
        if (!form) {
          throw new Error('Form not found');
        }
        
        const patient = await db.getPatientById(form.patientId);
        const appointment = await db.getAppointmentById(form.appointmentId);
        const smsDeliveries = await db.getSmsDeliveriesByFormId(form.id);
        
        // HIPAA Compliance: Log PHI access
        if (ctx.user) {
          await db.logFormSessionView(
            form.id,
            ctx.user.id,
            ctx.user.name || ctx.user.email || 'Unknown',
            {
              patientId: form.patientId,
              patientName: patient ? `${patient.firstName} ${patient.lastName}` : undefined,
              appointmentId: form.appointmentId,
            }
          );
        }
        
        return {
          ...form,
          patient,
          appointment,
          smsDeliveries,
        };
      }),

    getSessionDocuments: protectedProcedure
      .input(z.object({ sessionId: z.number() }))
      .query(async ({ input }) => {
        const documents = await db.getSessionDocumentsWithStatus(input.sessionId);
        const completed = documents.filter(d => d.status === 'completed').length;
        const total = documents.length;
        return {
          documents,
          completed,
          total,
        };
      }),

    // Batch fetch document progress for multiple sessions (eliminates N+1 queries)
    getSessionDocumentsBatch: protectedProcedure
      .input(z.object({ sessionIds: z.array(z.number()) }))
      .query(async ({ input }) => {
        return db.getSessionDocumentsBatch(input.sessionIds);
      }),
  }),

  // ============ CONSENTS ============
  consents: router({
    expiring: protectedProcedure
      .input(z.object({ days: z.number().default(30) }))
      .query(async ({ input }) => {
        return consentService.getExpiringConsents(input.days);
      }),

    byPatient: protectedProcedure
      .input(z.object({ patientId: z.number() }))
      .query(async ({ input }) => {
        return consentService.getConsentHistory(input.patientId);
      }),

    checkValidity: protectedProcedure
      .input(z.object({
        patientId: z.number(),
        consentType: z.enum(['pediatric', 'adult', 'hipaa', 'financial', 'treatment']).optional(),
      }))
      .query(async ({ input }) => {
        return consentService.checkConsentValidity(input.patientId, input.consentType);
      }),

    summary: protectedProcedure
      .input(z.object({ patientId: z.number() }))
      .query(async ({ input }) => {
        return consentService.getConsentSummary(input.patientId);
      }),

    // Check if patient has any consent documents (completed or in progress) for the current year
    // This is used to determine if new consents should be sent with appointments
    hasValidForYear: protectedProcedure
      .input(z.object({ patientId: z.number() }))
      .query(async ({ input }) => {
        const hasValid = await db.checkPatientHasValidConsent(input.patientId);
        return { hasValidConsent: hasValid };
      }),

    record: protectedProcedure
      .input(z.object({
        patientId: z.number(),
        consentType: z.enum(['pediatric', 'adult', 'hipaa', 'financial', 'treatment']),
        signNowDocumentId: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        return consentService.recordConsent(
          input.patientId,
          input.consentType,
          input.signNowDocumentId
        );
      }),
  }),

  // ============ WEBHOOKS ============
  webhooks: router({
    signNow: publicProcedure
      .input(z.object({
        event: z.string(),
        document_group_id: z.string().optional(),
        document_id: z.string().optional(),
        status: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        console.log('[Webhook] SignNow event received:', input.event);
        
        if (input.document_group_id) {
          const form = await db.getFormBySignNowDocGroupId(input.document_group_id);
          
          if (form) {
            if (input.event === 'document.complete' || input.status === 'completed') {
              await db.updateFormStatus(form.id, 'completed');
              
              // Record consent
              const patient = await db.getPatientById(form.patientId);
              if (patient) {
                // Use getConsentType to properly calculate age from DOB
                // This handles timezone issues with date strings from the database
                const consentType = patient.dateOfBirth
                  ? getConsentType(patient.dateOfBirth)
                  : 'pediatric'; // Default to pediatric for safety

                await consentService.recordConsent(
                  patient.id,
                  consentType,
                  input.document_group_id
                );
              }
            } else if (input.event === 'document.view' || input.status === 'viewed') {
              if (form.status === 'sent') {
                await db.updateFormStatus(form.id, 'viewed');
              }
            }
          }
        }

        return { received: true };
      }),
  }),

  // ============ LOCATIONS ============
  locations: router({
    list: protectedProcedure.query(async () => {
      return db.getAllLocations();
    }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return db.getLocationById(input.id);
      }),

    create: protectedProcedure
      .input(z.object({
        name: z.string().min(1),
        address: z.string().optional(), // Optional for telehealth
        city: z.string().optional(), // Optional for telehealth
        state: z.string().optional(),
        zipCode: z.string().optional(), // Optional for telehealth
      }))
      .mutation(async ({ input }) => {
        // Convert empty strings to undefined (omit from insert, defaults to NULL)
        const emptyToUndefined = (val?: string) => {
          const trimmed = val?.trim();
          return trimmed && trimmed.length > 0 ? trimmed : undefined;
        };
        return db.createLocation({
          name: input.name,
          address: emptyToUndefined(input.address),
          city: emptyToUndefined(input.city),
          state: emptyToUndefined(input.state),
          zipCode: emptyToUndefined(input.zipCode),
        });
      }),

    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().optional(),
        address: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        zipCode: z.string().optional(),
        isActive: z.boolean().optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...rest } = input;
        // Convert empty strings to null for optional fields
        const emptyToNull = (val?: string) => {
          const trimmed = val?.trim();
          return trimmed && trimmed.length > 0 ? trimmed : null;
        };
        await db.updateLocation(id, {
          name: rest.name,
          address: emptyToNull(rest.address),
          city: emptyToNull(rest.city),
          state: emptyToNull(rest.state),
          zipCode: emptyToNull(rest.zipCode),
          isActive: rest.isActive,
        });
        return { success: true };
      }),
  }),

  // ============ VISIT CODES ============
  visitCodes: router({
    // Get all visit codes from database (active only) - returns full objects with category
    all: publicProcedure.query(async () => {
      const visitTypes = await db.getActiveVisitTypes();
      return visitTypes.map(vt => ({
        code: vt.code,
        name: vt.name,
        category: vt.category || 'well_visit',
        description: vt.description,
      }));
    }),
    // Get well visit codes (from database where category = well_visit)
    wellVisit: publicProcedure.query(async () => {
      const visitTypes = await db.getActiveVisitTypes();
      return visitTypes.filter(vt => vt.category === 'well_visit').map(vt => vt.code);
    }),
    // Get sick visit codes (from database where category = sick_visit)
    sickVisit: publicProcedure.query(async () => {
      const visitTypes = await db.getActiveVisitTypes();
      return visitTypes.filter(vt => vt.category === 'sick_visit').map(vt => vt.code);
    }),
    // Get no forms codes (from database where category = no_forms)
    noForms: publicProcedure.query(async () => {
      const visitTypes = await db.getActiveVisitTypes();
      return visitTypes.filter(vt => vt.category === 'no_forms').map(vt => vt.code);
    }),
  }),

  // ============ TEMPLATES (Internal Document System) ============
  // Note: SignNow integration removed - using internal document system
  templates: router({
    // List all document templates
    list: protectedProcedure.query(async () => {
      const documents = await db.getAllDocuments();
      return documents.filter(d => d.isTemplate);
    }),

    // Connection status - always returns connected since we use internal system
    connectionStatus: protectedProcedure.query(async () => {
      return { connected: true, message: 'Using internal document system' };
    }),

    // Find duplicate templates by name
    findDuplicates: protectedProcedure.query(async () => {
      return db.findDuplicateTemplates();
    }),

    // Remove duplicate templates (keeps the oldest one)
    removeDuplicates: protectedProcedure.mutation(async () => {
      const result = await db.removeDuplicateTemplates();
      return result;
    }),
  }),

  // ============ GOTO OAUTH ============
  goto: router({
    getAuthUrl: protectedProcedure
      .input(z.object({ redirectUri: z.string() }))
      .query(({ input }) => {
        try {
          const authUrl = getGoToAuthUrl(input.redirectUri);
          return { url: authUrl };
        } catch (error: any) {
          return { url: null, error: error.message };
        }
      }),

    connectionStatus: protectedProcedure.query(async () => {
      const clientId = process.env.GoTo_OAuth_Client_ID;
      const clientSecret = process.env.GoTo_OAuth_Secret;
      const senderPhone = process.env.GOTO_PHONE_NUMBER;

      // Log debug info
      console.log('[GoTo] connectionStatus check - Client ID exists:', !!clientId, 'length:', clientId?.length || 0);
      console.log('[GoTo] connectionStatus check - Client Secret exists:', !!clientSecret, 'length:', clientSecret?.length || 0);
      console.log('[GoTo] connectionStatus check - Phone configured:', !!senderPhone);

      const hasClientCredentials = !!(clientId && clientId.trim() && clientSecret && clientSecret.trim());

      try {
        const status = await isGoToConnected();
        return {
          ...status,
          senderPhone: senderPhone || null,
          hasClientCredentials,
          debug: {
            clientIdConfigured: !!clientId && clientId.trim().length > 0,
            clientSecretConfigured: !!clientSecret && clientSecret.trim().length > 0,
            phoneConfigured: !!senderPhone,
          },
        };
      } catch (error: any) {
        console.error('[GoTo] connectionStatus error:', error.message);
        return {
          connected: false,
          senderPhone: senderPhone || null,
          hasClientCredentials,
          error: error.message,
          debug: {
            clientIdConfigured: !!clientId && clientId.trim().length > 0,
            clientSecretConfigured: !!clientSecret && clientSecret.trim().length > 0,
            phoneConfigured: !!senderPhone,
          },
        };
      }
    }),

    disconnect: protectedProcedure.mutation(async () => {
      await disconnectGoTo();
      return { success: true };
    }),
  }),

  // ============ TEST SMS ============
  testSms: router({
    send: protectedProcedure
      .input(z.object({
        phoneNumber: z.string().min(10),
        message: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        // First try OAuth-based sending
        const oauthStatus = await isGoToConnected();
        
        if (oauthStatus.connected) {
          const message = input.message || 'This is a test message from your Pediatric Forms Management System.';
          const result = await sendSmsWithOAuth(input.phoneNumber, message);
          return result;
        }
        
        // Fall back to Personal Access Token
        const { gotoClient } = await import('./integrations/gotoClient');
        
        if (!gotoClient.isConfigured()) {
          return { success: false, error: 'GoTo not connected. Please connect via the Settings page.' };
        }

        const senderPhone = process.env.GOTO_PHONE_NUMBER;
        if (!senderPhone) {
          return { 
            success: false, 
            error: 'No sender phone number configured. Add GOTO_PHONE_NUMBER in Settings > Secrets.' 
          };
        }

        const message = input.message || 'This is a test message from your Pediatric Forms Management System.';
        
        try {
          const result = await gotoClient.sendSMS(input.phoneNumber, message);
          if (result.status === 'failed') {
            return { 
              success: false, 
              error: 'SMS failed to send. Please reconnect GoTo via Settings.',
              status: result.status,
            };
          }
          return { 
            success: true, 
            messageId: result.messageId,
            status: result.status,
          };
        } catch (error: any) {
          return { success: false, error: error.message };
        }
      }),

    connectionStatus: protectedProcedure.query(async () => {
      // Check OAuth first
      const oauthStatus = await isGoToConnected();
      const senderPhone = process.env.GOTO_PHONE_NUMBER;
      
      if (oauthStatus.connected) {
        return { 
          connected: true, 
          method: 'oauth',
          message: `Connected via OAuth. Sender: ${senderPhone || 'Not configured'}`,
          expiresAt: oauthStatus.expiresAt,
        };
      }
      
      // Check Personal Access Token
      const { gotoClient } = await import('./integrations/gotoClient');
      const isConfigured = gotoClient.isConfigured();
      
      if (!isConfigured) {
        return { connected: false, method: 'none', message: 'GoTo not connected. Click "Connect to GoTo" to authenticate.' };
      }

      if (!senderPhone) {
        return { connected: false, method: 'token', message: 'Missing GOTO_PHONE_NUMBER. Add your GoTo phone number in Settings > Secrets.' };
      }
      
      return { connected: true, method: 'token', message: `Using Personal Access Token. Sender: ${senderPhone}` };
    }),
  }),

  // ============ MESSAGING (GoTo SMS) ============
  messaging: router({
    // Get all conversations for the practice phone number
    getConversations: protectedProcedure
      .input(z.object({
        contactPhoneNumber: z.string().optional(),
        pageSize: z.number().optional(),
        unreadOnly: z.boolean().optional(),
      }).optional())
      .query(async ({ input }) => {
        const oauthStatus = await isGoToConnected();
        if (!oauthStatus.connected) {
          return { items: [], connected: false, error: 'GoTo not connected' };
        }

        const result = await getConversationsWithOAuth({
          contactPhoneNumber: input?.contactPhoneNumber,
          pageSize: input?.pageSize || 50,
          unreadOnly: input?.unreadOnly,
        });

        return { ...result, connected: true };
      }),

    // Get messages for a specific contact
    getMessages: protectedProcedure
      .input(z.object({
        contactPhoneNumber: z.string(),
        pageSize: z.number().optional(),
        pageMarker: z.string().optional(),
        oldestTimestamp: z.string().optional(),
      }))
      .query(async ({ input }) => {
        const oauthStatus = await isGoToConnected();
        if (!oauthStatus.connected) {
          return { items: [], connected: false, error: 'GoTo not connected' };
        }

        const result = await getMessagesWithOAuth(input.contactPhoneNumber, {
          pageSize: input.pageSize || 100,
          pageMarker: input.pageMarker,
          oldestTimestamp: input.oldestTimestamp,
        });

        return { ...result, connected: true };
      }),

    // Get all messages for a contact (with pagination handling)
    getAllMessages: protectedProcedure
      .input(z.object({
        contactPhoneNumber: z.string(),
        maxMessages: z.number().optional(),
        oldestTimestamp: z.string().optional(),
      }))
      .query(async ({ input }) => {
        const oauthStatus = await isGoToConnected();
        if (!oauthStatus.connected) {
          return { messages: [], connected: false, error: 'GoTo not connected' };
        }

        const messages = await getAllMessagesWithOAuth(input.contactPhoneNumber, {
          maxMessages: input.maxMessages || 200,
          oldestTimestamp: input.oldestTimestamp,
        });

        return { messages, connected: true };
      }),

    // Send a message to a contact
    sendMessage: protectedProcedure
      .input(z.object({
        contactPhoneNumber: z.string(),
        message: z.string().min(1).max(1000),
        patientId: z.number().optional(),
        contactId: z.number().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const oauthStatus = await isGoToConnected();
        if (!oauthStatus.connected) {
          return { success: false, error: 'GoTo not connected. Please connect via Settings.' };
        }

        // Check if patient has opted out of SMS
        if (input.patientId) {
          const isOptedOut = await db.isPatientOptedOut(input.patientId);
          if (isOptedOut) {
            return { success: false, error: 'Cannot send message - patient has opted out of SMS. Check patient preferences to re-enable messaging.' };
          }
        }

        // Queue the SMS for rate-limited delivery
        const result = await queueSms({
          phoneNumber: input.contactPhoneNumber,
          message: input.message,
          priority: 2, // High priority for manual user messages
          patientId: input.patientId,
          messageType: 'manual',
        });

        // Save message to local database with sender info
        if (result.success && input.patientId) {
          const messageId = `queued:${result.queueItemId}`;
          await db.saveMessage({
            externalId: messageId,
            patientId: input.patientId,
            contactId: input.contactId || null,
            phoneNumber: input.contactPhoneNumber,
            direction: 'outbound',
            content: input.message,
            status: 'pending', // Will be updated when actually sent
            sentByUserId: ctx.user?.id || null,
            sentByUserName: ctx.user?.name || ctx.user?.email || null,
            timestamp: new Date(),
          });

          // Record user-patient interaction for Recent Communications
          if (ctx.user?.id) {
            await db.recordUserPatientInteraction(
              ctx.user.id,
              input.patientId,
              'message_sent'
            );
          }

          console.log(`[Messaging] SMS queued by ${ctx.user?.name || ctx.user?.id} to ${input.contactPhoneNumber}, saved to local DB`);
        } else if (result.success) {
          console.log(`[Messaging] SMS queued by user ${ctx.user?.name || ctx.user?.id} to ${input.contactPhoneNumber}`);
        }

        return { success: result.success, messageId: result.queueItemId?.toString(), error: result.error };
      }),

    // Get messages for a patient (by patient ID, looks up all contacts)
    // Uses local database for faster loading and sender attribution
    getPatientMessages: protectedProcedure
      .input(z.object({
        patientId: z.number(),
        maxMessages: z.number().optional(),
        forceRefresh: z.boolean().optional(), // Force sync from GoTo
      }))
      .query(async ({ input }) => {
        // Get patient contacts
        const contacts = await db.getContactsByPatientId(input.patientId);
        const phoneContacts = contacts.filter(c => c.phone);

        if (phoneContacts.length === 0) {
          return { contacts: [], connected: true, error: 'No phone contacts for this patient' };
        }

        const oauthStatus = await isGoToConnected();
        
        // Fetch messages for each contact - try local first, then sync from GoTo
        const contactsWithMessages = await Promise.all(
          phoneContacts.map(async (contact) => {
            // Get local messages first (fast)
            let localMessages = await db.getMessagesByContactPhone(contact.phone!, input.maxMessages || 100);
            
            // If GoTo is connected and we need to sync (no local messages or force refresh)
            if (oauthStatus.connected && (localMessages.length === 0 || input.forceRefresh)) {
              try {
                // Fetch from GoTo API
                const gotoMessages = await getAllMessagesWithOAuth(contact.phone!, {
                  maxMessages: input.maxMessages || 100,
                });
                
                // Get all users for matching authorExternalUserKey to real names
                const allUsers = await db.getAllUsers();
                
                // Sync GoTo messages to local database
                for (const msg of gotoMessages) {
                  // Check if message already exists
                  const existing = await db.getMessageByExternalId(msg.id);
                  if (!existing) {
                    const direction = msg.direction === 'OUT' ? 'outbound' : 'inbound';
                    
                    // Debug: Log the authorExternalUserKey to understand the format
                    if (direction === 'outbound' && msg.authorExternalUserKey) {
                      console.log(`[Messaging] GoTo message authorExternalUserKey: ${msg.authorExternalUserKey}`);
                      console.log(`[Messaging] Available users:`, allUsers.map((u: any) => ({ id: u.id, openId: u.openId, name: u.name })));
                    }
                    
                    // Try to match authorExternalUserKey to a real user for outbound messages
                    let sentByUserId: number | null = null;
                    let sentByUserName: string | null = null;

                    if (direction === 'outbound' && msg.authorExternalUserKey) {
                      const authorKey = msg.authorExternalUserKey;
                      // Try to match by openId, id, or email (GoTo may use email as external key)
                      const matchedUser = allUsers.find(
                        (u: any) => u.openId === authorKey ||
                                   u.id.toString() === authorKey ||
                                   (u.email && u.email.toLowerCase() === authorKey.toLowerCase())
                      );
                      if (matchedUser) {
                        sentByUserId = matchedUser.id;
                        sentByUserName = matchedUser.name || matchedUser.email || null;
                      }
                    }
                    
                    // Extract delivery status from GoTo message
                    let messageStatus: string | null = null;
                    if (msg.deliveryStatuses && msg.deliveryStatuses.length > 0) {
                      // Get the most recent/relevant status
                      const statuses = msg.deliveryStatuses;
                      // Priority: read > delivered > sent > failed
                      if (statuses.some(s => s.status.toLowerCase() === 'read')) {
                        messageStatus = 'read';
                      } else if (statuses.some(s => s.status.toLowerCase() === 'delivered')) {
                        messageStatus = 'delivered';
                      } else if (statuses.some(s => s.status.toLowerCase() === 'sent')) {
                        messageStatus = 'sent';
                      } else if (statuses.some(s => s.status.toLowerCase().includes('fail'))) {
                        messageStatus = 'failed';
                      } else {
                        // Use the first status as fallback
                        messageStatus = statuses[0].status.toLowerCase();
                      }
                    } else if (direction === 'outbound') {
                      // Default to 'sent' for outbound messages without status
                      messageStatus = 'sent';
                    }
                    
                    await db.saveMessage({
                      externalId: msg.id,
                      patientId: input.patientId,
                      contactId: contact.id,
                      phoneNumber: contact.phone!,
                      direction: direction,
                      content: msg.body || '',
                      status: messageStatus,
                      sentByUserId,
                      sentByUserName,
                      timestamp: new Date(msg.timestamp),
                    });
                    
                    // Check for STOP/START keywords in incoming messages for opt-out compliance
                    if (direction === 'inbound' && msg.body) {
                      const messageText = msg.body.trim().toUpperCase();
                      
                      // Check for STOP keyword - patient wants to opt out
                      if (messageText === 'STOP' || messageText === 'UNSUBSCRIBE' || messageText === 'CANCEL' || messageText === 'END' || messageText === 'QUIT') {
                        console.log(`[SMS Opt-Out] Patient ${input.patientId} sent STOP keyword, opting out`);
                        await db.setPatientSmsOptOut(input.patientId, true, 'patient_request');

                        // Queue opt-out confirmation message (high priority for compliance)
                        try {
                          await queueSms({
                            phoneNumber: contact.phone!,
                            message: 'You have been unsubscribed from text messages. Reply START to opt back in at any time.',
                            priority: 1, // Highest priority for compliance messages
                            patientId: input.patientId,
                            messageType: 'manual',
                          });
                        } catch (smsError) {
                          console.error('[SMS Opt-Out] Failed to queue opt-out confirmation:', smsError);
                        }
                      }

                      // Check for START keyword - patient wants to opt back in
                      if (messageText === 'START' || messageText === 'SUBSCRIBE' || messageText === 'YES' || messageText === 'UNSTOP') {
                        console.log(`[SMS Opt-In] Patient ${input.patientId} sent START keyword, opting back in`);
                        await db.setPatientSmsOptOut(input.patientId, false, 'patient_request');

                        // Queue opt-in confirmation message (high priority for compliance)
                        try {
                          await queueSms({
                            phoneNumber: contact.phone!,
                            message: 'You have been re-subscribed to text messages. Reply STOP to unsubscribe at any time.',
                            priority: 1, // Highest priority for compliance messages
                            patientId: input.patientId,
                            messageType: 'manual',
                          });
                        } catch (smsError) {
                          console.error('[SMS Opt-In] Failed to queue opt-in confirmation:', smsError);
                        }
                      }
                    }
                  }
                }
                
                // Refresh local messages after sync
                localMessages = await db.getMessagesByContactPhone(contact.phone!, input.maxMessages || 100);
              } catch (error) {
                console.error(`[Messaging] Error syncing messages for ${contact.phone}:`, error);
                // Continue with local messages if GoTo sync fails
              }
            }
            
            // Transform local messages to the expected format with sender info
            const messagesWithSender = localMessages.map(msg => ({
              id: msg.externalId,
              direction: msg.direction,
              content: msg.content,
              timestamp: msg.timestamp.toISOString(),
              status: msg.status,
              senderName: msg.sentByUserName || null,
              senderId: msg.sentByUserId,
            }));

            return {
              contactId: contact.id,
              phone: contact.phone!,
              relationship: contact.relationship || 'self',
              isPrimary: contact.isPrimary,
              messages: messagesWithSender,
            };
          })
        );

        return { contacts: contactsWithMessages, connected: oauthStatus.connected };
      }),

    // Send form link via email
    sendFormLinkEmail: protectedProcedure
      .input(z.object({
        toEmail: z.string().email(),
        formLink: z.string(),
        patientName: z.string(),
        patientFirstName: z.string().optional(),
        language: z.enum(['en', 'es']).default('en'),
        appointmentDate: z.string().optional(),
        appointmentTime: z.string().optional(),
        patientId: z.number().optional(),
        contactId: z.number().optional(),
        appointmentId: z.number().optional(),
        sessionId: z.number().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const baseUrl = process.env.VITE_APP_URL || `${process.env.PROTOCOL || 'http'}://${process.env.HOST || 'localhost'}:${process.env.PORT || 3000}`;
        const fullFormLink = input.formLink.startsWith('http') ? input.formLink : `${baseUrl}${input.formLink}`;

        // Try to get location from appointment
        let location = null;
        if (input.appointmentId) {
          const appointment = await db.getAppointmentById(input.appointmentId);
          if (appointment?.locationId) {
            location = await db.getLocationById(appointment.locationId);
          }
        }

        const result = await sendFormLinkEmail(
          input.toEmail,
          input.language,
          {
            patientName: input.patientName,
            patientFirstName: input.patientFirstName || input.patientName.split(' ')[0],
            formLink: fullFormLink,
            appointmentDate: input.appointmentDate,
            appointmentTime: input.appointmentTime,
            location: location?.name || undefined,
            locationAddress: formatLocationAddress(location) || undefined,
          }
        );

        if (result.success) {
          console.log(`[Messaging] Form link email sent by ${ctx.user?.name || ctx.user?.id} to ${input.toEmail}`);

          // Record form link send for tracking
          if (ctx.user?.id && input.appointmentId && input.sessionId) {
            await db.recordFormLinkSend({
              appointmentId: input.appointmentId,
              sessionId: input.sessionId,
              sentBy: ctx.user.id,
              sentVia: 'email',
              recipientEmail: input.toEmail,
              contactId: input.contactId,
            });
          }

          // Record user-patient interaction for Recent Communications
          if (ctx.user?.id && input.patientId) {
            await db.recordUserPatientInteraction(
              ctx.user.id,
              input.patientId,
              'form_sent'
            );
          }
        }

        return result;
      }),
  }),

  // ============ TEXT NOTIFICATIONS ============
  notifications: router({
    // Get all undismissed inbound messages (notifications)
    list: protectedProcedure
      .input(z.object({ limit: z.number().optional() }).optional())
      .query(async ({ input }) => {
        const notifications = await db.getInboundNotifications(input?.limit || 100);

        // Debug: Log first few notifications to understand data
        if (notifications.length > 0) {
          console.log('[Notifications] Sample data:', notifications.slice(0, 3).map(n => ({
            id: n.id,
            patientId: n.patientId,
            firstName: n.patientFirstName,
            lastName: n.patientLastName,
            phone: n.phoneNumber,
          })));
        }

        return notifications.map(n => ({
          id: n.id,
          patientId: n.patientId,
          patientName: n.patientFirstName || n.patientLastName
            ? `${n.patientFirstName || ''} ${n.patientLastName || ''}`.trim()
            : 'Unknown Patient',
          contactRelationship: n.contactRelationship,
          phoneNumber: n.phoneNumber,
          content: n.content,
          timestamp: n.timestamp,
        }));
      }),

    // Get count of undismissed notifications
    count: protectedProcedure.query(async () => {
      return db.getInboundNotificationCount();
    }),

    // Dismiss a single notification
    dismiss: protectedProcedure
      .input(z.object({ messageId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const success = await db.dismissNotification(input.messageId, ctx.user.id);
        return { success };
      }),

    // Dismiss multiple notifications
    dismissMany: protectedProcedure
      .input(z.object({ messageIds: z.array(z.number()) }))
      .mutation(async ({ input, ctx }) => {
        const count = await db.dismissNotifications(input.messageIds, ctx.user.id);
        return { count };
      }),

    // Get archived patients with message history
    archivedChats: protectedProcedure.query(async () => {
      const archivedPatients = await db.getArchivedPatientsWithMessages();
      return archivedPatients.map(p => ({
        id: p.id,
        patientName: `${p.firstName} ${p.lastName}`.trim() || 'Unknown Patient',
        messageCount: p.messageCount,
        lastMessagePreview: p.lastMessageContent
          ? p.lastMessageContent.length > 50
            ? p.lastMessageContent.substring(0, 50) + '...'
            : p.lastMessageContent
          : null,
        lastMessageTimestamp: p.lastMessageTimestamp,
      }));
    }),
  }),

  // ============ ADMIN / JOBS ============
  admin: router({
    // Test getDocumentHistory for a specific patient
    testPatientQuery: protectedProcedure
      .input(z.object({ patientId: z.number() }))
      .query(async ({ input }) => {
        const dbConn = await db.getDb();
        if (!dbConn) return { error: 'Database not available' };

        try {
          // First, check if this patient exists
          const patient = await dbConn.execute(sql`
            SELECT id, "firstName", "lastName" FROM patients WHERE id = ${input.patientId}
          `);

          // Check their form sessions
          const sessions = await dbConn.execute(sql`
            SELECT
              pfs.id,
              pfs."documentGroupId",
              pfs."appointmentId",
              pfs.status,
              dg.id as dg_id,
              dg.name as dg_name,
              a.id as apt_id
            FROM patient_form_sessions pfs
            LEFT JOIN document_groups dg ON dg.id = pfs."documentGroupId"
            LEFT JOIN appointments a ON a.id = pfs."appointmentId"
            WHERE pfs."patientId" = ${input.patientId}
          `);

          // Try to run the actual problematic query with INNER JOIN
          let innerJoinResult;
          let innerJoinError = null;
          try {
            innerJoinResult = await dbConn.execute(sql`
              SELECT
                pfs.id as session_id,
                dg.id as dg_id,
                dg.name as dg_name
              FROM patient_form_sessions pfs
              INNER JOIN document_groups dg ON dg.id = pfs."documentGroupId"
              WHERE pfs."patientId" = ${input.patientId}
            `);
          } catch (e: any) {
            innerJoinError = e.message;
          }

          // Check for any sessions with NULL documentGroupId
          const nullDocGroups = await dbConn.execute(sql`
            SELECT id, "documentGroupId" FROM patient_form_sessions
            WHERE "patientId" = ${input.patientId} AND "documentGroupId" IS NULL
          `);

          return {
            patient: (patient.rows ?? patient)[0] || 'NOT FOUND',
            sessionCount: (sessions.rows ?? sessions).length,
            sessions: sessions.rows ?? sessions,
            innerJoinTest: innerJoinError ? { error: innerJoinError } : { count: (innerJoinResult?.rows ?? innerJoinResult)?.length },
            sessionsWithNullDocGroup: nullDocGroups.rows ?? nullDocGroups,
          };
        } catch (error: any) {
          return {
            error: error.message,
            stack: error.stack?.split('\n').slice(0, 10),
          };
        }
      }),

    // Find patient by name
    findPatient: protectedProcedure
      .input(z.object({ name: z.string() }))
      .query(async ({ input }) => {
        const dbConn = await db.getDb();
        if (!dbConn) return { error: 'Database not available' };

        const patients = await dbConn.execute(sql`
          SELECT id, "firstName", "lastName", email
          FROM patients
          WHERE LOWER("firstName") LIKE ${`%${input.name.toLowerCase()}%`}
             OR LOWER("lastName") LIKE ${`%${input.name.toLowerCase()}%`}
          LIMIT 10
        `);

        return { patients: patients.rows ?? patients };
      }),

    // Direct test of getPatientFormSessions - to debug the exact error
    testGetPatientFormSessions: protectedProcedure
      .input(z.object({ patientId: z.number() }))
      .query(async ({ input }) => {
        try {
          const result = await db.getPatientFormSessions(input.patientId);
          return {
            success: true,
            count: result.length,
            sessions: result.slice(0, 3).map(s => ({
              id: s.id,
              status: s.status,
              documentGroupName: s.documentGroup?.name,
            })),
          };
        } catch (error: any) {
          return {
            success: false,
            error: error.message,
            stack: error.stack?.split('\n').slice(0, 5),
          };
        }
      }),

    // Direct test of getPendingForms
    testGetPendingForms: protectedProcedure.query(async () => {
      try {
        const result = await db.getPendingForms({ page: 1, pageSize: 5 });
        return {
          success: true,
          total: result.total,
          count: result.data.length,
          sample: result.data.slice(0, 2).map((f: any) => ({
            id: f.id,
            patientName: `${f.patient?.firstName} ${f.patient?.lastName}`,
            status: f.status,
          })),
        };
      } catch (error: any) {
        return {
          success: false,
          error: error.message,
          stack: error.stack?.split('\n').slice(0, 5),
        };
      }
    }),

    // Diagnostic: Check form packet configuration for a visit type
    // Use this to debug why a visit type might be using the wrong language/document group
    diagnoseVisitTypeConfig: protectedProcedure
      .input(z.object({
        visitCode: z.string().optional(),
        visitTypeId: z.number().optional(),
      }))
      .query(async ({ input }) => {
        const dbConn = await db.getDb();
        if (!dbConn) return { error: 'Database not available' };

        try {
          // Get all visit types with their form packets and document groups
          const query = sql`
            SELECT
              vt.id as visit_type_id,
              vt.code as visit_code,
              vt.name as visit_name,
              vt.category as visit_category,
              fp.id as packet_id,
              fp."isDefault" as is_default_packet,
              fp."isActive" as is_active_packet,
              dg.id as doc_group_id,
              dg.name as doc_group_name,
              dg.language as doc_group_language,
              dg."isConsent" as is_consent_group,
              dg."ageGroup" as age_group
            FROM visit_types vt
            LEFT JOIN form_packets fp ON fp."visitTypeId" = vt.id AND fp."isActive" = true
            LEFT JOIN document_groups dg ON dg.id = fp."documentGroupId"
            ${input.visitCode ? sql`WHERE vt.code = ${input.visitCode}` :
              input.visitTypeId ? sql`WHERE vt.id = ${input.visitTypeId}` :
              sql`WHERE vt.code LIKE '%9M%' OR vt.code LIKE '%9 month%' OR vt.name LIKE '%9 month%'`}
            ORDER BY vt."sortOrder", vt.code
          `;

          const result = await dbConn.execute(query);

          // Also get all document groups to see what's available
          const allGroups = await dbConn.execute(sql`
            SELECT id, name, language, "isConsent", "ageGroup", "isActive"
            FROM document_groups
            WHERE "isActive" = true
            ORDER BY name
          `);

          return {
            success: true,
            searchCriteria: input.visitCode || input.visitTypeId || 'Default: 9M visit types',
            visitTypeConfigs: result.rows ?? result,
            availableDocumentGroups: allGroups.rows ?? allGroups,
            diagnosis: (result.rows ?? result).length === 0
              ? 'No visit types found matching criteria'
              : (result.rows ?? result).some((r: any) => r.doc_group_language === 'es')
                ? '⚠️ FOUND: One or more form packets are linked to Spanish document groups!'
                : '✓ All form packets are linked to English document groups (or have no document group)',
          };
        } catch (error: any) {
          return {
            success: false,
            error: error.message,
          };
        }
      }),

    // Fix document group naming - add (ES) suffix to Spanish groups with duplicate names
    fixDocumentGroupNaming: protectedProcedure.mutation(async () => {
      const dbConn = await db.getDb();
      if (!dbConn) return { error: 'Database not available' };

      try {
        // Get all document groups
        const allGroups = await dbConn.execute(sql`
          SELECT id, name, language
          FROM document_groups
          WHERE "isActive" = true
        `);

        const groups = (allGroups.rows ?? allGroups) as any[];
        const englishGroups = groups.filter(g => g.language === 'en');
        const spanishGroups = groups.filter(g => g.language === 'es');
        const fixed: string[] = [];

        for (const spanishGroup of spanishGroups) {
          const hasEsSuffix = spanishGroup.name.includes('(ES)') ||
                             spanishGroup.name.toLowerCase().includes('spanish') ||
                             spanishGroup.name.toLowerCase().includes('español');

          if (!hasEsSuffix) {
            // Check if there's an English group with the same name OR just add suffix for clarity
            const duplicateEnglish = englishGroups.find(e => e.name === spanishGroup.name);

            if (duplicateEnglish || !spanishGroup.name.includes('ES')) {
              const newName = `${spanishGroup.name} (ES)`;
              await dbConn.execute(sql`
                UPDATE document_groups
                SET name = ${newName}, "updatedAt" = NOW()
                WHERE id = ${spanishGroup.id}
              `);
              fixed.push(`${spanishGroup.name} → ${newName}`);
            }
          }
        }

        return {
          success: true,
          fixedCount: fixed.length,
          fixes: fixed,
        };
      } catch (error: any) {
        return {
          success: false,
          error: error.message,
        };
      }
    }),

    // Audit document group naming conventions
    auditDocumentGroupNaming: protectedProcedure.query(async () => {
      const dbConn = await db.getDb();
      if (!dbConn) return { error: 'Database not available' };

      try {
        // Get all document groups
        const allGroups = await dbConn.execute(sql`
          SELECT id, name, language, "isConsent", "ageGroup", "isActive"
          FROM document_groups
          WHERE "isActive" = true
          ORDER BY name
        `);

        const groups = (allGroups.rows ?? allGroups) as any[];
        const issues: any[] = [];

        // Separate by language
        const englishGroups = groups.filter(g => g.language === 'en');
        const spanishGroups = groups.filter(g => g.language === 'es');

        // Check each Spanish group for proper naming
        for (const spanishGroup of spanishGroups) {
          const hasEsSuffix = spanishGroup.name.includes('ES') ||
                             spanishGroup.name.includes('(ES)') ||
                             spanishGroup.name.toLowerCase().includes('spanish') ||
                             spanishGroup.name.toLowerCase().includes('español');

          if (!hasEsSuffix) {
            // Check if there's an English group with the same name
            const duplicateEnglish = englishGroups.find(e => e.name === spanishGroup.name);

            if (duplicateEnglish) {
              issues.push({
                issue: `Duplicate name "${spanishGroup.name}" exists in both English and Spanish`,
                englishId: duplicateEnglish.id,
                englishName: duplicateEnglish.name,
                spanishId: spanishGroup.id,
                spanishName: spanishGroup.name,
                suggestedFix: `Rename Spanish group to "${spanishGroup.name} (ES)"`,
              });
            } else {
              issues.push({
                issue: `Spanish group "${spanishGroup.name}" doesn't have ES/Spanish suffix`,
                spanishId: spanishGroup.id,
                spanishName: spanishGroup.name,
                suggestedFix: `Rename to "${spanishGroup.name} (ES)"`,
              });
            }
          }
        }

        // Check for groups that have ES in name but are marked as English
        for (const englishGroup of englishGroups) {
          if (englishGroup.name.includes('(ES)') || englishGroup.name.toLowerCase().includes('spanish')) {
            issues.push({
              issue: `English group "${englishGroup.name}" has Spanish indicator in name but is marked as English`,
              englishId: englishGroup.id,
              englishName: englishGroup.name,
              suggestedFix: `Either change language to Spanish or remove ES/Spanish from name`,
            });
          }
        }

        return {
          success: true,
          totalGroups: groups.length,
          englishCount: englishGroups.length,
          spanishCount: spanishGroups.length,
          issues,
          allGroups: groups,
        };
      } catch (error: any) {
        return {
          success: false,
          error: error.message,
        };
      }
    }),

    // Test raw database connection
    testDbConnection: protectedProcedure.query(async () => {
      const dbConn = await db.getDb();
      if (!dbConn) return { error: 'Database not available' };

      try {
        // Simple query to test connection
        const result = await dbConn.execute(sql`SELECT 1 as test, NOW() as time`);
        return {
          success: true,
          result: result.rows ?? result,
          connectionType: process.env.VERCEL ? 'vercel' : (process.env.DATABASE_URL?.includes('localhost') ? 'localhost' : 'cloud'),
        };
      } catch (error: any) {
        // DrizzleQueryError stores actual PostgreSQL error in .cause
        const cause = error.cause;
        return {
          success: false,
          error: error.message,
          code: error.code || cause?.code,
          detail: error.detail || cause?.detail,
          hint: error.hint || cause?.hint,
          // Extract the actual PostgreSQL error from cause
          causeMessage: cause?.message,
          causeCode: cause?.code,
          causeName: cause?.name,
          causeStack: cause?.stack?.split('\n').slice(0, 3),
          stack: error.stack?.split('\n').slice(0, 5),
        };
      }
    }),

    // Test raw PostgreSQL connection bypassing Drizzle entirely
    testRawConnection: protectedProcedure.query(async () => {
      const dbUrl = process.env.DATABASE_URL;
      if (!dbUrl) return { error: 'DATABASE_URL not set' };

      const results: Record<string, any> = {
        timestamp: new Date().toISOString(),
        databaseUrlHost: dbUrl.replace(/:[^:@]+@/, ':***@').split('/')[2], // Mask password, show host
        environment: {
          isVercel: !!process.env.VERCEL,
          isLocalhost: dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1'),
        },
      };

      // Test 1: Try with postgres.js driver directly
      try {
        const { default: postgres } = await import('postgres');
        const isLocalhost = dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1');
        const testClient = postgres(dbUrl, {
          ssl: isLocalhost ? false : { rejectUnauthorized: false },
          max: 1,
          connect_timeout: 10,
        });

        const testResult = await testClient`SELECT 1 as test, NOW() as server_time, current_database() as db_name`;
        await testClient.end();

        results.postgresJs = {
          success: true,
          result: testResult[0],
        };
      } catch (error: any) {
        results.postgresJs = {
          success: false,
          error: error.message,
          code: error.code,
          errno: error.errno,
          syscall: error.syscall,
        };
      }

      // Test 2: Try with node-postgres (pg) driver directly
      try {
        const { Pool } = await import('pg');
        const isLocalhost = dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1');
        const testPool = new Pool({
          connectionString: dbUrl,
          ssl: isLocalhost ? false : { rejectUnauthorized: false },
          max: 1,
          connectionTimeoutMillis: 10000,
        });

        const testResult = await testPool.query('SELECT 1 as test, NOW() as server_time, current_database() as db_name');
        await testPool.end();

        results.nodePg = {
          success: true,
          result: testResult.rows[0],
        };
      } catch (error: any) {
        results.nodePg = {
          success: false,
          error: error.message,
          code: error.code,
          errno: error.errno,
          syscall: error.syscall,
        };
      }

      return results;
    }),

    // Reset database connection - fixes stale connection issues after hot reload
    resetDbConnection: protectedProcedure.mutation(async () => {
      await db.resetDbConnection();
      // Reconnect immediately to verify it works
      const dbConn = await db.getDb();
      if (!dbConn) {
        return { success: false, error: 'Failed to reconnect after reset' };
      }
      // Test the new connection
      try {
        const result = await dbConn.execute(sql`SELECT 1 as test, NOW() as time`);
        return {
          success: true,
          message: 'Database connection reset and verified',
          testResult: result.rows ?? result,
        };
      } catch (error: any) {
        return {
          success: false,
          error: error.message,
        };
      }
    }),

    // Test the exact failing query (getDailyAppointmentStats)
    testDailyAppointments: protectedProcedure.query(async () => {
      const today = new Date();
      try {
        const result = await db.getDailyAppointmentStats(today);
        return {
          success: true,
          totalAppointments: result.totalAppointments,
          appointmentsCount: result.appointments.length,
          firstFew: result.appointments.slice(0, 3).map(a => ({
            id: a.id,
            patientName: a.patientName,
            visitCode: a.visitCode,
          })),
        };
      } catch (error: any) {
        const cause = error.cause;
        return {
          success: false,
          error: error.message?.substring(0, 500),
          causeMessage: cause?.message,
          causeCode: cause?.code,
          causeSeverity: cause?.severity,
          causeDetail: cause?.detail,
          causeHint: cause?.hint,
          causePosition: cause?.position,
          errorName: error.name,
          errorConstructor: error.constructor?.name,
        };
      }
    }),

    // Database diagnostic endpoint - helps troubleshoot data issues
    dbDiagnostic: protectedProcedure.query(async () => {
      const dbConn = await db.getDb();
      if (!dbConn) return { error: 'Database not available' };

      try {
        // Count appointments
        const appointmentCount = await dbConn.execute(sql`SELECT COUNT(*) as count FROM appointments`);

        // Count patients
        const patientCount = await dbConn.execute(sql`SELECT COUNT(*) as count FROM patients`);

        // Get recent appointments
        const recentAppointments = await dbConn.execute(sql`
          SELECT id, "patientId", "appointmentDate", "visitCode", "createdAt"
          FROM appointments
          ORDER BY "createdAt" DESC
          LIMIT 5
        `);

        // Get oldest and newest appointment dates
        const dateRange = await dbConn.execute(sql`
          SELECT
            MIN("appointmentDate") as oldest,
            MAX("appointmentDate") as newest,
            MIN("createdAt") as first_created,
            MAX("createdAt") as last_created
          FROM appointments
        `);

        // Check patients with appointments
        const patientsWithAppointments = await dbConn.execute(sql`
          SELECT COUNT(DISTINCT "patientId") as count FROM appointments
        `);

        // Check for orphaned sessions (sessions pointing to non-existent appointments)
        const orphanedSessions = await dbConn.execute(sql`
          SELECT COUNT(*) as count
          FROM patient_form_sessions pfs
          WHERE pfs."appointmentId" IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.id = pfs."appointmentId")
        `);

        // Check for orphaned document group references (THE LIKELY CULPRIT)
        const orphanedDocGroups = await dbConn.execute(sql`
          SELECT pfs.id as session_id, pfs."patientId", pfs."documentGroupId"
          FROM patient_form_sessions pfs
          WHERE NOT EXISTS (SELECT 1 FROM document_groups dg WHERE dg.id = pfs."documentGroupId")
          LIMIT 10
        `);

        // Check patient 1240025 specifically
        const patient1240025Sessions = await dbConn.execute(sql`
          SELECT
            pfs.id,
            pfs."documentGroupId",
            pfs."appointmentId",
            pfs.status,
            dg.id as dg_exists
          FROM patient_form_sessions pfs
          LEFT JOIN document_groups dg ON dg.id = pfs."documentGroupId"
          WHERE pfs."patientId" = 1240025
        `);

        // Count total form sessions and document groups
        const sessionCount = await dbConn.execute(sql`SELECT COUNT(*) as count FROM patient_form_sessions`);
        const docGroupCount = await dbConn.execute(sql`SELECT COUNT(*) as count FROM document_groups`);

        return {
          timestamp: new Date().toISOString(),
          appointments: {
            total: appointmentCount.rows?.[0]?.count ?? appointmentCount[0]?.count,
            patientsWithAppointments: patientsWithAppointments.rows?.[0]?.count ?? patientsWithAppointments[0]?.count,
            dateRange: dateRange.rows?.[0] ?? dateRange[0],
            recent: recentAppointments.rows ?? recentAppointments,
          },
          patients: {
            total: patientCount.rows?.[0]?.count ?? patientCount[0]?.count,
          },
          formSessions: {
            total: sessionCount.rows?.[0]?.count ?? sessionCount[0]?.count,
          },
          documentGroups: {
            total: docGroupCount.rows?.[0]?.count ?? docGroupCount[0]?.count,
          },
          issues: {
            orphanedFormSessions: orphanedSessions.rows?.[0]?.count ?? orphanedSessions[0]?.count,
            orphanedDocGroupRefs: orphanedDocGroups.rows ?? orphanedDocGroups,
          },
          patient1240025: {
            sessions: patient1240025Sessions.rows ?? patient1240025Sessions,
          },
        };
      } catch (error: any) {
        return {
          error: error.message,
          stack: error.stack?.split('\n').slice(0, 5),
        };
      }
    }),

    // Cleanup orphaned data - fixes broken foreign key references
    dbCleanup: protectedProcedure.mutation(async () => {
      const dbConn = await db.getDb();
      if (!dbConn) return { error: 'Database not available' };

      try {
        // 1. Delete form sessions with invalid document groups (documentGroupId doesn't exist)
        const deletedOrphanedDocGroups = await dbConn.execute(sql`
          DELETE FROM patient_form_sessions
          WHERE NOT EXISTS (
            SELECT 1 FROM document_groups dg WHERE dg.id = patient_form_sessions."documentGroupId"
          )
          RETURNING id
        `);

        // 2. Null out appointmentId for sessions pointing to deleted appointments
        const fixedOrphanedAppointments = await dbConn.execute(sql`
          UPDATE patient_form_sessions
          SET "appointmentId" = NULL
          WHERE "appointmentId" IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.id = patient_form_sessions."appointmentId")
          RETURNING id
        `);

        // 3. Delete form_link_sends pointing to deleted sessions
        const deletedOrphanedSends = await dbConn.execute(sql`
          DELETE FROM form_link_sends
          WHERE NOT EXISTS (
            SELECT 1 FROM patient_form_sessions pfs WHERE pfs.id = form_link_sends."sessionId"
          )
          RETURNING id
        `);

        // 4. Delete session_document_groups pointing to deleted sessions
        const deletedOrphanedSessionGroups = await dbConn.execute(sql`
          DELETE FROM session_document_groups
          WHERE NOT EXISTS (
            SELECT 1 FROM patient_form_sessions pfs WHERE pfs.id = session_document_groups."sessionId"
          )
          RETURNING id
        `);

        return {
          success: true,
          cleaned: {
            deletedSessionsWithInvalidDocGroups: (deletedOrphanedDocGroups.rows ?? deletedOrphanedDocGroups).length,
            fixedSessionsWithOrphanedAppointments: (fixedOrphanedAppointments.rows ?? fixedOrphanedAppointments).length,
            deletedOrphanedFormLinkSends: (deletedOrphanedSends.rows ?? deletedOrphanedSends).length,
            deletedOrphanedSessionDocGroups: (deletedOrphanedSessionGroups.rows ?? deletedOrphanedSessionGroups).length,
          },
        };
      } catch (error: any) {
        return {
          error: error.message,
          stack: error.stack?.split('\n').slice(0, 5),
        };
      }
    }),

    jobStatus: protectedProcedure.query(() => {
      return getJobStatus();
    }),

    restartJobs: protectedProcedure.mutation(async () => {
      await restartScheduledJobs();
      return { success: true, message: 'All scheduled jobs restarted' };
    }),

    triggerJob: protectedProcedure
      .input(z.object({
        job: z.enum(['statusChecker', 'autoFlag', 'reminders', 'consentExpiration', 'appointmentReminders', 'recallMessages', 'auditArchival', 'smsQueueProcessor', 'smsQueueCleanup']),
      }))
      .mutation(async ({ input }) => {
        await manualTriggers[input.job]();
        return { success: true, job: input.job };
      }),

    integrationStatus: protectedProcedure.query(() => {
      return {
        documentSystem: true, // Internal document system always available
        goTo: false, // gotoClient.isConfigured() - check if configured
      };
    }),

    // ============ AUDIT LOG ARCHIVAL ============

    // Get archive statistics for dashboard
    archiveStats: protectedProcedure.query(async () => {
      const stats = await getArchiveStats();
      const pendingCount = await db.getArchivableAuditLogCount(
        new Date(Date.now() - 24 * 30 * 24 * 60 * 60 * 1000) // 24 months ago
      );
      return {
        ...stats,
        pendingArchivalCount: pendingCount,
      };
    }),

    // List archives with pagination
    listArchives: protectedProcedure
      .input(z.object({
        page: z.number().default(1),
        pageSize: z.number().default(20),
      }).optional())
      .query(async ({ input }) => {
        return listArchives(input?.page || 1, input?.pageSize || 20);
      }),

    // Get download URL for an archive
    getArchiveDownloadUrl: protectedProcedure
      .input(z.object({ archiveId: z.number() }))
      .query(async ({ input }) => {
        const url = await getArchiveDownloadUrl(input.archiveId);
        if (!url) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Archive not found' });
        }
        return { url };
      }),

    // Manually trigger archival with custom config
    triggerArchival: protectedProcedure
      .input(z.object({
        archiveAfterMonths: z.number().min(1).max(120).default(24),
        retentionYears: z.number().min(1).max(20).default(7),
        dryRun: z.boolean().default(false),
      }).optional())
      .mutation(async ({ input, ctx }) => {
        const result = await archiveOldAuditLogs({
          archiveAfterMonths: input?.archiveAfterMonths || 24,
          retentionYears: input?.retentionYears || 7,
          deleteAfterArchive: !input?.dryRun,
        }, ctx.user?.id || null);
        return result;
      }),

    // Archive all old logs (multiple batches)
    triggerFullArchival: protectedProcedure
      .input(z.object({
        archiveAfterMonths: z.number().min(1).max(120).default(24),
        retentionYears: z.number().min(1).max(20).default(7),
      }).optional())
      .mutation(async ({ input, ctx }) => {
        const result = await archiveAllOldLogs({
          archiveAfterMonths: input?.archiveAfterMonths || 24,
          retentionYears: input?.retentionYears || 7,
          deleteAfterArchive: true,
        }, ctx.user?.id || null);
        return result;
      }),

    // Preview how many logs would be archived
    previewArchival: protectedProcedure
      .input(z.object({
        archiveAfterMonths: z.number().min(1).max(120).default(24),
      }))
      .query(async ({ input }) => {
        const cutoffDate = new Date();
        cutoffDate.setMonth(cutoffDate.getMonth() - input.archiveAfterMonths);
        const count = await db.getArchivableAuditLogCount(cutoffDate);
        return {
          cutoffDate: cutoffDate.toISOString(),
          recordCount: count,
          estimatedSizeBytes: count * 500, // Rough estimate: ~500 bytes per record
        };
      }),

    // ============ SMS QUEUE MANAGEMENT ============

    // Get SMS queue statistics
    smsQueueStats: protectedProcedure.query(async () => {
      return getSmsQueueStatus();
    }),

    // Get failed SMS messages for review
    smsQueueFailedMessages: protectedProcedure
      .input(z.object({
        limit: z.number().min(1).max(100).default(50),
        onlyPermanentlyFailed: z.boolean().default(false),
      }).optional())
      .query(async ({ input }) => {
        const messages = await getFailedSmsMessages({
          limit: input?.limit || 50,
          onlyPermanentlyFailed: input?.onlyPermanentlyFailed || false,
        });
        return {
          count: messages.length,
          messages: messages.map(m => ({
            id: m.id,
            phoneNumber: m.phoneNumber.slice(-4).padStart(m.phoneNumber.length, '*'), // Mask phone number
            messagePreview: m.message.substring(0, 100) + (m.message.length > 100 ? '...' : ''),
            messageType: m.messageType,
            patientId: m.patientId,
            appointmentId: m.appointmentId,
            retryCount: m.retryCount,
            maxRetries: m.maxRetries,
            lastError: m.lastError,
            createdAt: m.createdAt,
            status: m.status,
          })),
        };
      }),

    // Retry all failed messages
    smsQueueRetryFailed: protectedProcedure
      .input(z.object({
        delayMinutes: z.number().min(0).max(60).default(1),
      }).optional())
      .mutation(async ({ input }) => {
        const count = await retrySmsMessages(input?.delayMinutes || 1);
        return { success: true, retriedCount: count };
      }),

    // Retry specific failed messages
    smsQueueRetrySpecific: protectedProcedure
      .input(z.object({
        ids: z.array(z.number()),
        delayMinutes: z.number().min(0).max(60).default(1),
      }))
      .mutation(async ({ input }) => {
        const { retrySpecificMessages } = await import('./services/smsQueueService');
        const count = await retrySpecificMessages(input.ids, input.delayMinutes);
        return { success: true, retriedCount: count };
      }),

    // Cancel a pending message
    smsQueueCancel: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        const cancelled = await cancelQueuedMessage(input.id);
        return { success: cancelled };
      }),

    // Process queue immediately (useful for testing)
    smsQueueProcessNow: adminProcedure
      .input(z.object({
        maxMessages: z.number().min(1).max(100).default(10),
      }).optional())
      .mutation(async ({ input }) => {
        const result = await processSmsQueueNow(input?.maxMessages || 10);
        return result;
      }),

    // ============ DEV TOOLS ============
    // These tools are for development/testing only and require admin privileges

    // Create a test patient with random data for quick testing
    createTestPatient: adminProcedure
      .input(z.object({
        language: z.enum(['en', 'es']).default('en'),
      }))
      .mutation(async ({ ctx, input }) => {
        const timestamp = Date.now();
        const randomAge = Math.floor(Math.random() * 10) + 5; // 5-15 years old
        const dob = new Date();
        dob.setFullYear(dob.getFullYear() - randomAge);
        dob.setMonth(Math.floor(Math.random() * 12));
        dob.setDate(Math.floor(Math.random() * 28) + 1);
        // Format as YYYY-MM-DD string for the database
        const dobString = dob.toISOString().split('T')[0];

        const genders: Array<'male' | 'female'> = ['male', 'female'];
        const randomGender = genders[Math.floor(Math.random() * genders.length)];

        const patient = await db.createPatient({
          firstName: 'Test',
          lastName: `Patient ${timestamp}`,
          dateOfBirth: dobString,
          gender: randomGender,
          preferredLanguage: input.language,
        });

        // Create test contact info
        await db.createContactInfo({
          patientId: patient.id,
          contactType: 'both',
          email: `test${timestamp}@example.com`,
          phone: '+16265550100',
          isPrimary: true,
          relationship: 'self',
        });

        return { patient };
      }),

    // Generate a form link without sending SMS/email
    generateTestFormLink: adminProcedure
      .input(z.object({
        patientId: z.number(),
        visitTypeId: z.number(),
        language: z.enum(['en', 'es']).default('en'),
      }))
      .mutation(async ({ input }) => {
        const dbConn = await db.getDb();
        if (!dbConn) throw new Error('Database not available');

        // Find the document group for this visit type and language
        const docGroupResult = await dbConn.execute(sql`
          SELECT dg.id, dg.name
          FROM form_packets fp
          JOIN document_groups dg ON dg.id = fp."documentGroupId"
          WHERE fp."visitTypeId" = ${input.visitTypeId}
            AND fp."isActive" = true
            AND dg.language = ${input.language}
            AND dg."isActive" = true
          ORDER BY fp."isDefault" DESC
          LIMIT 1
        `);

        const docGroupRows = (docGroupResult as any).rows ?? docGroupResult;
        const docGroup = docGroupRows[0] as { id: number; name: string } | undefined;
        if (!docGroup) {
          throw new Error(`No active document group found for visit type ${input.visitTypeId} in ${input.language}`);
        }

        // Generate access token
        const { v4: uuidv4 } = await import('uuid');
        const accessToken = uuidv4().replace(/-/g, '');

        // Set expiration to 7 days from now
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 7);

        // Create the session directly
        const session = await db.createPatientFormSession({
          patientId: input.patientId,
          documentGroupId: docGroup.id,
          accessToken,
          status: 'pending',
          expiresAt,
        });

        // Build the link
        const baseUrl = process.env.VITE_APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:5173';
        const link = `${baseUrl}/forms/${accessToken}`;

        return {
          token: accessToken,
          link,
          expiresAt: expiresAt.toISOString(),
          sessionId: session.id,
          documentGroupName: docGroup.name,
        };
      }),

    // Get info about a form session for 1-click fill
    getTestSessionInfo: adminProcedure
      .input(z.object({
        token: z.string(),
      }))
      .mutation(async ({ input }) => {
        const session = await db.getPatientFormSessionByToken(input.token);
        if (!session) {
          throw new Error('Form session not found');
        }

        // Get patient info
        const patient = await db.getPatientById(session.patientId);
        if (!patient) {
          throw new Error('Patient not found');
        }

        // Get document group with items
        const groupData = await db.getDocumentGroupWithItems(session.documentGroupId);
        if (!groupData) {
          throw new Error('Document group not found');
        }

        let totalFields = 0;
        for (const item of groupData.items) {
          const fields = await db.getFieldsByDocumentId(item.documentId);
          totalFields += fields.length;
        }

        return {
          sessionId: session.id,
          patientName: `${patient.firstName} ${patient.lastName}`,
          documentCount: groupData.items.length,
          fieldCount: totalFields,
        };
      }),

    // Diagnose a form session - check expiration status and details
    // Using protectedProcedure so any logged-in staff can use the diagnostic tool
    diagnoseSession: protectedProcedure
      .input(z.object({
        token: z.string(),
      }))
      .query(async ({ input }) => {
        const session = await db.getPatientFormSessionByToken(input.token);
        if (!session) {
          return {
            found: false,
            error: 'Session not found - token may be invalid or deleted',
          };
        }

        // Get patient info
        const patient = await db.getPatientById(session.patientId);

        // Get appointment info if linked
        let appointment = null;
        let appointmentDateTime: Date | null = null;
        let calculatedExpiration: Date | null = null;

        if (session.appointmentId) {
          appointment = await db.getAppointmentById(session.appointmentId);
          if (appointment && appointment.appointmentDate) {
            appointmentDateTime = new Date(appointment.appointmentDate);

            // Apply appointment time if available
            if (appointment.appointmentTime) {
              const [hours, minutes] = appointment.appointmentTime.split(':').map(Number);
              if (!isNaN(hours) && !isNaN(minutes)) {
                appointmentDateTime.setHours(hours, minutes, 0, 0);
              }
            }

            // Calculate expiration as appointment + 48 hours
            calculatedExpiration = new Date(appointmentDateTime.getTime() + 48 * 60 * 60 * 1000);
          }
        }

        // Check if expired using the shared function
        const isExpired = await db.isFormSessionExpired(session);

        // Determine which expiration rule applies
        const expirationSource = calculatedExpiration ? 'appointment' : 'fallback';
        const effectiveExpiration = calculatedExpiration || new Date(session.expiresAt);

        const now = new Date();
        const timeUntilExpiration = effectiveExpiration.getTime() - now.getTime();
        const hoursUntilExpiration = Math.round(timeUntilExpiration / (1000 * 60 * 60) * 10) / 10;

        return {
          found: true,
          sessionId: session.id,
          status: session.status,
          isExpired,
          patient: patient ? {
            id: patient.id,
            name: `${patient.firstName} ${patient.lastName}`,
          } : null,
          appointment: appointment ? {
            id: appointment.id,
            date: appointment.appointmentDate,
            time: appointment.appointmentTime,
            visitCode: appointment.visitCode,
            calculatedDateTime: appointmentDateTime?.toISOString(),
          } : null,
          expiration: {
            source: expirationSource,
            effectiveExpiration: effectiveExpiration.toISOString(),
            fallbackExpiration: new Date(session.expiresAt).toISOString(),
            hoursUntilExpiration: isExpired ? 0 : hoursUntilExpiration,
            reason: isExpired
              ? expirationSource === 'appointment'
                ? `Expired: 48 hours after appointment (${appointmentDateTime?.toLocaleString()})`
                : `Expired: Past fallback expiration date`
              : expirationSource === 'appointment'
                ? `Active: ${hoursUntilExpiration} hours until 48h post-appointment`
                : `Active: ${hoursUntilExpiration} hours until fallback expiration`,
          },
          timestamps: {
            created: session.createdAt,
            started: session.startedAt,
            completed: session.completedAt,
          },
        };
      }),

    // Auto-fill all fields in a form session with test data
    autoFillFormSession: adminProcedure
      .input(z.object({
        token: z.string(),
        includeSignatures: z.boolean().default(true),
        includeInitials: z.boolean().default(true),
      }))
      .mutation(async ({ input }) => {
        const session = await db.getPatientFormSessionByToken(input.token);
        if (!session) {
          throw new Error('Form session not found');
        }

        // Get patient for demographic auto-fill
        const patient = await db.getPatientById(session.patientId);
        if (!patient) {
          throw new Error('Patient not found');
        }

        // Simple test signature (minimal valid PNG base64 - a small gray square)
        const TEST_SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAAAyCAYAAACqNX6+AAAAMklEQVR42u3BAQEAAACCIP+vbkhAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABXAzGVAAHYnEVVAAAAAElFTkSuQmCC';
        const TEST_INITIALS = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADIAAAAyCAYAAAAeP4ixAAAAMklEQVR42u3BAQEAAACCIP+vbkhAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABXAzGVAAHYnEVVAAAAAElFTkSuQmCC';

        // Get document group with items
        const groupData = await db.getDocumentGroupWithItems(session.documentGroupId);
        if (!groupData) {
          throw new Error('Document group not found');
        }

        const responses: Array<{
          documentId: number;
          fieldId: number;
          fieldValue: string | null;
          signatureData: string | null;
        }> = [];

        const today = new Date().toLocaleDateString('en-US', {
          month: '2-digit',
          day: '2-digit',
          year: 'numeric',
        });

        for (const item of groupData.items) {
          const fields = await db.getFieldsByDocumentId(item.documentId);

          for (const field of fields) {
            let fieldValue: string | null = null;
            let signatureData: string | null = null;

            // Generate value based on field type and configuration
            switch (field.fieldType) {
              case 'text':
                // Check for demographic auto-fill
                switch (field.demographicType) {
                  case 'patient_full_name':
                    fieldValue = `${patient.firstName} ${patient.lastName}`;
                    break;
                  case 'patient_first_name':
                    fieldValue = patient.firstName;
                    break;
                  case 'patient_last_name':
                    fieldValue = patient.lastName;
                    break;
                  case 'patient_dob':
                    fieldValue = new Date(patient.dateOfBirth).toLocaleDateString('en-US');
                    break;
                  case 'patient_gender':
                    fieldValue = patient.gender || 'Unknown';
                    break;
                  default:
                    fieldValue = `Test ${field.fieldName}`;
                }
                break;

              case 'date':
                fieldValue = field.defaultToSigningDate ? today : today;
                break;

              case 'checkbox':
              case 'radio':
                // Use default if set, otherwise check first option in group
                fieldValue = field.defaultChecked ? 'true' : 'true';
                break;

              case 'number':
                fieldValue = '42';
                break;

              case 'phone':
                fieldValue = '+16265550100';
                break;

              case 'ssn':
                fieldValue = '123-45-6789';
                break;

              case 'signature':
                if (input.includeSignatures) {
                  signatureData = TEST_SIGNATURE;
                }
                break;

              case 'initials':
                if (input.includeInitials) {
                  signatureData = TEST_INITIALS;
                }
                break;

              case 'button':
                // Skip buttons
                continue;
            }

            // Only add if we have a value to save
            if (fieldValue !== null || signatureData !== null) {
              responses.push({
                documentId: item.documentId,
                fieldId: field.id,
                fieldValue,
                signatureData,
              });
            }
          }
        }

        // Save all responses
        for (const response of responses) {
          await db.saveFormResponse({
            sessionId: session.id,
            documentId: response.documentId,
            fieldId: response.fieldId,
            fieldValue: response.fieldValue || null,
            signatureData: response.signatureData || null,
          });
        }

        // Update session status to in_progress
        await db.updatePatientFormSession(session.id, {
          status: 'in_progress',
          startedAt: new Date(),
        });

        return {
          success: true,
          filledCount: responses.length,
          totalFields: responses.length,
        };
      }),

    // Cleanup stuck form sessions and wrong consent types for a patient
    cleanupPatientSessions: adminProcedure
      .input(z.object({
        patientId: z.number(),
        dryRun: z.boolean().default(false), // If true, just show what would be deleted
      }))
      .mutation(async ({ input }) => {
        const { patientId, dryRun } = input;

        // Get patient info
        const patient = await db.getPatientById(patientId);
        if (!patient) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Patient not found' });
        }

        const { calculateAge, getConsentType } = await import('../shared/visitCodes');
        const age = calculateAge(patient.dateOfBirth);
        const correctConsentType = getConsentType(patient.dateOfBirth);

        // Get all form sessions for this patient
        const sessions = await db.getPatientFormSessions(patientId);
        const sessionsToDelete = sessions.filter(s => s.status === 'in_progress' || s.status === 'pending');

        // Get consent history
        const consents = await db.getConsentsByPatientId(patientId);
        const wrongConsents = consents.filter(c =>
          c.isValid &&
          (c.consentType === 'adult' || c.consentType === 'pediatric') &&
          c.consentType !== correctConsentType
        );

        if (dryRun) {
          return {
            dryRun: true,
            patient: {
              id: patient.id,
              name: `${patient.firstName} ${patient.lastName}`,
              dob: patient.dateOfBirth,
              age,
              correctConsentType,
            },
            sessionsToDelete: sessionsToDelete.map(s => ({ id: s.id, status: s.status })),
            wrongConsentsToInvalidate: wrongConsents.map(c => ({ id: c.id, type: c.consentType })),
          };
        }

        // Actually delete/invalidate
        let deletedSessions = 0;
        let invalidatedConsents = 0;

        for (const session of sessionsToDelete) {
          await db.deletePatientFormSession(session.id);
          deletedSessions++;
        }

        for (const consent of wrongConsents) {
          await db.invalidateConsent(consent.id);
          invalidatedConsents++;
        }

        return {
          dryRun: false,
          patient: {
            id: patient.id,
            name: `${patient.firstName} ${patient.lastName}`,
            dob: patient.dateOfBirth,
            age,
            correctConsentType,
          },
          deletedSessions,
          invalidatedConsents,
          message: `Cleanup complete. Patient should now receive ${correctConsentType} consents.`,
        };
      }),
  }),

  // ============ DOCUMENT MANAGEMENT SYSTEM ============
  visitTypes: visitTypesRouter,
  documents: documentsRouter,
  documentFields: documentFieldsRouter,
  scoringConfigs: scoringConfigsRouter,
  documentGroups: documentGroupsRouter,
  formPackets: formPacketsRouter,
  patientFormSessions: patientFormSessionsRouter,
  appointmentsEnhanced: appointmentsRouter,
  completedForms: completedFormsRouter,

  // ============ AUTOMATED MESSAGING ============
  automations: automationsRouter,

  // ============ DASHBOARD STATS ============
  dashboard: router({
    stats: protectedProcedure
      .input(z.object({ locationId: z.number().optional() }).optional())
      .query(async ({ input }) => {
        const locationId = input?.locationId;
        const stats = await db.getDashboardStatsByLocation(locationId);

        return {
          ...stats,
          completedToday: stats.completedTodayCount,
        };
      }),

    pendingByLocation: protectedProcedure
      .input(z.object({
        locationId: z.number().optional(),
        limit: z.number().default(50),
        includeCount: z.boolean().default(true),
      }).optional())
      .query(async ({ input }) => {
        return db.getPendingFormsByLocation(input?.locationId, {
          limit: input?.limit ?? 50,
          includeCount: input?.includeCount ?? true,
        });
      }),

    flaggedByLocation: protectedProcedure
      .input(z.object({ locationId: z.number().optional() }).optional())
      .query(async ({ input }) => {
        return db.getFlaggedFormsByLocation(input?.locationId);
      }),

    completedByLocation: protectedProcedure
      .input(z.object({ locationId: z.number().optional(), limit: z.number().default(20) }).optional())
      .query(async ({ input }) => {
        return db.getRecentlyCompletedFormsByLocation(input?.locationId, input?.limit);
      }),

    dailyStats: protectedProcedure
      .input(z.object({
        date: z.string(), // ISO date string
        locationId: z.number().optional(),
      }))
      .query(async ({ input }) => {
        const date = new Date(input.date);
        return db.getDailyAppointmentStats(date, input.locationId);
      }),

    globalStats: protectedProcedure
      .input(z.object({ locationId: z.number().optional() }).optional())
      .query(async ({ input }) => {
        return db.getGlobalFormStats(input?.locationId);
      }),
    
    // Recent Communications - user-specific
    recentCommunications: protectedProcedure
      .input(z.object({
        limit: z.number().min(1).max(100).default(10),
        offset: z.number().min(0).default(0),
        search: z.string().optional(),
        language: z.string().optional(),
        locationId: z.number().optional(),
        sortBy: z.enum(['dateOfBirth', 'age', 'language']).optional(),
        sortOrder: z.enum(['asc', 'desc']).default('desc'),
      }).optional())
      .query(async ({ ctx, input }) => {
        const userId = ctx.user!.id;
        return db.getRecentCommunicationsForUser(userId, input || {});
      }),
    
    // Record a patient interaction
    recordInteraction: protectedProcedure
      .input(z.object({
        patientId: z.number(),
        interactionType: z.enum(['message_sent', 'form_sent', 'patient_viewed', 'chat_opened', 'call_made', 'note_added']),
        notes: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const userId = ctx.user!.id;
        return db.recordUserPatientInteraction(userId, input.patientId, input.interactionType, input.notes);
      }),
    
    // Search patients for recent communications (search the whole patient DB)
    searchPatients: protectedProcedure
      .input(z.object({
        search: z.string().optional(),
        language: z.string().optional(),
        locationId: z.number().optional(),
        limit: z.number().min(1).max(50).default(20),
      }))
      .query(async ({ input }) => {
        return db.searchPatientsForRecentComm(input);
      }),

    // Combined dashboard data - reduces 6 API calls to 1 for faster cold starts
    getInitialData: protectedProcedure
      .input(z.object({
        date: z.string(), // ISO date string
        locationId: z.number().optional(),
      }))
      .query(async ({ ctx, input }) => {
        const date = new Date(input.date);
        return db.getDashboardInitialData(ctx.user!.id, {
          date,
          locationId: input.locationId,
        });
      }),
  }),
  // ============ USER MANAGEMENT ============
  userManagement: router({
    // Get all users
    listUsers: protectedProcedure.query(async ({ ctx }) => {
      // Check if user has permission
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'users.view');
      if (!hasPermission) {
        throw new Error('Permission denied: users.view required');
      }
      
      const users = await db.getAllUsers();
      const allRoles = await db.getAllRoles();
      
      // Enrich users with role names
      return users.map(user => ({
        ...user,
        roleName: user.roleId 
          ? allRoles.find(r => r.id === user.roleId)?.name || 'Unknown'
          : user.role === 'admin' ? 'Admin' : 'User',
      }));
    }),
    
    // Get current user's permissions
    myPermissions: protectedProcedure.query(async ({ ctx }) => {
      const userWithRole = await db.getUserWithRole(ctx.user!.id);
      if (!userWithRole) return { role: null, permissions: [] };
      
      return {
        role: userWithRole.role,
        permissions: userWithRole.permissions.map(p => p.code),
      };
    }),
    
    // Update user role
    setUserRole: protectedProcedure
      .input(z.object({
        userId: z.number(),
        roleId: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: users.manage required');
        }
        
        await db.setUserRole(input.userId, input.roleId);
        return { success: true };
      }),
    
    // Toggle user active status
    setUserStatus: protectedProcedure
      .input(z.object({
        userId: z.number(),
        isActive: z.boolean(),
      }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: users.manage required');
        }

        // Prevent deactivating yourself
        if (input.userId === ctx.user!.id && !input.isActive) {
          throw new Error('Cannot deactivate your own account');
        }

        await db.updateUserStatus(input.userId, input.isActive);
        return { success: true };
      }),

    // Update user name
    updateUserName: protectedProcedure
      .input(z.object({
        userId: z.number(),
        name: z.string().min(1).max(255),
      }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: users.manage required');
        }

        await db.updateUserName(input.userId, input.name);
        return { success: true };
      }),

    updateUserEmail: protectedProcedure
      .input(z.object({
        userId: z.number(),
        email: z.string().email().max(320),
      }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: users.manage required');
        }

        await db.updateUserEmail(input.userId, input.email);
        return { success: true };
      }),

    // Get all roles
    listRoles: protectedProcedure.query(async ({ ctx }) => {
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'users.view');
      if (!hasPermission) {
        throw new Error('Permission denied: users.view required');
      }
      
      return db.getAllRoles();
    }),
    
    // Get all permissions
    listPermissions: protectedProcedure.query(async ({ ctx }) => {
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
      if (!hasPermission) {
        throw new Error('Permission denied: roles.manage required');
      }
      
      return db.getAllPermissions();
    }),
    
    // Get permissions for a specific role
    getRolePermissions: protectedProcedure
      .input(z.object({ roleId: z.number() }))
      .query(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: roles.manage required');
        }
        
        return db.getRolePermissions(input.roleId);
      }),
    
    // Create new role
    createRole: protectedProcedure
      .input(z.object({
        name: z.string().min(1).max(50),
        description: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: roles.manage required');
        }
        
        // Check if role name already exists
        const existing = await db.getRoleByName(input.name);
        if (existing) {
          throw new Error('A role with this name already exists');
        }
        
        return db.createRole({
          name: input.name,
          description: input.description || null,
          isSystem: false,
        });
      }),
    
    // Update role
    updateRole: protectedProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().min(1).max(50).optional(),
        description: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: roles.manage required');
        }
        
        const role = await db.getRoleById(input.id);
        if (!role) {
          throw new Error('Role not found');
        }
        
        // System roles can only have description updated
        if (role.isSystem && input.name && input.name !== role.name) {
          throw new Error('Cannot rename system roles');
        }
        
        const updateData: any = {};
        if (input.name) updateData.name = input.name;
        if (input.description !== undefined) updateData.description = input.description;
        
        await db.updateRole(input.id, updateData);
        return { success: true };
      }),
    
    // Delete role
    deleteRole: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: roles.manage required');
        }
        
        const role = await db.getRoleById(input.id);
        if (!role) {
          throw new Error('Role not found');
        }
        
        if (role.isSystem) {
          throw new Error('Cannot delete system roles');
        }
        
        await db.deleteRole(input.id);
        return { success: true };
      }),
    
    // Set role permissions
    setRolePermissions: protectedProcedure
      .input(z.object({
        roleId: z.number(),
        permissionIds: z.array(z.number()),
      }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: roles.manage required');
        }
        
        await db.setRolePermissions(input.roleId, input.permissionIds);
        return { success: true };
      }),
    
    // Seed default roles and permissions
    seedDefaults: protectedProcedure.mutation(async ({ ctx }) => {
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
      // Allow if user is legacy admin or has permission
      if (!hasPermission && ctx.user!.role !== 'admin') {
        throw new Error('Permission denied: roles.manage required');
      }

      await db.seedRolesAndPermissions();
      return { success: true };
    }),

    // Seed ALL defaults (roles, permissions, visit types, locations)
    seedAll: protectedProcedure.mutation(async ({ ctx }) => {
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
      // Allow if user is legacy admin or has permission
      if (!hasPermission && ctx.user!.role !== 'admin') {
        throw new Error('Permission denied: roles.manage required');
      }

      const result = await db.seedAllDefaults();

      // Also ensure the current admin user has the proper roleId
      if (ctx.user!.role === 'admin') {
        const adminRole = await db.getRoleByName('Admin');
        if (adminRole) {
          await db.setUserRole(ctx.user!.id, adminRole.id);
        }
      }

      return result;
    }),

    // Fix admin user roleId (in case they logged in before roles were seeded)
    fixAdminRoleId: protectedProcedure.mutation(async ({ ctx }) => {
      // Check legacy role OR new permission system
      const hasRolesManage = await db.userHasPermission(ctx.user!.id, 'roles.manage');
      const hasUsersManage = await db.userHasPermission(ctx.user!.id, 'users.manage');
      const isLegacyAdmin = ctx.user!.role === 'admin';

      if (!isLegacyAdmin && !hasRolesManage && !hasUsersManage) {
        throw new Error('Only admin users can fix their role');
      }

      // Ensure roles exist
      await db.seedRolesAndPermissions();

      // Get admin role and assign it
      const adminRole = await db.getRoleByName('Admin');
      if (!adminRole) {
        throw new Error('Admin role not found');
      }

      await db.setUserRole(ctx.user!.id, adminRole.id);

      // Also fix the legacy role field to ensure consistency
      await db.updateUserLegacyRole(ctx.user!.id, 'admin');

      return { success: true, roleId: adminRole.id };
    }),

    // Check if user has a specific permission
    hasPermission: protectedProcedure
      .input(z.object({ permissionCode: z.string() }))
      .query(async ({ ctx, input }) => {
        return db.userHasPermission(ctx.user!.id, input.permissionCode);
      }),
    
    // ============ INVITE LINKS ============
    
    // Create invite link
    createInviteLink: protectedProcedure
      .input(z.object({
        roleId: z.number().optional(),
        expiresInHours: z.number().min(1).max(720).default(24), // 1 hour to 30 days
      }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: users.manage required');
        }
        
        // Generate a secure random token
        const token = uuidv4().replace(/-/g, '') + uuidv4().replace(/-/g, '').slice(0, 16);
        const expiresAt = new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000);
        
        const link = await db.createInviteLink({
          token,
          createdById: ctx.user!.id,
          roleId: input.roleId || null,
          expiresAt,
        });
        
        return link;
      }),
    
    // Get all invite links
    listInviteLinks: protectedProcedure.query(async ({ ctx }) => {
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
      if (!hasPermission) {
        throw new Error('Permission denied: users.manage required');
      }
      
      const links = await db.getAllInviteLinks();
      const users = await db.getAllUsers();
      const roles = await db.getAllRoles();
      
      // Enrich with creator and role names
      return links.map(link => ({
        ...link,
        createdByName: users.find(u => u.id === link.createdById)?.name || 'Unknown',
        roleName: link.roleId ? roles.find(r => r.id === link.roleId)?.name || 'User' : 'User',
        usedByName: link.usedById ? users.find(u => u.id === link.usedById)?.name || 'Unknown' : null,
        isExpired: new Date(link.expiresAt) < new Date(),
        isUsed: !!link.usedAt,
      }));
    }),
    
    // Delete invite link
    deleteInviteLink: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: users.manage required');
        }
        
        await db.deleteInviteLink(input.id);
        return { success: true };
      }),
    
    // Validate invite link (public - for signup page)
    validateInviteLink: publicProcedure
      .input(z.object({ token: z.string() }))
      .query(async ({ input }) => {
        const link = await db.getValidInviteLink(input.token);
        if (!link) {
          return { valid: false, roleName: null };
        }
        
        const roles = await db.getAllRoles();
        const roleName = link.roleId ? roles.find(r => r.id === link.roleId)?.name || 'User' : 'User';
        
        return { valid: true, roleName };
      }),
    
    // Bulk import users from CSV data
    bulkImport: protectedProcedure
      .input(z.object({
        rows: z.array(z.object({
          name: z.string().min(1),
          email: z.string().email(),
          role: z.string().optional(), // 'Admin' or 'User'
          password: z.string().min(6).optional(), // Optional - if provided, user will be active with this password
        })),
      }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        if (!hasPermission) {
          throw new Error('Permission denied: users.manage required');
        }
        
        return db.bulkImportUsers(input.rows);
      }),
  }),
  
  // ============ CLINIC SETTINGS ============
  clinicSettings: router({
    // Get clinic settings
    get: protectedProcedure.query(async () => {
      return db.getClinicSettings();
    }),
    
    // Update clinic settings (admin only)
    update: protectedProcedure
      .input(z.object({
        clinicName: z.string().min(1),
        clinicPhoneNumber: z.string().min(1),
        clinicEmail: z.string().email().optional().or(z.literal('')),
        // Branding fields
        clinicLogoUrl: z.string().optional(),
        clinicPrimaryColor: z.string().optional(),
        clinicAddress: z.string().optional(),
        clinicWebsite: z.string().optional(),
        // SMS templates
        formsMessageTemplateEn: z.string().optional(),
        formsMessageTemplateEs: z.string().optional(),
        // Email templates
        formsEmailSubjectEn: z.string().optional(),
        formsEmailSubjectEs: z.string().optional(),
        formsEmailTemplateEn: z.string().optional(),
        formsEmailTemplateEs: z.string().optional(),
        // Rich HTML email templates
        emailHeaderHtml: z.string().optional(),
        emailFooterHtml: z.string().optional(),
        emailStylesCss: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const hasPermission = await db.userHasPermission(ctx.user!.id, 'settings.manage');
        if (!hasPermission && ctx.user!.role !== 'admin') {
          throw new Error('Permission denied: settings.manage required');
        }
        
        return db.updateClinicSettings({
          clinicName: input.clinicName,
          clinicPhoneNumber: input.clinicPhoneNumber,
          clinicEmail: input.clinicEmail || undefined,
          // Branding fields
          clinicLogoUrl: input.clinicLogoUrl,
          clinicPrimaryColor: input.clinicPrimaryColor,
          clinicAddress: input.clinicAddress,
          clinicWebsite: input.clinicWebsite,
          // SMS templates
          formsMessageTemplateEn: input.formsMessageTemplateEn,
          formsMessageTemplateEs: input.formsMessageTemplateEs,
          // Email templates
          formsEmailSubjectEn: input.formsEmailSubjectEn,
          formsEmailSubjectEs: input.formsEmailSubjectEs,
          formsEmailTemplateEn: input.formsEmailTemplateEn,
          formsEmailTemplateEs: input.formsEmailTemplateEs,
          // Rich HTML email templates
          emailHeaderHtml: input.emailHeaderHtml,
          emailFooterHtml: input.emailFooterHtml,
          emailStylesCss: input.emailStylesCss,
        });
      }),
    
    // Preview message template with sample data
    previewTemplate: protectedProcedure
      .input(z.object({
        template: z.string(),
        language: z.enum(['en', 'es']).default('en'),
        type: z.enum(['sms', 'email']).default('sms'),
      }))
      .query(async ({ input }) => {
        const clinicSettings = await db.getClinicSettings();
        
        const sampleData: Record<string, string> = {
          '[patient_name]': input.language === 'es' ? 'María García' : 'Emma Rodriguez',
          '[patient_first_name]': input.language === 'es' ? 'María' : 'Emma',
          '[appointment_date]': input.language === 'es' ? '15 de enero de 2026' : 'January 15, 2026',
          '[appointment_time]': '10:30 AM',
          '[location]': 'Pasadena',
          '[location_address]': '123 Main St, Pasadena, CA 91101',
          '[form_link]': 'https://modulo.manus.space/forms/abc123',
          '[clinic_name]': clinicSettings.clinicName,
          '[clinic_phone]': clinicSettings.clinicPhoneNumber,
          '[clinic_email]': clinicSettings.clinicEmail || 'info@clinic.com',
        };
        
        let preview = input.template;
        for (const [key, value] of Object.entries(sampleData)) {
          preview = preview.replace(new RegExp(key.replace(/[\[\]]/g, '\\$&'), 'g'), value);
        }
        
        return { preview };
      }),
  }),
  
  // ============ AUDIT LOGS ============
  // HIPAA Compliance: Extended to include auth events and PHI access logging
  auditLogs: router({
    // Get all audit logs with filtering (admin only)
    list: protectedProcedure
      .input(z.object({
        entityType: z.enum(['patient', 'appointment', 'form', 'form_session', 'auth', 'system']).optional(),
        action: z.enum(['create', 'update', 'delete', 'send', 'complete', 'status_change', 'view', 'login', 'logout', 'login_failed']).optional(),
        actions: z.array(z.enum(['create', 'update', 'delete', 'send', 'complete', 'status_change', 'view', 'login', 'logout', 'login_failed'])).optional(),
        limit: z.number().min(1).max(500).default(100),
        offset: z.number().min(0).default(0),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        search: z.string().optional(),
      }))
      .query(async ({ ctx, input }) => {
        // Check admin permission - allow settings.manage, roles.manage, or users.manage
        const hasSettingsPermission = await db.userHasPermission(ctx.user!.id, 'settings.manage');
        const hasRolesPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
        const hasUsersPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        const isLegacyAdmin = ctx.user!.role === 'admin';
        if (!hasSettingsPermission && !hasRolesPermission && !hasUsersPermission && !isLegacyAdmin) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Permission denied: Admin access required' });
        }

        return db.getAuditLogs({
          entityType: input.entityType,
          action: input.action,
          actions: input.actions,
          limit: input.limit,
          offset: input.offset,
          startDate: input.startDate ? new Date(input.startDate) : undefined,
          endDate: input.endDate ? new Date(input.endDate) : undefined,
          search: input.search,
        });
      }),
    
    // Get audit log statistics for security dashboard (admin only)
    stats: protectedProcedure
      .query(async ({ ctx }) => {
        // Check admin permission - allow settings.manage, roles.manage, or users.manage
        const hasSettingsPermission = await db.userHasPermission(ctx.user!.id, 'settings.manage');
        const hasRolesPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
        const hasUsersPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        const isLegacyAdmin = ctx.user!.role === 'admin';
        if (!hasSettingsPermission && !hasRolesPermission && !hasUsersPermission && !isLegacyAdmin) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Permission denied: Admin access required' });
        }

        return db.getAuditLogStats();
      }),
    
    // Get audit logs for a specific patient
    byPatient: protectedProcedure
      .input(z.object({
        patientId: z.number(),
        limit: z.number().min(1).max(100).default(50),
      }))
      .query(async ({ ctx, input }) => {
        // Check admin permission - allow settings.manage, roles.manage, or users.manage
        const hasSettingsPermission = await db.userHasPermission(ctx.user!.id, 'settings.manage');
        const hasRolesPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
        const hasUsersPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        const isLegacyAdmin = ctx.user!.role === 'admin';
        if (!hasSettingsPermission && !hasRolesPermission && !hasUsersPermission && !isLegacyAdmin) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Permission denied: Admin access required' });
        }

        return db.getPatientAuditLogs(input.patientId, input.limit);
      }),
    
    // Get audit logs for a specific appointment
    byAppointment: protectedProcedure
      .input(z.object({
        appointmentId: z.number(),
        limit: z.number().min(1).max(100).default(50),
      }))
      .query(async ({ ctx, input }) => {
        // Check admin permission - allow settings.manage, roles.manage, or users.manage
        const hasSettingsPermission = await db.userHasPermission(ctx.user!.id, 'settings.manage');
        const hasRolesPermission = await db.userHasPermission(ctx.user!.id, 'roles.manage');
        const hasUsersPermission = await db.userHasPermission(ctx.user!.id, 'users.manage');
        const isLegacyAdmin = ctx.user!.role === 'admin';
        if (!hasSettingsPermission && !hasRolesPermission && !hasUsersPermission && !isLegacyAdmin) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Permission denied: Admin access required' });
        }

        return db.getAppointmentAuditLogs(input.appointmentId, input.limit);
      }),
  }),

  // ============ DROPBOX INTEGRATION ============
  dropbox: router({
    // Get Dropbox connection status
    connectionStatus: protectedProcedure.query(async () => {
      const dropboxClient = await getDropboxClient();
      if (!dropboxClient.isConfigured()) {
        return {
          connected: false,
          message: 'Dropbox not configured. Add DROPBOX_ACCESS_TOKEN to your environment variables.',
        };
      }

      const result = await dropboxClient.testConnection();
      return {
        connected: result.success,
        accountName: result.accountName,
        message: result.success
          ? `Connected to Dropbox as ${result.accountName}`
          : `Connection failed: ${result.error}`,
        error: result.error,
      };
    }),

    // Test upload to Dropbox
    testUpload: protectedProcedure.mutation(async () => {
      const dropboxClient = await getDropboxClient();
      if (!dropboxClient.isConfigured()) {
        return {
          success: false,
          error: 'Dropbox not configured',
        };
      }

      // Create a test file
      const testContent = Buffer.from(`Test upload from Pediatric Forms System at ${new Date().toISOString()}`);
      const result = await dropboxClient.uploadFile(
        '/PatientForms/_test/connection_test.txt',
        testContent
      );

      return result;
    }),
  }),

  // ============ KIOSK ROUTER ============
  kiosk: router({
    // Start a kiosk session (staff login)
    startSession: protectedProcedure
      .input(z.object({
        locationId: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        const session = await db.createKioskSession({
          userId: ctx.user!.id,
          locationId: input.locationId,
        });
        
        if (!session) {
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Failed to create kiosk session' });
        }
        
        return { sessionToken: session.sessionToken };
      }),

    // Get current kiosk session by token (public - for kiosk UI)
    getSession: publicProcedure
      .input(z.object({
        sessionToken: z.string(),
      }))
      .query(async ({ input }) => {
        const session = await db.getKioskSessionByToken(input.sessionToken);
        
        if (!session) {
          return null;
        }
        
        // Update activity timestamp
        await db.updateKioskSessionActivity(session.id);
        
        return {
          id: session.id,
          location: session.location,
          staffName: session.user.name || 'Staff',
          expiresAt: session.expiresAt,
        };
      }),

    // End kiosk session (requires re-authentication)
    endSession: protectedProcedure
      .input(z.object({
        sessionToken: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        const session = await db.getKioskSessionByToken(input.sessionToken);
        
        if (!session) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Session not found' });
        }
        
        // Verify the user ending the session is the one who started it
        if (session.userId !== ctx.user!.id) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'You can only end your own kiosk session' });
        }
        
        await db.endKioskSession(session.id);
        return { success: true };
      }),

    // Patient lookup by name and DOB (public - for kiosk)
    findPatient: publicProcedure
      .input(z.object({
        sessionToken: z.string(),
        firstName: z.string().min(1),
        lastName: z.string().min(1),
        dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      }))
      .query(async ({ input }) => {
        // Verify session is valid
        const session = await db.getKioskSessionByToken(input.sessionToken);
        if (!session) {
          throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Invalid kiosk session' });
        }
        
        await db.updateKioskSessionActivity(session.id);
        
        const patients = await db.findPatientsForKiosk({
          firstName: input.firstName,
          lastName: input.lastName,
          dateOfBirth: input.dateOfBirth,
        });
        
        return patients;
      }),

    // Get patient's appointments for today at kiosk location
    getPatientAppointments: publicProcedure
      .input(z.object({
        sessionToken: z.string(),
        patientId: z.number(),
      }))
      .query(async ({ input }) => {
        // Verify session is valid
        const session = await db.getKioskSessionByToken(input.sessionToken);
        if (!session) {
          throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Invalid kiosk session' });
        }
        
        await db.updateKioskSessionActivity(session.id);
        
        const appointments = await db.getPatientAppointmentsForKiosk({
          patientId: input.patientId,
          locationId: session.locationId,
        });
        
        return appointments;
      }),

    // Get patient contacts for phone selection
    getPatientContacts: publicProcedure
      .input(z.object({
        sessionToken: z.string(),
        patientId: z.number(),
      }))
      .query(async ({ input }) => {
        // Verify session is valid
        const session = await db.getKioskSessionByToken(input.sessionToken);
        if (!session) {
          throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Invalid kiosk session' });
        }
        
        await db.updateKioskSessionActivity(session.id);
        
        const contacts = await db.getPatientContactsForKiosk(input.patientId);
        return contacts;
      }),

    // Start check-in process - get or create form session
    startCheckIn: publicProcedure
      .input(z.object({
        sessionToken: z.string(),
        patientId: z.number(),
        appointmentId: z.number(),
        method: z.enum(['kiosk_forms', 'sent_to_phone']),
        // For sent_to_phone method
        contactId: z.number().optional(),
        newPhone: z.string().optional(),
        newPhoneRelationship: z.enum(['self', 'mother', 'father', 'guardian', 'grandparent', 'sibling', 'other']).optional(),
      }))
      .mutation(async ({ input }) => {
        // Verify session is valid
        const session = await db.getKioskSessionByToken(input.sessionToken);
        if (!session) {
          throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Invalid kiosk session' });
        }
        
        await db.updateKioskSessionActivity(session.id);
        
        // Get or create form session for the appointment
        const formSession = await db.getOrCreateFormSessionForKiosk({
          patientId: input.patientId,
          appointmentId: input.appointmentId,
        });
        
        if (!formSession) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'No forms configured for this visit type' });
        }
        
        let contactId = input.contactId;
        let phoneNumber: string | undefined;
        
        // Handle phone number for sent_to_phone method
        if (input.method === 'sent_to_phone') {
          if (input.newPhone && input.newPhoneRelationship) {
            // Check if this phone already exists
            const existingContact = await db.checkExistingContact({
              patientId: input.patientId,
              phone: input.newPhone,
            });
            
            if (existingContact) {
              contactId = existingContact.id;
              phoneNumber = existingContact.phone || undefined;
            } else {
              // Add new contact
              const newContact = await db.addPatientContactFromKiosk({
                patientId: input.patientId,
                phone: input.newPhone,
                relationship: input.newPhoneRelationship,
              });
              if (newContact) {
                contactId = newContact.id;
                phoneNumber = newContact.phone || undefined;
              }
            }
          } else if (contactId) {
            // Get phone from existing contact
            const contacts = await db.getPatientContactsForKiosk(input.patientId);
            const contact = contacts.find(c => c.id === contactId);
            phoneNumber = contact?.phone || undefined;
          }
          
          if (!phoneNumber) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: 'Phone number required for SMS' });
          }
          
          // Send SMS with form link
          const baseUrl = process.env.VITE_APP_URL || 'https://modulo.manus.space';
          const formLink = `${baseUrl}/forms/${formSession.accessToken}`;
          
          // Get patient info for message
          const patient = await db.getPatientById(input.patientId);
          const clinicSettings = await db.getClinicSettings();
          
          const message = `Hi ${patient?.firstName || 'there'}! Please complete your check-in forms for your appointment today at ${session.location.name}: ${formLink}`;

          try {
            await queueSms({
              phoneNumber,
              message,
              priority: 2, // High priority for kiosk check-ins (patient is waiting)
              patientId: input.patientId,
              appointmentId: input.appointmentId,
              messageType: 'form_link',
            });
          } catch (error) {
            console.error('[Kiosk] Failed to queue SMS:', error);
            // Don't fail the check-in, just log the error
          }
        }
        
        // Create check-in record
        const checkIn = await db.createKioskCheckIn({
          kioskSessionId: session.id,
          patientId: input.patientId,
          appointmentId: input.appointmentId,
          checkInMethod: input.method,
          phoneNumberUsed: phoneNumber,
          contactId,
          formSessionId: formSession.id,
        });
        
        return {
          checkInId: checkIn?.id,
          formSessionToken: formSession.accessToken,
          method: input.method,
        };
      }),

    // Mark check-in as complete (called when forms are done)
    completeCheckIn: publicProcedure
      .input(z.object({
        sessionToken: z.string(),
        checkInId: z.number(),
      }))
      .mutation(async ({ input }) => {
        // Verify session is valid
        const session = await db.getKioskSessionByToken(input.sessionToken);
        if (!session) {
          throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Invalid kiosk session' });
        }
        
        await db.updateKioskCheckInStatus({
          checkInId: input.checkInId,
          status: 'forms_completed',
        });
        
        return { success: true };
      }),

    // ==================== Analytics Endpoints ====================
    
    // Get kiosk analytics summary
    getAnalytics: protectedProcedure
      .input(z.object({
        locationId: z.number().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      }))
      .query(async ({ input }) => {
        const params: { locationId?: number; startDate?: Date; endDate?: Date } = {};
        
        if (input.locationId) params.locationId = input.locationId;
        if (input.startDate) params.startDate = new Date(input.startDate);
        if (input.endDate) params.endDate = new Date(input.endDate);
        
        return await db.getKioskAnalytics(params);
      }),

    // Get check-in trends over time
    getTrends: protectedProcedure
      .input(z.object({
        locationId: z.number().optional(),
        days: z.number().optional().default(30),
      }))
      .query(async ({ input }) => {
        return await db.getKioskCheckInTrends({
          locationId: input.locationId,
          days: input.days,
        });
      }),

    // Get analytics by location
    getAnalyticsByLocation: protectedProcedure
      .query(async () => {
        return await db.getKioskAnalyticsByLocation();
      }),

    // ==================== Device Management Endpoints ====================
    
    // Get all active kiosk sessions (admin)
    getActiveSessions: protectedProcedure
      .query(async () => {
        return await db.getActiveKioskSessions();
      }),

    // Get kiosk session stats
    getSessionStats: protectedProcedure
      .query(async () => {
        return await db.getKioskSessionStats();
      }),

    // Remotely end a kiosk session (admin)
    endSessionRemotely: protectedProcedure
      .input(z.object({
        sessionId: z.number(),
      }))
      .mutation(async ({ ctx, input }) => {
        // Check if user has admin role
        if (ctx.user?.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Only admins can remotely end kiosk sessions' });
        }
        
        await db.endKioskSessionById(input.sessionId);
        return { success: true };
      }),
  }),
});
export type AppRouter = typeof appRouter;
