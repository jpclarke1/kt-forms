import { eq, and, or, like, gte, lte, lt, gt, desc, asc, sql, inArray, isNull, isNotNull, ne } from "drizzle-orm";
import { hashPassword } from "./services/standaloneAuth";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import postgres from "postgres";
import { Pool } from "pg";
import { 
  InsertUser, users, 
  patients, InsertPatient, Patient,
  contactInformation, InsertContactInformation, ContactInformation,
  appointments, InsertAppointment, Appointment,
  formsSent, InsertFormsSent, FormsSent,
  consentHistory, InsertConsentHistory, ConsentHistory,
  signNowTemplates, InsertSignNowTemplate, SignNowTemplate,
  smsDelivery, InsertSmsDelivery, SmsDelivery,
  locations, InsertLocation, Location,
  // Document Management System tables
  visitTypes, InsertVisitType, VisitType,
  documents, InsertDocument, Document,
  documentFields, InsertDocumentField, DocumentField,
  documentScoringConfigs, InsertDocumentScoringConfig, DocumentScoringConfig,
  documentGroups, InsertDocumentGroup, DocumentGroup,
  documentGroupItems, InsertDocumentGroupItem, DocumentGroupItem,
  formPackets, InsertFormPacket, FormPacket,
  patientFormSessions, InsertPatientFormSession, PatientFormSession,
  patientFormResponses, InsertPatientFormResponse, PatientFormResponse,
  patientFileUploads, InsertPatientFileUpload, PatientFileUpload,
  completedFormPdfs, InsertCompletedFormPdf, CompletedFormPdf,
  documentCompletionStatus, InsertDocumentCompletionStatus, DocumentCompletionStatus,
  // User Management System tables
  roles, InsertRole, Role,
  permissions, InsertPermission, Permission,
  rolePermissions, InsertRolePermission, RolePermission,
  inviteLinks, InsertInviteLink, InviteLink,
  // Messages table for local storage
  messages, InsertMessage, Message,
  // Appointment-based form management tables
  formLinkSends, InsertFormLinkSend, FormLinkSend,
  sessionDocumentGroups, InsertSessionDocumentGroup, SessionDocumentGroup,
  // Automated messaging tables
  messageTemplates, InsertMessageTemplate, MessageTemplate,
  reminderSettings, InsertReminderSettings, ReminderSettings,
  recallCampaigns, InsertRecallCampaign, RecallCampaign,
  recallCampaignPatients, InsertRecallCampaignPatient, RecallCampaignPatient,
  sentMessages, InsertSentMessage, SentMessage,
  appointmentReminderLog, InsertAppointmentReminderLog, AppointmentReminderLog,
  gotoOAuthTokens, InsertGotoOAuthToken, GotoOAuthToken,
  clinicSettings, InsertClinicSettings, ClinicSettings,
  userPatientInteractions, InsertUserPatientInteraction, UserPatientInteraction,
  auditLogs, InsertAuditLog, AuditLog,
  auditLogArchives, InsertAuditLogArchive, AuditLogArchive,
  // Kiosk tables
  kioskSessions, InsertKioskSession, KioskSession,
  kioskCheckIns, InsertKioskCheckIn, KioskCheckIn,
  // SMS Queue
  smsQueue, InsertSmsQueueItem, SmsQueueItem
} from "../drizzle/schema";
import { ENV } from './_core/env';
import { v4 as uuidv4 } from 'uuid';
import { startOfDayLA, addDaysLA } from '../shared/timezone';
import { normalizeAndValidatePhone, validateEmail } from '../shared/validation';

let _db: ReturnType<typeof drizzlePostgres> | ReturnType<typeof drizzleNodePg> | null = null;
let _pool: Pool | null = null;
let _client: ReturnType<typeof postgres> | null = null;
let _rolesSeeded = false;

/**
 * Reset the database connection - useful when connection becomes stale
 * Call this if queries start failing after a hot reload
 */
export async function resetDbConnection(): Promise<void> {
  console.log("[Database] Resetting connection...");
  if (_pool) {
    try { await _pool.end(); } catch (e) { /* ignore */ }
    _pool = null;
  }
  if (_client) {
    try { await _client.end(); } catch (e) { /* ignore */ }
    _client = null;
  }
  _db = null;
  console.log("[Database] Connection reset complete");
}

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    const start = Date.now();
    try {
      const dbUrl = process.env.DATABASE_URL;
      const isServerless = !!process.env.VERCEL || !!process.env.AWS_LAMBDA_FUNCTION_NAME;
      const isSupabase = dbUrl.includes('supabase');
      const isLightsail = dbUrl.includes('rds.amazonaws.com') || dbUrl.includes('lightsail');

      const isLocalhost = dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1');

      // Parse sslmode from URL if present
      const urlParams = new URL(dbUrl).searchParams;
      const sslmodeParam = urlParams.get('sslmode');
      const requiresSSL = !isLocalhost && (isLightsail || isSupabase || !sslmodeParam || sslmodeParam !== 'disable');

      console.log("[Database] Connecting...", {
        isServerless,
        isSupabase,
        isLocalhost,
        isLightsail,
        sslmodeParam,
        requiresSSL,
        host: dbUrl.split('@')[1]?.split('/')[0] || 'unknown'
      });

      if (isServerless && !isLocalhost) {
        // Vercel/serverless - use node-postgres (pg) with explicit SSL
        console.log("[Database] Using node-postgres driver with SSL");
        _pool = new Pool({
          connectionString: dbUrl,
          ssl: requiresSSL ? { rejectUnauthorized: false } : false,
          max: 1,
        });
        _db = drizzleNodePg({ client: _pool });
      } else if (isLocalhost) {
        // Local development with localhost DB - use postgres.js, no SSL
        console.log("[Database] Using postgres.js driver (localhost, no SSL)");
        _client = postgres(dbUrl, {
          max: 1,
          idle_timeout: 0,
          connect_timeout: 15,
          prepare: false,
          connection: { application_name: 'ktforms-local' },
        });
        _db = drizzlePostgres(_client);
      } else {
        // Non-serverless cloud (e.g., local dev connecting to remote DB, VPS)
        // Use postgres.js with SSL for AWS Lightsail/RDS
        console.log("[Database] Using postgres.js driver (cloud, SSL:", requiresSSL, ")");
        _client = postgres(dbUrl, {
          ssl: requiresSSL ? { rejectUnauthorized: false } : false,
          max: 1,
          idle_timeout: 0,
          connect_timeout: 15,
          prepare: false,
          connection: { application_name: 'ktforms-cloud' },
        });
        _db = drizzlePostgres(_client);
      }
      console.log(`[Database] Client created in ${Date.now() - start}ms`);

      // Skip auto-seeding on startup to avoid timeout crashes
      // Roles/permissions should already exist in the database
      // Use Settings > "Seed All Defaults" button if needed
      _rolesSeeded = true;

      // Run initialization in background (non-blocking) to avoid crashes
      if (!isServerless) {
        initializeRolesAndPermissions().catch(err => {
          console.warn("[Database] Background role init failed (non-fatal):", err?.message || err);
        });
      }
    } catch (error) {
      console.warn(`[Database] Failed to connect after ${Date.now() - start}ms:`, error);
      _db = null;
    }
  }
  return _db;
}

// Helper to add timeout to a promise
function withTimeout<T>(promise: Promise<T>, ms: number, errorMsg: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(errorMsg)), ms))
  ]);
}

// Initialize roles and permissions on first database connection
// NOTE: Visit types and locations are NOT auto-seeded to avoid Vercel timeouts
// Use the "Seed All Defaults" button in Settings to seed them manually
export async function initializeRolesAndPermissions() {
  if (!_db) return;

  try {
    // Always sync roles and permissions to ensure new permissions are applied
    // The seed function is idempotent - safe to run multiple times
    console.log("[Database] Syncing roles and permissions...");
    await inlineSeeedRolesAndPermissions(_db);
    // Clear the user role cache after syncing to ensure fresh permissions are used
    clearUserRoleCache();
    console.log("[Database] Roles and permissions synced successfully");

    // NOTE: Visit types and locations are seeded via Settings > "Seed All Defaults" button
    // to avoid Vercel serverless function timeouts (30 second limit)
  } catch (err: any) {
    console.warn("[Database] Role initialization skipped:", err?.message || err);
  }
}

// Inline seeding function to avoid hoisting issues
async function inlineSeeedRolesAndPermissions(db: any) {
  // Define all permissions
  const allPermissions = [
    // Settings
    { code: 'settings.view', name: 'View Settings', description: 'Access settings page', category: 'settings' },
    { code: 'settings.edit', name: 'Edit Settings', description: 'Modify system settings', category: 'settings' },
    { code: 'settings.visit_types', name: 'Manage Visit Types', description: 'Add, edit, delete visit types', category: 'settings' },
    { code: 'settings.locations', name: 'Manage Locations', description: 'Add, edit, delete locations', category: 'settings' },
    { code: 'settings.integrations', name: 'Manage Integrations', description: 'Configure SignNow, GoTo, etc.', category: 'settings' },
    // Patients
    { code: 'patients.view', name: 'View Patients', description: 'View patient list and details', category: 'patients' },
    { code: 'patients.create', name: 'Create Patients', description: 'Add new patients', category: 'patients' },
    { code: 'patients.edit', name: 'Edit Patients', description: 'Modify patient information', category: 'patients' },
    { code: 'patients.delete', name: 'Delete Patients', description: 'Remove patients from system', category: 'patients' },
    { code: 'patients.archive', name: 'Archive Patients', description: 'Archive/inactivate patients', category: 'patients' },
    // Forms
    { code: 'forms.view', name: 'View Forms', description: 'View form submissions and status', category: 'forms' },
    { code: 'forms.send', name: 'Send Forms', description: 'Send forms to patients', category: 'forms' },
    { code: 'forms.flag', name: 'Flag Forms', description: 'Mark forms for review', category: 'forms' },
    // Documents
    { code: 'documents.view', name: 'View Documents', description: 'View document templates', category: 'documents' },
    { code: 'documents.upload', name: 'Upload Documents', description: 'Upload new document templates', category: 'documents' },
    { code: 'documents.edit', name: 'Edit Documents', description: 'Modify document fields and settings', category: 'documents' },
    { code: 'documents.delete', name: 'Delete Documents', description: 'Remove document templates', category: 'documents' },
    // Form Packets
    { code: 'form_packets.view', name: 'View Form Packets', description: 'View form packet configurations', category: 'form_packets' },
    { code: 'form_packets.create', name: 'Create Form Packets', description: 'Create new form packets', category: 'form_packets' },
    { code: 'form_packets.edit', name: 'Edit Form Packets', description: 'Modify form packets', category: 'form_packets' },
    { code: 'form_packets.delete', name: 'Delete Form Packets', description: 'Remove form packets', category: 'form_packets' },
    // Completed Forms
    { code: 'completed_forms.view', name: 'View Completed Forms', description: 'View and download completed forms', category: 'completed_forms' },
    // Users
    { code: 'users.view', name: 'View Users', description: 'View user list', category: 'users' },
    { code: 'users.manage', name: 'Manage Users', description: 'Change user roles and status', category: 'users' },
    { code: 'roles.manage', name: 'Manage Roles', description: 'Create, edit, delete roles and permissions', category: 'users' },
  ];

  // Create permissions if they don't exist (with conflict handling)
  for (const perm of allPermissions) {
    try {
      const existing = await db.select().from(permissions).where(eq(permissions.code, perm.code)).limit(1);
      if (existing.length === 0) {
        await db.insert(permissions).values(perm);
      }
    } catch (e: any) {
      // Ignore duplicate key errors, log others
      if (!e.message?.includes('duplicate') && !e.message?.includes('unique')) {
        console.warn(`[Database] Failed to create permission ${perm.code}:`, e.message);
      }
    }
  }

  // Create Admin role if it doesn't exist
  let adminRoleResult = await db.select().from(roles).where(eq(roles.name, 'Admin')).limit(1);
  let adminRole = adminRoleResult[0];
  if (!adminRole) {
    const [created] = await db.insert(roles).values({
      name: 'Admin',
      description: 'Full system access - can manage all settings, users, and documents',
      isSystem: true,
    }).returning();
    adminRole = created;
  }

  // Create User role if it doesn't exist
  let userRoleResult = await db.select().from(roles).where(eq(roles.name, 'User')).limit(1);
  let userRole = userRoleResult[0];
  if (!userRole) {
    const [created] = await db.insert(roles).values({
      name: 'User',
      description: 'Basic access - can manage patients and send forms',
      isSystem: true,
    }).returning();
    userRole = created;
  }

  // Get all permission IDs
  const allPerms = await db.select().from(permissions);
  const allPermIds = allPerms.map(p => p.id);

  // Admin gets all permissions - clear existing and add all
  try {
    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, adminRole.id));
    if (allPermIds.length > 0) {
      await db.insert(rolePermissions).values(
        allPermIds.map(permissionId => ({ roleId: adminRole.id, permissionId }))
      );
    }
  } catch (e: any) {
    // Ignore errors - permissions may already exist
  }

  // User gets limited permissions (no access to Documents or Form Packets)
  const userPermCodes = [
    'patients.view', 'patients.create', 'patients.edit', 'patients.delete',
    'forms.view', 'forms.send', 'forms.flag',
    'completed_forms.view',
  ];
  const userPermIds = allPerms.filter(p => userPermCodes.includes(p.code)).map(p => p.id);

  try {
    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, userRole.id));
    if (userPermIds.length > 0) {
      await db.insert(rolePermissions).values(
        userPermIds.map(permissionId => ({ roleId: userRole.id, permissionId }))
      );
    }
  } catch (e: any) {
    // Ignore errors - permissions may already exist
  }
}

// Inline visit types seeding function to avoid hoisting issues
async function inlineSeedVisitTypes(db: any) {
  const defaultTypes: Array<{
    code: string;
    name: string;
    description: string;
    category: 'well_visit' | 'sick_visit' | 'follow_up' | 'shot_visit' | 'telehealth' | 'other' | 'no_forms';
    sortOrder: number;
  }> = [
    // Well Visits - Developmental Screenings
    { code: '1 WK VISIT', name: '1 Week Developmental Screening', description: '1 Week Developmental Screening', category: 'well_visit', sortOrder: 1 },
    { code: '2 WK VISIT', name: '2 Week Developmental Screening', description: '2 Week Developmental Screening', category: 'well_visit', sortOrder: 2 },
    { code: 'NEWBORN', name: 'NEWBORN VISIT', description: 'Newborn Well Visit', category: 'well_visit', sortOrder: 3 },
    // Well Visits - Monthly Checkups (abbreviated list for inline)
    { code: 'NEW 1M', name: 'NEW PT 1 MONTH CHECKUP', description: '1 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 4 },
    { code: 'EST 1M', name: 'EST PT 1 MONTH CHECKUP', description: '1 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 5 },
    { code: 'NEW 2M', name: 'NEW PT 2 MONTH CHECKUP', description: '2 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 6 },
    { code: 'EST 2M', name: 'EST PT 2 MONTH CHECKUP', description: '2 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 7 },
    { code: 'NEW 4M', name: 'NEW PT 4 MONTH CHECKUP', description: '4 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 8 },
    { code: 'EST 4M', name: 'EST PT 4 MONTH CHECKUP', description: '4 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 9 },
    { code: 'NEW 6M', name: 'NEW PT 6 MONTH CHECKUP', description: '6 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 10 },
    { code: 'EST 6M', name: 'EST PT 6 MONTH CHECKUP', description: '6 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 11 },
    { code: '9M Well', name: '9 months Well Visit', description: '9 Month Well Visit', category: 'well_visit', sortOrder: 12 },
    { code: 'NEW 12 M', name: 'NEW PT 12 MONTH CHECK UP', description: '12 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 13 },
    { code: 'EST 12 M', name: 'EST PT 12 MONTH CHECK UP', description: '12 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 14 },
    { code: 'NEW15 M', name: 'NEW PT 15 MONTH CHECK UP', description: '15 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 15 },
    { code: 'EST 15 M', name: 'EST PT 15 MONTH CHECK UP', description: '15 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 16 },
    { code: 'NEW 18 M', name: 'NEW 18 MONTHS', description: '18 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 17 },
    { code: '18M well', name: '18 month Well Visit', description: '18 Month Well Visit', category: 'well_visit', sortOrder: 18 },
    { code: 'NEW 2Y', name: 'NEW PT 2 Year Well Visit', description: '2 Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 19 },
    { code: 'EST 2Y', name: 'EST PT 2 Year Well Visit', description: '2 Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 20 },
    { code: '30M Wel', name: '30 Months Well Visit', description: '30 Month Well Visit', category: 'well_visit', sortOrder: 21 },
    { code: 'NEW 3-4 YR', name: 'NEW PT 3-4 YR CHECK UP', description: '3-4 Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 22 },
    { code: 'EST 3-4 YR', name: 'EST PT 3-4 YR CHECK UP', description: '3-4 Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 23 },
    { code: 'NEW 5-8 YR', name: 'NEW PT 5-8 YR CHECK UPS', description: '5-8 Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 24 },
    { code: 'EST 5-8YR', name: 'EST PT 5-8 YR CHECK UP', description: '5-8 Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 25 },
    { code: 'NEW 9-11YR', name: 'NEW PT 9-11 YR CHECK UP', description: '9-11 Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 26 },
    { code: 'EST 9-11YR', name: 'EST PT 9-11 YR CHECK UP', description: '9-11 Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 27 },
    { code: 'NEW 12-17Y', name: 'NEW PT 12-17 YR CHECK UP', description: '12-17 Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 28 },
    { code: 'EST 12-17Y', name: 'EST PT 12-17 YR CHECK UP', description: '12-17 Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 29 },
    { code: 'NEW 18-21Y', name: 'NEW PT OVER 18 YR CHECK UP', description: '18+ Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 30 },
    { code: 'EST 18-21Y', name: 'EST PT 18 AND OVER CHECK UP', description: '18+ Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 31 },
    { code: 'ADULT WELL', name: 'ADULT WELL EXAM', description: 'Adult Annual Physical', category: 'well_visit', sortOrder: 32 },
    { code: 'KTMGF WELL', name: 'WELL VISIT', description: 'Well Visit', category: 'well_visit', sortOrder: 33 },
    { code: 'IHA', name: 'INITIAL HEALTH ASSESSMENT', description: 'Initial Health Assessment', category: 'well_visit', sortOrder: 34 },
    // Sick Visits
    { code: 'ADULT SICK', name: 'ADULT SICK VISIT', description: 'Adult Sick Visit', category: 'sick_visit', sortOrder: 40 },
    { code: 'EST-SICK', name: 'SICK ESTABLISHED PATIENT', description: 'Sick Visit (Established Patient)', category: 'sick_visit', sortOrder: 41 },
    { code: 'KTMGF SICK', name: 'SICK VIST', description: 'Sick Visit', category: 'sick_visit', sortOrder: 42 },
    { code: 'NEWSICK', name: 'NEW PATIENT SICK VISIT', description: 'Sick Visit (New Patient)', category: 'sick_visit', sortOrder: 43 },
    { code: 'WALKIN', name: 'WALK IN SICK VISIT', description: 'Walk-In Sick Visit', category: 'sick_visit', sortOrder: 45 },
    // Follow Up Visits
    { code: 'ADULT F/U', name: 'FOLLOW UP (ADULT)', description: 'Adult Follow-Up', category: 'follow_up', sortOrder: 50 },
    { code: 'F/U', name: 'Follow Up Visit', description: 'Follow-Up Visit', category: 'follow_up', sortOrder: 53 },
    { code: 'KTMGF F UP', name: 'FOLLOW UP', description: 'Follow-Up Visit', category: 'follow_up', sortOrder: 54 },
    // Shot Visits
    { code: 'FLUSHOT', name: 'FLU SHOT VISIT', description: 'Flu Vaccination', category: 'shot_visit', sortOrder: 63 },
    { code: 'SHOT VISIT', name: 'SHOT VISIT', description: 'Vaccination Visit', category: 'shot_visit', sortOrder: 64 },
    // Telehealth Visits
    { code: 'NEWTELE', name: 'INITIAL TELEHEALTH VISIT', description: 'Initial Telehealth Visit', category: 'telehealth', sortOrder: 71 },
    { code: 'TELEVST', name: 'TELEHEALTH VISIT', description: 'Telehealth Visit', category: 'telehealth', sortOrder: 73 },
    // Other Visit Types
    { code: 'SPORTS', name: 'SPORTS PHYSICAL', description: 'Sports Physical', category: 'other', sortOrder: 92 },
    { code: 'FORMS', name: 'FORMS TO BE FILLED OUT', description: 'Forms Completion', category: 'other', sortOrder: 85 },
  ];

  // Bulk check existing codes in one query
  const existingTypes = await db.select({ code: visitTypes.code }).from(visitTypes);
  const existingCodes = new Set(existingTypes.map(t => t.code));

  // Filter to only new types
  const newTypes = defaultTypes.filter(vt => !existingCodes.has(vt.code));

  // Bulk insert all new types at once
  if (newTypes.length > 0) {
    await db.insert(visitTypes).values(
      newTypes.map(vt => ({
        code: vt.code,
        name: vt.name,
        description: vt.description,
        category: vt.category,
        sortOrder: vt.sortOrder,
        isActive: true,
      }))
    );
  }
}

// Inline locations seeding function to avoid hoisting issues
async function inlineSeedLocations(db: any) {
  const defaultLocations = [
    { name: "Agoura Hills", address: "5115 Clareton Dr UNIT 150", city: "Agoura Hills", state: "CA", zipCode: "91301" },
    { name: "Arcadia", address: "16 E Huntington Dr", city: "Arcadia", state: "CA", zipCode: "91006" },
    { name: "Beverly Hills", address: "8733 Beverly Blvd # 200", city: "West Hollywood", state: "CA", zipCode: "90048" },
    { name: "Canyon Country", address: "20655 Soledad Canyon Rd Suite 25", city: "Canyon Country", state: "CA", zipCode: "91351" },
    { name: "Culver City", address: "3831 Hughes Ave #602", city: "Culver City", state: "CA", zipCode: "90232" },
    { name: "Downey", address: "8021 4th Street Suite J", city: "Downey", state: "CA", zipCode: "90241" },
    { name: "Glendale", address: "1530 E Chevy Chase Dr Ste 202", city: "Glendale", state: "CA", zipCode: "91206" },
    { name: "Hollywood", address: "5255 Sunset Blvd", city: "Los Angeles", state: "CA", zipCode: "90027" },
    { name: "La Canada", address: "1021 Foothill Blvd", city: "La Canada Flintridge", state: "CA", zipCode: "91011" },
    { name: "La Mirada", address: "12675 La Mirada Blvd #200", city: "La Mirada", state: "CA", zipCode: "90638" },
    { name: "Mission Hills", address: "10200 Sepulveda Blvd #220", city: "Mission Hills", state: "CA", zipCode: "91345" },
    { name: "Northridge", address: "8628 Reseda Blvd", city: "Northridge", state: "CA", zipCode: "91324" },
    { name: "Pasadena", address: "504 S Sierra Madre Blvd", city: "Pasadena", state: "CA", zipCode: "91107" },
    { name: "Pico Rivera", address: "8337 Telegraph Rd #119", city: "Pico Rivera", state: "CA", zipCode: "90660" },
    { name: "San Fernando", address: "777 Truman St. Suite 105", city: "San Fernando", state: "CA", zipCode: "91340" },
    { name: "Santa Monica", address: "2221 Lincoln Blvd #200", city: "Santa Monica", state: "CA", zipCode: "90404" },
    { name: "Tarzana", address: "18372 Clark St #226", city: "Tarzana", state: "CA", zipCode: "91356" },
    { name: "Torrance", address: "3524 Torrance Blvd Suite 101", city: "Torrance", state: "CA", zipCode: "90503" },
    { name: "Valencia", address: "24330 McBean Pkwy", city: "Valencia", state: "CA", zipCode: "91355" },
    { name: "Van Nuys", address: "14426 Gilmore St Suite B", city: "Van Nuys", state: "CA", zipCode: "91401" },
    { name: "West Hills", address: "7345 Medical Center Dr #400", city: "West Hills", state: "CA", zipCode: "91307" },
    { name: "Whittier", address: "13470 Telegraph Rd", city: "Whittier", state: "CA", zipCode: "90605" },
  ];

  // Bulk check existing locations in one query
  const existingLocs = await db.select({ name: locations.name }).from(locations);
  const existingNames = new Set(existingLocs.map(l => l.name));

  // Filter to only new locations
  const newLocs = defaultLocations.filter(loc => !existingNames.has(loc.name));

  // Bulk insert all new locations at once
  if (newLocs.length > 0) {
    await db.insert(locations).values(
      newLocs.map(loc => ({
        name: loc.name,
        address: loc.address,
        city: loc.city,
        state: loc.state,
        zipCode: loc.zipCode,
        isActive: true,
      }))
    );
  }
}

// ============ USER QUERIES ============
export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    // Get the default User role ID for new users
    let defaultUserRoleId: number | null = null;
    const userRoleResult = await db.select().from(roles).where(eq(roles.name, 'User')).limit(1);
    if (userRoleResult.length > 0) {
      defaultUserRoleId = userRoleResult[0].id;
    }
    // First, check if a user with this email already exists (to prevent duplicates)
    if (user.email) {
      const existingByEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, user.email.toLowerCase()))
        .limit(1);
      
      if (existingByEmail.length > 0) {
        const existingUser = existingByEmail[0];
        // If user exists with different openId, update the existing user instead of creating duplicate
        if (existingUser.openId !== user.openId) {
          console.log(`[Database] User with email ${user.email} already exists (ID: ${existingUser.id}), updating existing record with new openId`);
          await db.update(users)
            .set({
              openId: user.openId, // Update to new login method's openId
              lastSignedIn: new Date(),
              // Don't overwrite name if existing user has one
              ...(existingUser.name ? {} : { name: user.name }),
            })
            .where(eq(users.id, existingUser.id));
          return;
        }
      }
    }

    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    } else {
      // Default to 'user' role for all new users
      values.role = 'user';
      // Don't update role if user already exists (preserve existing role)
    }
    
    // Set roleId for new users (don't update existing users' roleId)
    if (defaultUserRoleId && user.openId !== ENV.ownerOpenId) {
      values.roleId = defaultUserRoleId;
    } else if (user.openId === ENV.ownerOpenId) {
      // Get admin role ID for owner
      const adminRoleResult = await db.select().from(roles).where(eq(roles.name, 'Admin')).limit(1);
      if (adminRoleResult.length > 0) {
        values.roleId = adminRoleResult[0].id;
      }
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onConflictDoUpdate({
      target: users.openId,
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// ============ PATIENT QUERIES ============
export async function createPatient(patient: InsertPatient): Promise<Patient> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(patients).values(patient).returning();
  return created;
}

export async function getPatientById(id: number): Promise<Patient | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(patients).where(eq(patients.id, id)).limit(1);
  return result[0];
}

export async function searchPatients(query: string): Promise<Patient[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const trimmedQuery = query.trim().toLowerCase();
  const searchTerm = `%${trimmedQuery}%`;
  
  // Check if query looks like a date (contains / or - and numbers)
  const isDateQuery = /\d{1,2}[\/\-]\d{1,2}[\/\-]?\d{0,4}/.test(trimmedQuery) || /\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}/.test(trimmedQuery);
  
  if (isDateQuery) {
    // Try to parse as date and search by DOB
    // Handle various date formats: MM/DD/YYYY, MM-DD-YYYY, YYYY-MM-DD, MM/DD, etc.
    const dateParts = trimmedQuery.split(/[\/\-]/);
    if (dateParts.length >= 2) {
      // Build a LIKE pattern for the date - PostgreSQL uses to_char instead of DATE_FORMAT
      return db.select().from(patients).where(
        sql`to_char(${patients.dateOfBirth}::date, 'MM/DD/YYYY') LIKE ${searchTerm} OR to_char(${patients.dateOfBirth}::date, 'YYYY-MM-DD') LIKE ${searchTerm}`
      ).orderBy(desc(patients.updatedAt)).limit(50);
    }
  }
  
  // Check if query contains a space (likely "First Last" format)
  if (trimmedQuery.includes(' ')) {
    const parts = trimmedQuery.split(/\s+/);
    const firstName = `%${parts[0]}%`;
    const lastName = `%${parts.slice(1).join(' ')}%`;
    
    // Use LOWER() for case-insensitive matching
    return db.select().from(patients).where(
      or(
        // Match "First Last" format (case-insensitive)
        and(
          sql`LOWER(${patients.firstName}) LIKE ${firstName}`,
          sql`LOWER(${patients.lastName}) LIKE ${lastName}`
        ),
        // Match "Last, First" format (case-insensitive)
        and(
          sql`LOWER(${patients.firstName}) LIKE ${lastName}`,
          sql`LOWER(${patients.lastName}) LIKE ${firstName}`
        ),
        // Also match full name concatenation (case-insensitive) - PostgreSQL uses || for concatenation
        sql`LOWER(${patients.firstName} || ' ' || ${patients.lastName}) LIKE ${searchTerm}`
      )
    ).orderBy(desc(patients.updatedAt)).limit(50);
  }
  
  // Single word search - search by first name, last name, patientId, or partial match (case-insensitive)
  return db.select().from(patients).where(
    and(
      eq(patients.isActive, true),
      or(
        sql`LOWER(${patients.firstName}) LIKE ${searchTerm}`,
        sql`LOWER(${patients.lastName}) LIKE ${searchTerm}`,
        sql`LOWER(${patients.firstName} || ' ' || ${patients.lastName}) LIKE ${searchTerm}`,
        sql`LOWER(COALESCE(${patients.patientId}, '')) LIKE ${searchTerm}`
      )
    )
  ).orderBy(desc(patients.updatedAt)).limit(50);
}

export async function getPatientByNameAndDob(firstName: string, lastName: string, dateOfBirth: string): Promise<Patient | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select().from(patients).where(
    and(
      eq(patients.firstName, firstName),
      eq(patients.lastName, lastName),
      eq(patients.dateOfBirth, dateOfBirth)
    )
  ).limit(1);
  return result[0];
}

export type PotentialDuplicate = {
  patient: Patient;
  matchType: 'exact' | 'name_dob' | 'name_only' | 'mrn';
  matchReason: string;
};

/**
 * Find potential duplicate patients based on name, DOB, and/or MRN
 * Returns matches sorted by match strength (exact > name_dob > mrn > name_only)
 */
export async function findPotentialDuplicates(
  firstName: string,
  lastName: string,
  dateOfBirth?: string,
  mrn?: string
): Promise<PotentialDuplicate[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const duplicates: PotentialDuplicate[] = [];
  const seenIds = new Set<number>();

  // Normalize inputs for comparison
  const normalizedFirst = firstName.trim().toLowerCase();
  const normalizedLast = lastName.trim().toLowerCase();

  // 1. Check for exact match (name + DOB) - highest priority
  if (dateOfBirth) {
    const exactMatches = await db.select().from(patients).where(
      and(
        sql`LOWER(${patients.firstName}) = ${normalizedFirst}`,
        sql`LOWER(${patients.lastName}) = ${normalizedLast}`,
        eq(patients.dateOfBirth, dateOfBirth)
      )
    );

    for (const patient of exactMatches) {
      if (!seenIds.has(patient.id)) {
        seenIds.add(patient.id);
        duplicates.push({
          patient,
          matchType: 'exact',
          matchReason: 'Same name and date of birth'
        });
      }
    }
  }

  // 2. Check for MRN match
  if (mrn && mrn.trim()) {
    const mrnMatches = await db.select().from(patients).where(
      eq(patients.patientId, mrn.trim())
    );

    for (const patient of mrnMatches) {
      if (!seenIds.has(patient.id)) {
        seenIds.add(patient.id);
        duplicates.push({
          patient,
          matchType: 'mrn',
          matchReason: 'Same MRN/Patient ID'
        });
      }
    }
  }

  // 3. Check for name-only match (same first + last, different DOB)
  const nameMatches = await db.select().from(patients).where(
    and(
      sql`LOWER(${patients.firstName}) = ${normalizedFirst}`,
      sql`LOWER(${patients.lastName}) = ${normalizedLast}`,
      dateOfBirth ? ne(patients.dateOfBirth, dateOfBirth) : sql`1=1`
    )
  ).limit(5); // Limit name-only matches to avoid too many results

  for (const patient of nameMatches) {
    if (!seenIds.has(patient.id)) {
      seenIds.add(patient.id);
      duplicates.push({
        patient,
        matchType: 'name_only',
        matchReason: 'Same name, different date of birth'
      });
    }
  }

  return duplicates;
}

/**
 * Find all duplicate patients in the database
 * Groups patients by (firstName, lastName, DOB) and returns groups with more than one patient
 */
export async function findAllDuplicatePatients(): Promise<Array<{
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  count: number;
  patients: Patient[];
}>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get all patients grouped by name and DOB
  const allPatients = await db.select().from(patients).orderBy(
    patients.lastName,
    patients.firstName,
    patients.dateOfBirth
  );

  // Group by normalized key
  const groups = new Map<string, Patient[]>();
  for (const patient of allPatients) {
    const key = `${patient.firstName.toLowerCase()}|${patient.lastName.toLowerCase()}|${patient.dateOfBirth}`;
    const existing = groups.get(key) || [];
    existing.push(patient);
    groups.set(key, existing);
  }

  // Filter to only duplicates and format result
  const duplicates: Array<{
    firstName: string;
    lastName: string;
    dateOfBirth: string;
    count: number;
    patients: Patient[];
  }> = [];

  Array.from(groups.entries()).forEach(([, patientList]) => {
    if (patientList.length > 1) {
      duplicates.push({
        firstName: patientList[0].firstName,
        lastName: patientList[0].lastName,
        dateOfBirth: patientList[0].dateOfBirth,
        count: patientList.length,
        patients: patientList
      });
    }
  });

  return duplicates.sort((a, b) => b.count - a.count);
}

/**
 * Find patients with duplicate MRNs
 */
export async function findDuplicateMRNs(): Promise<Array<{
  mrn: string;
  count: number;
  patients: Patient[];
}>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get all patients with MRNs
  const allPatients = await db.select().from(patients).where(
    and(
      isNotNull(patients.patientId),
      ne(patients.patientId, '')
    )
  );

  // Group by MRN
  const groups = new Map<string, Patient[]>();
  for (const patient of allPatients) {
    if (patient.patientId) {
      const key = patient.patientId;
      const existing = groups.get(key) || [];
      existing.push(patient);
      groups.set(key, existing);
    }
  }

  // Filter to only duplicates
  const duplicates: Array<{
    mrn: string;
    count: number;
    patients: Patient[];
  }> = [];

  Array.from(groups.entries()).forEach(([mrn, patientList]) => {
    if (patientList.length > 1) {
      duplicates.push({
        mrn,
        count: patientList.length,
        patients: patientList
      });
    }
  });

  return duplicates.sort((a, b) => b.count - a.count);
}

export async function getAllPatients(): Promise<Patient[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(patients).where(eq(patients.isActive, true)).orderBy(desc(patients.updatedAt));
}

export async function getInactivePatients(): Promise<Patient[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return db.select().from(patients).where(eq(patients.isActive, false)).orderBy(desc(patients.updatedAt));
}

export type PaginatedPatientsParams = {
  page: number;
  pageSize: number;
  sortField: 'patientId' | 'name' | 'dateOfBirth' | 'age' | 'language' | 'updatedAt';
  sortDirection: 'asc' | 'desc';
  languageFilter?: string;
  locationFilter?: string;
  isActive?: boolean;
};

export type PaginatedPatientsResult = {
  patients: Patient[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export async function getPaginatedPatients(params: PaginatedPatientsParams): Promise<PaginatedPatientsResult> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const { page, pageSize, sortField, sortDirection, languageFilter, locationFilter, isActive = true } = params;
  const offset = (page - 1) * pageSize;

  // Build WHERE conditions
  const conditions = [eq(patients.isActive, isActive)];

  if (languageFilter && languageFilter !== 'all') {
    conditions.push(eq(patients.preferredLanguage, languageFilter as 'en' | 'es'));
  }

  if (locationFilter && locationFilter !== 'all') {
    if (locationFilter === 'none') {
      conditions.push(isNull(patients.defaultLocationId));
    } else {
      conditions.push(eq(patients.defaultLocationId, parseInt(locationFilter)));
    }
  }

  const whereClause = and(...conditions);

  // Build ORDER BY clause
  const sortColumn = (() => {
    switch (sortField) {
      case 'patientId': return patients.patientId;
      case 'name': return patients.lastName; // Sort by lastName for name
      case 'dateOfBirth': return patients.dateOfBirth;
      case 'age': return patients.dateOfBirth; // age is inverse of DOB
      case 'language': return patients.preferredLanguage;
      case 'updatedAt': return patients.updatedAt;
      default: return patients.updatedAt;
    }
  })();

  // For age sorting, we need to invert the direction since older DOB = older age
  const effectiveDirection = sortField === 'age'
    ? (sortDirection === 'asc' ? 'desc' : 'asc')
    : sortDirection;

  const orderFn = effectiveDirection === 'asc' ? asc : desc;

  // Get total count
  const countResult = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(patients)
    .where(whereClause);

  const totalCount = countResult[0]?.count || 0;

  // Get paginated results
  const result = await db
    .select()
    .from(patients)
    .where(whereClause)
    .orderBy(orderFn(sortColumn))
    .limit(pageSize)
    .offset(offset);

  return {
    patients: result,
    totalCount,
    page,
    pageSize,
    totalPages: Math.ceil(totalCount / pageSize),
  };
}

export async function getArchivedPatientsWithMessages(): Promise<{
  id: number;
  firstName: string;
  lastName: string;
  messageCount: number;
  lastMessageContent: string | null;
  lastMessageTimestamp: Date | null;
}[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get archived patients who have messages
  const result = await db
    .select({
      id: patients.id,
      firstName: patients.firstName,
      lastName: patients.lastName,
      messageCount: sql<number>`count(${messages.id})::int`,
      lastMessageContent: sql<string | null>`(
        SELECT content FROM messages m2
        WHERE m2."patientId" = ${patients.id}
        ORDER BY m2.timestamp DESC LIMIT 1
      )`,
      lastMessageTimestamp: sql<Date | null>`(
        SELECT timestamp FROM messages m2
        WHERE m2."patientId" = ${patients.id}
        ORDER BY m2.timestamp DESC LIMIT 1
      )`,
    })
    .from(patients)
    .leftJoin(messages, eq(messages.patientId, patients.id))
    .where(eq(patients.isActive, false))
    .groupBy(patients.id, patients.firstName, patients.lastName)
    .having(sql`count(${messages.id}) > 0`)
    .orderBy(sql`(
      SELECT timestamp FROM messages m2
      WHERE m2."patientId" = ${patients.id}
      ORDER BY m2.timestamp DESC LIMIT 1
    ) DESC NULLS LAST`);

  return result;
}

export async function setPatientActiveStatus(id: number, isActive: boolean): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(patients).set({ isActive, updatedAt: new Date() }).where(eq(patients.id, id));
}

export async function updatePatient(id: number, updates: Partial<InsertPatient>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(patients).set({ ...updates, updatedAt: new Date() }).where(eq(patients.id, id));
}

// ============ CONTACT INFORMATION QUERIES ============
export async function createContactInfo(contact: InsertContactInformation): Promise<ContactInformation> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(contactInformation).values(contact).returning();
  return created;
}

export async function getContactsByPatientId(patientId: number): Promise<ContactInformation[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(contactInformation).where(eq(contactInformation.patientId, patientId));
}

export async function getPrimaryContact(patientId: number): Promise<ContactInformation | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(contactInformation).where(
    and(
      eq(contactInformation.patientId, patientId),
      eq(contactInformation.isPrimary, true)
    )
  ).limit(1);
  return result[0];
}

export async function updateContactInfo(contactId: number, updates: Partial<InsertContactInformation>): Promise<ContactInformation | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(contactInformation).set({ ...updates, updatedAt: new Date() }).where(eq(contactInformation.id, contactId));
  const updated = await db.select().from(contactInformation).where(eq(contactInformation.id, contactId)).limit(1);
  return updated[0];
}

export async function deleteContactInfo(contactId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(contactInformation).where(eq(contactInformation.id, contactId));
}

// ============ APPOINTMENT QUERIES ============
export async function createAppointment(appointment: InsertAppointment): Promise<Appointment> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [created] = await db.insert(appointments).values(appointment).returning();

  // Update patient's updatedAt when appointment is created
  await db.update(patients).set({ updatedAt: new Date() }).where(eq(patients.id, appointment.patientId));

  return created;
}

export async function getAppointmentById(id: number): Promise<Appointment | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
  return result[0];
}

export async function getAppointmentsByPatientId(patientId: number): Promise<Appointment[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(appointments)
    .where(eq(appointments.patientId, patientId))
    .orderBy(desc(appointments.appointmentDate));
}

export async function getUpcomingAppointments(days: number = 7): Promise<Appointment[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const now = new Date();
  const futureDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  
  return db.select().from(appointments).where(
    and(
      gte(appointments.appointmentDate, now),
      lte(appointments.appointmentDate, futureDate),
      eq(appointments.status, 'scheduled')
    )
  ).orderBy(asc(appointments.appointmentDate));
}

// ============ FORMS SENT QUERIES ============
export async function createFormsSent(form: InsertFormsSent): Promise<FormsSent> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(formsSent).values(form).returning();
  return created;
}

export async function getFormsSentById(id: number): Promise<FormsSent | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(formsSent).where(eq(formsSent.id, id)).limit(1);
  return result[0];
}

export async function getPendingForms(options?: {
  page?: number;
  pageSize?: number;
  locationId?: number;
}): Promise<{ data: any[]; total: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const page = options?.page ?? 1;
  const pageSize = options?.pageSize ?? 25;
  const offset = (page - 1) * pageSize;

  // Build where conditions
  const whereConditions = [
    or(
      eq(patientFormSessions.status, 'pending'),
      eq(patientFormSessions.status, 'in_progress')
    ),
    eq(patientFormSessions.flagged, false)
  ];

  // Add location filter if specified
  if (options?.locationId) {
    whereConditions.push(eq(appointments.locationId, options.locationId));
  }

  // Get total count first (for pagination info)
  const countResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(and(...whereConditions));

  const total = Number(countResult[0]?.count || 0);

  // Query patient_form_sessions for pending/in_progress forms (excluding flagged)
  // Join locations table to get location name for appointments
  const result = await db.select({
    session: patientFormSessions,
    patient: patients,
    appointment: appointments,
    location: locations,
    documentGroup: documentGroups,
  })
  .from(patientFormSessions)
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .leftJoin(documentGroups, eq(patientFormSessions.documentGroupId, documentGroups.id))
  .where(and(...whereConditions))
  .orderBy(desc(patientFormSessions.createdAt))
  .limit(pageSize)
  .offset(offset);

  // Convert patient_form_sessions to a compatible format
  const data = result.map(r => ({
    id: r.session.id,
    patientId: r.session.patientId,
    appointmentId: r.session.appointmentId,
    status: r.session.status === 'pending' ? 'sent' : 'viewed', // Map to old status names for UI compatibility
    originalStatus: r.session.status, // Keep original status
    createdAt: r.session.createdAt,
    sentAt: r.session.createdAt, // Use createdAt as sentAt
    updatedAt: r.session.updatedAt,
    accessToken: r.session.accessToken,
    documentGroupName: r.documentGroup?.name || null,
    patient: r.patient,
    appointment: r.appointment ? {
      ...r.appointment,
      location: r.location || undefined,
    } : undefined,
  }));

  return { data, total };
}

export async function getFlaggedForms(options?: {
  page?: number;
  pageSize?: number;
  locationId?: number;
}): Promise<{ data: any[]; total: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const page = options?.page ?? 1;
  const pageSize = options?.pageSize ?? 25;
  const offset = (page - 1) * pageSize;

  // Build where conditions
  const whereConditions: any[] = [eq(patientFormSessions.flagged, true)];

  // Add location filter if specified
  if (options?.locationId) {
    whereConditions.push(eq(appointments.locationId, options.locationId));
  }

  // Get total count first
  const countResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(and(...whereConditions));

  const total = Number(countResult[0]?.count || 0);

  // Query patient_form_sessions for flagged forms
  const result = await db.select({
    session: patientFormSessions,
    patient: patients,
    appointment: appointments,
    location: locations,
    documentGroup: documentGroups,
  })
  .from(patientFormSessions)
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .leftJoin(documentGroups, eq(patientFormSessions.documentGroupId, documentGroups.id))
  .where(and(...whereConditions))
  .orderBy(desc(patientFormSessions.updatedAt))
  .limit(pageSize)
  .offset(offset);

  // Convert patient_form_sessions to a compatible format
  const data = result.map(r => ({
    id: r.session.id,
    patientId: r.session.patientId,
    appointmentId: r.session.appointmentId,
    status: r.session.status === 'pending' ? 'sent' : r.session.status === 'in_progress' ? 'viewed' : r.session.status,
    originalStatus: r.session.status,
    createdAt: r.session.createdAt,
    sentAt: r.session.createdAt,
    updatedAt: r.session.updatedAt,
    accessToken: r.session.accessToken,
    flagged: r.session.flagged,
    flagReason: r.session.flagReason,
    documentGroupName: r.documentGroup?.name || null,
    patient: r.patient,
    appointment: r.appointment ? {
      ...r.appointment,
      location: r.location || undefined,
    } : undefined,
  }));

  return { data, total };
}

export async function getRecentlyCompletedForms(options?: {
  page?: number;
  pageSize?: number;
  locationId?: number;
}): Promise<{ data: any[]; total: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const page = options?.page ?? 1;
  const pageSize = options?.pageSize ?? 25;
  const offset = (page - 1) * pageSize;

  // Build where conditions
  const whereConditions = [
    eq(patientFormSessions.status, 'completed'),
    eq(patientFormSessions.flagged, false)
  ];

  // Add location filter if specified
  if (options?.locationId) {
    whereConditions.push(eq(appointments.locationId, options.locationId));
  }

  // Get total count first
  const countResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(and(...whereConditions));

  const total = Number(countResult[0]?.count || 0);

  // Query patient_form_sessions for completed forms (excluding flagged)
  const result = await db.select({
    session: patientFormSessions,
    patient: patients,
    appointment: appointments,
    location: locations,
    documentGroup: documentGroups,
  })
  .from(patientFormSessions)
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .leftJoin(documentGroups, eq(patientFormSessions.documentGroupId, documentGroups.id))
  .where(and(...whereConditions))
  .orderBy(desc(patientFormSessions.completedAt))
  .limit(pageSize)
  .offset(offset);

  // Convert patient_form_sessions to FormsSent format for backward compatibility
  const data = result.map(r => ({
    id: r.session.id,
    patientId: r.session.patientId,
    appointmentId: r.session.appointmentId,
    status: 'completed',
    completedAt: r.session.completedAt,
    createdAt: r.session.createdAt,
    updatedAt: r.session.updatedAt,
    accessToken: r.session.accessToken, // Include accessToken for PDF download
    documentGroupName: r.documentGroup?.name || null,
    patient: r.patient,
    appointment: r.appointment ? {
      ...r.appointment,
      location: r.location || undefined,
    } : undefined,
  }));

  return { data, total };
}

export async function updateFormStatus(id: number, status: FormsSent['status'], additionalFields?: Partial<FormsSent>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const updateData: Record<string, unknown> = { status };
  
  if (status === 'viewed') {
    updateData.viewedAt = new Date();
  } else if (status === 'completed') {
    updateData.completedAt = new Date();
  }
  
  if (additionalFields) {
    Object.assign(updateData, additionalFields);
  }
  
  await db.update(formsSent).set(updateData).where(eq(formsSent.id, id));
}

export async function toggleFormFlag(id: number, flagged: boolean, reason?: string): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Update patient_form_sessions table (the actual forms table)
  await db.update(patientFormSessions).set({ 
    flagged, 
    flagReason: reason || null 
  }).where(eq(patientFormSessions.id, id));
}

export async function getFormsNeedingAutoFlag(): Promise<Array<FormsSent & { appointment: Appointment }>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const now = new Date();
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const fortyEightHoursFromNow = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  
  const result = await db.select({
    formsSent: formsSent,
    appointment: appointments
  })
  .from(formsSent)
  .innerJoin(appointments, eq(formsSent.appointmentId, appointments.id))
  .where(
    and(
      or(
        eq(formsSent.status, 'sent'),
        eq(formsSent.status, 'viewed')
      ),
      eq(formsSent.flagged, false),
      lte(formsSent.sentAt, twentyFourHoursAgo),
      lte(appointments.appointmentDate, fortyEightHoursFromNow),
      gte(appointments.appointmentDate, now)
    )
  );
  
  return result.map(r => ({
    ...r.formsSent,
    appointment: r.appointment
  }));
}

export async function getFormsNeedingReminder(): Promise<Array<FormsSent & { patient: Patient; appointment: Appointment }>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const now = new Date();
  const twoDaysFromNow = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  
  const result = await db.select({
    formsSent: formsSent,
    patient: patients,
    appointment: appointments
  })
  .from(formsSent)
  .innerJoin(patients, eq(formsSent.patientId, patients.id))
  .innerJoin(appointments, eq(formsSent.appointmentId, appointments.id))
  .where(
    and(
      or(
        eq(formsSent.status, 'sent'),
        eq(formsSent.status, 'viewed')
      ),
      sql`${formsSent.reminderCount} < 2`,
      lte(appointments.appointmentDate, twoDaysFromNow),
      gte(appointments.appointmentDate, now)
    )
  );
  
  return result.map(r => ({
    ...r.formsSent,
    patient: r.patient,
    appointment: r.appointment
  }));
}

export async function incrementReminderCount(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(formsSent).set({ 
    reminderCount: sql`${formsSent.reminderCount} + 1`,
    lastReminderSentAt: new Date()
  }).where(eq(formsSent.id, id));
}

export async function getFormBySignNowDocGroupId(docGroupId: string): Promise<FormsSent | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(formsSent)
    .where(eq(formsSent.signNowDocumentGroupId, docGroupId))
    .limit(1);
  return result[0];
}

// ============ CONSENT HISTORY QUERIES ============
export async function createConsent(consent: InsertConsentHistory): Promise<ConsentHistory> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(consentHistory).values(consent).returning();
  return created;
}

export async function getConsentsByPatientId(patientId: number): Promise<ConsentHistory[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(consentHistory)
    .where(eq(consentHistory.patientId, patientId))
    .orderBy(desc(consentHistory.signedAt));
}

export async function getLatestConsent(patientId: number, consentType: ConsentHistory['consentType']): Promise<ConsentHistory | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(consentHistory)
    .where(
      and(
        eq(consentHistory.patientId, patientId),
        eq(consentHistory.consentType, consentType),
        eq(consentHistory.isValid, true)
      )
    )
    .orderBy(desc(consentHistory.signedAt))
    .limit(1);
  return result[0];
}

export async function getExpiringConsents(daysUntilExpiration: number = 30): Promise<Array<ConsentHistory & { patient: Patient }>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const now = new Date();
  const futureDate = new Date(now.getTime() + daysUntilExpiration * 24 * 60 * 60 * 1000);
  
  const result = await db.select({
    consent: consentHistory,
    patient: patients
  })
  .from(consentHistory)
  .innerJoin(patients, eq(consentHistory.patientId, patients.id))
  .where(
    and(
      eq(consentHistory.isValid, true),
      gte(consentHistory.expiresAt, now),
      lte(consentHistory.expiresAt, futureDate)
    )
  )
  .orderBy(asc(consentHistory.expiresAt));
  
  return result.map(r => ({
    ...r.consent,
    patient: r.patient
  }));
}

export async function invalidateConsent(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(consentHistory).set({ isValid: false }).where(eq(consentHistory.id, id));
}

/**
 * Invalidate all valid consents of a specific type for a patient.
 * Used when patient's age category changes (e.g., DOB correction making them a minor).
 */
export async function invalidateConsentsByType(
  patientId: number,
  consentType: 'pediatric' | 'adult'
): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // First, find consents to invalidate
  const consentsToInvalidate = await db.select({ id: consentHistory.id })
    .from(consentHistory)
    .where(
      and(
        eq(consentHistory.patientId, patientId),
        eq(consentHistory.consentType, consentType),
        eq(consentHistory.isValid, true)
      )
    );

  if (consentsToInvalidate.length === 0) {
    return 0;
  }

  // Invalidate each consent
  for (const consent of consentsToInvalidate) {
    await db.update(consentHistory)
      .set({ isValid: false, updatedAt: new Date() })
      .where(eq(consentHistory.id, consent.id));
  }

  return consentsToInvalidate.length;
}

/**
 * Check if patient has valid consent for the current year
 * Returns true if patient has any consent documents (completed, in progress, or pending) in the current calendar year
 * This prevents duplicate consent forms from being sent
 */
export async function checkPatientHasValidConsent(patientId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Get the start of the current year
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  
  // Check if patient has any consent documents from this year (any status)
  // by looking at session_document_groups for consent document groups
  // Use LEFT JOIN to handle orphaned data gracefully
  const existingConsents = await db.select({
    id: sessionDocumentGroups.id,
    isConsent: documentGroups.isConsent,
  })
    .from(sessionDocumentGroups)
    .innerJoin(patientFormSessions, eq(sessionDocumentGroups.sessionId, patientFormSessions.id))
    .leftJoin(documentGroups, eq(sessionDocumentGroups.documentGroupId, documentGroups.id))
    .where(
      and(
        eq(patientFormSessions.patientId, patientId),
        gte(patientFormSessions.createdAt, startOfYear)
      )
    )
    .limit(10);

  // Filter for actual consent groups (non-null documentGroup with isConsent = true)
  return existingConsents.some(c => c.isConsent === true);
}

// ============ SIGNNOW TEMPLATES QUERIES ============
export async function createTemplate(template: InsertSignNowTemplate): Promise<SignNowTemplate> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(signNowTemplates).values(template).returning();
  return created;
}

export async function getTemplatesByVisitType(visitType: string, language: 'en' | 'es' = 'en'): Promise<SignNowTemplate[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const allTemplates = await db.select().from(signNowTemplates)
    .where(
      and(
        eq(signNowTemplates.language, language),
        eq(signNowTemplates.isActive, true)
      )
    );
  
  // Filter templates that include this visit type
  return allTemplates.filter(t => 
    (t.visitTypes as string[]).some(vt => vt.toUpperCase() === visitType.toUpperCase())
  );
}

export async function getAllActiveTemplates(): Promise<SignNowTemplate[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(signNowTemplates).where(eq(signNowTemplates.isActive, true));
}

export async function getSignNowTemplates(): Promise<SignNowTemplate[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(signNowTemplates).orderBy(desc(signNowTemplates.createdAt));
}

export async function getSignNowTemplateByTemplateId(templateId: string): Promise<SignNowTemplate | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const results = await db.select().from(signNowTemplates)
    .where(eq(signNowTemplates.templateId, templateId))
    .limit(1);
  return results[0];
}

export async function createSignNowTemplate(template: InsertSignNowTemplate): Promise<SignNowTemplate> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(signNowTemplates).values(template).returning();
  return created;
}

export async function updateSignNowTemplate(id: number, updates: Partial<InsertSignNowTemplate>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(signNowTemplates).set(updates).where(eq(signNowTemplates.id, id));
}

export async function deleteSignNowTemplate(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(signNowTemplates).where(eq(signNowTemplates.id, id));
}

// ============ SMS DELIVERY QUERIES ============
export async function createSmsDelivery(sms: InsertSmsDelivery): Promise<SmsDelivery> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(smsDelivery).values(sms).returning();
  return created;
}

export async function updateSmsDeliveryStatus(id: number, status: SmsDelivery['status'], errorMessage?: string): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const updateData: Record<string, unknown> = { status };
  if (status === 'delivered') {
    updateData.deliveredAt = new Date();
  }
  if (errorMessage) {
    updateData.errorMessage = errorMessage;
  }
  
  await db.update(smsDelivery).set(updateData).where(eq(smsDelivery.id, id));
}

export async function getSmsDeliveriesByFormId(formsSentId: number): Promise<SmsDelivery[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(smsDelivery)
    .where(eq(smsDelivery.formsSentId, formsSentId))
    .orderBy(desc(smsDelivery.sentAt));
}

// ============ LOCATION QUERIES ============
export async function getAllLocations(): Promise<Location[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(locations)
    .where(eq(locations.isActive, true))
    .orderBy(asc(locations.name));
}

export async function getLocationById(id: number): Promise<Location | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(locations).where(eq(locations.id, id)).limit(1);
  return result[0];
}

export async function createLocation(location: InsertLocation): Promise<Location> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(locations).values(location).returning();
  return created;
}

export async function updateLocation(id: number, updates: Partial<InsertLocation>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(locations).set(updates).where(eq(locations.id, id));
}

// ============ FORMS WITH LOCATION QUERIES ============

// Type for dashboard pending forms display
export type DashboardPendingForm = {
  id: number;
  patientId: number;
  status: string;
  createdAt: Date;
  startedAt: Date | null;
  patient: Patient;
  appointment: Appointment | null;
  location: Location | null;
  documentGroupName: string | null;
};

export async function getPendingFormsByLocation(locationId?: number, options?: {
  limit?: number;
  includeCount?: boolean;
}): Promise<{ data: DashboardPendingForm[]; total?: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const limit = options?.limit ?? 50; // Default limit for dashboard performance

  // Build where condition
  const whereCondition = locationId
    ? and(
        or(eq(patientFormSessions.status, 'pending'), eq(patientFormSessions.status, 'in_progress')),
        eq(appointments.locationId, locationId)
      )
    : or(eq(patientFormSessions.status, 'pending'), eq(patientFormSessions.status, 'in_progress'));

  // Get count if requested (for displaying "X more..." in UI)
  let total: number | undefined;
  if (options?.includeCount) {
    const countResult = await db.select({ count: sql<number>`count(*)` })
      .from(patientFormSessions)
      .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
      .where(whereCondition);
    total = Number(countResult[0]?.count || 0);
  }

  const result = await db.select({
    session: patientFormSessions,
    patient: patients,
    appointment: appointments,
    location: locations,
    documentGroup: documentGroups,
  })
  .from(patientFormSessions)
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .leftJoin(documentGroups, eq(patientFormSessions.documentGroupId, documentGroups.id))
  .where(whereCondition)
  .orderBy(desc(patientFormSessions.createdAt))
  .limit(limit);

  const data = result.map(r => ({
    id: r.session.id,
    patientId: r.session.patientId,
    status: r.session.status,
    createdAt: r.session.createdAt,
    startedAt: r.session.startedAt,
    patient: r.patient,
    appointment: r.appointment,
    location: r.location,
    documentGroupName: r.documentGroup?.name || null,
  }));

  return { data, total };
}

export async function getFlaggedFormsByLocation(locationId?: number): Promise<Array<FormsSent & { patient: Patient; appointment: Appointment; location?: Location }>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select({
    formsSent: formsSent,
    patient: patients,
    appointment: appointments,
    location: locations
  })
  .from(formsSent)
  .innerJoin(patients, eq(formsSent.patientId, patients.id))
  .innerJoin(appointments, eq(formsSent.appointmentId, appointments.id))
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .where(
    locationId 
      ? and(eq(formsSent.flagged, true), eq(appointments.locationId, locationId))
      : eq(formsSent.flagged, true)
  )
  .orderBy(desc(formsSent.sentAt));
  
  return result.map(r => ({
    ...r.formsSent,
    patient: r.patient,
    appointment: r.appointment,
    location: r.location || undefined
  }));
}

// Type for dashboard completed forms display
export type DashboardCompletedForm = {
  id: number;
  patientId: number;
  status: string;
  completedAt: Date | null;
  patient: Patient;
  appointment: Appointment | null;
  location: Location | null;
  documentGroupName: string | null;
};

export async function getRecentlyCompletedFormsByLocation(locationId?: number, limit: number = 20): Promise<DashboardCompletedForm[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Changed from 7 days to 24 hours
  const twentyFourHoursAgo = new Date();
  twentyFourHoursAgo.setHours(twentyFourHoursAgo.getHours() - 24);
  
  const result = await db.select({
    session: patientFormSessions,
    patient: patients,
    appointment: appointments,
    location: locations,
    documentGroup: documentGroups,
  })
  .from(patientFormSessions)
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .leftJoin(documentGroups, eq(patientFormSessions.documentGroupId, documentGroups.id))
  .where(
    locationId 
      ? and(
          eq(patientFormSessions.status, 'completed'),
          gte(patientFormSessions.completedAt, twentyFourHoursAgo),
          eq(appointments.locationId, locationId)
        )
      : and(
          eq(patientFormSessions.status, 'completed'),
          gte(patientFormSessions.completedAt, twentyFourHoursAgo)
        )
  )
  .orderBy(desc(patientFormSessions.completedAt))
  .limit(limit);
  
  return result.map(r => ({
    id: r.session.id,
    patientId: r.session.patientId,
    status: r.session.status,
    completedAt: r.session.completedAt,
    patient: r.patient,
    appointment: r.appointment,
    location: r.location,
    documentGroupName: r.documentGroup?.name || null,
  }));
}

export async function getDashboardStatsByLocation(locationId?: number): Promise<{
  pendingCount: number;
  inProgressCount: number;
  completedTodayCount: number;
  totalSessionsCount: number;
  upcomingAppointmentsCount: number;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  
  // Pending forms count (status = 'pending') - forms that haven't been started
  const pendingResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(
      locationId
        ? and(
            eq(patientFormSessions.status, 'pending'),
            eq(appointments.locationId, locationId)
          )
        : eq(patientFormSessions.status, 'pending')
    );
  
  // In progress forms count (status = 'in_progress') - forms that have been started but not completed
  const inProgressResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(
      locationId
        ? and(
            eq(patientFormSessions.status, 'in_progress'),
            eq(appointments.locationId, locationId)
          )
        : eq(patientFormSessions.status, 'in_progress')
    );
  
  // Completed today count
  const completedResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(
      locationId
        ? and(
            eq(patientFormSessions.status, 'completed'),
            gte(patientFormSessions.completedAt, startOfDay),
            eq(appointments.locationId, locationId)
          )
        : and(
            eq(patientFormSessions.status, 'completed'),
            gte(patientFormSessions.completedAt, startOfDay)
          )
    );
  
  // Total active sessions (not expired)
  const totalSessionsResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(
      locationId
        ? and(
            or(
              eq(patientFormSessions.status, 'pending'),
              eq(patientFormSessions.status, 'in_progress')
            ),
            eq(appointments.locationId, locationId)
          )
        : or(
            eq(patientFormSessions.status, 'pending'),
            eq(patientFormSessions.status, 'in_progress')
          )
    );
  
  // Upcoming appointments in next 7 days
  const upcomingAppointmentsResult = await db.select({ count: sql<number>`count(*)` })
    .from(appointments)
    .where(
      locationId
        ? and(
            gte(appointments.appointmentDate, now),
            lte(appointments.appointmentDate, sevenDaysFromNow),
            eq(appointments.status, 'scheduled'),
            eq(appointments.locationId, locationId)
          )
        : and(
            gte(appointments.appointmentDate, now),
            lte(appointments.appointmentDate, sevenDaysFromNow),
            eq(appointments.status, 'scheduled')
          )
    );
  
  return {
    pendingCount: Number(pendingResult[0]?.count || 0),
    inProgressCount: Number(inProgressResult[0]?.count || 0),
    completedTodayCount: Number(completedResult[0]?.count || 0),
    totalSessionsCount: Number(totalSessionsResult[0]?.count || 0),
    upcomingAppointmentsCount: Number(upcomingAppointmentsResult[0]?.count || 0),
  };
}

/**
 * Get daily appointment stats for a specific date
 * Shows appointments for the day with form completion breakdown
 */
export async function getDailyAppointmentStats(date: Date, locationId?: number): Promise<{
  totalAppointments: number;
  completedForms: number;
  inProgressForms: number;
  notStartedForms: number;
  noFormsRequired: number;
  appointments: Array<{
    id: number;
    patientId: number;
    patientName: string;
    appointmentTime: string | null;
    visitCode: string;
    locationId: number | null;
    locationName: string | null;
    formStatus: 'completed' | 'in_progress' | 'not_started' | 'no_forms';
    formSessionId: number | null;
  }>;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Get start and end of the selected date
  const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const endOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
  
  // Get all appointments for the date
  const appointmentsQuery = db.select({
    appointment: appointments,
    patient: patients,
    location: locations,
    formSession: patientFormSessions,
    visitTypeRecord: visitTypes,
  })
  .from(appointments)
  .innerJoin(patients, eq(appointments.patientId, patients.id))
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .leftJoin(patientFormSessions, eq(appointments.formSessionId, patientFormSessions.id))
  .leftJoin(visitTypes, eq(appointments.visitTypeId, visitTypes.id))
  .where(
    locationId
      ? and(
          gte(appointments.appointmentDate, startOfDay),
          lte(appointments.appointmentDate, endOfDay),
          eq(appointments.locationId, locationId)
        )
      : and(
          gte(appointments.appointmentDate, startOfDay),
          lte(appointments.appointmentDate, endOfDay)
        )
  )
  .orderBy(appointments.appointmentDate);

  let result;
  try {
    result = await appointmentsQuery;
  } catch (error: any) {
    // Log the actual PostgreSQL error from the cause property
    const cause = error.cause;
    console.error('[getDailyAppointmentStats] Query failed:', {
      message: error.message,
      causeMessage: cause?.message,
      causeCode: cause?.code,
      causeSeverity: cause?.severity,
      causeDetail: cause?.detail,
      causeHint: cause?.hint,
      causePosition: cause?.position,
    });
    throw error;
  }
  
  let completedForms = 0;
  let inProgressForms = 0;
  let notStartedForms = 0;
  let noFormsRequired = 0;
  
  const appointmentsList = result.map(r => {
    let formStatus: 'completed' | 'in_progress' | 'not_started' | 'no_forms' = 'no_forms';
    
    if (r.appointment.visitType === 'no_forms') {
      formStatus = 'no_forms';
      noFormsRequired++;
    } else if (r.formSession) {
      if (r.formSession.status === 'completed') {
        formStatus = 'completed';
        completedForms++;
      } else if (r.formSession.status === 'in_progress') {
        formStatus = 'in_progress';
        inProgressForms++;
      } else {
        formStatus = 'not_started';
        notStartedForms++;
      }
    } else {
      // Has a visit type that requires forms but no form session yet
      formStatus = 'not_started';
      notStartedForms++;
    }
    
    return {
      id: r.appointment.id,
      patientId: r.appointment.patientId,
      patientName: `${r.patient.firstName} ${r.patient.lastName}`,
      appointmentTime: r.appointment.appointmentTime,
      visitCode: r.visitTypeRecord?.name || r.appointment.visitCode,
      locationId: r.appointment.locationId,
      locationName: r.location?.name || null,
      formStatus,
      formSessionId: r.formSession?.id || null,
    };
  });
  
  return {
    totalAppointments: result.length,
    completedForms,
    inProgressForms,
    notStartedForms,
    noFormsRequired,
    appointments: appointmentsList,
  };
}

/**
 * Get global form stats (all time, not date-specific)
 */
export async function getGlobalFormStats(locationId?: number): Promise<{
  totalPending: number;
  totalInProgress: number;
  totalCompleted: number;
  totalExpired: number;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const baseQuery = locationId
    ? and(
        eq(appointments.locationId, locationId)
      )
    : undefined;
  
  // Pending count
  const pendingResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(
      locationId
        ? and(eq(patientFormSessions.status, 'pending'), eq(appointments.locationId, locationId))
        : eq(patientFormSessions.status, 'pending')
    );
  
  // In progress count
  const inProgressResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(
      locationId
        ? and(eq(patientFormSessions.status, 'in_progress'), eq(appointments.locationId, locationId))
        : eq(patientFormSessions.status, 'in_progress')
    );
  
  // Completed count
  const completedResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(
      locationId
        ? and(eq(patientFormSessions.status, 'completed'), eq(appointments.locationId, locationId))
        : eq(patientFormSessions.status, 'completed')
    );
  
  // Expired count
  const expiredResult = await db.select({ count: sql<number>`count(*)` })
    .from(patientFormSessions)
    .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
    .where(
      locationId
        ? and(eq(patientFormSessions.status, 'expired'), eq(appointments.locationId, locationId))
        : eq(patientFormSessions.status, 'expired')
    );
  
  return {
    totalPending: Number(pendingResult[0]?.count || 0),
    totalInProgress: Number(inProgressResult[0]?.count || 0),
    totalCompleted: Number(completedResult[0]?.count || 0),
    totalExpired: Number(expiredResult[0]?.count || 0),
  };
}

/**
 * Combined dashboard data endpoint - fetches all dashboard data in parallel
 * Reduces 6 API round-trips to 1 for faster cold starts
 */
export async function getDashboardInitialData(
  userId: number,
  options: {
    date: Date;
    locationId?: number;
  }
): Promise<{
  locations: Location[];
  dailyStats: Awaited<ReturnType<typeof getDailyAppointmentStats>>;
  globalStats: Awaited<ReturnType<typeof getGlobalFormStats>>;
  pendingForms: Awaited<ReturnType<typeof getPendingFormsByLocation>>;
  completedForms: DashboardCompletedForm[];
  recentCommunications: Awaited<ReturnType<typeof getRecentCommunicationsForUser>>;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Run all queries in parallel for maximum performance
  const [
    locationsResult,
    dailyStatsResult,
    globalStatsResult,
    pendingFormsResult,
    completedFormsResult,
    recentCommunicationsResult,
  ] = await Promise.all([
    // 1. Locations
    db.select().from(locations).orderBy(locations.name),
    // 2. Daily appointment stats
    getDailyAppointmentStats(options.date, options.locationId),
    // 3. Global form stats
    getGlobalFormStats(options.locationId),
    // 4. Pending forms (limited to 10 for dashboard)
    getPendingFormsByLocation(options.locationId, { limit: 10, includeCount: true }),
    // 5. Recently completed forms (limited to 10)
    getRecentlyCompletedFormsByLocation(options.locationId, 10),
    // 6. Recent communications for highlighting
    getRecentCommunicationsForUser(userId, { limit: 100 }),
  ]);

  return {
    locations: locationsResult,
    dailyStats: dailyStatsResult,
    globalStats: globalStatsResult,
    pendingForms: pendingFormsResult,
    completedForms: completedFormsResult,
    recentCommunications: recentCommunicationsResult,
  };
}

// ============ DUPLICATE TEMPLATE MANAGEMENT ============

/**
 * Find duplicate templates by name
 */
export async function findDuplicateTemplates() {
  const db = await getDb();
  if (!db) return [];
  
  // Get all templates grouped by name
  const allTemplates = await db.select().from(signNowTemplates).orderBy(signNowTemplates.templateName);
  
  // Group by name
  const grouped = new Map<string, typeof allTemplates>();
  for (const template of allTemplates) {
    const existing = grouped.get(template.templateName) || [];
    existing.push(template);
    grouped.set(template.templateName, existing);
  }
  
  // Filter to only duplicates
  const duplicates: Array<{
    templateName: string;
    count: number;
    templates: typeof allTemplates;
  }> = [];
  
  for (const [name, templates] of Array.from(grouped.entries())) {
    if (templates.length > 1) {
      duplicates.push({
        templateName: name,
        count: templates.length,
        templates,
      });
    }
  }
  
  return duplicates.sort((a, b) => b.count - a.count);
}

/**
 * Remove duplicate templates, keeping the oldest one
 */
export async function removeDuplicateTemplates() {
  const db = await getDb();
  if (!db) return { removed: 0, remaining: 0 };
  
  const duplicates = await findDuplicateTemplates();
  let removed = 0;
  
  for (const dup of duplicates) {
    // Sort by createdAt ascending (oldest first)
    const sorted = [...dup.templates].sort((a, b) => 
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    
    // Keep the first (oldest), delete the rest
    const toDelete = sorted.slice(1);
    
    for (const template of toDelete) {
      await db.delete(signNowTemplates).where(eq(signNowTemplates.id, template.id));
      removed++;
    }
  }
  
  // Get remaining count
  const remaining = await db.select({ count: sql<number>`count(*)` }).from(signNowTemplates);
  
  return {
    removed,
    remaining: Number(remaining[0]?.count || 0),
  };
}


// ============================================
// DOCUMENT MANAGEMENT SYSTEM QUERIES
// ============================================

// ============ VISIT TYPES ============
export async function createVisitType(data: InsertVisitType): Promise<VisitType> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(visitTypes).values(data).returning();
  return created;
}

export async function getAllVisitTypes(): Promise<VisitType[]> {
  const start = Date.now();
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select().from(visitTypes).orderBy(asc(visitTypes.sortOrder), asc(visitTypes.name));
  console.log(`[DB] getAllVisitTypes took ${Date.now() - start}ms, returned ${result.length} rows`);
  return result;
}

export async function getActiveVisitTypes(): Promise<VisitType[]> {
  const start = Date.now();
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select().from(visitTypes)
    .where(eq(visitTypes.isActive, true))
    .orderBy(asc(visitTypes.sortOrder), asc(visitTypes.name));
  console.log(`[DB] getActiveVisitTypes took ${Date.now() - start}ms, returned ${result.length} rows`);
  return result;
}

export async function getVisitTypeById(id: number): Promise<VisitType | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(visitTypes).where(eq(visitTypes.id, id)).limit(1);
  return result[0];
}

export async function getVisitTypeByCode(code: string): Promise<VisitType | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(visitTypes).where(eq(visitTypes.code, code)).limit(1);
  return result[0];
}

export async function updateVisitType(id: number, updates: Partial<InsertVisitType>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(visitTypes).set(updates).where(eq(visitTypes.id, id));
}

export async function deleteVisitType(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(visitTypes).where(eq(visitTypes.id, id));
}

// ============ DOCUMENTS ============
export async function createDocument(data: InsertDocument): Promise<Document> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(documents).values(data).returning();
  return created;
}

export async function getAllDocuments(): Promise<Document[]> {
  const start = Date.now();
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select().from(documents).orderBy(desc(documents.createdAt));
  console.log(`[DB] getAllDocuments took ${Date.now() - start}ms, returned ${result.length} rows`);
  return result;
}

export async function getActiveDocuments(): Promise<Document[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(documents)
    .where(eq(documents.isActive, true))
    .orderBy(desc(documents.createdAt));
}

export async function getDocumentTemplates(): Promise<Document[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return db.select().from(documents)
    .where(and(eq(documents.isTemplate, true), eq(documents.isActive, true)))
    .orderBy(asc(documents.name));
}

/**
 * Get all documents that have no fields mapped (unmapped forms)
 * Returns documents with their field count (which will be 0)
 */
export async function getUnmappedDocuments(): Promise<(Document & { fieldCount: number })[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get all documents with their field counts using a LEFT JOIN
  const docsWithFieldCounts = await db
    .select({
      id: documents.id,
      name: documents.name,
      description: documents.description,
      fileType: documents.fileType,
      originalFileName: documents.originalFileName,
      s3Key: documents.s3Key,
      s3Url: documents.s3Url,
      pageCount: documents.pageCount,
      language: documents.language,
      isTemplate: documents.isTemplate,
      isActive: documents.isActive,
      editorHelpLink: documents.editorHelpLink,
      createdBy: documents.createdBy,
      createdAt: documents.createdAt,
      updatedAt: documents.updatedAt,
      fieldCount: sql<number>`count(${documentFields.id})`.as('fieldCount'),
    })
    .from(documents)
    .leftJoin(documentFields, eq(documents.id, documentFields.documentId))
    .where(eq(documents.isActive, true))
    .groupBy(
      documents.id,
      documents.name,
      documents.description,
      documents.fileType,
      documents.originalFileName,
      documents.s3Key,
      documents.s3Url,
      documents.pageCount,
      documents.language,
      documents.isTemplate,
      documents.isActive,
      documents.editorHelpLink,
      documents.createdBy,
      documents.createdAt,
      documents.updatedAt
    )
    .having(sql`count(${documentFields.id}) = 0`)
    .orderBy(asc(documents.name));

  return docsWithFieldCounts;
}

export async function getDocumentById(id: number): Promise<Document | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
  return result[0];
}

export async function updateDocument(id: number, updates: Partial<InsertDocument>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(documents).set(updates).where(eq(documents.id, id));
}

export async function deleteDocument(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Also delete associated fields
  await db.delete(documentFields).where(eq(documentFields.documentId, id));
  await db.delete(documents).where(eq(documents.id, id));
}

// ============ DOCUMENT FIELDS ============
export async function createDocumentField(data: InsertDocumentField): Promise<DocumentField> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(documentFields).values(data).returning();
  return created;
}

export async function createDocumentFields(data: InsertDocumentField[]): Promise<DocumentField[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  if (data.length === 0) return [];
  
  await db.insert(documentFields).values(data);
  
  // Get all fields for the document
  const documentId = data[0].documentId;
  return db.select().from(documentFields)
    .where(eq(documentFields.documentId, documentId))
    .orderBy(asc(documentFields.pageNumber), asc(documentFields.sortOrder));
}

export async function getFieldsByDocumentId(documentId: number): Promise<DocumentField[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(documentFields)
    .where(eq(documentFields.documentId, documentId))
    .orderBy(asc(documentFields.pageNumber), asc(documentFields.sortOrder));
}

export async function updateDocumentField(id: number, updates: Partial<InsertDocumentField>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(documentFields).set(updates).where(eq(documentFields.id, id));
}

export async function deleteDocumentField(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(documentFields).where(eq(documentFields.id, id));
}

export async function deleteFieldsByDocumentId(documentId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.delete(documentFields).where(eq(documentFields.documentId, documentId));
}

// ============ DOCUMENT SCORING CONFIGS ============
export async function getScoringConfigsByDocumentId(documentId: number): Promise<DocumentScoringConfig[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return db.select().from(documentScoringConfigs)
    .where(eq(documentScoringConfigs.documentId, documentId));
}

export async function getScoringConfigByScoringGroupName(documentId: number, scoringGroupName: string): Promise<DocumentScoringConfig | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select().from(documentScoringConfigs)
    .where(and(
      eq(documentScoringConfigs.documentId, documentId),
      eq(documentScoringConfigs.scoringGroupName, scoringGroupName)
    ))
    .limit(1);
  return result[0];
}

export async function createScoringConfig(data: InsertDocumentScoringConfig): Promise<DocumentScoringConfig> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [created] = await db.insert(documentScoringConfigs).values(data).returning();
  return created;
}

export async function updateScoringConfig(id: number, updates: Partial<InsertDocumentScoringConfig>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(documentScoringConfigs)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(documentScoringConfigs.id, id));
}

export async function upsertScoringConfig(documentId: number, scoringGroupName: string, data: Partial<InsertDocumentScoringConfig>): Promise<DocumentScoringConfig> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const existing = await getScoringConfigByScoringGroupName(documentId, scoringGroupName);

  if (existing) {
    await updateScoringConfig(existing.id, data);
    return { ...existing, ...data } as DocumentScoringConfig;
  } else {
    return createScoringConfig({
      documentId,
      scoringGroupName,
      ...data
    } as InsertDocumentScoringConfig);
  }
}

export async function deleteScoringConfig(documentId: number, scoringGroupName: string): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.delete(documentScoringConfigs)
    .where(and(
      eq(documentScoringConfigs.documentId, documentId),
      eq(documentScoringConfigs.scoringGroupName, scoringGroupName)
    ));
}

export async function deleteScoringConfigsByDocumentId(documentId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.delete(documentScoringConfigs)
    .where(eq(documentScoringConfigs.documentId, documentId));
}

// ============ DOCUMENT GROUPS ============
export async function createDocumentGroup(data: InsertDocumentGroup): Promise<DocumentGroup> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(documentGroups).values(data).returning();
  return created;
}

export async function getAllDocumentGroups(): Promise<(DocumentGroup & { itemCount: number })[]> {
  const start = Date.now();
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Single query with LEFT JOINs and GROUP BY to get groups with item counts
  // Join with documents table to only count items with valid document references
  const result = await db.select({
    group: documentGroups,
    itemCount: sql<number>`count(${documents.id})`.as('itemCount')
  })
  .from(documentGroups)
  .leftJoin(documentGroupItems, eq(documentGroups.id, documentGroupItems.documentGroupId))
  .leftJoin(documents, eq(documentGroupItems.documentId, documents.id))
  .groupBy(documentGroups.id)
  .orderBy(desc(documentGroups.createdAt));

  console.log(`[DB] getAllDocumentGroups took ${Date.now() - start}ms, returned ${result.length} groups`);

  return result.map(r => ({
    ...r.group,
    itemCount: Number(r.itemCount) || 0
  }));
}

export async function getActiveDocumentGroups(): Promise<DocumentGroup[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(documentGroups)
    .where(eq(documentGroups.isActive, true))
    .orderBy(asc(documentGroups.name));
}

export async function getDocumentGroupById(id: number): Promise<DocumentGroup | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(documentGroups).where(eq(documentGroups.id, id)).limit(1);
  return result[0];
}

export async function getDocumentGroupWithItems(id: number): Promise<{
  group: DocumentGroup;
  items: Array<DocumentGroupItem & { document: Document }>;
} | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const group = await getDocumentGroupById(id);
  if (!group) return null;

  // First check raw items without join to diagnose orphaned entries
  const rawItems = await db.select().from(documentGroupItems)
    .where(eq(documentGroupItems.documentGroupId, id));
  console.log(`[DB] getDocumentGroupWithItems: group ${id} has ${rawItems.length} raw items in document_group_items`);

  const items = await db.select({
    item: documentGroupItems,
    document: documents
  })
  .from(documentGroupItems)
  .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
  .where(eq(documentGroupItems.documentGroupId, id))
  .orderBy(asc(documentGroupItems.sortOrder));

  console.log(`[DB] getDocumentGroupWithItems: group ${id} has ${items.length} items after joining with documents`);

  if (rawItems.length > 0 && items.length === 0) {
    console.warn(`[DB] WARNING: Group ${id} has orphaned document_group_items entries! Document IDs: ${rawItems.map(r => r.documentId).join(', ')}`);
  }

  return {
    group,
    items: items.map(i => ({ ...i.item, document: i.document }))
  };
}

export async function updateDocumentGroup(id: number, updates: Partial<InsertDocumentGroup>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(documentGroups).set(updates).where(eq(documentGroups.id, id));
}

export async function deleteDocumentGroup(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Delete associated items first
  await db.delete(documentGroupItems).where(eq(documentGroupItems.documentGroupId, id));
  await db.delete(documentGroups).where(eq(documentGroups.id, id));
}

/**
 * Calculate age from date of birth.
 * Uses robust parsing that handles both Date objects and date strings,
 * with UTC methods to avoid timezone issues.
 *
 * @param dateOfBirth - Patient's date of birth (Date object or string)
 * @returns Age in years
 */
export function calculateAge(dateOfBirth: Date | string | null | undefined): number {
  if (!dateOfBirth) return 0;

  let year: number, month: number, day: number;

  if (dateOfBirth instanceof Date) {
    if (isNaN(dateOfBirth.getTime())) return 0;
    // Use UTC methods to avoid timezone issues
    year = dateOfBirth.getUTCFullYear();
    month = dateOfBirth.getUTCMonth();
    day = dateOfBirth.getUTCDate();
  } else {
    // Parse string date
    const dateStr = String(dateOfBirth);

    // Handle ISO format (2001-08-24T00:00:00.000Z) or YYYY-MM-DD
    const isoMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      year = parseInt(isoMatch[1], 10);
      month = parseInt(isoMatch[2], 10) - 1; // JS months are 0-indexed
      day = parseInt(isoMatch[3], 10);
    } else {
      // Handle MM/DD/YYYY format
      const usMatch = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (usMatch) {
        year = parseInt(usMatch[3], 10);
        month = parseInt(usMatch[1], 10) - 1;
        day = parseInt(usMatch[2], 10);
      } else {
        return 0; // Invalid format
      }
    }
  }

  // Use LA timezone for "today" to ensure consistent age calculation
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth();
  const todayDay = today.getDate();

  let age = todayYear - year;

  // Check if birthday hasn't occurred yet this year
  if (todayMonth < month || (todayMonth === month && todayDay < day)) {
    age--;
  }

  // Prevent negative ages
  return Math.max(0, age);
}

/**
 * Get the appropriate consent document group based on patient age
 * Only two age groups exist: pediatric (under 18) and adult (18+)
 * @param patientDob - Patient's date of birth (required to determine correct consent group)
 * @returns The appropriate consent document group or null if none found for the age group
 */
export async function getConsentDocumentGroup(patientDob?: Date | string | null): Promise<DocumentGroup | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Determine age group based on patient's date of birth
  // Default to pediatric if no DOB provided (safer for a pediatric practice)
  // Pass patientDob directly - calculateAge handles both Date and string types
  let targetAgeGroup: 'pediatric' | 'adult' = 'pediatric';
  if (patientDob) {
    const age = calculateAge(patientDob);
    targetAgeGroup = age >= 18 ? 'adult' : 'pediatric';
  }

  // Find consent group with isConsent=true and matching age group
  // First try exact age group match, then fall back to 'all'
  const consentGroups = await db.select().from(documentGroups)
    .where(
      and(
        eq(documentGroups.isConsent, true),
        eq(documentGroups.isActive, true),
        eq(documentGroups.ageGroup, targetAgeGroup)
      )
    )
    .orderBy(asc(documentGroups.name))
    .limit(1);

  if (consentGroups.length > 0) {
    return consentGroups[0];
  }

  // No fallback to 'all' age group - must match exact age group
  // This prevents adult consent forms from being attached to pediatric patients
  return null;
}

// ============ DOCUMENT GROUP ITEMS ============
export async function addDocumentToGroup(groupId: number, documentId: number, sortOrder: number = 0): Promise<{ id: number; groupId: number; documentId: number; sortOrder: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(documentGroupItems).values({
    documentGroupId: groupId,
    documentId,
    sortOrder
  }).returning();
  // Map to return groupId instead of documentGroupId for consistency
  return {
    id: created.id,
    groupId: created.documentGroupId,
    documentId: created.documentId,
    sortOrder: created.sortOrder
  };
}

export async function removeDocumentFromGroup(groupId: number, documentId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(documentGroupItems).where(
    and(
      eq(documentGroupItems.documentGroupId, groupId),
      eq(documentGroupItems.documentId, documentId)
    )
  );
}

export async function updateGroupItemOrder(groupId: number, documentId: number, sortOrder: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(documentGroupItems)
    .set({ sortOrder })
    .where(
      and(
        eq(documentGroupItems.documentGroupId, groupId),
        eq(documentGroupItems.documentId, documentId)
      )
    );
}

export async function getGroupItems(groupId: number): Promise<Array<DocumentGroupItem & { document: Document }>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const items = await db.select({
    item: documentGroupItems,
    document: documents
  })
  .from(documentGroupItems)
  .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
  .where(eq(documentGroupItems.documentGroupId, groupId))
  .orderBy(asc(documentGroupItems.sortOrder));
  
  return items.map(i => ({ ...i.item, document: i.document }));
}

// Clean up orphaned document_group_items entries (where documentId doesn't exist in documents table)
export async function cleanupOrphanedGroupItems(): Promise<{ deletedCount: number; groupsAffected: number[] }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Find orphaned entries (items referencing non-existent documents)
  const allItems = await db.select().from(documentGroupItems);
  const allDocIds = new Set((await db.select({ id: documents.id }).from(documents)).map(d => d.id));

  const orphanedItems = allItems.filter(item => !allDocIds.has(item.documentId));

  if (orphanedItems.length === 0) {
    console.log('[DB] No orphaned document_group_items found');
    return { deletedCount: 0, groupsAffected: [] };
  }

  const groupsAffected = [...new Set(orphanedItems.map(item => item.documentGroupId))];
  console.log(`[DB] Found ${orphanedItems.length} orphaned document_group_items in groups: ${groupsAffected.join(', ')}`);

  // Delete orphaned entries
  for (const item of orphanedItems) {
    await db.delete(documentGroupItems).where(eq(documentGroupItems.id, item.id));
  }

  console.log(`[DB] Deleted ${orphanedItems.length} orphaned entries`);
  return { deletedCount: orphanedItems.length, groupsAffected };
}

// Diagnose orphaned entries without deleting - shows what's missing
export async function diagnoseOrphanedGroupItems(): Promise<{
  orphanedCount: number;
  orphanedItems: Array<{
    itemId: number;
    groupId: number;
    groupName: string;
    documentId: number;
    sortOrder: number;
  }>;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get all items with their group info
  const allItems = await db.select({
    item: documentGroupItems,
    group: documentGroups
  })
  .from(documentGroupItems)
  .innerJoin(documentGroups, eq(documentGroupItems.documentGroupId, documentGroups.id));

  const allDocIds = new Set((await db.select({ id: documents.id }).from(documents)).map(d => d.id));

  const orphanedItems = allItems
    .filter(item => !allDocIds.has(item.item.documentId))
    .map(item => ({
      itemId: item.item.id,
      groupId: item.group.id,
      groupName: item.group.name,
      documentId: item.item.documentId,
      sortOrder: item.item.sortOrder
    }))
    .sort((a, b) => a.groupId - b.groupId || a.sortOrder - b.sortOrder);

  return {
    orphanedCount: orphanedItems.length,
    orphanedItems
  };
}

// Update an orphaned group item to point to a new document ID
export async function updateOrphanedGroupItem(itemId: number, newDocumentId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(documentGroupItems)
    .set({ documentId: newDocumentId })
    .where(eq(documentGroupItems.id, itemId));

  console.log(`[DB] Updated document_group_item ${itemId} to point to document ${newDocumentId}`);
}

// ============ FORM PACKETS ============
export async function createFormPacket(data: InsertFormPacket): Promise<FormPacket> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(formPackets).values(data).returning();
  return created;
}

export async function getAllFormPackets(): Promise<Array<FormPacket & { visitType: VisitType; documentGroup: DocumentGroup }>> {
  const start = Date.now();
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select({
    packet: formPackets,
    visitType: visitTypes,
    documentGroup: documentGroups
  })
  .from(formPackets)
  .innerJoin(visitTypes, eq(formPackets.visitTypeId, visitTypes.id))
  .innerJoin(documentGroups, eq(formPackets.documentGroupId, documentGroups.id))
  .orderBy(asc(visitTypes.sortOrder), asc(visitTypes.name));

  console.log(`[DB] getAllFormPackets took ${Date.now() - start}ms, returned ${result.length} rows`);
  return result.map(r => ({ ...r.packet, visitType: r.visitType, documentGroup: r.documentGroup }));
}

/**
 * Get form packets for a visit type, filtered by patient age
 * Follows the same logic as getConsentDocumentGroup for consistency:
 * - Defaults to 'pediatric' if no DOB provided (safer for a pediatric practice)
 * - Only matches exact age group - no fallback to 'all'
 * - This prevents adult forms from being sent to pediatric patients
 *
 * @param visitTypeId - The visit type ID to get packets for
 * @param patientDob - Patient date of birth for age-based filtering
 *                     If not provided, defaults to 'pediatric' age group
 */
export async function getFormPacketsByVisitType(
  visitTypeId: number,
  patientDob?: Date | string | null
): Promise<Array<FormPacket & { documentGroup: DocumentGroup }>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Determine age group based on patient's date of birth
  // Default to pediatric if no DOB provided (safer for a pediatric practice)
  // This matches the consent form logic in getConsentDocumentGroup
  // Pass patientDob directly - calculateAge handles both Date and string types
  let targetAgeGroup: 'pediatric' | 'adult' = 'pediatric';
  if (patientDob) {
    const age = calculateAge(patientDob);
    targetAgeGroup = age >= 18 ? 'adult' : 'pediatric';
  }

  const result = await db.select({
    packet: formPackets,
    documentGroup: documentGroups
  })
  .from(formPackets)
  .innerJoin(documentGroups, eq(formPackets.documentGroupId, documentGroups.id))
  .where(
    and(
      eq(formPackets.visitTypeId, visitTypeId),
      eq(formPackets.isActive, true),
      // Filter by age group: match exact age group OR 'all' (age-agnostic packets)
      // This prevents adult-only forms from being sent to children
      or(
        eq(documentGroups.ageGroup, targetAgeGroup),
        eq(documentGroups.ageGroup, 'all')
      )
    )
  );

  return result.map(r => ({ ...r.packet, documentGroup: r.documentGroup }));
}

export async function getDefaultPacketForVisitType(visitTypeId: number): Promise<(FormPacket & { documentGroup: DocumentGroup }) | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select({
    packet: formPackets,
    documentGroup: documentGroups
  })
  .from(formPackets)
  .innerJoin(documentGroups, eq(formPackets.documentGroupId, documentGroups.id))
  .where(
    and(
      eq(formPackets.visitTypeId, visitTypeId),
      eq(formPackets.isDefault, true),
      eq(formPackets.isActive, true)
    )
  )
  .limit(1);
  
  if (result.length === 0) return null;
  return { ...result[0].packet, documentGroup: result[0].documentGroup };
}

export async function updateFormPacket(id: number, updates: Partial<InsertFormPacket>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(formPackets).set(updates).where(eq(formPackets.id, id));
}

export async function deleteFormPacket(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(formPackets).where(eq(formPackets.id, id));
}

// ============ PATIENT FORM SESSIONS ============
export async function createPatientFormSession(data: InsertPatientFormSession): Promise<PatientFormSession> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Validate that document group exists if provided
  if (data.documentGroupId) {
    const docGroup = await db.select().from(documentGroups)
      .where(eq(documentGroups.id, data.documentGroupId))
      .limit(1);

    if (!docGroup[0]) {
      throw new Error(`Document group with ID ${data.documentGroupId} not found`);
    }
  }

  const [created] = await db.insert(patientFormSessions).values(data).returning();
  
  // Create sessionDocumentGroups entry if documentGroupId is provided
  if (data.documentGroupId) {
    await db.insert(sessionDocumentGroups).values({
      sessionId: created.id,
      documentGroupId: data.documentGroupId,
      addedAt: new Date(),
    });
  }
  
  return created;
}

export async function getPatientFormSessionByToken(token: string): Promise<PatientFormSession | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.select().from(patientFormSessions)
    .where(eq(patientFormSessions.accessToken, token))
    .limit(1);
  return result[0];
}

/**
 * Check if a form session has expired.
 *
 * Expiration logic:
 * - If session has an appointment: expires 48 hours after appointment date/time
 * - If session has no appointment: uses the stored expiresAt field (7-day default)
 *
 * This allows forms to be sent months in advance while still expiring
 * shortly after the appointment. Changes to appointment time are automatically
 * reflected since we check against the current appointment data.
 */
export async function isFormSessionExpired(session: { appointmentId: number | null; expiresAt: Date }): Promise<boolean> {
  const now = new Date();

  // If session has an appointment, check expiration relative to appointment time
  if (session.appointmentId) {
    const appointment = await getAppointmentById(session.appointmentId);
    if (appointment && appointment.appointmentDate) {
      // Calculate expiration as appointment date/time + 48 hours
      const appointmentDateTime = new Date(appointment.appointmentDate);

      // If there's a specific appointment time (e.g., "14:30"), apply it
      if (appointment.appointmentTime) {
        const [hours, minutes] = appointment.appointmentTime.split(':').map(Number);
        if (!isNaN(hours) && !isNaN(minutes)) {
          appointmentDateTime.setHours(hours, minutes, 0, 0);
        }
      }

      // Expiration is 48 hours after appointment
      const expirationTime = new Date(appointmentDateTime.getTime() + 48 * 60 * 60 * 1000);
      return now > expirationTime;
    }
  }

  // Fallback to stored expiresAt for sessions without appointments
  return now > new Date(session.expiresAt);
}

export async function getPatientFormSessionById(id: number): Promise<PatientFormSession | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(patientFormSessions)
    .where(eq(patientFormSessions.id, id))
    .limit(1);
  return result[0];
}

export async function updatePatientFormSession(id: number, updates: Partial<InsertPatientFormSession>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(patientFormSessions).set(updates).where(eq(patientFormSessions.id, id));
}

export async function getPatientFormSessions(patientId: number): Promise<Array<PatientFormSession & { documentGroup: DocumentGroup; documents: Document[]; documentCompletionStatus: DocumentCompletionStatus[] }>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Use LEFT JOIN to prevent query failures when document groups are missing (orphaned data)
  const resultRaw = await db.select({
    session: patientFormSessions,
    documentGroup: documentGroups
  })
  .from(patientFormSessions)
  .leftJoin(documentGroups, eq(patientFormSessions.documentGroupId, documentGroups.id))
  .where(eq(patientFormSessions.patientId, patientId))
  .orderBy(desc(patientFormSessions.createdAt));

  // Filter out sessions with missing document groups
  const result = resultRaw.filter(r => r.documentGroup !== null);
  
  // Fetch documents and completion status for each session
  const sessionsWithDocs = await Promise.all(
    result.map(async (r) => {
      // Get documents in the group
      const groupItems = await db.select({
        document: documents
      })
      .from(documentGroupItems)
      .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
      .where(eq(documentGroupItems.documentGroupId, r.documentGroup.id))
      .orderBy(asc(documentGroupItems.id));
      
      // Get completion status for this session
      const completionStatuses = await db.select()
        .from(documentCompletionStatus)
        .where(eq(documentCompletionStatus.sessionId, r.session.id));
      
      return {
        ...r.session,
        documentGroup: r.documentGroup,
        documents: groupItems.map(g => g.document),
        documentCompletionStatus: completionStatuses
      };
    })
  );
  
  return sessionsWithDocs;
}

export async function getPendingFormSessions(): Promise<Array<PatientFormSession & { patient: Patient; documentGroup: DocumentGroup }>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const resultRaw = await db.select({
    session: patientFormSessions,
    patient: patients,
    documentGroup: documentGroups
  })
  .from(patientFormSessions)
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .leftJoin(documentGroups, eq(patientFormSessions.documentGroupId, documentGroups.id))
  .where(or(
    eq(patientFormSessions.status, 'pending'),
    eq(patientFormSessions.status, 'in_progress')
  ))
  .orderBy(desc(patientFormSessions.createdAt));

  // Filter out sessions with missing document groups
  const result = resultRaw.filter(r => r.documentGroup !== null);

  return result.map(r => ({ ...r.session, patient: r.patient, documentGroup: r.documentGroup! }));
}

// ============ PATIENT FORM RESPONSES ============
export async function saveFormResponse(data: InsertPatientFormResponse): Promise<PatientFormResponse> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Check if response already exists for this session/field
  const existing = await db.select().from(patientFormResponses)
    .where(
      and(
        eq(patientFormResponses.sessionId, data.sessionId),
        eq(patientFormResponses.fieldId, data.fieldId)
      )
    )
    .limit(1);
  
  if (existing.length > 0) {
    // Update existing
    await db.update(patientFormResponses)
      .set({ fieldValue: data.fieldValue, signatureData: data.signatureData })
      .where(eq(patientFormResponses.id, existing[0].id));
    return { ...existing[0], ...data };
  }
  
  // Create new
  const [created] = await db.insert(patientFormResponses).values(data).returning();
  return created;
}

export async function getFormResponsesBySession(sessionId: number): Promise<PatientFormResponse[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(patientFormResponses)
    .where(eq(patientFormResponses.sessionId, sessionId));
}

export async function getFormResponsesByDocument(sessionId: number, documentId: number): Promise<PatientFormResponse[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(patientFormResponses)
    .where(
      and(
        eq(patientFormResponses.sessionId, sessionId),
        eq(patientFormResponses.documentId, documentId)
      )
    );
}

// ============ COMPLETED FORM PDFS ============
export async function saveCompletedFormPdf(data: InsertCompletedFormPdf): Promise<CompletedFormPdf> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [created] = await db.insert(completedFormPdfs).values(data).returning();
  return created;
}

export async function getCompletedPdfsBySession(sessionId: number): Promise<CompletedFormPdf[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return db.select().from(completedFormPdfs)
    .where(eq(completedFormPdfs.sessionId, sessionId));
}

// Get completed PDFs with document names (for patient download)
export async function getCompletedPdfsWithNames(sessionId: number): Promise<Array<{
  id: number;
  sessionId: number;
  documentId: number;
  documentName: string;
  s3Key: string;
  s3Url: string;
  generatedAt: Date;
}>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const results = await db.select({
    id: completedFormPdfs.id,
    sessionId: completedFormPdfs.sessionId,
    documentId: completedFormPdfs.documentId,
    documentName: documents.name,
    s3Key: completedFormPdfs.s3Key,
    s3Url: completedFormPdfs.s3Url,
    generatedAt: completedFormPdfs.generatedAt,
  })
  .from(completedFormPdfs)
  .innerJoin(documents, eq(completedFormPdfs.documentId, documents.id))
  .where(eq(completedFormPdfs.sessionId, sessionId));

  return results;
}

// ============ COMPLETED FORMS REPOSITORY ============
export async function getAllCompletedForms(options: {
  limit?: number;
  offset?: number;
  search?: string;
  startDate?: Date;
  endDate?: Date;
  sortBy?: 'date' | 'patient' | 'document';
  sortOrder?: 'asc' | 'desc';
  uploadedToEcw?: boolean; // Filter by upload status
}): Promise<{
  forms: Array<{
    id: number;
    sessionId: number;
    documentId: number;
    documentName: string;
    patientId: number;
    patientFirstName: string;
    patientLastName: string;
    s3Key: string | null;
    s3Url: string | null;
    generatedAt: Date;
    pdfExists: boolean;
    uploadedToEcw: boolean;
    uploadedBy: number | null;
    uploadedByName: string | null;
    uploadedAt: Date | null;
  }>;
  total: number;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const {
    limit = 50,
    offset = 0,
    search = '',
    startDate,
    endDate,
    sortBy = 'date',
    sortOrder = 'desc',
    uploadedToEcw,
  } = options;

  // Query completed sessions and their documents through document groups
  // This shows forms immediately when completed, not waiting for PDF generation
  const completedSessions = await db.select({
    sessionId: patientFormSessions.id,
    patientId: patients.id,
    patientFirstName: patients.firstName,
    patientLastName: patients.lastName,
    completedAt: patientFormSessions.completedAt,
    documentGroupId: patientFormSessions.documentGroupId,
  })
  .from(patientFormSessions)
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .where(eq(patientFormSessions.status, 'completed'));

  // For each session, get its documents through document groups
  const results: Array<{
    id: number;
    sessionId: number;
    documentId: number;
    documentName: string;
    patientId: number;
    patientFirstName: string;
    patientLastName: string;
    s3Key: string | null;
    s3Url: string | null;
    generatedAt: Date;
    pdfExists: boolean;
    uploadedToEcw: boolean;
    uploadedBy: number | null;
    uploadedByName: string | null;
    uploadedAt: Date | null;
  }> = [];

  for (const session of completedSessions) {
    // Skip sessions without completedAt date or outside date range
    if (!session.completedAt) continue;

    if (startDate && session.completedAt < startDate) continue;
    if (endDate && session.completedAt > endDate) continue;

    // Get documents for this session from document group (only PDF documents)
    const groupItems = await db.select({
      documentId: documents.id,
      documentName: documents.name,
    })
    .from(documentGroupItems)
    .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
    .where(and(
      eq(documentGroupItems.documentGroupId, session.documentGroupId),
      eq(documents.fileType, 'pdf')
    ));

    // Also get documents from additional document groups
    const additionalGroups = await db.select({
      documentGroupId: sessionDocumentGroups.documentGroupId,
    })
    .from(sessionDocumentGroups)
    .where(eq(sessionDocumentGroups.sessionId, session.sessionId));

    for (const ag of additionalGroups) {
      if (ag.documentGroupId === session.documentGroupId) continue;
      const additionalItems = await db.select({
        documentId: documents.id,
        documentName: documents.name,
      })
      .from(documentGroupItems)
      .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
      .where(and(
        eq(documentGroupItems.documentGroupId, ag.documentGroupId),
        eq(documents.fileType, 'pdf')
      ));

      for (const item of additionalItems) {
        if (!groupItems.find(g => g.documentId === item.documentId)) {
          groupItems.push(item);
        }
      }
    }

    // Check which documents have PDFs generated
    const existingPdfs = await db.select()
      .from(completedFormPdfs)
      .where(eq(completedFormPdfs.sessionId, session.sessionId));

    const pdfMap = new Map(existingPdfs.map(p => [p.documentId, p]));

    // Add a row for each document
    for (const doc of groupItems) {
      const pdf = pdfMap.get(doc.documentId);

      // Filter by uploadedToEcw if specified
      // Forms without PDFs are considered not uploaded
      const isUploaded = pdf?.uploadedToEcw ?? false;
      if (uploadedToEcw !== undefined && isUploaded !== uploadedToEcw) {
        continue;
      }

      results.push({
        // Use PDF id if exists, otherwise use a composite id (negative to distinguish)
        id: pdf?.id ?? -(session.sessionId * 10000 + doc.documentId),
        sessionId: session.sessionId,
        documentId: doc.documentId,
        documentName: doc.documentName,
        patientId: session.patientId,
        patientFirstName: session.patientFirstName,
        patientLastName: session.patientLastName,
        s3Key: pdf?.s3Key ?? null,
        s3Url: pdf?.s3Url ?? null,
        generatedAt: pdf?.generatedAt ?? session.completedAt,
        pdfExists: !!pdf,
        uploadedToEcw: isUploaded,
        uploadedBy: pdf?.uploadedBy ?? null,
        uploadedByName: pdf?.uploadedByName ?? null,
        uploadedAt: pdf?.uploadedAt ?? null,
      });
    }
  }

  // Filter by search term (patient name or document name)
  let filteredResults = results;
  if (search) {
    const searchLower = search.toLowerCase();
    filteredResults = results.filter(r =>
      r.patientFirstName.toLowerCase().includes(searchLower) ||
      r.patientLastName.toLowerCase().includes(searchLower) ||
      r.documentName.toLowerCase().includes(searchLower) ||
      `${r.patientLastName} ${r.patientFirstName}`.toLowerCase().includes(searchLower) ||
      `${r.patientFirstName} ${r.patientLastName}`.toLowerCase().includes(searchLower)
    );
  }

  // Sort results
  filteredResults.sort((a, b) => {
    let comparison = 0;
    switch (sortBy) {
      case 'date':
        comparison = new Date(a.generatedAt).getTime() - new Date(b.generatedAt).getTime();
        break;
      case 'patient':
        comparison = `${a.patientLastName} ${a.patientFirstName}`.localeCompare(`${b.patientLastName} ${b.patientFirstName}`);
        break;
      case 'document':
        comparison = a.documentName.localeCompare(b.documentName);
        break;
    }
    return sortOrder === 'desc' ? -comparison : comparison;
  });

  // Apply pagination
  const paginatedResults = filteredResults.slice(offset, offset + limit);

  return {
    forms: paginatedResults,
    total: filteredResults.length,
  };
}

// Get completed forms grouped by session (one row per appointment/form packet)
export async function getCompletedSessionsGrouped(options: {
  limit?: number;
  offset?: number;
  search?: string;
  startDate?: Date;
  endDate?: Date;
  sortBy?: 'date' | 'patient';
  sortOrder?: 'asc' | 'desc';
  locationId?: number; // Filter by appointment location
  uploadedToEcw?: boolean; // Filter by upload status (all docs in session must match)
}): Promise<{
  sessions: Array<{
    sessionId: number;
    accessToken: string;
    patientId: number;
    chartNumber: string | null;
    patientFirstName: string;
    patientLastName: string;
    appointmentId: number | null;
    appointmentDate: Date | null;
    appointmentTime: string | null;
    visitTypeName: string | null;
    locationName: string | null;
    documentCount: number;
    completedAt: Date;
    allUploaded: boolean; // True if all documents in session are uploaded
  }>;
  total: number;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const {
    limit = 50,
    offset = 0,
    search = '',
    startDate,
    endDate,
    sortBy = 'date',
    sortOrder = 'desc',
    uploadedToEcw,
    locationId,
  } = options;

  // Build where conditions for the main query
  const whereConditions: any[] = [eq(patientFormSessions.status, 'completed')];
  if (startDate) {
    whereConditions.push(gte(patientFormSessions.completedAt, startDate));
  }
  if (endDate) {
    whereConditions.push(lte(patientFormSessions.completedAt, endDate));
  }
  if (locationId) {
    whereConditions.push(eq(appointments.locationId, locationId));
  }

  // Single query with JOINs to get all session data including appointment/visit type info
  const completedSessions = await db.select({
    sessionId: patientFormSessions.id,
    accessToken: patientFormSessions.accessToken,
    patientId: patients.id,
    chartNumber: patients.patientId,
    patientFirstName: patients.firstName,
    patientLastName: patients.lastName,
    completedAt: patientFormSessions.completedAt,
    documentGroupId: patientFormSessions.documentGroupId,
    appointmentId: patientFormSessions.appointmentId,
    appointmentDate: appointments.appointmentDate,
    appointmentTime: appointments.appointmentTime,
    visitTypeName: visitTypes.name,
    locationName: locations.name,
  })
  .from(patientFormSessions)
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
  .leftJoin(visitTypes, eq(appointments.visitTypeId, visitTypes.id))
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .where(and(...whereConditions));

  if (completedSessions.length === 0) {
    return { sessions: [], total: 0 };
  }

  // Collect all unique document group IDs and session IDs for batch queries
  const sessionIds = completedSessions.map(s => s.sessionId);
  const documentGroupIds = Array.from(new Set(completedSessions.map(s => s.documentGroupId).filter(Boolean))) as number[];

  // Batch query 1: Get document counts per document group (PDF documents only)
  const docCountsByGroup = new Map<number, Set<number>>();
  if (documentGroupIds.length > 0) {
    const groupDocs = await db.select({
      documentGroupId: documentGroupItems.documentGroupId,
      documentId: documents.id,
    })
    .from(documentGroupItems)
    .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
    .where(and(
      inArray(documentGroupItems.documentGroupId, documentGroupIds),
      eq(documents.fileType, 'pdf')
    ));

    for (const doc of groupDocs) {
      if (!docCountsByGroup.has(doc.documentGroupId)) {
        docCountsByGroup.set(doc.documentGroupId, new Set());
      }
      docCountsByGroup.get(doc.documentGroupId)!.add(doc.documentId);
    }
  }

  // Batch query 2: Get additional document groups per session
  const additionalGroupsBySession = new Map<number, number[]>();
  if (sessionIds.length > 0) {
    const additionalGroups = await db.select({
      sessionId: sessionDocumentGroups.sessionId,
      documentGroupId: sessionDocumentGroups.documentGroupId,
    })
    .from(sessionDocumentGroups)
    .where(inArray(sessionDocumentGroups.sessionId, sessionIds));

    for (const ag of additionalGroups) {
      if (!additionalGroupsBySession.has(ag.sessionId)) {
        additionalGroupsBySession.set(ag.sessionId, []);
      }
      additionalGroupsBySession.get(ag.sessionId)!.push(ag.documentGroupId);
    }

    // Fetch documents for any additional groups not already fetched
    const additionalGroupIds = Array.from(new Set(additionalGroups.map(ag => ag.documentGroupId)));
    const missingGroupIds = additionalGroupIds.filter(id => !docCountsByGroup.has(id));
    if (missingGroupIds.length > 0) {
      const additionalDocs = await db.select({
        documentGroupId: documentGroupItems.documentGroupId,
        documentId: documents.id,
      })
      .from(documentGroupItems)
      .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
      .where(and(
        inArray(documentGroupItems.documentGroupId, missingGroupIds),
        eq(documents.fileType, 'pdf')
      ));

      for (const doc of additionalDocs) {
        if (!docCountsByGroup.has(doc.documentGroupId)) {
          docCountsByGroup.set(doc.documentGroupId, new Set());
        }
        docCountsByGroup.get(doc.documentGroupId)!.add(doc.documentId);
      }
    }
  }

  // Batch query 3: Get upload status for all sessions at once
  const uploadStatusBySession = new Map<number, { total: number; uploaded: number }>();
  if (sessionIds.length > 0) {
    const allPdfs = await db.select({
      sessionId: completedFormPdfs.sessionId,
      documentId: completedFormPdfs.documentId,
      uploadedToEcw: completedFormPdfs.uploadedToEcw,
    })
    .from(completedFormPdfs)
    .where(inArray(completedFormPdfs.sessionId, sessionIds));

    for (const pdf of allPdfs) {
      if (!uploadStatusBySession.has(pdf.sessionId)) {
        uploadStatusBySession.set(pdf.sessionId, { total: 0, uploaded: 0 });
      }
      const status = uploadStatusBySession.get(pdf.sessionId)!;
      status.total++;
      if (pdf.uploadedToEcw) {
        status.uploaded++;
      }
    }
  }

  // Process sessions in memory (no more database queries in the loop)
  const results: Array<{
    sessionId: number;
    accessToken: string;
    patientId: number;
    chartNumber: string | null;
    patientFirstName: string;
    patientLastName: string;
    appointmentId: number | null;
    appointmentDate: Date | null;
    appointmentTime: string | null;
    visitTypeName: string | null;
    locationName: string | null;
    documentCount: number;
    completedAt: Date;
    allUploaded: boolean;
  }> = [];

  for (const session of completedSessions) {
    if (!session.completedAt) continue;

    // Calculate total document count from primary + additional groups
    const allDocIds = new Set<number>();
    if (session.documentGroupId && docCountsByGroup.has(session.documentGroupId)) {
      Array.from(docCountsByGroup.get(session.documentGroupId)!).forEach(id => allDocIds.add(id));
    }
    const additionalGroups = additionalGroupsBySession.get(session.sessionId) || [];
    for (const groupId of additionalGroups) {
      if (groupId !== session.documentGroupId && docCountsByGroup.has(groupId)) {
        Array.from(docCountsByGroup.get(groupId)!).forEach(id => allDocIds.add(id));
      }
    }

    const documentCount = allDocIds.size;
    if (documentCount === 0) continue;

    // Check upload status
    // A session is "uploaded" if all its actually generated PDFs are marked as uploaded
    // Use uploadStatus.total (actual PDFs) rather than documentCount (expected from groups)
    // to avoid sessions getting lost when PDF generation differs from document groups
    const uploadStatus = uploadStatusBySession.get(session.sessionId);
    const allUploaded = uploadStatus && uploadStatus.total > 0
      ? uploadStatus.uploaded === uploadStatus.total
      : false;

    // Filter by uploadedToEcw if specified
    if (uploadedToEcw !== undefined && allUploaded !== uploadedToEcw) {
      continue;
    }

    results.push({
      sessionId: session.sessionId,
      accessToken: session.accessToken,
      patientId: session.patientId,
      chartNumber: session.chartNumber,
      patientFirstName: session.patientFirstName,
      patientLastName: session.patientLastName,
      appointmentId: session.appointmentId,
      appointmentDate: session.appointmentDate,
      appointmentTime: session.appointmentTime,
      visitTypeName: session.visitTypeName,
      locationName: session.locationName,
      documentCount,
      completedAt: session.completedAt,
      allUploaded,
    });
  }

  // Filter by search term (patient name, chart number, or visit type)
  let filteredResults = results;
  if (search) {
    const searchLower = search.toLowerCase();
    filteredResults = results.filter(r =>
      r.patientFirstName.toLowerCase().includes(searchLower) ||
      r.patientLastName.toLowerCase().includes(searchLower) ||
      `${r.patientLastName} ${r.patientFirstName}`.toLowerCase().includes(searchLower) ||
      `${r.patientFirstName} ${r.patientLastName}`.toLowerCase().includes(searchLower) ||
      (r.chartNumber && r.chartNumber.toLowerCase().includes(searchLower)) ||
      (r.visitTypeName && r.visitTypeName.toLowerCase().includes(searchLower))
    );
  }

  // Sort results
  filteredResults.sort((a, b) => {
    let comparison = 0;
    switch (sortBy) {
      case 'date':
        comparison = new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime();
        break;
      case 'patient':
        comparison = `${a.patientLastName} ${a.patientFirstName}`.localeCompare(`${b.patientLastName} ${b.patientFirstName}`);
        break;
    }
    return sortOrder === 'desc' ? -comparison : comparison;
  });

  // Apply pagination
  const paginatedResults = filteredResults.slice(offset, offset + limit);

  return {
    sessions: paginatedResults,
    total: filteredResults.length,
  };
}

// Get counts of sessions (grouped) pending vs uploaded
// Optimized to use batch queries instead of N+1 queries
export async function getCompletedSessionsCounts(): Promise<{ pending: number; uploaded: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get all completed sessions with valid patients
  const completedSessions = await db.select({
    sessionId: patientFormSessions.id,
    documentGroupId: patientFormSessions.documentGroupId,
  })
  .from(patientFormSessions)
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .where(eq(patientFormSessions.status, 'completed'));

  if (completedSessions.length === 0) {
    return { pending: 0, uploaded: 0 };
  }

  // Collect all unique document group IDs and session IDs for batch queries
  const sessionIds = completedSessions.map(s => s.sessionId);
  const documentGroupIds = Array.from(new Set(completedSessions.map(s => s.documentGroupId).filter(Boolean))) as number[];

  // Batch query 1: Get document counts per document group (PDF documents only)
  const docCountsByGroup = new Map<number, Set<number>>();
  if (documentGroupIds.length > 0) {
    const groupDocs = await db.select({
      documentGroupId: documentGroupItems.documentGroupId,
      documentId: documents.id,
    })
    .from(documentGroupItems)
    .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
    .where(and(
      inArray(documentGroupItems.documentGroupId, documentGroupIds),
      eq(documents.fileType, 'pdf')
    ));

    for (const doc of groupDocs) {
      if (!docCountsByGroup.has(doc.documentGroupId)) {
        docCountsByGroup.set(doc.documentGroupId, new Set());
      }
      docCountsByGroup.get(doc.documentGroupId)!.add(doc.documentId);
    }
  }

  // Batch query 2: Get additional document groups per session
  const additionalGroupsBySession = new Map<number, number[]>();
  const additionalGroups = await db.select({
    sessionId: sessionDocumentGroups.sessionId,
    documentGroupId: sessionDocumentGroups.documentGroupId,
  })
  .from(sessionDocumentGroups)
  .where(inArray(sessionDocumentGroups.sessionId, sessionIds));

  for (const ag of additionalGroups) {
    if (!additionalGroupsBySession.has(ag.sessionId)) {
      additionalGroupsBySession.set(ag.sessionId, []);
    }
    additionalGroupsBySession.get(ag.sessionId)!.push(ag.documentGroupId);
  }

  // Fetch documents for any additional groups not already fetched
  const additionalGroupIds = [...new Set(additionalGroups.map(ag => ag.documentGroupId))];
  const missingGroupIds = additionalGroupIds.filter(id => !docCountsByGroup.has(id));
  if (missingGroupIds.length > 0) {
    const additionalDocs = await db.select({
      documentGroupId: documentGroupItems.documentGroupId,
      documentId: documents.id,
    })
    .from(documentGroupItems)
    .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
    .where(and(
      inArray(documentGroupItems.documentGroupId, missingGroupIds),
      eq(documents.fileType, 'pdf')
    ));

    for (const doc of additionalDocs) {
      if (!docCountsByGroup.has(doc.documentGroupId)) {
        docCountsByGroup.set(doc.documentGroupId, new Set());
      }
      docCountsByGroup.get(doc.documentGroupId)!.add(doc.documentId);
    }
  }

  // Batch query 3: Get upload status for all sessions at once
  const uploadStatusBySession = new Map<number, { total: number; uploaded: number }>();
  const allPdfs = await db.select({
    sessionId: completedFormPdfs.sessionId,
    documentId: completedFormPdfs.documentId,
    uploadedToEcw: completedFormPdfs.uploadedToEcw,
  })
  .from(completedFormPdfs)
  .where(inArray(completedFormPdfs.sessionId, sessionIds));

  for (const pdf of allPdfs) {
    if (!uploadStatusBySession.has(pdf.sessionId)) {
      uploadStatusBySession.set(pdf.sessionId, { total: 0, uploaded: 0 });
    }
    const status = uploadStatusBySession.get(pdf.sessionId)!;
    status.total++;
    if (pdf.uploadedToEcw) {
      status.uploaded++;
    }
  }

  // Count pending vs uploaded (no more database queries in the loop)
  let pending = 0;
  let uploaded = 0;

  for (const session of completedSessions) {
    // Calculate total document count from primary + additional groups
    const allDocIds = new Set<number>();
    if (session.documentGroupId && docCountsByGroup.has(session.documentGroupId)) {
      Array.from(docCountsByGroup.get(session.documentGroupId)!).forEach(id => allDocIds.add(id));
    }
    const additionalGroupsForSession = additionalGroupsBySession.get(session.sessionId) || [];
    for (const groupId of additionalGroupsForSession) {
      if (groupId !== session.documentGroupId && docCountsByGroup.has(groupId)) {
        Array.from(docCountsByGroup.get(groupId)!).forEach(id => allDocIds.add(id));
      }
    }

    const documentCount = allDocIds.size;
    if (documentCount === 0) continue;

    // Check upload status
    // A session is "uploaded" if all its actually generated PDFs are marked as uploaded
    // Use uploadStatus.total (actual PDFs) rather than documentCount (expected from groups)
    // to avoid sessions getting lost when PDF generation differs from document groups
    const uploadStatus = uploadStatusBySession.get(session.sessionId);
    const allUploaded = uploadStatus && uploadStatus.total > 0
      ? uploadStatus.uploaded === uploadStatus.total
      : false;

    if (allUploaded) {
      uploaded++;
    } else {
      pending++;
    }
  }

  return { pending, uploaded };
}

// Mark all documents in a session as uploaded to ECW
export async function markSessionAsUploadedToEcw(
  sessionId: number,
  userId: number,
  userName: string
): Promise<{ success: boolean; markedCount: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get all PDFs for this session that aren't already uploaded
  let pdfs = await db.select()
    .from(completedFormPdfs)
    .where(and(
      eq(completedFormPdfs.sessionId, sessionId),
      eq(completedFormPdfs.uploadedToEcw, false)
    ));

  // If no PDFs exist yet, generate them on-demand
  if (pdfs.length === 0) {
    // Check if there are any PDFs at all for this session
    const allPdfs = await db.select()
      .from(completedFormPdfs)
      .where(eq(completedFormPdfs.sessionId, sessionId));

    if (allPdfs.length === 0) {
      // No PDFs generated yet - generate them now
      const { generateSessionPdfs } = await import('./services/pdfGenerationService');
      try {
        await generateSessionPdfs(sessionId);
      } catch (error) {
        console.error(`[Mark Session Uploaded] Failed to generate PDFs for session ${sessionId}:`, error);
        return { success: false, markedCount: 0 };
      }

      // Re-fetch the newly generated PDFs
      pdfs = await db.select()
        .from(completedFormPdfs)
        .where(and(
          eq(completedFormPdfs.sessionId, sessionId),
          eq(completedFormPdfs.uploadedToEcw, false)
        ));

      if (pdfs.length === 0) {
        // Still no PDFs - session might have no documents or generation failed
        return { success: true, markedCount: 0 };
      }
    } else {
      // All PDFs already uploaded
      return { success: true, markedCount: 0 };
    }
  }

  // Mark all as uploaded
  await db.update(completedFormPdfs)
    .set({
      uploadedToEcw: true,
      uploadedBy: userId,
      uploadedByName: userName,
      uploadedAt: new Date(),
    })
    .where(and(
      eq(completedFormPdfs.sessionId, sessionId),
      eq(completedFormPdfs.uploadedToEcw, false)
    ));

  return { success: true, markedCount: pdfs.length };
}

// Restore all documents in a session to pending
export async function restoreSessionToPending(sessionId: number): Promise<{ success: boolean; restoredCount: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get all uploaded PDFs for this session
  const pdfs = await db.select()
    .from(completedFormPdfs)
    .where(and(
      eq(completedFormPdfs.sessionId, sessionId),
      eq(completedFormPdfs.uploadedToEcw, true)
    ));

  if (pdfs.length === 0) {
    return { success: true, restoredCount: 0 };
  }

  // Mark all as not uploaded
  await db.update(completedFormPdfs)
    .set({
      uploadedToEcw: false,
      uploadedBy: null,
      uploadedByName: null,
      uploadedAt: null,
    })
    .where(and(
      eq(completedFormPdfs.sessionId, sessionId),
      eq(completedFormPdfs.uploadedToEcw, true)
    ));

  return { success: true, restoredCount: pdfs.length };
}

// Get counts of pending vs uploaded forms for tabs
export async function getCompletedFormsCounts(): Promise<{ pending: number; uploaded: number }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get all completed sessions with valid patients (innerJoin filters out orphans)
  const completedSessions = await db.select({
    sessionId: patientFormSessions.id,
    documentGroupId: patientFormSessions.documentGroupId,
  })
  .from(patientFormSessions)
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .where(eq(patientFormSessions.status, 'completed'));

  let pending = 0;
  let uploaded = 0;

  for (const session of completedSessions) {
    // Get documents for this session (only PDF documents)
    const groupItems = await db.select({ documentId: documents.id })
      .from(documentGroupItems)
      .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
      .where(and(
        eq(documentGroupItems.documentGroupId, session.documentGroupId),
        eq(documents.fileType, 'pdf')
      ));

    // Get additional document groups
    const additionalGroups = await db.select({
      documentGroupId: sessionDocumentGroups.documentGroupId,
    })
    .from(sessionDocumentGroups)
    .where(eq(sessionDocumentGroups.sessionId, session.sessionId));

    const allDocIds = new Set(groupItems.map(g => g.documentId));
    for (const ag of additionalGroups) {
      if (ag.documentGroupId === session.documentGroupId) continue;
      const additionalItems = await db.select({ documentId: documents.id })
        .from(documentGroupItems)
        .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
        .where(and(
          eq(documentGroupItems.documentGroupId, ag.documentGroupId),
          eq(documents.fileType, 'pdf')
        ));
      additionalItems.forEach(item => allDocIds.add(item.documentId));
    }

    // Check PDFs for upload status
    const existingPdfs = await db.select({
      documentId: completedFormPdfs.documentId,
      uploadedToEcw: completedFormPdfs.uploadedToEcw,
    })
    .from(completedFormPdfs)
    .where(eq(completedFormPdfs.sessionId, session.sessionId));

    const pdfMap = new Map(existingPdfs.map(p => [p.documentId, p.uploadedToEcw]));

    for (const docId of allDocIds) {
      const isUploaded = pdfMap.get(docId) ?? false;
      if (isUploaded) {
        uploaded++;
      } else {
        pending++;
      }
    }
  }

  return { pending, uploaded };
}

// Mark a form as uploaded to ECW
export async function markFormAsUploadedToEcw(
  sessionId: number,
  documentId: number,
  userId: number,
  userName: string
): Promise<{ success: boolean; alreadyUploaded?: boolean; uploadedByName?: string; uploadedAt?: Date }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Check if PDF exists
  const [existingPdf] = await db.select()
    .from(completedFormPdfs)
    .where(
      and(
        eq(completedFormPdfs.sessionId, sessionId),
        eq(completedFormPdfs.documentId, documentId)
      )
    );

  if (!existingPdf) {
    // PDF doesn't exist yet - need to generate it first
    // Try to generate it on-demand
    const { generateSessionPdfs } = await import('./services/pdfGenerationService');
    try {
      await generateSessionPdfs(sessionId);
    } catch (error) {
      console.error(`[Mark Uploaded] Failed to generate PDF for session ${sessionId}:`, error);
      return { success: false };
    }

    // Try again to find the PDF
    const [newPdf] = await db.select()
      .from(completedFormPdfs)
      .where(
        and(
          eq(completedFormPdfs.sessionId, sessionId),
          eq(completedFormPdfs.documentId, documentId)
        )
      );

    if (!newPdf) {
      return { success: false };
    }

    // Mark the newly generated PDF as uploaded
    await db.update(completedFormPdfs)
      .set({
        uploadedToEcw: true,
        uploadedBy: userId,
        uploadedByName: userName,
        uploadedAt: new Date(),
      })
      .where(eq(completedFormPdfs.id, newPdf.id));

    return { success: true };
  }

  // Check if already uploaded (first-wins logic)
  if (existingPdf.uploadedToEcw) {
    return {
      success: false,
      alreadyUploaded: true,
      uploadedByName: existingPdf.uploadedByName ?? undefined,
      uploadedAt: existingPdf.uploadedAt ?? undefined,
    };
  }

  // Mark as uploaded
  await db.update(completedFormPdfs)
    .set({
      uploadedToEcw: true,
      uploadedBy: userId,
      uploadedByName: userName,
      uploadedAt: new Date(),
    })
    .where(eq(completedFormPdfs.id, existingPdf.id));

  return { success: true };
}

// Restore a form to pending (unmark as uploaded to ECW)
export async function restoreFormToPending(
  sessionId: number,
  documentId: number
): Promise<{ success: boolean; notFound?: boolean }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Find the PDF
  const [existingPdf] = await db.select()
    .from(completedFormPdfs)
    .where(
      and(
        eq(completedFormPdfs.sessionId, sessionId),
        eq(completedFormPdfs.documentId, documentId)
      )
    );

  if (!existingPdf) {
    return { success: false, notFound: true };
  }

  // Clear upload status
  await db.update(completedFormPdfs)
    .set({
      uploadedToEcw: false,
      uploadedBy: null,
      uploadedByName: null,
      uploadedAt: null,
    })
    .where(eq(completedFormPdfs.id, existingPdf.id));

  return { success: true };
}

// Get fresh presigned URL for a completed form PDF
export async function getCompletedFormDownloadUrl(pdfId: number): Promise<{ url: string; filename: string } | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [pdf] = await db.select({
    s3Key: completedFormPdfs.s3Key,
    documentName: documents.name,
    patientFirstName: patients.firstName,
    patientLastName: patients.lastName,
    generatedAt: completedFormPdfs.generatedAt,
  })
  .from(completedFormPdfs)
  .innerJoin(patientFormSessions, eq(completedFormPdfs.sessionId, patientFormSessions.id))
  .innerJoin(patients, eq(patientFormSessions.patientId, patients.id))
  .innerJoin(documents, eq(completedFormPdfs.documentId, documents.id))
  .where(eq(completedFormPdfs.id, pdfId));

  if (!pdf) return null;

  // Import storageGet dynamically to avoid circular dependency
  const { storageGet } = await import('./storage');
  const { url } = await storageGet(pdf.s3Key);

  // Build filename
  const date = new Date(pdf.generatedAt).toISOString().split('T')[0];
  const filename = `${pdf.patientLastName}_${pdf.patientFirstName}_${pdf.documentName}_${date}.pdf`
    .replace(/[^a-zA-Z0-9_.-]/g, '_');

  return { url, filename };
}

// Get or generate PDF download URL - handles both existing PDFs and on-demand generation
export async function getOrCreatePdfDownloadUrl(
  id: number,
  sessionId?: number,
  documentId?: number
): Promise<{ url: string; filename: string } | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // If id is positive, try to get existing PDF
  if (id > 0) {
    return getCompletedFormDownloadUrl(id);
  }

  // For negative IDs (composite), we need sessionId and documentId
  // Decode from composite: id = -(sessionId * 10000 + documentId)
  const compositeId = Math.abs(id);
  const decodedSessionId = sessionId ?? Math.floor(compositeId / 10000);
  const decodedDocumentId = documentId ?? (compositeId % 10000);

  // Check if PDF was generated in the meantime
  const existingPdf = await db.select()
    .from(completedFormPdfs)
    .where(
      and(
        eq(completedFormPdfs.sessionId, decodedSessionId),
        eq(completedFormPdfs.documentId, decodedDocumentId)
      )
    )
    .limit(1);

  if (existingPdf.length > 0) {
    return getCompletedFormDownloadUrl(existingPdf[0].id);
  }

  // Need to generate the PDF on-demand
  // Get session info
  const [session] = await db.select({
    id: patientFormSessions.id,
    status: patientFormSessions.status,
    patientId: patientFormSessions.patientId,
    completedAt: patientFormSessions.completedAt,
  })
  .from(patientFormSessions)
  .where(eq(patientFormSessions.id, decodedSessionId));

  if (!session || session.status !== 'completed') {
    return null;
  }

  // Get document info
  const [doc] = await db.select({
    id: documents.id,
    name: documents.name,
  })
  .from(documents)
  .where(eq(documents.id, decodedDocumentId));

  if (!doc) {
    return null;
  }

  // Get patient info
  const patient = await getPatientById(session.patientId);
  if (!patient) {
    return null;
  }

  // Generate the PDF using the pdf generation service
  // We import it dynamically to avoid circular dependencies
  const { generateSessionPdfs } = await import('./services/pdfGenerationService');

  try {
    // This will generate all PDFs for the session (if not already done)
    await generateSessionPdfs(decodedSessionId);

    // Now try to get the URL for this specific document
    const [newPdf] = await db.select()
      .from(completedFormPdfs)
      .where(
        and(
          eq(completedFormPdfs.sessionId, decodedSessionId),
          eq(completedFormPdfs.documentId, decodedDocumentId)
        )
      );

    if (newPdf) {
      return getCompletedFormDownloadUrl(newPdf.id);
    }
  } catch (error) {
    console.error(`[PDF Download] Failed to generate PDF for session ${decodedSessionId}, doc ${decodedDocumentId}:`, error);
  }

  return null;
}

// ============ SEED DEFAULT VISIT TYPES ============
export async function seedDefaultVisitTypes(): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const defaultTypes: Array<{
    code: string;
    name: string;
    description: string;
    category: 'well_visit' | 'sick_visit' | 'follow_up' | 'shot_visit' | 'telehealth' | 'other' | 'no_forms';
    sortOrder: number;
  }> = [
    // Well Visits - Developmental Screenings
    { code: '1 WK VISIT', name: '1 Week Developmental Screening', description: '1 Week Developmental Screening', category: 'well_visit', sortOrder: 1 },
    { code: '2 WK VISIT', name: '2 Week Developmental Screening', description: '2 Week Developmental Screening', category: 'well_visit', sortOrder: 2 },
    { code: 'NEWBORN', name: 'NEWBORN VISIT', description: 'Newborn Well Visit', category: 'well_visit', sortOrder: 3 },
    // Well Visits - Monthly Checkups
    { code: 'NEW 1M', name: 'NEW PT 1 MONTH CHECKUP', description: '1 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 4 },
    { code: 'EST 1M', name: 'EST PT 1 MONTH CHECKUP', description: '1 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 5 },
    { code: 'NEW 2M', name: 'NEW PT 2 MONTH CHECKUP', description: '2 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 6 },
    { code: 'EST 2M', name: 'EST PT 2 MONTH CHECKUP', description: '2 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 7 },
    { code: 'NEW 4M', name: 'NEW PT 4 MONTH CHECKUP', description: '4 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 8 },
    { code: 'EST 4M', name: 'EST PT 4 MONTH CHECKUP', description: '4 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 9 },
    { code: 'NEW 6M', name: 'NEW PT 6 MONTH CHECKUP', description: '6 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 10 },
    { code: 'EST 6M', name: 'EST PT 6 MONTH CHECKUP', description: '6 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 11 },
    { code: '9M Well', name: '9 months Well Visit', description: '9 Month Well Visit', category: 'well_visit', sortOrder: 12 },
    { code: 'NEW 12 M', name: 'NEW PT 12 MONTH CHECK UP', description: '12 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 13 },
    { code: 'EST 12 M', name: 'EST PT 12 MONTH CHECK UP', description: '12 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 14 },
    { code: 'NEW15 M', name: 'NEW PT 15 MONTH CHECK UP', description: '15 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 15 },
    { code: 'EST 15 M', name: 'EST PT 15 MONTH CHECK UP', description: '15 Month Well Visit (Established Patient)', category: 'well_visit', sortOrder: 16 },
    { code: 'NEW 18 M', name: 'NEW 18 MONTHS', description: '18 Month Well Visit (New Patient)', category: 'well_visit', sortOrder: 17 },
    { code: '18M well', name: '18 month Well Visit', description: '18 Month Well Visit', category: 'well_visit', sortOrder: 18 },
    // Well Visits - Yearly Checkups
    { code: 'NEW 2Y', name: 'NEW PT 2 Year Well Visit', description: '2 Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 19 },
    { code: 'EST 2Y', name: 'EST PT 2 Year Well Visit', description: '2 Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 20 },
    { code: '30M Wel', name: '30 Months Well Visit', description: '30 Month Well Visit', category: 'well_visit', sortOrder: 21 },
    { code: 'NEW 3-4 YR', name: 'NEW PT 3-4 YR CHECK UP', description: '3-4 Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 22 },
    { code: 'EST 3-4 YR', name: 'EST PT 3-4 YR CHECK UP', description: '3-4 Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 23 },
    { code: 'NEW 5-8 YR', name: 'NEW PT 5-8 YR CHECK UPS', description: '5-8 Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 24 },
    { code: 'EST 5-8YR', name: 'EST PT 5-8 YR CHECK UP', description: '5-8 Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 25 },
    { code: 'NEW 9-11YR', name: 'NEW PT 9-11 YR CHECK UP', description: '9-11 Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 26 },
    { code: 'EST 9-11YR', name: 'EST PT 9-11 YR CHECK UP', description: '9-11 Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 27 },
    { code: 'NEW 12-17Y', name: 'NEW PT 12-17 YR CHECK UP', description: '12-17 Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 28 },
    { code: 'EST 12-17Y', name: 'EST PT 12-17 YR CHECK UP', description: '12-17 Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 29 },
    { code: 'NEW 18-21Y', name: 'NEW PT OVER 18 YR CHECK UP', description: '18+ Year Well Visit (New Patient)', category: 'well_visit', sortOrder: 30 },
    { code: 'EST 18-21Y', name: 'EST PT 18 AND OVER CHECK UP', description: '18+ Year Well Visit (Established Patient)', category: 'well_visit', sortOrder: 31 },
    { code: 'ADULT WELL', name: 'ADULT WELL EXAM', description: 'Adult Annual Physical', category: 'well_visit', sortOrder: 32 },
    { code: 'KTMGF WELL', name: 'WELL VISIT', description: 'Well Visit', category: 'well_visit', sortOrder: 33 },
    { code: 'IHA', name: 'INITIAL HEALTH ASSESSMENT', description: 'Initial Health Assessment', category: 'well_visit', sortOrder: 34 },
    // Sick Visits
    { code: 'ADULT SICK', name: 'ADULT SICK VISIT', description: 'Adult Sick Visit', category: 'sick_visit', sortOrder: 40 },
    { code: 'EST-SICK', name: 'SICK ESTABLISHED PATIENT', description: 'Sick Visit (Established Patient)', category: 'sick_visit', sortOrder: 41 },
    { code: 'KTMGF SICK', name: 'SICK VIST', description: 'Sick Visit', category: 'sick_visit', sortOrder: 42 },
    { code: 'NEWSICK', name: 'NEW PATIENT SICK VISIT', description: 'Sick Visit (New Patient)', category: 'sick_visit', sortOrder: 43 },
    { code: 'INGRNTN', name: 'INGROWN TOENAIL', description: 'Ingrown Toenail Treatment', category: 'sick_visit', sortOrder: 44 },
    { code: 'WALKIN', name: 'WALK IN SICK VISIT', description: 'Walk-In Sick Visit', category: 'sick_visit', sortOrder: 45 },
    // Follow Up Visits
    { code: 'ADULT F/U', name: 'FOLLOW UP (ADULT)', description: 'Adult Follow-Up', category: 'follow_up', sortOrder: 50 },
    { code: 'ADDMEDFU', name: 'ADD MED RECHECK', description: 'ADD/ADHD Medication Follow-Up', category: 'follow_up', sortOrder: 51 },
    { code: 'MED CHECK', name: 'ADHD MED CHECK EXAM', description: 'ADHD Medication Check', category: 'follow_up', sortOrder: 52 },
    { code: 'F/U', name: 'Follow Up Visit', description: 'Follow-Up Visit', category: 'follow_up', sortOrder: 53 },
    { code: 'KTMGF F UP', name: 'FOLLOW UP', description: 'Follow-Up Visit', category: 'follow_up', sortOrder: 54 },
    { code: 'TBREAD', name: 'TB TEST READING', description: 'TB Test Reading', category: 'follow_up', sortOrder: 55 },
    // Shot Visits
    { code: 'COVID 1', name: '1st Vaccination', description: 'COVID-19 Vaccination (1st Dose)', category: 'shot_visit', sortOrder: 60 },
    { code: 'COVID 2', name: '2nd Vaccination', description: 'COVID-19 Vaccination (2nd Dose)', category: 'shot_visit', sortOrder: 61 },
    { code: 'COVIDBOS', name: 'COVID VACCINE- BOOSTER SHOT', description: 'COVID-19 Booster Vaccination', category: 'shot_visit', sortOrder: 62 },
    { code: 'FLUSHOT', name: 'FLU SHOT VISIT', description: 'Flu Vaccination', category: 'shot_visit', sortOrder: 63 },
    { code: 'SHOT VISIT', name: 'SHOT VISIT', description: 'Vaccination Visit', category: 'shot_visit', sortOrder: 64 },
    { code: 'TB TEST', name: 'TB TEST ADMININSTRATION', description: 'TB Test Administration', category: 'shot_visit', sortOrder: 65 },
    // Telehealth Visits
    { code: 'Adults', name: 'Adults Telehealth', description: 'Adult Telehealth Visit', category: 'telehealth', sortOrder: 70 },
    { code: 'NEWTELE', name: 'INITIAL TELEHEALTH VISIT', description: 'Initial Telehealth Visit', category: 'telehealth', sortOrder: 71 },
    { code: 'TELEFU', name: 'TELEHEALTH FOLLOW UP', description: 'Telehealth Follow-Up', category: 'telehealth', sortOrder: 72 },
    { code: 'TELEVST', name: 'TELEHEALTH VISIT', description: 'Telehealth Visit', category: 'telehealth', sortOrder: 73 },
    { code: 'THLABS', name: 'TELEHEALTH ABNORMAL LABS', description: 'Telehealth Lab Review', category: 'telehealth', sortOrder: 74 },
    // Other Visit Types
    { code: '2ND OPIN', name: '2ND OPINION', description: '2nd Opinion Consultation', category: 'other', sortOrder: 80 },
    { code: 'ADDEVAL', name: 'ADD- INITIAL EVALUATION', description: 'ADD/ADHD Initial Evaluation', category: 'other', sortOrder: 81 },
    { code: 'CIRCUMC', name: 'CIRCUMCISION', description: 'Circumcision Procedure', category: 'other', sortOrder: 82 },
    { code: 'COURTESY', name: 'COURTESY VISIT', description: 'Courtesy Visit', category: 'other', sortOrder: 83 },
    { code: 'FAMILY', name: 'FAMILY PLANNING', description: 'Family Planning Consultation', category: 'other', sortOrder: 84 },
    { code: 'FORMS', name: 'FORMS TO BE FILLED OUT', description: 'Forms Completion', category: 'other', sortOrder: 85 },
    { code: 'HOLIDAY', name: 'HOLIDAY', description: 'Holiday Block', category: 'other', sortOrder: 86 },
    { code: 'IDCONS', name: 'ID CONSULT', description: 'Infectious Disease Consultation', category: 'other', sortOrder: 87 },
    { code: 'Lead Test', name: 'Lead Testing', description: 'Lead Level Screening', category: 'other', sortOrder: 88 },
    { code: 'TOMEET', name: 'MEET AND GREET INTERVIEW', description: 'Meet & Greet', category: 'other', sortOrder: 89 },
    { code: 'PAP SMEAR', name: 'PAP SMEAR', description: 'Pap Smear', category: 'other', sortOrder: 90 },
    { code: 'PREOP', name: 'PRE OP EXAM', description: 'Pre-Operative Exam', category: 'other', sortOrder: 91 },
    { code: 'SPORTS', name: 'SPORTS PHYSICAL', description: 'Sports Physical', category: 'other', sortOrder: 92 },
    { code: 'VISION', name: 'Vision visit', description: 'Vision Screening', category: 'other', sortOrder: 93 },
    { code: 'WART TX', name: 'WART TREATMENT', description: 'Wart Treatment', category: 'other', sortOrder: 94 },
    { code: 'WOUND CARE', name: 'WOUND CARE', description: 'Wound Care', category: 'other', sortOrder: 95 },
  ];
  
  // Bulk check existing codes in one query for better performance
  const existingTypes = await db.select({ code: visitTypes.code }).from(visitTypes);
  const existingCodes = new Set(existingTypes.map(t => t.code));

  // Filter to only new types
  const newTypes = defaultTypes.filter(vt => !existingCodes.has(vt.code));

  // Bulk insert all new types at once
  if (newTypes.length > 0) {
    await db.insert(visitTypes).values(
      newTypes.map(vt => ({
        code: vt.code,
        name: vt.name,
        description: vt.description,
        category: vt.category,
        sortOrder: vt.sortOrder,
        isActive: true,
      }))
    );
    console.log(`[Database] Seeded ${newTypes.length} visit types`);
  }
}

// ============ SEED DEFAULT LOCATIONS ============
export async function seedDefaultLocations(): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const defaultLocations = [
    { name: "Agoura Hills", address: "5115 Clareton Dr UNIT 150", city: "Agoura Hills", state: "CA", zipCode: "91301" },
    { name: "Arcadia", address: "16 E Huntington Dr", city: "Arcadia", state: "CA", zipCode: "91006" },
    { name: "Beverly Hills", address: "8733 Beverly Blvd # 200", city: "West Hollywood", state: "CA", zipCode: "90048" },
    { name: "Canyon Country", address: "20655 Soledad Canyon Rd Suite 25", city: "Canyon Country", state: "CA", zipCode: "91351" },
    { name: "Culver City", address: "3831 Hughes Ave #602", city: "Culver City", state: "CA", zipCode: "90232" },
    { name: "Downey", address: "8021 4th Street Suite J", city: "Downey", state: "CA", zipCode: "90241" },
    { name: "Glendale", address: "1530 E Chevy Chase Dr Ste 202", city: "Glendale", state: "CA", zipCode: "91206" },
    { name: "Hollywood", address: "5255 Sunset Blvd", city: "Los Angeles", state: "CA", zipCode: "90027" },
    { name: "La Canada", address: "1021 Foothill Blvd", city: "La Canada Flintridge", state: "CA", zipCode: "91011" },
    { name: "La Mirada", address: "12675 La Mirada Blvd #200", city: "La Mirada", state: "CA", zipCode: "90638" },
    { name: "Mission Hills", address: "10200 Sepulveda Blvd #220", city: "Mission Hills", state: "CA", zipCode: "91345" },
    { name: "Northridge", address: "8628 Reseda Blvd", city: "Northridge", state: "CA", zipCode: "91324" },
    { name: "Pasadena", address: "504 S Sierra Madre Blvd", city: "Pasadena", state: "CA", zipCode: "91107" },
    { name: "Pico Rivera", address: "8337 Telegraph Rd #119", city: "Pico Rivera", state: "CA", zipCode: "90660" },
    { name: "San Fernando", address: "777 Truman St. Suite 105", city: "San Fernando", state: "CA", zipCode: "91340" },
    { name: "Santa Monica", address: "2221 Lincoln Blvd #200", city: "Santa Monica", state: "CA", zipCode: "90404" },
    { name: "Tarzana", address: "18372 Clark St #226", city: "Tarzana", state: "CA", zipCode: "91356" },
    { name: "Torrance", address: "3524 Torrance Blvd Suite 101", city: "Torrance", state: "CA", zipCode: "90503" },
    { name: "Valencia", address: "24330 McBean Pkwy", city: "Valencia", state: "CA", zipCode: "91355" },
    { name: "Van Nuys", address: "14426 Gilmore St Suite B", city: "Van Nuys", state: "CA", zipCode: "91401" },
    { name: "West Hills", address: "7345 Medical Center Dr #400", city: "West Hills", state: "CA", zipCode: "91307" },
    { name: "Whittier", address: "13470 Telegraph Rd", city: "Whittier", state: "CA", zipCode: "90605" },
  ];

  // Bulk check existing locations in one query
  const existingLocs = await db.select({ name: locations.name }).from(locations);
  const existingNames = new Set(existingLocs.map(l => l.name));

  // Filter to only new locations
  const newLocs = defaultLocations.filter(loc => !existingNames.has(loc.name));

  // Bulk insert all new locations at once
  if (newLocs.length > 0) {
    await db.insert(locations).values(
      newLocs.map(loc => ({
        name: loc.name,
        address: loc.address,
        city: loc.city,
        state: loc.state,
        zipCode: loc.zipCode,
        isActive: true,
      }))
    );
    console.log(`[Database] Seeded ${newLocs.length} locations`);
  }
}

// ============ SEED ALL DEFAULTS (roles, permissions, visit types, locations) ============
export async function seedAllDefaults(): Promise<{ roles: boolean; visitTypes: boolean; locations: boolean }> {
  const result = { roles: false, visitTypes: false, locations: false };

  try {
    await seedRolesAndPermissions();
    result.roles = true;
  } catch (err) {
    console.warn("[Database] Failed to seed roles:", err);
  }

  try {
    await seedDefaultVisitTypes();
    result.visitTypes = true;
  } catch (err) {
    console.warn("[Database] Failed to seed visit types:", err);
  }

  try {
    await seedDefaultLocations();
    result.locations = true;
  } catch (err) {
    console.warn("[Database] Failed to seed locations:", err);
  }

  return result;
}

// ============ LOCATION SCHEDULE QUERIES ============
export async function getAppointmentsByLocation(locationId: number, date?: string): Promise<any[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  let whereCondition = eq(appointments.locationId, locationId);
  
  if (date) {
    // Filter by date (compare date part only)
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);
    
    whereCondition = and(
      eq(appointments.locationId, locationId),
      gte(appointments.appointmentDate, startOfDay),
      lte(appointments.appointmentDate, endOfDay)
    ) as any;
  }
  
  return db.select({
    id: appointments.id,
    patientId: appointments.patientId,
    locationId: appointments.locationId,
    appointmentDate: appointments.appointmentDate,
    visitCode: appointments.visitCode,
    visitType: appointments.visitType,
    status: appointments.status,
    notes: appointments.notes,
    patient: {
      id: patients.id,
      firstName: patients.firstName,
      lastName: patients.lastName,
      dateOfBirth: patients.dateOfBirth,
      preferredLanguage: patients.preferredLanguage,
    },
  })
  .from(appointments)
  .leftJoin(patients, eq(appointments.patientId, patients.id))
  .where(whereCondition)
  .orderBy(appointments.appointmentDate);
}

export async function getFormSessionsByLocation(locationId: number): Promise<PatientFormSession[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Get all form sessions for patients who have appointments at this location
  const appointmentsAtLocation = await db.select({ patientId: appointments.patientId })
    .from(appointments)
    .where(eq(appointments.locationId, locationId));
  
  const patientIds = Array.from(new Set(appointmentsAtLocation.map(a => a.patientId)));
  
  if (patientIds.length === 0) return [];
  
  return db.select().from(patientFormSessions)
    .where(inArray(patientFormSessions.patientId, patientIds));
}


// ============ ROLE & PERMISSION QUERIES ============

// Role CRUD
export async function getAllRoles(): Promise<Role[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.select().from(roles).orderBy(asc(roles.name));
}

export async function getRoleById(id: number): Promise<Role | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.select().from(roles).where(eq(roles.id, id)).limit(1);
  return result[0] || null;
}

export async function getRoleByName(name: string): Promise<Role | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.select().from(roles).where(eq(roles.name, name)).limit(1);
  return result[0] || null;
}

export async function createRole(data: Omit<InsertRole, 'id' | 'createdAt' | 'updatedAt'>): Promise<Role> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [created] = await db.insert(roles).values(data).returning();
  return created;
}

export async function updateRole(id: number, data: Partial<Omit<InsertRole, 'id' | 'createdAt' | 'updatedAt'>>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(roles).set(data).where(eq(roles.id, id));
}

export async function deleteRole(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  // First delete all role_permissions for this role
  await db.delete(rolePermissions).where(eq(rolePermissions.roleId, id));
  // Then delete the role
  await db.delete(roles).where(eq(roles.id, id));
}

// Permission CRUD
export async function getAllPermissions(): Promise<Permission[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.select().from(permissions).orderBy(asc(permissions.category), asc(permissions.name));
}

export async function getPermissionById(id: number): Promise<Permission | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.select().from(permissions).where(eq(permissions.id, id)).limit(1);
  return result[0] || null;
}

export async function getPermissionByCode(code: string): Promise<Permission | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.select().from(permissions).where(eq(permissions.code, code)).limit(1);
  return result[0] || null;
}

export async function createPermission(data: Omit<InsertPermission, 'id' | 'createdAt'>): Promise<Permission> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [created] = await db.insert(permissions).values(data).returning();
  return created;
}

// Role-Permission management
export async function getRolePermissions(roleId: number): Promise<Permission[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select({
    permission: permissions
  })
  .from(rolePermissions)
  .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
  .where(eq(rolePermissions.roleId, roleId));
  
  return result.map(r => r.permission);
}

export async function setRolePermissions(roleId: number, permissionIds: number[]): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Delete existing permissions for this role
  await db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
  
  // Add new permissions
  if (permissionIds.length > 0) {
    await db.insert(rolePermissions).values(
      permissionIds.map(permissionId => ({ roleId, permissionId }))
    );
  }
}

export async function addRolePermission(roleId: number, permissionId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.insert(rolePermissions).values({ roleId, permissionId });
}

export async function removeRolePermission(roleId: number, permissionId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(rolePermissions).where(
    and(eq(rolePermissions.roleId, roleId), eq(rolePermissions.permissionId, permissionId))
  );
}

// User role management - optimized for serverless with single query
// In-memory cache for user role/permissions (reduces DB calls significantly)
const userRoleCache = new Map<number, { data: { user: any; role: Role | null; permissions: Permission[] }; timestamp: number }>();

// Clear user role cache - call this after syncing permissions
export function clearUserRoleCache() {
  userRoleCache.clear();
}
const USER_ROLE_CACHE_TTL = 60000; // 1 minute cache

export async function getUserWithRole(userId: number): Promise<{ user: any; role: Role | null; permissions: Permission[] } | null> {
  // Check cache first
  const cached = userRoleCache.get(userId);
  if (cached && Date.now() - cached.timestamp < USER_ROLE_CACHE_TTL) {
    return cached.data;
  }

  const start = Date.now();
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Single query to get user with role
  const userWithRoleResult = await db.select({
    user: users,
    role: roles,
  })
  .from(users)
  .leftJoin(roles, eq(users.roleId, roles.id))
  .where(eq(users.id, userId))
  .limit(1);

  if (!userWithRoleResult[0]) {
    console.log(`[DB] getUserWithRole - user not found, took ${Date.now() - start}ms`);
    return null;
  }

  const user = userWithRoleResult[0].user;
  let role: Role | null = userWithRoleResult[0].role;

  // If no roleId set, use legacy role field to look up role name
  if (!role && user.role) {
    const legacyRoleName = user.role === 'admin' ? 'Admin' : 'User';
    const legacyRoleResult = await db.select().from(roles).where(eq(roles.name, legacyRoleName)).limit(1);
    role = legacyRoleResult[0] || null;
  }

  // Get permissions in a single query if we have a role
  let perms: Permission[] = [];
  if (role) {
    const permResult = await db.select({ permission: permissions })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.roleId, role.id));
    perms = permResult.map(r => r.permission);
  }

  const result = { user, role, permissions: perms };

  // Cache the result
  userRoleCache.set(userId, { data: result, timestamp: Date.now() });

  console.log(`[DB] getUserWithRole took ${Date.now() - start}ms, role: ${role?.name}, perms: ${perms.length} (cache miss)`);
  return result;
}

export async function setUserRole(userId: number, roleId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ roleId }).where(eq(users.id, userId));
}

export async function getAllUsers(): Promise<any[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select({
    id: users.id,
    openId: users.openId,
    name: users.name,
    email: users.email,
    role: users.role,
    roleId: users.roleId,
    isActive: users.isActive,
    createdAt: users.createdAt,
    lastSignedIn: users.lastSignedIn,
  }).from(users).orderBy(desc(users.lastSignedIn));
  
  return result;
}

export async function updateUserStatus(userId: number, isActive: boolean): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ isActive }).where(eq(users.id, userId));
}

export async function updateUserName(userId: number, name: string): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ name }).where(eq(users.id, userId));
}

export async function updateUserEmail(userId: number, email: string): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ email }).where(eq(users.id, userId));
}

export async function updateUserLegacyRole(userId: number, role: 'user' | 'admin'): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(users).set({ role }).where(eq(users.id, userId));
}

// Check if user has a specific permission
export async function userHasPermission(userId: number, permissionCode: string): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const userResult = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userResult[0]) return false;
  
  const user = userResult[0];
  
  // If user is inactive, deny all permissions
  if (!user.isActive) return false;
  
  let roleId = user.roleId;
  
  // Fallback to legacy role
  if (!roleId) {
    const legacyRole = await getRoleByName(user.role === 'admin' ? 'Admin' : 'User');
    if (!legacyRole) return false;
    roleId = legacyRole.id;
  }
  
  // Check if role has the permission
  const perms = await getRolePermissions(roleId);
  return perms.some(p => p.code === permissionCode);
}

// Check if user is an admin (via roleId or legacy role field)
export async function userIsAdmin(userId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const userResult = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userResult[0]) return false;

  const user = userResult[0];

  // If user is inactive, not admin
  if (!user.isActive) return false;

  // Check via roleId first
  if (user.roleId) {
    const role = await db.select().from(roles).where(eq(roles.id, user.roleId)).limit(1);
    if (role[0]?.name === 'Admin') return true;
  }

  // Fallback to legacy role field
  return user.role === 'admin';
}

// Seed default roles and permissions
export async function seedRolesAndPermissions(): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Define all permissions
  const allPermissions = [
    // Settings
    { code: 'settings.view', name: 'View Settings', description: 'Access settings page', category: 'settings' },
    { code: 'settings.edit', name: 'Edit Settings', description: 'Modify system settings', category: 'settings' },
    { code: 'settings.visit_types', name: 'Manage Visit Types', description: 'Add, edit, delete visit types', category: 'settings' },
    { code: 'settings.locations', name: 'Manage Locations', description: 'Add, edit, delete locations', category: 'settings' },
    
    // Documents
    { code: 'documents.view', name: 'View Documents', description: 'View document list', category: 'documents' },
    { code: 'documents.upload', name: 'Upload Documents', description: 'Upload new documents', category: 'documents' },
    { code: 'documents.edit', name: 'Edit Documents', description: 'Edit document mappings', category: 'documents' },
    { code: 'documents.delete', name: 'Delete Documents', description: 'Delete documents', category: 'documents' },
    
    // Form Packets
    { code: 'form_packets.view', name: 'View Form Packets', description: 'View form packet list', category: 'form_packets' },
    { code: 'form_packets.create', name: 'Create Form Packets', description: 'Create new form packets', category: 'form_packets' },
    { code: 'form_packets.edit', name: 'Edit Form Packets', description: 'Edit form packets', category: 'form_packets' },
    { code: 'form_packets.delete', name: 'Delete Form Packets', description: 'Delete form packets', category: 'form_packets' },

    // Completed Forms
    { code: 'completed_forms.view', name: 'View Completed Forms', description: 'View and download completed forms', category: 'completed_forms' },

    // Patients
    { code: 'patients.view', name: 'View Patients', description: 'View patient list and details', category: 'patients' },
    { code: 'patients.create', name: 'Create Patients', description: 'Add new patients', category: 'patients' },
    { code: 'patients.edit', name: 'Edit Patients', description: 'Edit patient information', category: 'patients' },
    { code: 'patients.delete', name: 'Delete Patients', description: 'Delete or archive patients', category: 'patients' },
    
    // Forms
    { code: 'forms.view', name: 'View Forms', description: 'View sent forms and status', category: 'forms' },
    { code: 'forms.send', name: 'Send Forms', description: 'Send forms to patients', category: 'forms' },
    { code: 'forms.flag', name: 'Flag Forms', description: 'Flag/unflag forms', category: 'forms' },
    
    // Users
    { code: 'users.view', name: 'View Users', description: 'View user list', category: 'users' },
    { code: 'users.manage', name: 'Manage Users', description: 'Change user roles and status', category: 'users' },
    { code: 'roles.manage', name: 'Manage Roles', description: 'Create, edit, delete roles and permissions', category: 'users' },
    
  ];
  
  // Create permissions if they don't exist
  for (const perm of allPermissions) {
    const existing = await getPermissionByCode(perm.code);
    if (!existing) {
      await createPermission(perm);
    }
  }
  
  // Create Admin role if it doesn't exist
  let adminRole = await getRoleByName('Admin');
  if (!adminRole) {
    adminRole = await createRole({
      name: 'Admin',
      description: 'Full system access - can manage all settings, users, and documents',
      isSystem: true,
    });
  }
  
  // Create User role if it doesn't exist
  let userRole = await getRoleByName('User');
  if (!userRole) {
    userRole = await createRole({
      name: 'User',
      description: 'Basic access - can manage patients and send forms',
      isSystem: true,
    });
  }
  
  // Get all permission IDs
  const allPerms = await getAllPermissions();
  const allPermIds = allPerms.map(p => p.id);
  
  // Admin gets all permissions
  await setRolePermissions(adminRole.id, allPermIds);
  
  // User gets limited permissions (no access to Documents or Form Packets)
  const userPermCodes = [
    'patients.view', 'patients.create', 'patients.edit', 'patients.delete',
    'forms.view', 'forms.send', 'forms.flag',
    'completed_forms.view',
  ];
  const userPermIds = allPerms.filter(p => userPermCodes.includes(p.code)).map(p => p.id);
  await setRolePermissions(userRole.id, userPermIds);
}


// ============ BULK PATIENT IMPORT/EXPORT ============

export interface PatientImportRow {
  patient_id: string; // MRN/External ID - required (numbers only)
  first_name: string;
  last_name: string;
  date_of_birth: string; // YYYY-MM-DD or MM/DD/YYYY format
  gender: string; // male/female or m/f
  preferred_language?: string; // en/es or English/Spanish
  default_facility?: string; // Location name to map to defaultLocationId
  // Primary contact (guardian)
  contact_relationship?: string; // self/mother/father/guardian/grandparent/sibling/other
  contact_phone?: string;
  contact_email?: string;
  // Secondary contact (optional)
  secondary_relationship?: string;
  secondary_phone?: string;
  secondary_email?: string;
}

export interface PatientExportRow {
  id: number;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  preferred_language: string;
  notes: string;
  is_active: boolean;
  contact_phone: string;
  contact_email: string;
  contact_relationship: string;
  created_at: string;
}

export interface BulkImportResult {
  success: number;
  failed: number;
  errors: Array<{ row: number; error: string }>;
}

// Bulk import patients with TRUE batch inserts for large datasets (handles 10k+ rows efficiently)
export async function bulkImportPatients(
  rows: PatientImportRow[],
  batchSize: number = 500
): Promise<BulkImportResult> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result: BulkImportResult = {
    success: 0,
    failed: 0,
    errors: [],
  };

  // Fetch all locations for default_facility mapping
  const allLocations = await db.select().from(locations);
  const locationMap = new Map<string, number>();
  for (const loc of allLocations) {
    // Map by name (case-insensitive)
    locationMap.set(loc.name.toLowerCase(), loc.id);
  }

  // Helper to parse date in multiple formats (YYYY-MM-DD or MM/DD/YYYY)
  const parseDate = (dateStr: string): string => {
    const trimmed = dateStr.trim();
    // Already in YYYY-MM-DD format
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    // MM/DD/YYYY format
    const mmddyyyy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
    if (mmddyyyy) {
      const [, month, day, year] = mmddyyyy;
      return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }
    throw new Error("Invalid date format. Use YYYY-MM-DD or MM/DD/YYYY");
  };

  // Helper to map relationship string to enum value
  const mapRelationship = (rel: string | undefined): 'self' | 'mother' | 'father' | 'guardian' | 'grandparent' | 'sibling' | 'other' => {
    const relInput = rel?.trim().toLowerCase() || 'other';
    const relationshipMap: Record<string, 'self' | 'mother' | 'father' | 'guardian' | 'grandparent' | 'sibling' | 'other'> = {
      'self': 'self',
      'mother': 'mother',
      'mom': 'mother',
      'father': 'father',
      'dad': 'father',
      'guardian': 'guardian',
      'grandparent': 'grandparent',
      'grandmother': 'grandparent',
      'grandfather': 'grandparent',
      'sibling': 'sibling',
      'brother': 'sibling',
      'sister': 'sibling',
    };
    return relationshipMap[relInput] || 'other';
  };

  // Phase 1: Validate all rows and prepare data
  type ValidatedRow = {
    rowIndex: number;
    patient: {
      patientId: string;
      firstName: string;
      lastName: string;
      dateOfBirth: string;
      gender: 'male' | 'female' | null;
      preferredLanguage: 'en' | 'es';
      defaultLocationId: number | null;
      isActive: true;
    };
    primaryContact: {
      contactType: 'email' | 'phone' | 'both';
      phone: string | null;
      email: string | null;
      relationship: 'self' | 'mother' | 'father' | 'guardian' | 'grandparent' | 'sibling' | 'other';
      isPrimary: true;
    } | null;
    secondaryContact: {
      contactType: 'email' | 'phone' | 'both';
      phone: string | null;
      email: string | null;
      relationship: 'self' | 'mother' | 'father' | 'guardian' | 'grandparent' | 'sibling' | 'other';
      isPrimary: false;
    } | null;
    originalRow: PatientImportRow;
  };

  const validatedRows: ValidatedRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowIndex = i + 1; // 1-indexed for user-friendly error messages

    try {
      // Validate required fields
      if (!row.patient_id?.trim()) {
        throw new Error("Patient ID (MRN) is required");
      }
      if (!row.first_name?.trim()) {
        throw new Error("First name is required");
      }
      if (!row.last_name?.trim()) {
        throw new Error("Last name is required");
      }
      if (!row.date_of_birth?.trim()) {
        throw new Error("Date of birth is required");
      }

      // Parse and validate date
      const dobDate = parseDate(row.date_of_birth);

      // Map language to enum value
      const langInput = row.preferred_language?.trim().toLowerCase() || 'en';
      const preferredLanguage: 'en' | 'es' = langInput === 'spanish' || langInput === 'es' ? 'es' : 'en';

      // Map gender to enum value (optional)
      const genderInput = row.gender?.trim().toLowerCase();
      const gender: 'male' | 'female' | null = genderInput === 'female' || genderInput === 'f'
        ? 'female'
        : genderInput === 'male' || genderInput === 'm'
          ? 'male'
          : null;

      // Map default_facility to locationId
      let defaultLocationId: number | null = null;
      if (row.default_facility?.trim()) {
        const facilityName = row.default_facility.trim().toLowerCase();
        const mappedLocationId = locationMap.get(facilityName);
        if (mappedLocationId) {
          defaultLocationId = mappedLocationId;
        }
        // If facility name doesn't match any location, silently ignore (don't fail the row)
      }

      // Prepare primary contact with phone/email validation
      let primaryContact: ValidatedRow['primaryContact'] = null;
      if (row.contact_phone?.trim() || row.contact_email?.trim()) {
        const relationship = mapRelationship(row.contact_relationship);

        // Validate and normalize phone number
        const phoneResult = normalizeAndValidatePhone(row.contact_phone);
        if (!phoneResult.valid) {
          throw new Error(`Primary contact phone: ${phoneResult.error}`);
        }

        // Validate email format
        const emailResult = validateEmail(row.contact_email);
        if (!emailResult.valid) {
          throw new Error(`Primary contact email: ${emailResult.error}`);
        }

        const hasPhone = !!phoneResult.normalized;
        const hasEmail = !!row.contact_email?.trim();
        const contactType: 'email' | 'phone' | 'both' = hasPhone && hasEmail ? 'both' : (hasPhone ? 'phone' : 'email');
        primaryContact = {
          contactType,
          phone: phoneResult.normalized,
          email: row.contact_email?.trim() || null,
          relationship,
          isPrimary: true,
        };
      }

      // Prepare secondary contact with phone/email validation
      let secondaryContact: ValidatedRow['secondaryContact'] = null;
      if (row.secondary_phone?.trim() || row.secondary_email?.trim()) {
        const relationship = mapRelationship(row.secondary_relationship);

        // Validate and normalize phone number
        const phoneResult = normalizeAndValidatePhone(row.secondary_phone);
        if (!phoneResult.valid) {
          throw new Error(`Secondary contact phone: ${phoneResult.error}`);
        }

        // Validate email format
        const emailResult = validateEmail(row.secondary_email);
        if (!emailResult.valid) {
          throw new Error(`Secondary contact email: ${emailResult.error}`);
        }

        const hasPhone = !!phoneResult.normalized;
        const hasEmail = !!row.secondary_email?.trim();
        const contactType: 'email' | 'phone' | 'both' = hasPhone && hasEmail ? 'both' : (hasPhone ? 'phone' : 'email');
        secondaryContact = {
          contactType,
          phone: phoneResult.normalized,
          email: row.secondary_email?.trim() || null,
          relationship,
          isPrimary: false,
        };
      }

      validatedRows.push({
        rowIndex,
        patient: {
          patientId: row.patient_id.trim(),
          firstName: row.first_name.trim(),
          lastName: row.last_name.trim(),
          dateOfBirth: dobDate,
          gender,
          preferredLanguage,
          defaultLocationId,
          isActive: true,
        },
        primaryContact,
        secondaryContact,
        originalRow: row,
      });
    } catch (error) {
      result.failed++;
      result.errors.push({
        row: rowIndex,
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  // Phase 2: Batch insert patients
  for (let i = 0; i < validatedRows.length; i += batchSize) {
    const batch = validatedRows.slice(i, i + batchSize);

    try {
      // Batch insert patients and get their IDs
      const patientValues = batch.map(v => v.patient);
      const insertedPatients = await db.insert(patients).values(patientValues).returning({ id: patients.id, patientId: patients.patientId });

      // Create a map of patientId (MRN) to database ID
      const patientIdMap = new Map<string, number>();
      for (const p of insertedPatients) {
        if (p.patientId) {
          patientIdMap.set(p.patientId, p.id);
        }
      }

      // Collect contacts for batch insert
      const contactsToInsert: Array<{
        patientId: number;
        contactType: 'email' | 'phone' | 'both';
        phone: string | null;
        email: string | null;
        relationship: 'self' | 'mother' | 'father' | 'guardian' | 'grandparent' | 'sibling' | 'other';
        isPrimary: boolean;
      }> = [];

      for (const validated of batch) {
        const dbPatientId = patientIdMap.get(validated.patient.patientId);
        if (!dbPatientId) continue;

        if (validated.primaryContact) {
          contactsToInsert.push({
            patientId: dbPatientId,
            ...validated.primaryContact,
          });
        }
        if (validated.secondaryContact) {
          contactsToInsert.push({
            patientId: dbPatientId,
            ...validated.secondaryContact,
          });
        }
      }

      // Batch insert contacts
      if (contactsToInsert.length > 0) {
        await db.insert(contactInformation).values(contactsToInsert);
      }

      result.success += batch.length;
    } catch (error) {
      // If batch fails, fall back to one-by-one to identify which rows failed
      for (const validated of batch) {
        try {
          const [newPatient] = await db.insert(patients).values(validated.patient).returning();

          if (validated.primaryContact) {
            await db.insert(contactInformation).values({
              patientId: newPatient.id,
              ...validated.primaryContact,
            });
          }
          if (validated.secondaryContact) {
            await db.insert(contactInformation).values({
              patientId: newPatient.id,
              ...validated.secondaryContact,
            });
          }

          result.success++;
        } catch (rowError) {
          result.failed++;
          result.errors.push({
            row: validated.rowIndex,
            error: rowError instanceof Error ? rowError.message : "Unknown error",
          });
        }
      }
    }
  }

  return result;
}

// Bulk export patients with streaming for large datasets
// Returns data in chunks to avoid memory issues with 500K-1M records
export async function bulkExportPatients(
  offset: number = 0,
  limit: number = 10000,
  includeInactive: boolean = false
): Promise<{ patients: PatientExportRow[]; total: number; hasMore: boolean }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Get total count
  const countResult = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(patients)
    .where(includeInactive ? undefined : eq(patients.isActive, true));
  
  const total = countResult[0]?.count || 0;
  
  // Get patients with their primary contact
  const patientRows = await db
    .select({
      id: patients.id,
      firstName: patients.firstName,
      lastName: patients.lastName,
      dateOfBirth: patients.dateOfBirth,
      preferredLanguage: patients.preferredLanguage,
      isActive: patients.isActive,
      createdAt: patients.createdAt,
      contactPhone: contactInformation.phone,
      contactEmail: contactInformation.email,
      contactRelationship: contactInformation.relationship,
    })
    .from(patients)
    .leftJoin(
      contactInformation,
      and(
        eq(contactInformation.patientId, patients.id),
        eq(contactInformation.isPrimary, true)
      )
    )
    .where(includeInactive ? undefined : eq(patients.isActive, true))
    .orderBy(patients.id)
    .limit(limit)
    .offset(offset);
  
  const exportRows: PatientExportRow[] = patientRows.map(row => ({
    id: row.id,
    first_name: row.firstName,
    last_name: row.lastName,
    date_of_birth: row.dateOfBirth || '',
    preferred_language: row.preferredLanguage || 'en',
    notes: '',
    is_active: row.isActive ?? true,
    contact_phone: row.contactPhone || '',
    contact_email: row.contactEmail || '',
    contact_relationship: row.contactRelationship || '',
    created_at: row.createdAt ? new Date(row.createdAt).toISOString() : '',
  }));
  
  return {
    patients: exportRows,
    total,
    hasMore: offset + limit < total,
  };
}

// Get total patient count for progress tracking
export async function getPatientCount(includeInactive: boolean = false): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(patients)
    .where(includeInactive ? undefined : eq(patients.isActive, true));
  
  return result[0]?.count || 0;
}


// ============ INVITE LINK QUERIES ============

export async function createInviteLink(data: {
  token: string;
  createdById: number;
  roleId?: number | null;
  expiresAt: Date;
}): Promise<InviteLink | null> {
  const db = await getDb();
  if (!db) return null;
  
  await db.insert(inviteLinks).values({
    token: data.token,
    createdById: data.createdById,
    roleId: data.roleId || null,
    expiresAt: data.expiresAt,
  });
  
  const [link] = await db.select().from(inviteLinks).where(eq(inviteLinks.token, data.token));
  return link || null;
}

export async function getInviteLinkByToken(token: string): Promise<InviteLink | null> {
  const db = await getDb();
  if (!db) return null;
  
  const [link] = await db.select().from(inviteLinks).where(eq(inviteLinks.token, token));
  return link || null;
}

export async function getValidInviteLink(token: string): Promise<InviteLink | null> {
  const db = await getDb();
  if (!db) return null;
  
  const [link] = await db.select().from(inviteLinks)
    .where(
      and(
        eq(inviteLinks.token, token),
        isNull(inviteLinks.usedAt),
        gt(inviteLinks.expiresAt, new Date())
      )
    );
  return link || null;
}

export async function redeemInviteLink(token: string, userId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  
  const result = await db.update(inviteLinks)
    .set({
      usedAt: new Date(),
      usedById: userId,
    })
    .where(
      and(
        eq(inviteLinks.token, token),
        isNull(inviteLinks.usedAt),
        gt(inviteLinks.expiresAt, new Date())
      )
    );
  
  return (result as any).affectedRows > 0;
}

export async function getAllInviteLinks(createdById?: number): Promise<InviteLink[]> {
  const db = await getDb();
  if (!db) return [];
  
  if (createdById) {
    return await db.select().from(inviteLinks)
      .where(eq(inviteLinks.createdById, createdById))
      .orderBy(desc(inviteLinks.createdAt));
  }
  
  return await db.select().from(inviteLinks).orderBy(desc(inviteLinks.createdAt));
}

export async function deleteInviteLink(id: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  
  const result = await db.delete(inviteLinks).where(eq(inviteLinks.id, id));
  return (result as any).affectedRows > 0;
}


// ============ MESSAGE QUERIES ============

export async function saveMessage(message: InsertMessage): Promise<number | null> {
  const db = await getDb();
  if (!db) return null;
  
  try {
    const [created] = await db.insert(messages).values(message).returning();
    return created.id;
  } catch (error: any) {
    // If duplicate external ID, ignore
    if (error.code === 'ER_DUP_ENTRY') {
      return null;
    }
    throw error;
  }
}

export async function getMessageByExternalId(externalId: string): Promise<Message | null> {
  const db = await getDb();
  if (!db) return null;
  
  const result = await db.select().from(messages)
    .where(eq(messages.externalId, externalId))
    .limit(1);
  
  return result[0] || null;
}

export async function getMessagesByPatientId(patientId: number, limit: number = 100): Promise<Message[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(messages)
    .where(eq(messages.patientId, patientId))
    .orderBy(desc(messages.timestamp))
    .limit(limit);
}

export async function getMessagesByContactPhone(phoneNumber: string, limit: number = 100): Promise<Message[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(messages)
    .where(eq(messages.phoneNumber, phoneNumber))
    .orderBy(desc(messages.timestamp))
    .limit(limit);
}

export async function getLatestMessageTimestamp(phoneNumber: string): Promise<Date | null> {
  const db = await getDb();
  if (!db) return null;
  
  const result = await db.select({ timestamp: messages.timestamp }).from(messages)
    .where(eq(messages.phoneNumber, phoneNumber))
    .orderBy(desc(messages.timestamp))
    .limit(1);
  
  return result[0]?.timestamp || null;
}

export async function bulkSaveMessages(messageList: InsertMessage[]): Promise<number> {
  const db = await getDb();
  if (!db || messageList.length === 0) return 0;
  
  let savedCount = 0;
  for (const msg of messageList) {
    try {
      await db.insert(messages).values(msg);
      savedCount++;
    } catch (error: any) {
      // Ignore duplicates
      if (error.code !== 'ER_DUP_ENTRY') {
        console.error('[Messages] Error saving message:', error);
      }
    }
  }
  
  return savedCount;
}

export async function updateMessageStatus(externalId: string, status: string): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;

  const result = await db.update(messages)
    .set({ status })
    .where(eq(messages.externalId, externalId));

  return (result as any).affectedRows > 0;
}

// Get undismissed inbound messages (notifications)
export async function getInboundNotifications(limit: number = 100): Promise<(Message & { patientFirstName: string | null; patientLastName: string | null; contactRelationship: string | null })[]> {
  const db = await getDb();
  if (!db) return [];

  const result = await db.select({
    id: messages.id,
    externalId: messages.externalId,
    patientId: messages.patientId,
    contactId: messages.contactId,
    phoneNumber: messages.phoneNumber,
    direction: messages.direction,
    content: messages.content,
    status: messages.status,
    sentByUserId: messages.sentByUserId,
    sentByUserName: messages.sentByUserName,
    timestamp: messages.timestamp,
    dismissedAt: messages.dismissedAt,
    dismissedByUserId: messages.dismissedByUserId,
    createdAt: messages.createdAt,
    updatedAt: messages.updatedAt,
    patientFirstName: patients.firstName,
    patientLastName: patients.lastName,
    contactRelationship: contactInformation.relationship,
  })
    .from(messages)
    .leftJoin(patients, eq(messages.patientId, patients.id))
    .leftJoin(contactInformation, eq(messages.contactId, contactInformation.id))
    .where(and(
      eq(messages.direction, 'inbound'),
      isNull(messages.dismissedAt)
    ))
    .orderBy(desc(messages.timestamp))
    .limit(limit);

  return result;
}

// Get count of undismissed inbound messages
export async function getInboundNotificationCount(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;

  const result = await db.select({ count: sql<number>`count(*)` })
    .from(messages)
    .where(and(
      eq(messages.direction, 'inbound'),
      isNull(messages.dismissedAt)
    ));

  return Number(result[0]?.count || 0);
}

// Dismiss a notification
export async function dismissNotification(messageId: number, userId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;

  const result = await db.update(messages)
    .set({
      dismissedAt: new Date(),
      dismissedByUserId: userId
    })
    .where(eq(messages.id, messageId));

  return (result as any).affectedRows > 0;
}

// Dismiss multiple notifications
export async function dismissNotifications(messageIds: number[], userId: number): Promise<number> {
  const db = await getDb();
  if (!db || messageIds.length === 0) return 0;

  await db.update(messages)
    .set({
      dismissedAt: new Date(),
      dismissedByUserId: userId
    })
    .where(inArray(messages.id, messageIds));

  return messageIds.length;
}


// ============ FORM COMPLETION TRACKING ============
export async function getFormCompletionStats(sessionId: number): Promise<{
  totalDocuments: number;
  completedDocuments: number;
  completionPercentage: number;
  documentStatus: Array<{ documentId: number; documentName: string; completed: boolean; completedAt?: Date }>;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Get the session with its document group
  const session = await db.select().from(patientFormSessions)
    .where(eq(patientFormSessions.id, sessionId))
    .limit(1);
  
  if (!session || !session[0]) {
    return { totalDocuments: 0, completedDocuments: 0, completionPercentage: 0, documentStatus: [] };
  }
  
  // Get all documents in the group
  const groupItems = await db.select().from(documentGroupItems)
    .where(eq(documentGroupItems.documentGroupId, session[0].documentGroupId));
  
  const documentIds = groupItems.map(item => item.documentId);
  if (documentIds.length === 0) {
    return { totalDocuments: 0, completedDocuments: 0, completionPercentage: 0, documentStatus: [] };
  }
  
  // Get document details
  const docs = await db.select().from(documents)
    .where(inArray(documents.id, documentIds));
  
  // Check which documents have been completed (have PDF generated)
  const completedPdfs = await db.select().from(completedFormPdfs)
    .where(eq(completedFormPdfs.sessionId, sessionId));
  
  const completedDocumentIds = new Set(completedPdfs.map(pdf => pdf.documentId));
  
  const documentStatus = docs.map(doc => ({
    documentId: doc.id,
    documentName: doc.name,
    completed: completedDocumentIds.has(doc.id),
    completedAt: completedPdfs.find(pdf => pdf.documentId === doc.id)?.generatedAt,
  }));
  
  const completedCount = documentStatus.filter(d => d.completed).length;
  
  return {
    totalDocuments: docs.length,
    completedDocuments: completedCount,
    completionPercentage: docs.length > 0 ? Math.round((completedCount / docs.length) * 100) : 0,
    documentStatus,
  };
}

export async function getPatientFormSessionsWithCompletion(patientId: number): Promise<Array<PatientFormSession & { completionStats: Awaited<ReturnType<typeof getFormCompletionStats>> }>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const sessions = await db.select().from(patientFormSessions)
    .where(eq(patientFormSessions.patientId, patientId))
    .orderBy(desc(patientFormSessions.createdAt));
  
  const sessionsWithStats = await Promise.all(
    sessions.map(async (session) => ({
      ...session,
      completionStats: await getFormCompletionStats(session.id),
    }))
  );
  
  return sessionsWithStats;
}


// User import row type
export interface UserImportRow {
  name: string;
  email: string;
  role?: string; // 'Admin' or 'User'
  password?: string; // Optional - if provided, user will be active with this password
}

// Bulk import users with batch processing
export async function bulkImportUsers(
  rows: UserImportRow[],
  batchSize: number = 100
): Promise<BulkImportResult> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result: BulkImportResult = {
    success: 0,
    failed: 0,
    errors: [],
  };
  
  // Get all roles for mapping
  const allRoles = await db.select().from(roles);
  const adminRole = allRoles.find(r => r.name === 'Admin');
  const userRole = allRoles.find(r => r.name === 'User');
  
  // Get existing users to check for duplicates
  const existingUsers = await db.select().from(users);
  const existingEmails = new Set(existingUsers.map(u => u.email?.toLowerCase()));
  
  // Process in batches
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    
    for (let j = 0; j < batch.length; j++) {
      const row = batch[j];
      const rowIndex = i + j + 1; // 1-indexed for user-friendly error messages
      
      try {
        // Validate required fields
        if (!row.name?.trim()) {
          throw new Error("Name is required");
        }
        if (!row.email?.trim()) {
          throw new Error("Email is required");
        }
        
        // Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(row.email.trim())) {
          throw new Error("Invalid email format");
        }
        
        // Check for duplicate email
        if (existingEmails.has(row.email.trim().toLowerCase())) {
          throw new Error(`Email already exists: ${row.email}`);
        }
        
        // Map role to roleId
        const roleInput = row.role?.trim().toLowerCase() || 'user';
        let roleId = userRole?.id || null;
        if (roleInput === 'admin' && adminRole) {
          roleId = adminRole.id;
        }
        
        // Generate a unique openId for the user
        const hasPassword = row.password && row.password.trim().length >= 6;
        const openId = hasPassword ? `local_${uuidv4().replace(/-/g, '')}` : `pending_${uuidv4()}`;

        // Hash password if provided
        const passwordHash = hasPassword ? await hashPassword(row.password!.trim()) : null;

        // Create user
        await db.insert(users).values({
          openId,
          name: row.name.trim(),
          email: row.email.trim().toLowerCase(),
          roleId,
          passwordHash,
          loginMethod: hasPassword ? "password" : null,
          isActive: hasPassword, // Active if password provided, otherwise inactive until they claim
          createdAt: new Date(),
          lastSignedIn: new Date(),
        });
        
        // Add to existing emails set to prevent duplicates within batch
        existingEmails.add(row.email.trim().toLowerCase());
        
        result.success++;
      } catch (error: any) {
        result.failed++;
        result.errors.push({
          row: rowIndex,
          error: error.message || "Unknown error",
        });
      }
    }
  }
  
  return result;
}


// ============ DOCUMENT COMPLETION STATUS QUERIES ============

// Get or create document completion status for a session/document
export async function getOrCreateDocumentCompletionStatus(
  sessionId: number,
  documentId: number
): Promise<DocumentCompletionStatus> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Check if status record exists
  const existing = await db
    .select()
    .from(documentCompletionStatus)
    .where(and(
      eq(documentCompletionStatus.sessionId, sessionId),
      eq(documentCompletionStatus.documentId, documentId)
    ))
    .limit(1);
  
  if (existing.length > 0) {
    return existing[0];
  }
  
  // Get field counts for this document
  const fields = await db
    .select()
    .from(documentFields)
    .where(eq(documentFields.documentId, documentId));
  
  const totalFields = fields.length;
  const requiredFields = fields.filter(f => f.isRequired).length;
  
  // Create new status record
  const [created] = await db.insert(documentCompletionStatus).values({
    sessionId,
    documentId,
    status: "not_started",
    totalFields,
    requiredFields,
    filledFields: 0,
    filledRequiredFields: 0,
  }).returning();
  
  return created;
}

// Update document completion status based on filled fields
export async function updateDocumentCompletionStatus(
  sessionId: number,
  documentId: number,
  forceComplete: boolean = false
): Promise<DocumentCompletionStatus> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Get all fields for this document
  const fields = await db
    .select()
    .from(documentFields)
    .where(eq(documentFields.documentId, documentId));
  
  // Get all responses for this session/document
  const responses = await db
    .select()
    .from(patientFormResponses)
    .where(and(
      eq(patientFormResponses.sessionId, sessionId),
      eq(patientFormResponses.documentId, documentId)
    ));
  
  // Create a map of fieldId -> response
  const responseMap = new Map(responses.map(r => [r.fieldId, r]));
  
  // Count filled fields
  let filledFields = 0;
  let filledRequiredFields = 0;
  
  for (const field of fields) {
    const response = responseMap.get(field.id);
    const hasValue = response && (
      (response.fieldValue && response.fieldValue.trim() !== "") ||
      (response.signatureData && response.signatureData.trim() !== "")
    );
    
    if (hasValue) {
      filledFields++;
      if (field.isRequired) {
        filledRequiredFields++;
      }
    }
  }
  
  const totalFields = fields.length;
  const requiredFields = fields.filter(f => f.isRequired).length;
  
  // Determine status
  let status: "not_started" | "partial" | "completed" = "not_started";
  
  // If forceComplete is true, mark as completed and set filled fields to total fields
  if (forceComplete) {
    status = "completed";
    // When force completing, set filled fields to total to show proper completion count
    filledFields = totalFields;
    filledRequiredFields = requiredFields;
  } else if (filledFields > 0) {
    if (filledRequiredFields >= requiredFields && requiredFields > 0) {
      status = "completed";
    } else if (requiredFields === 0 && filledFields === totalFields) {
      status = "completed";
    } else {
      status = "partial";
    }
  }
  
  // Update or create status record
  const existing = await db
    .select()
    .from(documentCompletionStatus)
    .where(and(
      eq(documentCompletionStatus.sessionId, sessionId),
      eq(documentCompletionStatus.documentId, documentId)
    ))
    .limit(1);
  
  if (existing.length > 0) {
    await db
      .update(documentCompletionStatus)
      .set({
        status,
        totalFields,
        requiredFields,
        filledFields,
        filledRequiredFields,
        lastSavedAt: new Date(),
      })
      .where(eq(documentCompletionStatus.id, existing[0].id));
    
    const [updated] = await db
      .select()
      .from(documentCompletionStatus)
      .where(eq(documentCompletionStatus.id, existing[0].id));
    
    return updated;
  } else {
    const [created] = await db.insert(documentCompletionStatus).values({
      sessionId,
      documentId,
      status,
      totalFields,
      requiredFields,
      filledFields,
      filledRequiredFields,
      lastSavedAt: new Date(),
    }).returning();
    
    return created;
  }
}

// Get all document completion statuses for a session
export async function getSessionDocumentStatuses(
  sessionId: number
): Promise<(DocumentCompletionStatus & { documentName: string })[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const statuses = await db
    .select({
      id: documentCompletionStatus.id,
      sessionId: documentCompletionStatus.sessionId,
      documentId: documentCompletionStatus.documentId,
      status: documentCompletionStatus.status,
      totalFields: documentCompletionStatus.totalFields,
      requiredFields: documentCompletionStatus.requiredFields,
      filledFields: documentCompletionStatus.filledFields,
      filledRequiredFields: documentCompletionStatus.filledRequiredFields,
      lastSavedAt: documentCompletionStatus.lastSavedAt,
      createdAt: documentCompletionStatus.createdAt,
      updatedAt: documentCompletionStatus.updatedAt,
      documentName: documents.name,
    })
    .from(documentCompletionStatus)
    .innerJoin(documents, eq(documentCompletionStatus.documentId, documents.id))
    .where(eq(documentCompletionStatus.sessionId, sessionId));
  
  return statuses;
}

// Auto-save patient form response (upsert)
export async function autoSaveFormResponse(
  sessionId: number,
  documentId: number,
  fieldId: number,
  fieldValue: string | null,
  signatureData: string | null
): Promise<PatientFormResponse> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Check if response exists
  const existing = await db
    .select()
    .from(patientFormResponses)
    .where(and(
      eq(patientFormResponses.sessionId, sessionId),
      eq(patientFormResponses.documentId, documentId),
      eq(patientFormResponses.fieldId, fieldId)
    ))
    .limit(1);
  
  if (existing.length > 0) {
    // Update existing
    await db
      .update(patientFormResponses)
      .set({
        fieldValue,
        signatureData,
        updatedAt: new Date(),
      })
      .where(eq(patientFormResponses.id, existing[0].id));
    
    const [updated] = await db
      .select()
      .from(patientFormResponses)
      .where(eq(patientFormResponses.id, existing[0].id));
    
    return updated;
  } else {
    // Create new
    const [created] = await db.insert(patientFormResponses).values({
      sessionId,
      documentId,
      fieldId,
      fieldValue,
      signatureData,
    }).returning();
    
    return created;
  }
}

// Get form session with document completion summary
export async function getFormSessionWithProgress(sessionId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Get session
  const [session] = await db
    .select()
    .from(patientFormSessions)
    .where(eq(patientFormSessions.id, sessionId));
  
  if (!session) return null;
  
  // Get document group items
  const groupItems = await db
    .select({
      documentId: documentGroupItems.documentId,
      documentName: documents.name,
      sortOrder: documentGroupItems.sortOrder,
    })
    .from(documentGroupItems)
    .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
    .where(eq(documentGroupItems.documentGroupId, session.documentGroupId))
    .orderBy(documentGroupItems.sortOrder);
  
  // Get completion statuses
  const statuses = await db
    .select()
    .from(documentCompletionStatus)
    .where(eq(documentCompletionStatus.sessionId, sessionId));
  
  const statusMap = new Map(statuses.map(s => [s.documentId, s]));
  
  // Combine data
  const documentsWithStatus = groupItems.map(item => ({
    documentId: item.documentId,
    documentName: item.documentName,
    sortOrder: item.sortOrder,
    status: statusMap.get(item.documentId)?.status || "not_started",
    totalFields: statusMap.get(item.documentId)?.totalFields || 0,
    requiredFields: statusMap.get(item.documentId)?.requiredFields || 0,
    filledFields: statusMap.get(item.documentId)?.filledFields || 0,
    filledRequiredFields: statusMap.get(item.documentId)?.filledRequiredFields || 0,
    lastSavedAt: statusMap.get(item.documentId)?.lastSavedAt || null,
  }));
  
  // Calculate overall progress
  const totalDocs = documentsWithStatus.length;
  const completedDocs = documentsWithStatus.filter(d => d.status === "completed").length;
  const partialDocs = documentsWithStatus.filter(d => d.status === "partial").length;
  const notStartedDocs = documentsWithStatus.filter(d => d.status === "not_started").length;
  
  return {
    ...session,
    documents: documentsWithStatus,
    progress: {
      total: totalDocs,
      completed: completedDocs,
      partial: partialDocs,
      notStarted: notStartedDocs,
      percentComplete: totalDocs > 0 ? Math.round((completedDocs / totalDocs) * 100) : 0,
    },
  };
}


// ============ APPOINTMENT-BASED FORM MANAGEMENT QUERIES ============

/**
 * Create a new appointment with all details
 */
export async function createAppointmentWithDetails(data: {
  patientId: number;
  locationId: number; // Required - appointments must have a location
  visitTypeId?: number;
  appointmentDate: Date;
  appointmentTime?: string;
  visitCode: string;
  visitType: 'well_visit' | 'sick_visit' | 'follow_up' | 'shot_visit' | 'telehealth' | 'other' | 'no_forms';
  notes?: string;
}): Promise<Appointment> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Validate required fields
  if (!data.locationId) {
    throw new Error("Location is required for appointments");
  }

  const [created] = await db.insert(appointments).values({
    patientId: data.patientId,
    locationId: data.locationId,
    visitTypeId: data.visitTypeId || null,
    appointmentDate: data.appointmentDate,
    appointmentTime: data.appointmentTime || null,
    visitCode: data.visitCode,
    visitType: data.visitType,
    notes: data.notes || null,
    status: 'scheduled',
  }).returning();

  // Update patient's updatedAt when appointment is created
  await db.update(patients).set({ updatedAt: new Date() }).where(eq(patients.id, data.patientId));

  return created;
}

/**
 * Update appointment with form session link
 */
export async function linkAppointmentToFormSession(appointmentId: number, formSessionId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(appointments)
    .set({ formSessionId })
    .where(eq(appointments.id, appointmentId));
}

/**
 * Get appointments for a patient with form session and send history
 */
export async function getPatientAppointmentsWithFormStatus(patientId: number): Promise<Array<{
  appointment: Appointment;
  location?: Location;
  visitType?: VisitType;
  formSession?: PatientFormSession;
  sendCount: number;
  smsSendCount: number;
  emailSendCount: number;
  lastSentAt?: Date;
}>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get appointments with location and visit type
  const appointmentResults = await db.select({
    appointment: appointments,
    location: locations,
    visitType: visitTypes,
    formSession: patientFormSessions,
  })
  .from(appointments)
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .leftJoin(visitTypes, eq(appointments.visitTypeId, visitTypes.id))
  .leftJoin(patientFormSessions, eq(appointments.formSessionId, patientFormSessions.id))
  .where(eq(appointments.patientId, patientId))
  .orderBy(desc(appointments.appointmentDate));

  // Get send counts for each appointment (grouped by type)
  const appointmentIds = appointmentResults.map(r => r.appointment.id);

  let sendCounts: Map<number, { total: number; sms: number; email: number; lastSent?: Date }> = new Map();

  if (appointmentIds.length > 0) {
    const sendResults = await db.select({
      appointmentId: formLinkSends.appointmentId,
      sentVia: formLinkSends.sentVia,
      count: sql<number>`count(*)`,
      lastSent: sql<Date>`max(${formLinkSends.sentAt})`,
    })
    .from(formLinkSends)
    .where(inArray(formLinkSends.appointmentId, appointmentIds))
    .groupBy(formLinkSends.appointmentId, formLinkSends.sentVia);

    sendResults.forEach(r => {
      const existing = sendCounts.get(r.appointmentId) || { total: 0, sms: 0, email: 0 };
      const count = Number(r.count);
      existing.total += count;
      if (r.sentVia === 'sms') existing.sms += count;
      if (r.sentVia === 'email') existing.email += count;
      if (!existing.lastSent || (r.lastSent && r.lastSent > existing.lastSent)) {
        existing.lastSent = r.lastSent;
      }
      sendCounts.set(r.appointmentId, existing);
    });
  }

  return appointmentResults.map(r => ({
    appointment: r.appointment,
    location: r.location || undefined,
    visitType: r.visitType || undefined,
    formSession: r.formSession || undefined,
    sendCount: sendCounts.get(r.appointment.id)?.total || 0,
    smsSendCount: sendCounts.get(r.appointment.id)?.sms || 0,
    emailSendCount: sendCounts.get(r.appointment.id)?.email || 0,
    lastSentAt: sendCounts.get(r.appointment.id)?.lastSent,
  }));
}

/**
 * Check if appointment already exists (same patient, date, time, location)
 */
export async function findExistingAppointment(
  patientId: number,
  appointmentDate: Date,
  appointmentTime?: string,
  locationId?: number
): Promise<Appointment | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Create date range for the same day
  const startOfDay = new Date(appointmentDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(appointmentDate);
  endOfDay.setHours(23, 59, 59, 999);
  
  let conditions = [
    eq(appointments.patientId, patientId),
    gte(appointments.appointmentDate, startOfDay),
    lte(appointments.appointmentDate, endOfDay),
  ];
  
  if (appointmentTime) {
    conditions.push(eq(appointments.appointmentTime, appointmentTime));
  }
  
  if (locationId) {
    conditions.push(eq(appointments.locationId, locationId));
  }
  
  const result = await db.select().from(appointments)
    .where(and(...conditions))
    .limit(1);
  
  return result[0];
}

/**
 * Get or create form session for an appointment
 * Returns existing session if one exists, otherwise creates new one
 */
export async function getOrCreateAppointmentFormSession(
  appointmentId: number,
  patientId: number,
  documentGroupId: number,
  expiresInDays: number = 7
): Promise<{ session: PatientFormSession; isNew: boolean }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Check if appointment already has a form session
  const appointment = await db.select().from(appointments)
    .where(eq(appointments.id, appointmentId))
    .limit(1);
  
  if (!appointment[0]) {
    throw new Error("Appointment not found");
  }

  // Validate that document group exists
  const docGroup = await db.select().from(documentGroups)
    .where(eq(documentGroups.id, documentGroupId))
    .limit(1);

  if (!docGroup[0]) {
    throw new Error(`Document group with ID ${documentGroupId} not found`);
  }

  if (appointment[0].formSessionId) {
    // Return existing session
    const existingSession = await db.select().from(patientFormSessions)
      .where(eq(patientFormSessions.id, appointment[0].formSessionId))
      .limit(1);
    
    if (existingSession[0]) {
      return { session: existingSession[0], isNew: false };
    }
  }
  
  // Create new session
  const accessToken = uuidv4().replace(/-/g, '') + uuidv4().replace(/-/g, '').slice(0, 32);
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + expiresInDays);
  
  const [newSession] = await db.insert(patientFormSessions).values({
    patientId,
    appointmentId,
    documentGroupId,
    accessToken,
    status: 'pending',
    expiresAt,
  }).returning();
  
  const sessionId = newSession.id;
  
  // Link appointment to session
  await db.update(appointments)
    .set({ formSessionId: sessionId })
    .where(eq(appointments.id, appointmentId));
  
  const [sessionWithRelations] = await db.select().from(patientFormSessions)
    .where(eq(patientFormSessions.id, sessionId))
    .limit(1);
  
  return { session: sessionWithRelations, isNew: true };
}

/**
 * Record a form link send event
 */
export async function recordFormLinkSend(data: {
  appointmentId: number;
  sessionId: number;
  sentBy: number;
  sentVia: 'sms' | 'email' | 'manual_copy';
  recipientPhone?: string;
  recipientEmail?: string;
  contactId?: number;
}): Promise<FormLinkSend> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [created] = await db.insert(formLinkSends).values({
    appointmentId: data.appointmentId,
    sessionId: data.sessionId,
    sentBy: data.sentBy,
    sentVia: data.sentVia,
    recipientPhone: data.recipientPhone || null,
    recipientEmail: data.recipientEmail || null,
    contactId: data.contactId || null,
    deliveryStatus: 'pending',
  }).returning();

  // Update patient's updatedAt when forms are sent
  const appointment = await db.select({ patientId: appointments.patientId })
    .from(appointments)
    .where(eq(appointments.id, data.appointmentId))
    .limit(1);

  if (appointment[0]) {
    await db.update(patients).set({ updatedAt: new Date() }).where(eq(patients.id, appointment[0].patientId));

    // Get user and patient info for audit log
    const [user] = await db.select({ name: users.name }).from(users).where(eq(users.id, data.sentBy)).limit(1);
    const [patient] = await db.select({ firstName: patients.firstName, lastName: patients.lastName })
      .from(patients)
      .where(eq(patients.id, appointment[0].patientId))
      .limit(1);

    // Log send action to audit log
    await logAppointmentAction(
      data.appointmentId,
      'send',
      {
        sentVia: { new: data.sentVia },
      },
      data.sentBy,
      user?.name || null,
      {
        patientId: appointment[0].patientId,
        patientName: patient ? `${patient.firstName} ${patient.lastName}` : undefined,
        appointmentId: data.appointmentId,
      }
    );
  }

  return created;
}

/**
 * Get send history for an appointment
 */
export async function getAppointmentSendHistory(appointmentId: number): Promise<Array<FormLinkSend & { sentByUser?: { id: number; name: string | null } }>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select({
    send: formLinkSends,
    user: {
      id: users.id,
      name: users.name,
    },
  })
  .from(formLinkSends)
  .leftJoin(users, eq(formLinkSends.sentBy, users.id))
  .where(eq(formLinkSends.appointmentId, appointmentId))
  .orderBy(desc(formLinkSends.sentAt));
  
  return result.map(r => ({
    ...r.send,
    sentByUser: r.user || undefined,
  }));
}

/**
 * Add additional document group to an existing session
 */
export async function addDocumentGroupToSession(
  sessionId: number,
  documentGroupId: number,
  addedBy?: number
): Promise<SessionDocumentGroup> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Validate that document group exists
  const docGroup = await db.select().from(documentGroups)
    .where(eq(documentGroups.id, documentGroupId))
    .limit(1);

  if (!docGroup[0]) {
    throw new Error(`Document group with ID ${documentGroupId} not found`);
  }

  // Check if already added
  const existing = await db.select().from(sessionDocumentGroups)
    .where(and(
      eq(sessionDocumentGroups.sessionId, sessionId),
      eq(sessionDocumentGroups.documentGroupId, documentGroupId)
    ))
    .limit(1);

  if (existing[0]) {
    return existing[0];
  }

  const [created] = await db.insert(sessionDocumentGroups).values({
    sessionId,
    documentGroupId,
    addedBy: addedBy || null,
  }).returning();
  
  return created;
}

/**
 * Get all document groups for a session (primary + additional)
 */
export async function getSessionDocumentGroups(sessionId: number): Promise<Array<{
  documentGroup: DocumentGroup;
  isPrimary: boolean;
  addedAt: Date;
}>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Get the session's primary document group
  const session = await db.select().from(patientFormSessions)
    .where(eq(patientFormSessions.id, sessionId))
    .limit(1);
  
  if (!session[0]) {
    return [];
  }
  
  const primaryGroup = await db.select().from(documentGroups)
    .where(eq(documentGroups.id, session[0].documentGroupId))
    .limit(1);
  
  const result: Array<{ documentGroup: DocumentGroup; isPrimary: boolean; addedAt: Date }> = [];
  
  if (primaryGroup[0]) {
    result.push({
      documentGroup: primaryGroup[0],
      isPrimary: true,
      addedAt: session[0].createdAt,
    });
  }
  
  // Get additional document groups (excluding the primary group to avoid duplicates)
  // Use LEFT JOIN to handle orphaned document groups
  const additionalGroupsRaw = await db.select({
    sessionGroup: sessionDocumentGroups,
    documentGroup: documentGroups,
  })
  .from(sessionDocumentGroups)
  .leftJoin(documentGroups, eq(sessionDocumentGroups.documentGroupId, documentGroups.id))
  .where(and(
    eq(sessionDocumentGroups.sessionId, sessionId),
    ne(sessionDocumentGroups.documentGroupId, session[0].documentGroupId)
  ));

  // Filter out orphaned groups and add to results
  additionalGroupsRaw
    .filter(g => g.documentGroup !== null)
    .forEach(g => {
      result.push({
        documentGroup: g.documentGroup!,
        isPrimary: false,
        addedAt: g.sessionGroup.addedAt,
      });
    });
  
  return result;
}

/**
 * Get upcoming appointments for a patient (next 30 days)
 */
export async function getUpcomingPatientAppointments(patientId: number): Promise<Array<{
  appointment: Appointment;
  location?: Location;
  visitType?: VisitType;
  formSession?: PatientFormSession;
  sendCount: number;
  smsSendCount: number;
  emailSendCount: number;
  documents: { name: string; language: string }[];
}>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Use LA timezone for date comparisons
  const todayLA = startOfDayLA();
  const thirtyDaysFromNow = addDaysLA(todayLA, 30);

  const results = await db.select({
    appointment: appointments,
    location: locations,
    visitType: visitTypes,
    formSession: patientFormSessions,
  })
  .from(appointments)
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .leftJoin(visitTypes, eq(appointments.visitTypeId, visitTypes.id))
  // Join form session by either formSessionId on appointment OR appointmentId on session
  .leftJoin(patientFormSessions, or(
    eq(appointments.formSessionId, patientFormSessions.id),
    eq(appointments.id, patientFormSessions.appointmentId)
  ))
  .where(and(
    eq(appointments.patientId, patientId),
    gte(appointments.appointmentDate, todayLA),
    lte(appointments.appointmentDate, thirtyDaysFromNow),
    eq(appointments.status, 'scheduled')
  ))
  .orderBy(asc(appointments.appointmentDate));

  // Get send counts (grouped by type)
  const appointmentIds = results.map(r => r.appointment.id);
  let sendCounts: Map<number, { total: number; sms: number; email: number }> = new Map();

  if (appointmentIds.length > 0) {
    const sendResults = await db.select({
      appointmentId: formLinkSends.appointmentId,
      sentVia: formLinkSends.sentVia,
      count: sql<number>`count(*)`,
    })
    .from(formLinkSends)
    .where(inArray(formLinkSends.appointmentId, appointmentIds))
    .groupBy(formLinkSends.appointmentId, formLinkSends.sentVia);

    sendResults.forEach(r => {
      const existing = sendCounts.get(r.appointmentId) || { total: 0, sms: 0, email: 0 };
      const count = Number(r.count);
      existing.total += count;
      if (r.sentVia === 'sms') existing.sms += count;
      if (r.sentVia === 'email') existing.email += count;
      sendCounts.set(r.appointmentId, existing);
    });
  }

  // Get document names for each session
  const sessionIds = results
    .filter(r => r.formSession)
    .map(r => r.formSession!.id);

  let sessionDocuments: Map<number, { name: string; language: string }[]> = new Map();

  if (sessionIds.length > 0) {
    // Get documents from primary document groups
    const primaryDocs = await db.select({
      sessionId: patientFormSessions.id,
      documentName: documents.name,
      documentLanguage: documents.language,
    })
    .from(patientFormSessions)
    .innerJoin(documentGroupItems, eq(patientFormSessions.documentGroupId, documentGroupItems.documentGroupId))
    .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
    .where(inArray(patientFormSessions.id, sessionIds))
    .orderBy(asc(documentGroupItems.sortOrder));

    // Get documents from additional document groups
    const additionalDocs = await db.select({
      sessionId: sessionDocumentGroups.sessionId,
      documentName: documents.name,
      documentLanguage: documents.language,
    })
    .from(sessionDocumentGroups)
    .innerJoin(documentGroupItems, eq(sessionDocumentGroups.documentGroupId, documentGroupItems.documentGroupId))
    .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
    .where(inArray(sessionDocumentGroups.sessionId, sessionIds))
    .orderBy(asc(documentGroupItems.sortOrder));

    // Combine documents by session
    [...primaryDocs, ...additionalDocs].forEach(doc => {
      const existing = sessionDocuments.get(doc.sessionId) || [];
      if (!existing.some(d => d.name === doc.documentName)) {
        existing.push({ name: doc.documentName, language: doc.documentLanguage });
      }
      sessionDocuments.set(doc.sessionId, existing);
    });
  }

  return results.map(r => ({
    appointment: r.appointment,
    location: r.location || undefined,
    visitType: r.visitType || undefined,
    formSession: r.formSession || undefined,
    sendCount: sendCounts.get(r.appointment.id)?.total || 0,
    smsSendCount: sendCounts.get(r.appointment.id)?.sms || 0,
    emailSendCount: sendCounts.get(r.appointment.id)?.email || 0,
    documents: r.formSession ? (sessionDocuments.get(r.formSession.id) || []) : [],
  }));
}

/**
 * Get past appointments for a patient (last 90 days)
 */
export async function getPastPatientAppointments(patientId: number, days: number = 90): Promise<Array<{
  appointment: Appointment;
  location?: Location;
  visitType?: VisitType;
  formSession?: PatientFormSession;
  documents: { name: string; language: string }[];
}>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Use LA timezone for date comparisons
  const todayLA = startOfDayLA();
  const pastDate = addDaysLA(todayLA, -days);

  const results = await db.select({
    appointment: appointments,
    location: locations,
    visitType: visitTypes,
    formSession: patientFormSessions,
  })
  .from(appointments)
  .leftJoin(locations, eq(appointments.locationId, locations.id))
  .leftJoin(visitTypes, eq(appointments.visitTypeId, visitTypes.id))
  // Join form session by either formSessionId on appointment OR appointmentId on session
  .leftJoin(patientFormSessions, or(
    eq(appointments.formSessionId, patientFormSessions.id),
    eq(appointments.id, patientFormSessions.appointmentId)
  ))
  .where(and(
    eq(appointments.patientId, patientId),
    lt(appointments.appointmentDate, todayLA),
    gte(appointments.appointmentDate, pastDate)
  ))
  .orderBy(desc(appointments.appointmentDate));

  // Get document names for each session
  const sessionIds = results
    .filter(r => r.formSession)
    .map(r => r.formSession!.id);

  let sessionDocuments: Map<number, { name: string; language: string }[]> = new Map();

  if (sessionIds.length > 0) {
    // Get documents from primary document groups
    const primaryDocs = await db.select({
      sessionId: patientFormSessions.id,
      documentName: documents.name,
      documentLanguage: documents.language,
    })
    .from(patientFormSessions)
    .innerJoin(documentGroupItems, eq(patientFormSessions.documentGroupId, documentGroupItems.documentGroupId))
    .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
    .where(inArray(patientFormSessions.id, sessionIds))
    .orderBy(asc(documentGroupItems.sortOrder));

    // Get documents from additional document groups
    const additionalDocs = await db.select({
      sessionId: sessionDocumentGroups.sessionId,
      documentName: documents.name,
      documentLanguage: documents.language,
    })
    .from(sessionDocumentGroups)
    .innerJoin(documentGroupItems, eq(sessionDocumentGroups.documentGroupId, documentGroupItems.documentGroupId))
    .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
    .where(inArray(sessionDocumentGroups.sessionId, sessionIds))
    .orderBy(asc(documentGroupItems.sortOrder));

    // Combine documents by session
    [...primaryDocs, ...additionalDocs].forEach(doc => {
      const existing = sessionDocuments.get(doc.sessionId) || [];
      if (!existing.some(d => d.name === doc.documentName)) {
        existing.push({ name: doc.documentName, language: doc.documentLanguage });
      }
      sessionDocuments.set(doc.sessionId, existing);
    });
  }

  return results.map(r => ({
    appointment: r.appointment,
    location: r.location || undefined,
    visitType: r.visitType || undefined,
    formSession: r.formSession || undefined,
    documents: r.formSession ? (sessionDocuments.get(r.formSession.id) || []) : [],
  }));
}

/**
 * Update form link send delivery status
 */
export async function updateFormLinkSendStatus(
  sendId: number,
  status: 'pending' | 'sent' | 'delivered' | 'failed'
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(formLinkSends)
    .set({
      deliveryStatus: status,
      deliveryStatusUpdatedAt: new Date(),
    })
    .where(eq(formLinkSends.id, sendId));
}

/**
 * Update appointment details
 */
export async function updateAppointmentDetails(
  appointmentId: number,
  updates: {
    locationId?: number;
    visitTypeId?: number;
    appointmentDate?: Date;
    appointmentTime?: string;
    visitCode?: string;
    visitType?: 'well_visit' | 'sick_visit' | 'follow_up' | 'shot_visit' | 'telehealth' | 'other' | 'no_forms';
    status?: 'scheduled' | 'completed' | 'cancelled' | 'no_show';
    notes?: string;
  }
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(appointments)
    .set(updates)
    .where(eq(appointments.id, appointmentId));
}


/**
 * Remove a document group from a session
 */
export async function removeDocumentGroupFromSession(
  sessionId: number,
  documentGroupId: number
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Check if this is an additional document group (not the primary one)
  const session = await db.select().from(patientFormSessions)
    .where(eq(patientFormSessions.id, sessionId))
    .limit(1);
  
  if (session[0] && session[0].documentGroupId === documentGroupId) {
    throw new Error("Cannot remove the primary document group. To change forms, create a new form session.");
  }
  
  // Remove from session_document_groups
  await db.delete(sessionDocumentGroups)
    .where(and(
      eq(sessionDocumentGroups.sessionId, sessionId),
      eq(sessionDocumentGroups.documentGroupId, documentGroupId)
    ));
}

/**
 * Get standalone documents for a patient (form sessions not tied to appointments)
 */
export async function getStandalonePatientDocuments(patientId: number): Promise<Array<{
  session: PatientFormSession;
  documentGroup: DocumentGroup;
  additionalGroups: Array<{ documentGroup: DocumentGroup; addedAt: Date }>;
}>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get all form sessions for this patient that don't have an appointmentId
  // Use LEFT JOIN to prevent failures with orphaned data
  const sessionsRaw = await db.select({
    session: patientFormSessions,
    documentGroup: documentGroups,
  })
  .from(patientFormSessions)
  .leftJoin(documentGroups, eq(patientFormSessions.documentGroupId, documentGroups.id))
  .where(and(
    eq(patientFormSessions.patientId, patientId),
    isNull(patientFormSessions.appointmentId)
  ))
  .orderBy(desc(patientFormSessions.createdAt));

  // Filter out sessions with missing document groups
  const sessions = sessionsRaw.filter(s => s.documentGroup !== null);

  const results: Array<{
    session: PatientFormSession;
    documentGroup: DocumentGroup;
    additionalGroups: Array<{ documentGroup: DocumentGroup; addedAt: Date }>;
  }> = [];

  for (const s of sessions) {
    // Get additional document groups for this session
    const additionalGroupsRaw = await db.select({
      sessionGroup: sessionDocumentGroups,
      documentGroup: documentGroups,
    })
    .from(sessionDocumentGroups)
    .leftJoin(documentGroups, eq(sessionDocumentGroups.documentGroupId, documentGroups.id))
    .where(eq(sessionDocumentGroups.sessionId, s.session.id));

    // Filter out orphaned additional groups
    const additionalGroups = additionalGroupsRaw.filter(g => g.documentGroup !== null);

    results.push({
      session: s.session,
      documentGroup: s.documentGroup!,
      additionalGroups: additionalGroups.map(g => ({
        documentGroup: g.documentGroup!,
        addedAt: g.sessionGroup.addedAt,
      })),
    });
  }

  return results;
}


// ============================================
// AUTOMATED MESSAGING FUNCTIONS
// ============================================

// Message Templates
export async function getAllMessageTemplates() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(messageTemplates).orderBy(messageTemplates.type, messageTemplates.language);
}

export async function getMessageTemplateById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(messageTemplates).where(eq(messageTemplates.id, id));
  return result[0] || null;
}

export async function getDefaultTemplateByType(type: string, language: string = 'en') {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(messageTemplates)
    .where(and(
      eq(messageTemplates.type, type as any),
      eq(messageTemplates.language, language as any),
      eq(messageTemplates.isDefault, true),
      eq(messageTemplates.isActive, true)
    ));
  return result[0] || null;
}

export async function createMessageTemplate(data: InsertMessageTemplate) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [created] = await db.insert(messageTemplates).values(data).returning();
  return created;
}

export async function updateMessageTemplate(id: number, data: Partial<InsertMessageTemplate>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(messageTemplates).set(data).where(eq(messageTemplates.id, id));
  return getMessageTemplateById(id);
}

export async function deleteMessageTemplate(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(messageTemplates).where(eq(messageTemplates.id, id));
}

// Reminder Settings
export async function getReminderSettings(locationId?: number) {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(reminderSettings)
    .where(locationId ? eq(reminderSettings.locationId, locationId) : isNull(reminderSettings.locationId));
  return result[0] || null;
}

export async function getAllReminderSettings() {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    settings: reminderSettings,
    location: locations,
  })
  .from(reminderSettings)
  .leftJoin(locations, eq(reminderSettings.locationId, locations.id))
  .orderBy(reminderSettings.locationId);
}

export async function createOrUpdateReminderSettings(data: InsertReminderSettings) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Check if settings exist for this location
  const existing = await getReminderSettings(data.locationId || undefined);
  
  if (existing) {
    await db.update(reminderSettings).set(data).where(eq(reminderSettings.id, existing.id));
    return getReminderSettings(data.locationId || undefined);
  } else {
    const [created] = await db.insert(reminderSettings).values(data).returning();
  return created;
  }
}

// Recall Campaigns
export async function getAllRecallCampaigns() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(recallCampaigns).orderBy(desc(recallCampaigns.createdAt));
}

export async function getActiveRecallCampaigns() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(recallCampaigns)
    .where(eq(recallCampaigns.isActive, true))
    .orderBy(recallCampaigns.name);
}

export async function getRecallCampaignById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(recallCampaigns).where(eq(recallCampaigns.id, id));
  return result[0] || null;
}

export async function createRecallCampaign(data: InsertRecallCampaign) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [created] = await db.insert(recallCampaigns).values(data).returning();
  return created;
}

export async function updateRecallCampaign(id: number, data: Partial<InsertRecallCampaign>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(recallCampaigns).set(data).where(eq(recallCampaigns.id, id));
  return getRecallCampaignById(id);
}

export async function deleteRecallCampaign(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  // Also delete campaign patients
  await db.delete(recallCampaignPatients).where(eq(recallCampaignPatients.campaignId, id));
  await db.delete(recallCampaigns).where(eq(recallCampaigns.id, id));
}

// Recall Campaign Patients
export async function getRecallCampaignPatients(campaignId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    campaignPatient: recallCampaignPatients,
    patient: patients,
  })
  .from(recallCampaignPatients)
  .innerJoin(patients, eq(recallCampaignPatients.patientId, patients.id))
  .where(eq(recallCampaignPatients.campaignId, campaignId))
  .orderBy(recallCampaignPatients.nextSendAt);
}

export async function addPatientToRecallCampaign(data: InsertRecallCampaignPatient) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // Check if patient already in campaign
  const existing = await db.select().from(recallCampaignPatients)
    .where(and(
      eq(recallCampaignPatients.campaignId, data.campaignId),
      eq(recallCampaignPatients.patientId, data.patientId)
    ));
  
  if (existing.length > 0) {
    return existing[0];
  }
  
  const [created] = await db.insert(recallCampaignPatients).values(data).returning();
  return created;
}

export async function updateRecallCampaignPatient(id: number, data: Partial<InsertRecallCampaignPatient>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(recallCampaignPatients).set(data).where(eq(recallCampaignPatients.id, id));
}

export async function removePatientFromRecallCampaign(campaignId: number, patientId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(recallCampaignPatients)
    .where(and(
      eq(recallCampaignPatients.campaignId, campaignId),
      eq(recallCampaignPatients.patientId, patientId)
    ));
}

// Sent Messages
export async function createSentMessage(data: InsertSentMessage) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [created] = await db.insert(sentMessages).values(data).returning();
  return created;
}

export async function updateSentMessageStatus(id: number, status: string, gotoMessageId?: string, errorMessage?: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(sentMessages).set({
    status: status as any,
    gotoMessageId,
    errorMessage,
    sentAt: status === 'sent' || status === 'delivered' ? new Date() : undefined,
  }).where(eq(sentMessages.id, id));
}

export async function getPatientSentMessages(patientId: number, limit: number = 50) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(sentMessages)
    .where(eq(sentMessages.patientId, patientId))
    .orderBy(desc(sentMessages.createdAt))
    .limit(limit);
}

export async function getAllSentMessages(limit: number = 100) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    message: sentMessages,
    patient: patients,
  })
  .from(sentMessages)
  .innerJoin(patients, eq(sentMessages.patientId, patients.id))
  .orderBy(desc(sentMessages.createdAt))
  .limit(limit);
}

// Appointment Reminder Log
export async function logAppointmentReminder(data: InsertAppointmentReminderLog) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [created] = await db.insert(appointmentReminderLog).values(data).returning();
  return created;
}

export async function hasReminderBeenSent(appointmentId: number, daysBefore: number) {
  const db = await getDb();
  if (!db) return false;
  const result = await db.select().from(appointmentReminderLog)
    .where(and(
      eq(appointmentReminderLog.appointmentId, appointmentId),
      eq(appointmentReminderLog.daysBefore, daysBefore)
    ));
  return result.length > 0;
}

export async function getAppointmentReminderHistory(appointmentId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    log: appointmentReminderLog,
    message: sentMessages,
  })
  .from(appointmentReminderLog)
  .leftJoin(sentMessages, eq(appointmentReminderLog.sentMessageId, sentMessages.id))
  .where(eq(appointmentReminderLog.appointmentId, appointmentId))
  .orderBy(desc(appointmentReminderLog.createdAt));
}

// GoTo OAuth Tokens
export async function getGotoOAuthToken(accountKey: string = 'default') {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(gotoOAuthTokens)
    .where(eq(gotoOAuthTokens.accountKey, accountKey));
  return result[0] || null;
}

export async function saveGotoOAuthToken(data: InsertGotoOAuthToken) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const existing = await getGotoOAuthToken(data.accountKey);
  
  if (existing) {
    await db.update(gotoOAuthTokens).set({
      ...data,
      lastRefreshedAt: new Date(),
    }).where(eq(gotoOAuthTokens.id, existing.id));
    return getGotoOAuthToken(data.accountKey);
  } else {
    const [created] = await db.insert(gotoOAuthTokens).values(data).returning();
  return created;
  }
}

// Get appointments needing reminders
export async function getAppointmentsNeedingReminders(reminderDays: number[]) {
  const db = await getDb();
  if (!db) return [];
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const results: Array<{
    appointment: Appointment;
    patient: Patient;
    contact: ContactInformation | null;
    location: Location | null;
    visitType: VisitType | null;
    formSession: PatientFormSession | null;
    daysBefore: number;
  }> = [];
  
  for (const days of reminderDays) {
    const targetDate = new Date(today);
    targetDate.setDate(targetDate.getDate() + days);
    const targetDateStr = targetDate.toISOString().split('T')[0];
    
    // Get appointments on this date
    const appointmentsOnDate = await db.select({
      appointment: appointments,
      patient: patients,
      location: locations,
      visitType: visitTypes,
    })
    .from(appointments)
    .innerJoin(patients, eq(appointments.patientId, patients.id))
    .leftJoin(locations, eq(appointments.locationId, locations.id))
    .leftJoin(visitTypes, eq(appointments.visitTypeId, visitTypes.id))
    .where(and(
      sql`DATE(${appointments.appointmentDate}) = ${targetDateStr}`,
      eq(appointments.status, 'scheduled')
    ));
    
    for (const appt of appointmentsOnDate) {
      // Check if reminder already sent for this day
      const alreadySent = await hasReminderBeenSent(appt.appointment.id, days);
      if (alreadySent) continue;
      
      // Get patient's primary contact
      const contacts = await db.select().from(contactInformation)
        .where(and(
          eq(contactInformation.patientId, appt.patient.id),
          eq(contactInformation.isPrimary, true)
        ));
      
      // Get form session for this appointment
      const sessions = await db.select().from(patientFormSessions)
        .where(eq(patientFormSessions.appointmentId, appt.appointment.id));
      
      results.push({
        appointment: appt.appointment,
        patient: appt.patient,
        contact: contacts[0] || null,
        location: appt.location,
        visitType: appt.visitType,
        formSession: sessions[0] || null,
        daysBefore: days,
      });
    }
  }
  
  return results;
}

// Get patients due for recall
export async function getPatientsNeedingRecall(campaignId: number) {
  const db = await getDb();
  if (!db) return [];
  
  const campaign = await getRecallCampaignById(campaignId);
  if (!campaign || !campaign.isActive) return [];
  
  const now = new Date();
  
  return db.select({
    campaignPatient: recallCampaignPatients,
    patient: patients,
    contact: contactInformation,
  })
  .from(recallCampaignPatients)
  .innerJoin(patients, eq(recallCampaignPatients.patientId, patients.id))
  .leftJoin(contactInformation, and(
    eq(contactInformation.patientId, patients.id),
    eq(contactInformation.isPrimary, true)
  ))
  .where(and(
    eq(recallCampaignPatients.campaignId, campaignId),
    eq(recallCampaignPatients.status, 'pending'),
    or(
      isNull(recallCampaignPatients.nextSendAt),
      lte(recallCampaignPatients.nextSendAt, now)
    ),
    lt(recallCampaignPatients.attemptsCount, campaign.maxAttempts)
  ));
}


// ============ APPOINTMENT REMINDER QUERIES ============

// Get upcoming appointments that need reminders
export async function getUpcomingAppointmentsForReminders(): Promise<Appointment[]> {
  const db = await getDb();
  if (!db) return [];
  
  // Use LA timezone for date calculations
  const LA_TIMEZONE = 'America/Los_Angeles';
  
  // Get current date in LA timezone (start of day)
  const nowLA = new Date(new Date().toLocaleString('en-US', { timeZone: LA_TIMEZONE }));
  nowLA.setHours(0, 0, 0, 0);
  
  // Look 8 days ahead to ensure we include appointments exactly 7 days away
  const maxDate = new Date(nowLA);
  maxDate.setDate(maxDate.getDate() + 8);
  maxDate.setHours(23, 59, 59, 999);
  
  return db.select()
    .from(appointments)
    .where(and(
      gte(appointments.appointmentDate, nowLA),
      lte(appointments.appointmentDate, maxDate),
      eq(appointments.status, 'scheduled')
    ))
    .orderBy(appointments.appointmentDate);
}

// Get appointment reminder for a specific date
export async function getAppointmentReminderForDate(appointmentId: number, date: Date): Promise<SentMessage | null> {
  const db = await getDb();
  if (!db) return null;
  
  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);
  
  const result = await db.select()
    .from(sentMessages)
    .where(and(
      eq(sentMessages.appointmentId, appointmentId),
      eq(sentMessages.messageType, 'appointment_reminder'),
      gte(sentMessages.sentAt, startOfDay),
      lte(sentMessages.sentAt, endOfDay)
    ))
    .limit(1);
  
  return result[0] || null;
}

// Record a sent message
export async function recordSentMessage(data: {
  patientId: number;
  appointmentId?: number;
  campaignId?: number;
  templateId?: number;
  messageType: string;
  content: string;
  phoneNumber: string;
  status: string;
  externalMessageId?: string;
}): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const [result] = await db.insert(sentMessages).values({
    patientId: data.patientId,
    appointmentId: data.appointmentId || null,
    campaignId: data.campaignId || null,
    templateId: data.templateId || null,
    messageType: data.messageType as 'appointment_reminder' | 'recall' | 'form_link' | 'manual' | 'system',
    messageContent: data.content,
    phoneNumber: data.phoneNumber,
    status: data.status as 'pending' | 'sent' | 'delivered' | 'failed',
    gotoMessageId: data.externalMessageId || null,
    sentAt: new Date(),
  }).returning();
  
  return result.id;
}

// Get default message templates
export async function getDefaultMessageTemplates(): Promise<MessageTemplate[]> {
  const db = await getDb();
  if (!db) return [];
  
  return db.select()
    .from(messageTemplates)
    .where(eq(messageTemplates.isDefault, true));
}

// Get patient form sessions by appointment ID
export async function getPatientFormSessionsByAppointmentId(appointmentId: number): Promise<PatientFormSession[]> {
  const db = await getDb();
  if (!db) return [];
  
  return db.select()
    .from(patientFormSessions)
    .where(eq(patientFormSessions.appointmentId, appointmentId))
    .orderBy(desc(patientFormSessions.createdAt));
}


// Batch fetch session documents for multiple sessions at once (eliminates N+1 queries)
export async function getSessionDocumentsBatch(sessionIds: number[]): Promise<Record<number, {
  documents: Array<{
    documentId: number;
    documentName: string;
    status: 'not_started' | 'partial' | 'completed';
    filledFields: number;
    totalFields: number;
  }>;
  completed: number;
  total: number;
}>> {
  const db = await getDb();
  if (!db || sessionIds.length === 0) return {};

  // Get all documents for all sessions in one query
  const result = await db.select({
    sessionId: sessionDocumentGroups.sessionId,
    documentId: documentGroupItems.documentId,
    documentName: documents.name,
    status: documentCompletionStatus.status,
    filledFields: documentCompletionStatus.filledFields,
    totalFields: documentCompletionStatus.totalFields,
  })
  .from(sessionDocumentGroups)
  .innerJoin(documentGroupItems, eq(sessionDocumentGroups.documentGroupId, documentGroupItems.documentGroupId))
  .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
  .leftJoin(documentCompletionStatus, and(
    eq(documentCompletionStatus.sessionId, sessionDocumentGroups.sessionId),
    eq(documentCompletionStatus.documentId, documents.id)
  ))
  .where(inArray(sessionDocumentGroups.sessionId, sessionIds))
  .orderBy(sessionDocumentGroups.sessionId, documentGroupItems.sortOrder);

  // Group results by sessionId
  const grouped: Record<number, Array<{
    documentId: number;
    documentName: string;
    status: 'not_started' | 'partial' | 'completed';
    filledFields: number;
    totalFields: number;
  }>> = {};

  for (const row of result) {
    if (!grouped[row.sessionId]) {
      grouped[row.sessionId] = [];
    }
    grouped[row.sessionId].push({
      documentId: row.documentId,
      documentName: row.documentName,
      status: row.status || 'not_started',
      filledFields: row.filledFields || 0,
      totalFields: row.totalFields || 0,
    });
  }

  // Build final result with completed/total counts
  const finalResult: Record<number, { documents: any[]; completed: number; total: number }> = {};

  for (const sessionId of sessionIds) {
    const docs = grouped[sessionId] || [];
    const completed = docs.filter(d => d.status === 'completed').length;
    finalResult[sessionId] = {
      documents: docs,
      completed,
      total: docs.length,
    };
  }

  return finalResult;
}

// Get all documents in a form session with their completion status
export async function getSessionDocumentsWithStatus(sessionId: number): Promise<Array<{
  documentId: number;
  documentName: string;
  status: 'not_started' | 'partial' | 'completed';
  filledFields: number;
  totalFields: number;
}>> {
  const db = await getDb();
  if (!db) return [];
  
  // Get all documents in this session via sessionDocumentGroups -> documentGroupItems
  const result = await db.select({
    documentId: documentGroupItems.documentId,
    documentName: documents.name,
    status: documentCompletionStatus.status,
    filledFields: documentCompletionStatus.filledFields,
    totalFields: documentCompletionStatus.totalFields,
  })
  .from(sessionDocumentGroups)
  .innerJoin(documentGroupItems, eq(sessionDocumentGroups.documentGroupId, documentGroupItems.documentGroupId))
  .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
  .leftJoin(documentCompletionStatus, and(
    eq(documentCompletionStatus.sessionId, sessionId),
    eq(documentCompletionStatus.documentId, documents.id)
  ))
  .where(eq(sessionDocumentGroups.sessionId, sessionId))
  .orderBy(documentGroupItems.sortOrder);
  
  return result.map(r => ({
    documentId: r.documentId,
    documentName: r.documentName,
    status: r.status || 'not_started',
    filledFields: r.filledFields || 0,
    totalFields: r.totalFields || 0,
  }));
}


// Default message templates for forms
// SMS message template defaults
const DEFAULT_FORMS_MESSAGE_EN = `Hi [patient_name], please complete your medical forms before your appointment on [appointment_date] at [appointment_time]. Click here: [form_link]

Questions? Call us at [clinic_phone].`;

const DEFAULT_FORMS_MESSAGE_ES = `Hola [patient_name], por favor complete sus formularios médicos antes de su cita el [appointment_date] a las [appointment_time]. Haga clic aquí: [form_link]

¿Preguntas? Llámenos al [clinic_phone].`;

// Email template defaults
const DEFAULT_EMAIL_SUBJECT_EN = `[clinic_name] - Please Complete Your Medical Forms`;
const DEFAULT_EMAIL_SUBJECT_ES = `[clinic_name] - Por Favor Complete Sus Formularios Médicos`;

const DEFAULT_EMAIL_TEMPLATE_EN = `Dear [patient_name],

You have an upcoming appointment at [clinic_name] on [appointment_date] at [appointment_time].

Please complete your medical forms before your visit by clicking the link below:

[form_link]

If you have any questions, please call us at [clinic_phone].

Thank you,
[clinic_name]`;

const DEFAULT_EMAIL_TEMPLATE_ES = `Estimado/a [patient_name],

Tiene una cita próxima en [clinic_name] el [appointment_date] a las [appointment_time].

Por favor complete sus formularios médicos antes de su visita haciendo clic en el enlace a continuación:

[form_link]

Si tiene alguna pregunta, llámenos al [clinic_phone].

Gracias,
[clinic_name]`;

// Get clinic settings (or create default if doesn't exist)
export async function getClinicSettings(): Promise<ClinicSettings> {
  const db = await getDb();
  if (!db) throw new Error("Database not initialized");
  
  let settings = await db.select().from(clinicSettings).limit(1);
  
  if (settings.length === 0) {
    // Create default settings
    await db.insert(clinicSettings).values({
      clinicName: "Modulo Pediatrics",
      clinicPhoneNumber: "(626) 555-0100",
      formsMessageTemplateEn: DEFAULT_FORMS_MESSAGE_EN,
      formsMessageTemplateEs: DEFAULT_FORMS_MESSAGE_ES,
      formsEmailSubjectEn: DEFAULT_EMAIL_SUBJECT_EN,
      formsEmailSubjectEs: DEFAULT_EMAIL_SUBJECT_ES,
      formsEmailTemplateEn: DEFAULT_EMAIL_TEMPLATE_EN,
      formsEmailTemplateEs: DEFAULT_EMAIL_TEMPLATE_ES,
    });
    settings = await db.select().from(clinicSettings).limit(1);
  }
  
  // Ensure message templates have defaults if null
  const result = settings[0];
  if (!result.formsMessageTemplateEn) {
    result.formsMessageTemplateEn = DEFAULT_FORMS_MESSAGE_EN;
  }
  if (!result.formsMessageTemplateEs) {
    result.formsMessageTemplateEs = DEFAULT_FORMS_MESSAGE_ES;
  }
  if (!result.formsEmailSubjectEn) {
    result.formsEmailSubjectEn = DEFAULT_EMAIL_SUBJECT_EN;
  }
  if (!result.formsEmailSubjectEs) {
    result.formsEmailSubjectEs = DEFAULT_EMAIL_SUBJECT_ES;
  }
  if (!result.formsEmailTemplateEn) {
    result.formsEmailTemplateEn = DEFAULT_EMAIL_TEMPLATE_EN;
  }
  if (!result.formsEmailTemplateEs) {
    result.formsEmailTemplateEs = DEFAULT_EMAIL_TEMPLATE_ES;
  }
  
  return result;
}

// Update clinic settings
export async function updateClinicSettings(params: {
  clinicName: string;
  clinicPhoneNumber: string;
  clinicEmail?: string;
  // Branding fields
  clinicLogoUrl?: string;
  clinicPrimaryColor?: string;
  clinicAddress?: string;
  clinicWebsite?: string;
  // SMS templates
  formsMessageTemplateEn?: string;
  formsMessageTemplateEs?: string;
  // Email templates
  formsEmailSubjectEn?: string;
  formsEmailSubjectEs?: string;
  formsEmailTemplateEn?: string;
  formsEmailTemplateEs?: string;
  // Rich HTML email templates
  emailHeaderHtml?: string;
  emailFooterHtml?: string;
  emailStylesCss?: string;
}): Promise<ClinicSettings> {
  const db = await getDb();
  if (!db) throw new Error("Database not initialized");
  
  const settings = await getClinicSettings();
  
  const updateData: Record<string, unknown> = {
    clinicName: params.clinicName,
    clinicPhoneNumber: params.clinicPhoneNumber,
    updatedAt: new Date(),
  };
  
  // Only update optional fields if provided
  if (params.clinicEmail !== undefined) {
    updateData.clinicEmail = params.clinicEmail;
  }
  // Branding fields
  if (params.clinicLogoUrl !== undefined) {
    updateData.clinicLogoUrl = params.clinicLogoUrl;
  }
  if (params.clinicPrimaryColor !== undefined) {
    updateData.clinicPrimaryColor = params.clinicPrimaryColor;
  }
  if (params.clinicAddress !== undefined) {
    updateData.clinicAddress = params.clinicAddress;
  }
  if (params.clinicWebsite !== undefined) {
    updateData.clinicWebsite = params.clinicWebsite;
  }
  // SMS templates
  if (params.formsMessageTemplateEn !== undefined) {
    updateData.formsMessageTemplateEn = params.formsMessageTemplateEn;
  }
  if (params.formsMessageTemplateEs !== undefined) {
    updateData.formsMessageTemplateEs = params.formsMessageTemplateEs;
  }
  // Email templates
  if (params.formsEmailSubjectEn !== undefined) {
    updateData.formsEmailSubjectEn = params.formsEmailSubjectEn;
  }
  if (params.formsEmailSubjectEs !== undefined) {
    updateData.formsEmailSubjectEs = params.formsEmailSubjectEs;
  }
  if (params.formsEmailTemplateEn !== undefined) {
    updateData.formsEmailTemplateEn = params.formsEmailTemplateEn;
  }
  if (params.formsEmailTemplateEs !== undefined) {
    updateData.formsEmailTemplateEs = params.formsEmailTemplateEs;
  }
  // Rich HTML email templates
  if (params.emailHeaderHtml !== undefined) {
    updateData.emailHeaderHtml = params.emailHeaderHtml;
  }
  if (params.emailFooterHtml !== undefined) {
    updateData.emailFooterHtml = params.emailFooterHtml;
  }
  if (params.emailStylesCss !== undefined) {
    updateData.emailStylesCss = params.emailStylesCss;
  }
  
  await db.update(clinicSettings)
    .set(updateData)
    .where(eq(clinicSettings.id, settings.id));
  
  return getClinicSettings();
}


// ============ APPOINTMENT CONFLICT DETECTION ============

/**
 * Check for conflicting appointments at the same location and time
 * Returns any appointments that overlap with the proposed time slot
 * Default appointment duration is 15 minutes if not specified
 */
export async function checkAppointmentConflicts(params: {
  locationId: number;
  appointmentDate: Date;
  appointmentTime: string; // HH:MM format (24h)
  durationMinutes?: number; // Default 15 minutes
  excludeAppointmentId?: number; // Exclude this appointment (for edits)
}): Promise<Array<{
  appointment: Appointment;
  patient: Patient;
  conflictType: 'exact' | 'overlap';
}>> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const { locationId, appointmentDate, appointmentTime, durationMinutes = 15, excludeAppointmentId } = params;
  
  // Parse the appointment time
  const [hours, minutes] = appointmentTime.split(':').map(Number);
  
  // Create the start and end time for the proposed appointment
  const proposedStart = new Date(appointmentDate);
  proposedStart.setHours(hours, minutes, 0, 0);
  
  const proposedEnd = new Date(proposedStart.getTime() + durationMinutes * 60 * 1000);
  
  // Get the date range for the same day
  const startOfDay = new Date(appointmentDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(appointmentDate);
  endOfDay.setHours(23, 59, 59, 999);
  
  // Build conditions
  let conditions = [
    eq(appointments.locationId, locationId),
    gte(appointments.appointmentDate, startOfDay),
    lte(appointments.appointmentDate, endOfDay),
    eq(appointments.status, 'scheduled'),
  ];
  
  // Exclude the current appointment if editing
  if (excludeAppointmentId) {
    conditions.push(sql`${appointments.id} != ${excludeAppointmentId}`);
  }
  
  // Get all appointments at this location on this day
  const dayAppointments = await db.select({
    appointment: appointments,
    patient: patients,
  })
  .from(appointments)
  .innerJoin(patients, eq(appointments.patientId, patients.id))
  .where(and(...conditions))
  .orderBy(appointments.appointmentTime);
  
  const conflicts: Array<{
    appointment: Appointment;
    patient: Patient;
    conflictType: 'exact' | 'overlap';
  }> = [];
  
  for (const row of dayAppointments) {
    const existingAppt = row.appointment;
    
    // Skip if no time set on existing appointment
    if (!existingAppt.appointmentTime) continue;
    
    // Parse existing appointment time
    const [existingHours, existingMinutes] = existingAppt.appointmentTime.split(':').map(Number);
    
    const existingStart = new Date(appointmentDate);
    existingStart.setHours(existingHours, existingMinutes, 0, 0);
    
    // Assume same duration for existing appointment
    const existingEnd = new Date(existingStart.getTime() + durationMinutes * 60 * 1000);
    
    // Check for exact match
    if (existingAppt.appointmentTime === appointmentTime) {
      conflicts.push({
        appointment: existingAppt,
        patient: row.patient,
        conflictType: 'exact',
      });
    }
    // Check for overlap (proposed starts before existing ends AND proposed ends after existing starts)
    else if (proposedStart < existingEnd && proposedEnd > existingStart) {
      conflicts.push({
        appointment: existingAppt,
        patient: row.patient,
        conflictType: 'overlap',
      });
    }
  }
  
  return conflicts;
}


// ============ RECALL CAMPAIGN PATIENT FILTERING ============

/**
 * Get eligible patients for a recall campaign based on campaign criteria
 * Filters by: last visit type, months since visit, age range, location, and scheduled appointments
 */
export async function getEligiblePatientsForRecallCampaign(campaignId: number): Promise<Array<{
  patient: Patient;
  contact: ContactInformation | null;
  lastAppointmentDate: Date | null;
  hasScheduledAppointment: boolean;
}>> {
  const db = await getDb();
  if (!db) return [];
  
  // Get the campaign settings
  const campaign = await getRecallCampaignById(campaignId);
  if (!campaign) return [];
  
  // Get all active patients with their primary contact
  const allPatients = await db.select({
    patient: patients,
    contact: contactInformation,
  })
  .from(patients)
  .leftJoin(contactInformation, and(
    eq(contactInformation.patientId, patients.id),
    eq(contactInformation.isPrimary, true)
  ))
  .where(eq(patients.isActive, true));
  
  const now = new Date();
  const results: Array<{
    patient: Patient;
    contact: ContactInformation | null;
    lastAppointmentDate: Date | null;
    hasScheduledAppointment: boolean;
  }> = [];
  
  for (const row of allPatients) {
    const patient = row.patient;
    
    // Age filter
    if (campaign.minAgeMonths !== null || campaign.maxAgeMonths !== null) {
      const dob = new Date(patient.dateOfBirth);
      const ageInMonths = Math.floor((now.getTime() - dob.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
      
      if (campaign.minAgeMonths !== null && ageInMonths < campaign.minAgeMonths) continue;
      if (campaign.maxAgeMonths !== null && ageInMonths > campaign.maxAgeMonths) continue;
    }
    
    // Location filter
    if (campaign.locationIds) {
      try {
        const locationIdArray = JSON.parse(campaign.locationIds) as number[];
        if (locationIdArray.length > 0 && patient.defaultLocationId) {
          if (!locationIdArray.includes(patient.defaultLocationId)) continue;
        }
      } catch (e) {
        // Invalid JSON, skip filter
      }
    }
    
    // Get last appointment of target visit type (or any appointment if no target type)
    let lastAppointmentDate: Date | null = null;
    
    if (campaign.targetVisitTypeId) {
      // Get last appointment of specific visit type
      const lastAppts = await db.select()
        .from(appointments)
        .where(and(
          eq(appointments.patientId, patient.id),
          eq(appointments.visitTypeId, campaign.targetVisitTypeId),
          eq(appointments.status, 'completed')
        ))
        .orderBy(desc(appointments.appointmentDate))
        .limit(1);
      
      if (lastAppts.length > 0) {
        lastAppointmentDate = new Date(lastAppts[0].appointmentDate);
      }
    } else {
      // Get last completed appointment of any type
      const lastAppts = await db.select()
        .from(appointments)
        .where(and(
          eq(appointments.patientId, patient.id),
          eq(appointments.status, 'completed')
        ))
        .orderBy(desc(appointments.appointmentDate))
        .limit(1);
      
      if (lastAppts.length > 0) {
        lastAppointmentDate = new Date(lastAppts[0].appointmentDate);
      }
    }
    
    // Months since last visit filter
    if (campaign.monthsSinceLastVisit !== null) {
      if (!lastAppointmentDate) continue; // No appointment history, skip
      
      const monthsSince = Math.floor((now.getTime() - lastAppointmentDate.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
      if (monthsSince < campaign.monthsSinceLastVisit) continue;
    }
    
    // Check for scheduled appointments
    let hasScheduledAppointment = false;
    
    if (campaign.checkScheduledAppointment) {
      let scheduledApptQuery = db.select()
        .from(appointments)
        .where(and(
          eq(appointments.patientId, patient.id),
          eq(appointments.status, 'scheduled'),
          gte(appointments.appointmentDate, now)
        ));
      
      // If specific visit type to check
      if (campaign.scheduledVisitTypeId) {
        scheduledApptQuery = db.select()
          .from(appointments)
          .where(and(
            eq(appointments.patientId, patient.id),
            eq(appointments.visitTypeId, campaign.scheduledVisitTypeId),
            eq(appointments.status, 'scheduled'),
            gte(appointments.appointmentDate, now)
          ));
      }
      
      const scheduledAppts = await scheduledApptQuery.limit(1);
      hasScheduledAppointment = scheduledAppts.length > 0;
      
      // If excludeIfScheduled is true and patient has scheduled appointment, skip
      if (campaign.excludeIfScheduled && hasScheduledAppointment) continue;
    }
    
    // Patient passed all filters
    results.push({
      patient,
      contact: row.contact,
      lastAppointmentDate,
      hasScheduledAppointment,
    });
  }
  
  return results;
}

/**
 * Get patient count for a recall campaign (preview without full data)
 */
export async function getEligiblePatientCountForRecallCampaign(campaignId: number): Promise<number> {
  const eligible = await getEligiblePatientsForRecallCampaign(campaignId);
  return eligible.length;
}

/**
 * Add multiple patients to a recall campaign at once
 */
export async function addPatientsToRecallCampaignBulk(campaignId: number, patientIds: number[]): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  let addedCount = 0;
  
  for (const patientId of patientIds) {
    // Check if already in campaign
    const existing = await db.select().from(recallCampaignPatients)
      .where(and(
        eq(recallCampaignPatients.campaignId, campaignId),
        eq(recallCampaignPatients.patientId, patientId)
      ));
    
    if (existing.length === 0) {
      await db.insert(recallCampaignPatients).values({
        campaignId,
        patientId,
        status: 'pending',
        attemptsCount: 0,
      });
      addedCount++;
    }
  }
  
  return addedCount;
}

/**
 * Get all visit types for campaign configuration
 */
export async function getAllVisitTypesForCampaign(): Promise<Array<{
  id: number;
  code: string;
  name: string;
  category: string;
}>> {
  const db = await getDb();
  if (!db) return [];
  
  const result = await db.select({
    id: visitTypes.id,
    code: visitTypes.code,
    name: visitTypes.name,
    category: visitTypes.category,
  })
  .from(visitTypes)
  .where(eq(visitTypes.isActive, true))
  .orderBy(visitTypes.name);
  
  return result;
}


// ==========================================
// User-Patient Interactions (Recent Communications)
// ==========================================

/**
 * Record a user-patient interaction
 */
export async function recordUserPatientInteraction(
  userId: number,
  patientId: number,
  interactionType: 'message_sent' | 'form_sent' | 'patient_viewed' | 'chat_opened' | 'call_made' | 'note_added',
  notes?: string
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Validate that patient exists - if not, silently skip recording
  const patient = await db.select({ id: patients.id }).from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);

  if (!patient[0]) {
    // Patient doesn't exist (possibly orphaned data), skip recording
    return { skipped: true, reason: 'patient_not_found' };
  }

  // Check if there's a recent interaction of the same type (within last 5 minutes)
  // to avoid duplicate entries from rapid actions
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
  
  const recentInteraction = await db.select()
    .from(userPatientInteractions)
    .where(and(
      eq(userPatientInteractions.userId, userId),
      eq(userPatientInteractions.patientId, patientId),
      eq(userPatientInteractions.interactionType, interactionType),
      gte(userPatientInteractions.createdAt, fiveMinutesAgo)
    ))
    .limit(1);
  
  if (recentInteraction.length > 0) {
    // Update the existing interaction's timestamp
    await db.update(userPatientInteractions)
      .set({ updatedAt: new Date() })
      .where(eq(userPatientInteractions.id, recentInteraction[0].id));

    // Also update patient's updatedAt
    await db.update(patients).set({ updatedAt: new Date() }).where(eq(patients.id, patientId));

    return recentInteraction[0];
  }

  // Create new interaction
  const [result] = await db.insert(userPatientInteractions).values({
    userId,
    patientId,
    interactionType,
    notes,
  }).returning();

  // Update patient's updatedAt when interaction is recorded
  await db.update(patients).set({ updatedAt: new Date() }).where(eq(patients.id, patientId));

  return { id: result.id };
}

/**
 * Get recent communications for a user with patient details
 */
export async function getRecentCommunicationsForUser(
  userId: number,
  options: {
    limit?: number;
    offset?: number;
    search?: string;
    language?: string;
    locationId?: number;
    sortBy?: 'dateOfBirth' | 'age' | 'language';
    sortOrder?: 'asc' | 'desc';
  } = {}
) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  
  const {
    limit = 10,
    offset = 0,
    search,
    language,
    locationId,
    sortBy,
    sortOrder = 'desc',
  } = options;
  
  // First, get the most recent interaction per patient for this user
  // We'll use a subquery to get the max updatedAt per patient
  const recentInteractionsSubquery = db
    .select({
      patientId: userPatientInteractions.patientId,
      lastInteractionAt: sql<Date>`MAX(${userPatientInteractions.updatedAt})`.as('lastInteractionAt'),
    })
    .from(userPatientInteractions)
    .where(eq(userPatientInteractions.userId, userId))
    .groupBy(userPatientInteractions.patientId)
    .as('recent');
  
  // Build the main query
  let conditions: any[] = [];
  
  // Search filter
  if (search) {
    const searchLower = `%${search.toLowerCase()}%`;
    conditions.push(
      or(
        sql`LOWER(${patients.firstName}) LIKE ${searchLower}`,
        sql`LOWER(${patients.lastName}) LIKE ${searchLower}`,
        sql`LOWER(${patients.firstName} || ' ' || ${patients.lastName}) LIKE ${searchLower}`
      )!
    );
  }
  
  // Language filter
  if (language) {
    conditions.push(eq(patients.preferredLanguage, language as 'en' | 'es'));
  }
  
  // Location filter
  if (locationId) {
    conditions.push(eq(patients.defaultLocationId, locationId));
  }
  
  // Only active patients
  conditions.push(eq(patients.isActive, true));
  
  // Get total count
  const countResult = await db
    .select({ count: sql<number>`COUNT(DISTINCT ${patients.id})` })
    .from(patients)
    .innerJoin(recentInteractionsSubquery, eq(patients.id, recentInteractionsSubquery.patientId))
    .where(conditions.length > 0 ? and(...conditions) : undefined);
  
  const total = countResult[0]?.count || 0;
  
  // Build order by clause
  let orderByClause: any;
  if (sortBy === 'dateOfBirth') {
    orderByClause = sortOrder === 'asc' ? asc(patients.dateOfBirth) : desc(patients.dateOfBirth);
  } else if (sortBy === 'language') {
    orderByClause = sortOrder === 'asc' 
      ? sql`${patients.preferredLanguage} ASC` 
      : sql`${patients.preferredLanguage} DESC`;
  } else {
    // Default: sort by last interaction time (most recent first)
    orderByClause = desc(recentInteractionsSubquery.lastInteractionAt);
  }
  
  // Get the data with patient details
  const data = await db
    .select({
      patient: patients,
      lastInteractionAt: recentInteractionsSubquery.lastInteractionAt,
      location: locations,
    })
    .from(patients)
    .innerJoin(recentInteractionsSubquery, eq(patients.id, recentInteractionsSubquery.patientId))
    .leftJoin(locations, eq(patients.defaultLocationId, locations.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(orderByClause)
    .limit(limit)
    .offset(offset);
  
  return {
    data: data.map(row => ({
      ...row.patient,
      lastInteractionAt: row.lastInteractionAt,
      location: row.location,
    })),
    total,
  };
}

/**
 * Search all patients with filters (for the search feature in recent communications)
 */
export async function searchPatientsForRecentComm(
  options: {
    search?: string;
    language?: string;
    locationId?: number;
    limit?: number;
  } = {}
) {
  const db = await getDb();
  if (!db) return [];
  
  const { search, language, locationId, limit = 20 } = options;

  let conditions: any[] = [eq(patients.isActive, true)];

  if (search) {
    const searchLower = `%${search.toLowerCase()}%`;
    conditions.push(
      or(
        sql`LOWER(${patients.firstName}) LIKE ${searchLower}`,
        sql`LOWER(${patients.lastName}) LIKE ${searchLower}`,
        sql`LOWER(${patients.firstName} || ' ' || ${patients.lastName}) LIKE ${searchLower}`,
        sql`LOWER(COALESCE(${patients.patientId}, '')) LIKE ${searchLower}`
      )!
    );
  }

  if (language) {
    conditions.push(eq(patients.preferredLanguage, language as 'en' | 'es'));
  }
  
  if (locationId) {
    conditions.push(eq(patients.defaultLocationId, locationId));
  }
  
  const result = await db
    .select({
      patient: patients,
      location: locations,
    })
    .from(patients)
    .leftJoin(locations, eq(patients.defaultLocationId, locations.id))
    .where(and(...conditions))
    .orderBy(desc(patients.updatedAt))
    .limit(limit);
  
  return result.map(row => ({
    ...row.patient,
    location: row.location,
  }));
}


/**
 * Delete an appointment and all related records (form sessions, form link sends, etc.)
 */
export async function deleteAppointment(appointmentId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  
  // First, get any form sessions associated with this appointment
  const sessions = await db
    .select()
    .from(patientFormSessions)
    .where(eq(patientFormSessions.appointmentId, appointmentId));
  
  // Delete form link sends for each session
  for (const session of sessions) {
    await db.delete(formLinkSends).where(eq(formLinkSends.sessionId, session.id));
    
    // Delete session document groups
    await db.delete(sessionDocumentGroups).where(eq(sessionDocumentGroups.sessionId, session.id));
    
    // Delete patient form responses
    await db.delete(patientFormResponses).where(eq(patientFormResponses.sessionId, session.id));
    
    // Delete document completion status
    await db.delete(documentCompletionStatus).where(eq(documentCompletionStatus.sessionId, session.id));
    
    // Delete completed form PDFs
    await db.delete(completedFormPdfs).where(eq(completedFormPdfs.sessionId, session.id));
  }
  
  // Delete the form sessions
  await db.delete(patientFormSessions).where(eq(patientFormSessions.appointmentId, appointmentId));
  
  // Delete the appointment
  await db.delete(appointments).where(eq(appointments.id, appointmentId));
}

/**
 * Delete a single form session and all related records
 * Used for cleaning up stuck/orphaned sessions
 */
export async function deletePatientFormSession(sessionId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');

  // Delete all related records first (foreign key constraints)
  await db.delete(formLinkSends).where(eq(formLinkSends.sessionId, sessionId));
  await db.delete(sessionDocumentGroups).where(eq(sessionDocumentGroups.sessionId, sessionId));
  await db.delete(patientFormResponses).where(eq(patientFormResponses.sessionId, sessionId));
  await db.delete(documentCompletionStatus).where(eq(documentCompletionStatus.sessionId, sessionId));
  await db.delete(completedFormPdfs).where(eq(completedFormPdfs.sessionId, sessionId));

  // Delete the session itself
  await db.delete(patientFormSessions).where(eq(patientFormSessions.id, sessionId));
}


// ============ SMS OPT-OUT QUERIES ============

/**
 * Set SMS opt-out status for a patient
 */
export async function setPatientSmsOptOut(
  patientId: number, 
  optOut: boolean, 
  method: 'patient_request' | 'admin_action'
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(patients)
    .set({ 
      smsOptOut: optOut, 
      smsOptOutAt: optOut ? new Date() : null,
      smsOptOutMethod: optOut ? method : null,
      updatedAt: new Date()
    })
    .where(eq(patients.id, patientId));
}

/**
 * Get patient SMS opt-out status
 */
export async function getPatientSmsOptOutStatus(patientId: number): Promise<{
  optedOut: boolean;
  optOutAt: Date | null;
  optOutMethod: 'patient_request' | 'admin_action' | null;
} | null> {
  const db = await getDb();
  if (!db) return null;
  
  const result = await db.select({
    smsOptOut: patients.smsOptOut,
    smsOptOutAt: patients.smsOptOutAt,
    smsOptOutMethod: patients.smsOptOutMethod,
  })
  .from(patients)
  .where(eq(patients.id, patientId))
  .limit(1);
  
  if (!result[0]) return null;
  
  return {
    optedOut: result[0].smsOptOut,
    optOutAt: result[0].smsOptOutAt,
    optOutMethod: result[0].smsOptOutMethod,
  };
}

/**
 * Find patient by phone number (for opt-out processing from incoming messages)
 */
export async function findPatientByPhone(phoneNumber: string): Promise<Patient | null> {
  const db = await getDb();
  if (!db) return null;
  
  // Normalize phone number (remove +1 prefix if present)
  const normalizedPhone = phoneNumber.replace(/^\+1/, '').replace(/\D/g, '');
  const phoneWithCountry = `+1${normalizedPhone}`;
  
  // Find contact with this phone number
  const contact = await db.select()
    .from(contactInformation)
    .where(
      or(
        eq(contactInformation.phone, phoneNumber),
        eq(contactInformation.phone, phoneWithCountry),
        eq(contactInformation.phone, normalizedPhone)
      )
    )
    .limit(1);
  
  if (!contact[0]) return null;
  
  // Get the patient
  const patient = await db.select()
    .from(patients)
    .where(eq(patients.id, contact[0].patientId))
    .limit(1);
  
  return patient[0] || null;
}

/**
 * Check if a patient is opted out of SMS
 */
export async function isPatientOptedOut(patientId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  
  const result = await db.select({ smsOptOut: patients.smsOptOut })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  
  return result[0]?.smsOptOut ?? false;
}


// ============ AUDIT LOGGING FUNCTIONS ============
// HIPAA Compliance: Extended to track PHI access (views), login/logout events, and failed logins

export type AuditEntityType = 'patient' | 'appointment' | 'form' | 'form_session' | 'auth' | 'system';
export type AuditAction = 'create' | 'update' | 'delete' | 'send' | 'complete' | 'status_change' | 'view' | 'login' | 'logout' | 'login_failed';

interface AuditLogEntry {
  entityType: AuditEntityType;
  entityId?: number | null; // Optional for auth events
  action: AuditAction;
  changes?: string; // JSON string of changes
  userId?: number | null;
  userName?: string | null;
  metadata?: string; // JSON string of additional context
  ipAddress?: string | null; // For auth events
  userAgent?: string | null; // For auth events
}

/**
 * Create an audit log entry
 * HIPAA Compliance: Now supports auth events with IP address and user agent tracking
 */
export async function createAuditLog(entry: AuditLogEntry): Promise<number | null> {
  const db = await getDb();
  if (!db) return null;
  
  try {
    const [result] = await db.insert(auditLogs).values({
      entityType: entry.entityType,
      entityId: entry.entityId || null,
      action: entry.action,
      changes: entry.changes || null,
      userId: entry.userId || null,
      userName: entry.userName || null,
      metadata: entry.metadata || null,
      ipAddress: entry.ipAddress || null,
      userAgent: entry.userAgent || null,
    }).returning();
    
    return result?.id || null;
  } catch (error) {
    console.error('[AuditLog] Failed to create audit log:', error);
    return null;
  }
}

/**
 * Log a patient action (create, update, delete)
 */
export async function logPatientAction(
  patientId: number,
  action: AuditAction,
  changes: Record<string, { old?: any; new?: any }> | null,
  userId: number | null,
  userName: string | null,
  patientName?: string
): Promise<void> {
  await createAuditLog({
    entityType: 'patient',
    entityId: patientId,
    action,
    changes: changes ? JSON.stringify(changes) : undefined,
    userId,
    userName,
    metadata: patientName ? JSON.stringify({ patientName }) : undefined,
  });
}

/**
 * Log an appointment action (create, update, delete)
 */
export async function logAppointmentAction(
  appointmentId: number,
  action: AuditAction,
  changes: Record<string, { old?: any; new?: any }> | null,
  userId: number | null,
  userName: string | null,
  metadata?: { patientId?: number; patientName?: string; appointmentDate?: string; appointmentId?: number }
): Promise<void> {
  await createAuditLog({
    entityType: 'appointment',
    entityId: appointmentId,
    action,
    changes: changes ? JSON.stringify(changes) : undefined,
    userId,
    userName,
    metadata: metadata ? JSON.stringify(metadata) : undefined,
  });
}

/**
 * Log a form action (send, complete, status_change)
 */
export async function logFormAction(
  formSessionId: number,
  action: AuditAction,
  changes: Record<string, { old?: any; new?: any }> | null,
  userId: number | null,
  userName: string | null,
  metadata?: { patientId?: number; patientName?: string; appointmentId?: number; formType?: string }
): Promise<void> {
  await createAuditLog({
    entityType: 'form_session',
    entityId: formSessionId,
    action,
    changes: changes ? JSON.stringify(changes) : undefined,
    userId,
    userName,
    metadata: metadata ? JSON.stringify(metadata) : undefined,
  });
}

// ============ HIPAA COMPLIANCE: AUTH EVENT LOGGING ============

/**
 * Log a successful login event
 * HIPAA Compliance: Track all authentication events
 */
export async function logLoginEvent(
  userId: number,
  userName: string,
  ipAddress?: string,
  userAgent?: string
): Promise<void> {
  await createAuditLog({
    entityType: 'auth',
    entityId: userId,
    action: 'login',
    userId,
    userName,
    metadata: JSON.stringify({ event: 'login_success' }),
    ipAddress,
    userAgent,
  });
}

/**
 * Log a logout event
 * HIPAA Compliance: Track all authentication events
 */
export async function logLogoutEvent(
  userId: number,
  userName: string,
  ipAddress?: string,
  userAgent?: string
): Promise<void> {
  await createAuditLog({
    entityType: 'auth',
    entityId: userId,
    action: 'logout',
    userId,
    userName,
    metadata: JSON.stringify({ event: 'logout' }),
    ipAddress,
    userAgent,
  });
}

/**
 * Log a failed login attempt
 * HIPAA Compliance: Track failed authentication attempts for security monitoring
 */
export async function logFailedLoginEvent(
  attemptedEmail: string,
  reason: string,
  ipAddress?: string,
  userAgent?: string
): Promise<void> {
  await createAuditLog({
    entityType: 'auth',
    entityId: null,
    action: 'login_failed',
    userId: null,
    userName: null,
    metadata: JSON.stringify({ attemptedEmail, reason, event: 'login_failed' }),
    ipAddress,
    userAgent,
  });
}

// ============ HIPAA COMPLIANCE: PHI ACCESS LOGGING ============

/**
 * Log when a patient record is viewed
 * HIPAA Compliance: Track all PHI access, not just modifications
 */
export async function logPatientView(
  patientId: number,
  userId: number,
  userName: string,
  patientName?: string
): Promise<void> {
  await createAuditLog({
    entityType: 'patient',
    entityId: patientId,
    action: 'view',
    userId,
    userName,
    metadata: patientName ? JSON.stringify({ patientName, event: 'patient_viewed' }) : JSON.stringify({ event: 'patient_viewed' }),
  });
}

/**
 * Log when a form session is viewed
 * HIPAA Compliance: Track all PHI access, not just modifications
 */
export async function logFormSessionView(
  formSessionId: number,
  userId: number,
  userName: string,
  metadata?: { patientId?: number; patientName?: string; appointmentId?: number }
): Promise<void> {
  await createAuditLog({
    entityType: 'form_session',
    entityId: formSessionId,
    action: 'view',
    userId,
    userName,
    metadata: metadata ? JSON.stringify({ ...metadata, event: 'form_viewed' }) : JSON.stringify({ event: 'form_viewed' }),
  });
}

/**
 * Log when an appointment is viewed
 * HIPAA Compliance: Track all PHI access, not just modifications
 */
export async function logAppointmentView(
  appointmentId: number,
  userId: number,
  userName: string,
  metadata?: { patientId?: number; patientName?: string; appointmentDate?: string }
): Promise<void> {
  await createAuditLog({
    entityType: 'appointment',
    entityId: appointmentId,
    action: 'view',
    userId,
    userName,
    metadata: metadata ? JSON.stringify({ ...metadata, event: 'appointment_viewed' }) : JSON.stringify({ event: 'appointment_viewed' }),
  });
}

/**
 * Get audit log statistics for security dashboard
 * HIPAA Compliance: Provide visibility into system access patterns
 */
export async function getAuditLogStats(): Promise<{
  totalLogs: number;
  loginCount: number;
  logoutCount: number;
  failedLoginCount: number;
  phiViewCount: number;
  lastLoginTime: Date | null;
  lastFailedLoginTime: Date | null;
}> {
  const db = await getDb();
  if (!db) return {
    totalLogs: 0,
    loginCount: 0,
    logoutCount: 0,
    failedLoginCount: 0,
    phiViewCount: 0,
    lastLoginTime: null,
    lastFailedLoginTime: null,
  };
  
  try {
    // Get total count
    const totalResult = await db.select({ count: sql<number>`count(*)` }).from(auditLogs);
    const totalLogs = Number(totalResult[0]?.count || 0);
    
    // Get login count
    const loginResult = await db.select({ count: sql<number>`count(*)` })
      .from(auditLogs)
      .where(eq(auditLogs.action, 'login'));
    const loginCount = Number(loginResult[0]?.count || 0);
    
    // Get logout count
    const logoutResult = await db.select({ count: sql<number>`count(*)` })
      .from(auditLogs)
      .where(eq(auditLogs.action, 'logout'));
    const logoutCount = Number(logoutResult[0]?.count || 0);
    
    // Get failed login count
    const failedLoginResult = await db.select({ count: sql<number>`count(*)` })
      .from(auditLogs)
      .where(eq(auditLogs.action, 'login_failed'));
    const failedLoginCount = Number(failedLoginResult[0]?.count || 0);
    
    // Get PHI view count
    const phiViewResult = await db.select({ count: sql<number>`count(*)` })
      .from(auditLogs)
      .where(eq(auditLogs.action, 'view'));
    const phiViewCount = Number(phiViewResult[0]?.count || 0);
    
    // Get last login time
    const lastLoginResult = await db.select({ createdAt: auditLogs.createdAt })
      .from(auditLogs)
      .where(eq(auditLogs.action, 'login'))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    const lastLoginTime = lastLoginResult[0]?.createdAt || null;
    
    // Get last failed login time
    const lastFailedLoginResult = await db.select({ createdAt: auditLogs.createdAt })
      .from(auditLogs)
      .where(eq(auditLogs.action, 'login_failed'))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    const lastFailedLoginTime = lastFailedLoginResult[0]?.createdAt || null;
    
    return {
      totalLogs,
      loginCount,
      logoutCount,
      failedLoginCount,
      phiViewCount,
      lastLoginTime,
      lastFailedLoginTime,
    };
  } catch (error) {
    console.error('[AuditLog] Failed to get audit log stats:', error);
    return {
      totalLogs: 0,
      loginCount: 0,
      logoutCount: 0,
      failedLoginCount: 0,
      phiViewCount: 0,
      lastLoginTime: null,
      lastFailedLoginTime: null,
    };
  }
}

/**
 * Get audit logs with filtering and pagination
 */
export async function getAuditLogs(options: {
  entityType?: AuditEntityType;
  entityId?: number;
  action?: AuditAction;
  actions?: AuditAction[];
  userId?: number;
  limit?: number;
  offset?: number;
  startDate?: Date;
  endDate?: Date;
  search?: string;
}): Promise<{ logs: AuditLog[]; total: number }> {
  const db = await getDb();
  if (!db) return { logs: [], total: 0 };
  
  const conditions: any[] = [];
  
  if (options.entityType) {
    conditions.push(eq(auditLogs.entityType, options.entityType));
  }
  if (options.entityId) {
    conditions.push(eq(auditLogs.entityId, options.entityId));
  }
  if (options.action) {
    conditions.push(eq(auditLogs.action, options.action));
  }
  // Support filtering by multiple actions
  if (options.actions && options.actions.length > 0) {
    conditions.push(inArray(auditLogs.action, options.actions));
  }
  if (options.userId) {
    conditions.push(eq(auditLogs.userId, options.userId));
  }
  if (options.startDate) {
    conditions.push(gte(auditLogs.createdAt, options.startDate));
  }
  if (options.endDate) {
    conditions.push(lte(auditLogs.createdAt, options.endDate));
  }
  // Search in userName, metadata (patient name), and changes
  if (options.search) {
    const searchTerm = `%${options.search}%`;
    conditions.push(
      or(
        like(auditLogs.userName, searchTerm),
        like(auditLogs.metadata, searchTerm),
        like(auditLogs.changes, searchTerm)
      )
    );
  }
  
  // Get total count for pagination
  let countQuery = db.select({ count: sql<number>`count(*)` }).from(auditLogs);
  if (conditions.length > 0) {
    countQuery = countQuery.where(and(...conditions)) as any;
  }
  const countResult = await countQuery;
  const total = Number(countResult[0]?.count || 0);
  
  // Get paginated logs
  let query = db.select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(options.limit || 100)
    .offset(options.offset || 0);
  
  if (conditions.length > 0) {
    query = query.where(and(...conditions)) as any;
  }
  
  const logs = await query;
  return { logs, total };
}

/**
 * Get audit logs for a specific patient (including their appointments and forms)
 */
export async function getPatientAuditLogs(patientId: number, limit: number = 50): Promise<AuditLog[]> {
  const db = await getDb();
  if (!db) return [];
  
  // Get patient's appointments
  const patientAppointments = await db.select({ id: appointments.id })
    .from(appointments)
    .where(eq(appointments.patientId, patientId));
  
  const appointmentIds = patientAppointments.map(a => a.id);
  
  // Get patient's form sessions
  const patientSessions = await db.select({ id: patientFormSessions.id })
    .from(patientFormSessions)
    .where(eq(patientFormSessions.patientId, patientId));
  
  const formSessionIds = patientSessions.map((f: { id: number }) => f.id);
  
  // Build conditions for all related entities
  const conditions: any[] = [
    and(
      eq(auditLogs.entityType, 'patient'),
      eq(auditLogs.entityId, patientId)
    )
  ];
  
  if (appointmentIds.length > 0) {
    conditions.push(
      and(
        eq(auditLogs.entityType, 'appointment'),
        inArray(auditLogs.entityId, appointmentIds)
      )
    );
  }
  
  if (formSessionIds.length > 0) {
    conditions.push(
      and(
        eq(auditLogs.entityType, 'form_session'),
        inArray(auditLogs.entityId, formSessionIds)
      )
    );
  }
  
  return db.select()
    .from(auditLogs)
    .where(or(...conditions))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
}

/**
 * Get audit logs for a specific appointment
 */
export async function getAppointmentAuditLogs(appointmentId: number, limit: number = 50): Promise<AuditLog[]> {
  const db = await getDb();
  if (!db) return [];
  
  // Get form sessions for this appointment
  const appointmentFormSessions = await db.select({ id: patientFormSessions.id })
    .from(patientFormSessions)
    .where(eq(patientFormSessions.appointmentId, appointmentId));
  
  const formSessionIds = appointmentFormSessions.map(f => f.id);
  
  // Build conditions
  const conditions: any[] = [
    and(
      eq(auditLogs.entityType, 'appointment'),
      eq(auditLogs.entityId, appointmentId)
    )
  ];
  
  if (formSessionIds.length > 0) {
    conditions.push(
      and(
        eq(auditLogs.entityType, 'form_session'),
        inArray(auditLogs.entityId, formSessionIds)
      )
    );
  }
  
  return db.select()
    .from(auditLogs)
    .where(or(...conditions))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
}


// ============ AUDIT LOG ARCHIVAL ============

/**
 * Get audit logs older than cutoff date for archival
 */
export async function getAuditLogsForArchival(cutoffDate: Date, limit: number = 50000): Promise<AuditLog[]> {
  const db = await getDb();
  if (!db) return [];

  return db.select()
    .from(auditLogs)
    .where(lt(auditLogs.createdAt, cutoffDate))
    .orderBy(asc(auditLogs.createdAt))
    .limit(limit);
}

/**
 * Delete archived audit logs by IDs
 */
export async function deleteArchivedAuditLogs(ids: number[]): Promise<number> {
  const db = await getDb();
  if (!db || ids.length === 0) return 0;

  // Delete in batches of 1000 to avoid query size limits
  const batchSize = 1000;
  let totalDeleted = 0;

  for (let i = 0; i < ids.length; i += batchSize) {
    const batch = ids.slice(i, i + batchSize);
    const result = await db.delete(auditLogs)
      .where(inArray(auditLogs.id, batch));
    totalDeleted += batch.length;
  }

  return totalDeleted;
}

/**
 * Create an audit log archive record
 */
export async function createAuditLogArchive(data: {
  s3Key: string;
  startDate: Date;
  endDate: Date;
  recordCount: number;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  archivedByUserId: number | null;
  retentionYears: number;
  deleteAfter: Date;
}): Promise<AuditLogArchive> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');

  const [archive] = await db.insert(auditLogArchives)
    .values({
      s3Key: data.s3Key,
      startDate: data.startDate,
      endDate: data.endDate,
      recordCount: data.recordCount,
      originalSizeBytes: data.originalSizeBytes,
      compressedSizeBytes: data.compressedSizeBytes,
      archivedByUserId: data.archivedByUserId,
      retentionYears: data.retentionYears,
      deleteAfter: data.deleteAfter,
    })
    .returning();

  return archive;
}

/**
 * Get audit log archive statistics
 */
export async function getAuditLogArchiveStats(): Promise<{
  totalArchives: number;
  totalRecordsArchived: number;
  totalOriginalSize: number;
  totalCompressedSize: number;
  oldestArchive: Date | null;
  newestArchive: Date | null;
  averageCompressionRatio: number;
}> {
  const db = await getDb();
  if (!db) {
    return {
      totalArchives: 0,
      totalRecordsArchived: 0,
      totalOriginalSize: 0,
      totalCompressedSize: 0,
      oldestArchive: null,
      newestArchive: null,
      averageCompressionRatio: 0,
    };
  }

  const [stats] = await db.select({
    totalArchives: sql<number>`count(*)::int`,
    totalRecordsArchived: sql<number>`coalesce(sum(${auditLogArchives.recordCount}), 0)::int`,
    totalOriginalSize: sql<number>`coalesce(sum(${auditLogArchives.originalSizeBytes}), 0)::bigint`,
    totalCompressedSize: sql<number>`coalesce(sum(${auditLogArchives.compressedSizeBytes}), 0)::bigint`,
    oldestArchive: sql<Date | null>`min(${auditLogArchives.startDate})`,
    newestArchive: sql<Date | null>`max(${auditLogArchives.endDate})`,
  }).from(auditLogArchives);

  const avgCompressionRatio = stats.totalOriginalSize > 0
    ? (1 - stats.totalCompressedSize / stats.totalOriginalSize) * 100
    : 0;

  return {
    totalArchives: stats.totalArchives,
    totalRecordsArchived: stats.totalRecordsArchived,
    totalOriginalSize: Number(stats.totalOriginalSize),
    totalCompressedSize: Number(stats.totalCompressedSize),
    oldestArchive: stats.oldestArchive,
    newestArchive: stats.newestArchive,
    averageCompressionRatio: avgCompressionRatio,
  };
}

/**
 * List audit log archives with pagination
 */
export async function listAuditLogArchives(limit: number = 20, offset: number = 0): Promise<AuditLogArchive[]> {
  const db = await getDb();
  if (!db) return [];

  return db.select()
    .from(auditLogArchives)
    .orderBy(desc(auditLogArchives.archivedAt))
    .limit(limit)
    .offset(offset);
}

/**
 * Count total audit log archives
 */
export async function countAuditLogArchives(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;

  const [result] = await db.select({
    count: sql<number>`count(*)::int`,
  }).from(auditLogArchives);

  return result.count;
}

/**
 * Get a specific audit log archive by ID
 */
export async function getAuditLogArchiveById(id: number): Promise<AuditLogArchive | null> {
  const db = await getDb();
  if (!db) return null;

  const [archive] = await db.select()
    .from(auditLogArchives)
    .where(eq(auditLogArchives.id, id));

  return archive || null;
}

/**
 * Get count of audit logs that would be archived
 * Useful for preview/estimation
 */
export async function getArchivableAuditLogCount(cutoffDate: Date): Promise<number> {
  const db = await getDb();
  if (!db) return 0;

  const [result] = await db.select({
    count: sql<number>`count(*)::int`,
  })
    .from(auditLogs)
    .where(lt(auditLogs.createdAt, cutoffDate));

  return result.count;
}


// ============ PATIENT DOCUMENT HISTORY ============

export interface PatientDocumentHistoryItem {
  id: number;
  documentName: string;
  documentGroupName: string;
  isConsent: boolean;
  status: 'pending' | 'in_progress' | 'completed' | 'expired';
  signedAt: Date | null;
  createdAt: Date;
  appointmentId: number | null;
  appointmentDate: Date | null;
  appointmentType: string | null;
  sessionId: number;
  pdfUrl: string | null;
  documentGroupId: number;
  formLink: string | null;
  accessToken: string | null;
}

/**
 * Get all documents for a patient with their status, signing date, and appointment info
 * Used for the Documents tab in patient charts
 */
export async function getPatientDocumentHistory(
  patientId: number,
  options?: {
    limit?: number;
    offset?: number;
    search?: string;
    filterConsentsOnly?: boolean;
    sortBy?: 'date' | 'name' | 'status';
    sortOrder?: 'asc' | 'desc';
    startDate?: Date;
    endDate?: Date;
  }
): Promise<{
  documents: PatientDocumentHistoryItem[];
  total: number;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const { 
    limit = 20, 
    offset = 0, 
    search = '', 
    filterConsentsOnly = false,
    sortBy = 'date',
    sortOrder = 'desc',
    startDate,
    endDate
  } = options || {};
  
  // Get all form sessions for this patient
  // Using LEFT JOIN instead of INNER JOIN to prevent query failures when document groups are missing
  const sessionsRaw = await db.select({
    session: patientFormSessions,
    documentGroup: documentGroups,
    appointment: appointments,
  })
  .from(patientFormSessions)
  .leftJoin(documentGroups, eq(patientFormSessions.documentGroupId, documentGroups.id))
  .leftJoin(appointments, eq(patientFormSessions.appointmentId, appointments.id))
  .where(eq(patientFormSessions.patientId, patientId));

  // Filter out sessions with missing document groups (orphaned data)
  const sessions = sessionsRaw.filter(s => s.documentGroup !== null);
  
  // Get all additional document groups for these sessions
  const sessionIds = sessions.map(s => s.session.id);
  let additionalGroups: Array<{
    sessionGroup: SessionDocumentGroup;
    documentGroup: DocumentGroup;
  }> = [];
  
  if (sessionIds.length > 0) {
    const additionalGroupsRaw = await db.select({
      sessionGroup: sessionDocumentGroups,
      documentGroup: documentGroups,
    })
    .from(sessionDocumentGroups)
    .leftJoin(documentGroups, eq(sessionDocumentGroups.documentGroupId, documentGroups.id))
    .where(inArray(sessionDocumentGroups.sessionId, sessionIds));

    // Filter out any with missing document groups
    additionalGroups = additionalGroupsRaw.filter(ag => ag.documentGroup !== null) as typeof additionalGroups;
  }
  
  // Get all completed PDFs for these sessions to include PDF URLs
  let completedPdfs: Array<{ sessionId: number; documentId: number; s3Url: string }> = [];
  if (sessionIds.length > 0) {
    completedPdfs = await db.select({
      sessionId: completedFormPdfs.sessionId,
      documentId: completedFormPdfs.documentId,
      s3Url: completedFormPdfs.s3Url,
    })
    .from(completedFormPdfs)
    .where(inArray(completedFormPdfs.sessionId, sessionIds));
  }
  
  // Build the document list
  const allDocuments: PatientDocumentHistoryItem[] = [];
  
  for (const s of sessions) {
    // Find PDF URL for this session's primary document group
    // Note: PDFs are stored per document, not per document group
    // For now, we'll check if any document in the group has a PDF
    const sessionPdfs = completedPdfs.filter(pdf => pdf.sessionId === s.session.id);
    const hasPdf = sessionPdfs.length > 0;
    const pdfUrl = hasPdf ? sessionPdfs[0].s3Url : null;
    
    // Add the primary document group
    allDocuments.push({
      id: s.session.id * 1000, // Unique ID for primary group
      documentName: s.documentGroup.name,
      documentGroupName: s.documentGroup.name,
      isConsent: s.documentGroup.isConsent,
      status: s.session.status as PatientDocumentHistoryItem['status'],
      signedAt: s.session.completedAt,
      createdAt: s.session.createdAt,
      appointmentId: s.appointment?.id || null,
      appointmentDate: s.appointment?.appointmentDate || null,
      appointmentType: s.appointment?.visitType || null,
      sessionId: s.session.id,
      pdfUrl: pdfUrl,
      documentGroupId: s.documentGroup.id,
      formLink: s.session.accessToken ? `/forms/${s.session.accessToken}` : null,
      accessToken: s.session.accessToken,
    });
    
    // Add additional document groups for this session
    const sessionAdditionalGroups = additionalGroups.filter(
      ag => ag.sessionGroup.sessionId === s.session.id
    );
    
    for (const ag of sessionAdditionalGroups) {
      // Skip if it's the same as the primary group
      if (ag.documentGroup.id === s.documentGroup.id) continue;
      
      allDocuments.push({
        id: s.session.id * 1000 + ag.documentGroup.id, // Unique ID
        documentName: ag.documentGroup.name,
        documentGroupName: ag.documentGroup.name,
        isConsent: ag.documentGroup.isConsent,
        status: s.session.status as PatientDocumentHistoryItem['status'],
        signedAt: s.session.completedAt,
        createdAt: ag.sessionGroup.addedAt,
        appointmentId: s.appointment?.id || null,
        appointmentDate: s.appointment?.appointmentDate || null,
        appointmentType: s.appointment?.visitType || null,
        sessionId: s.session.id,
        pdfUrl: pdfUrl, // Same session, same PDFs
        documentGroupId: ag.documentGroup.id,
        formLink: s.session.accessToken ? `/forms/${s.session.accessToken}` : null,
        accessToken: s.session.accessToken,
      });
    }
  }
  
  // Apply filters
  let filteredDocuments = allDocuments;
  
  if (search) {
    const searchLower = search.toLowerCase();
    filteredDocuments = filteredDocuments.filter(d => 
      d.documentName.toLowerCase().includes(searchLower) ||
      d.documentGroupName.toLowerCase().includes(searchLower)
    );
  }
  
  if (filterConsentsOnly) {
    filteredDocuments = filteredDocuments.filter(d => d.isConsent);
  }
  
  // Apply date range filter
  if (startDate || endDate) {
    filteredDocuments = filteredDocuments.filter(d => {
      const docDate = d.signedAt || d.createdAt;
      if (!docDate) return false;
      const date = new Date(docDate);
      if (startDate && date < startDate) return false;
      if (endDate && date > endDate) return false;
      return true;
    });
  }
  
  // Apply sorting
  filteredDocuments.sort((a, b) => {
    let comparison = 0;
    
    switch (sortBy) {
      case 'name':
        comparison = a.documentName.localeCompare(b.documentName);
        break;
      case 'status':
        comparison = a.status.localeCompare(b.status);
        break;
      case 'date':
      default:
        const dateA = a.signedAt || a.createdAt;
        const dateB = b.signedAt || b.createdAt;
        comparison = new Date(dateA).getTime() - new Date(dateB).getTime();
        break;
    }
    
    return sortOrder === 'asc' ? comparison : -comparison;
  });
  
  const total = filteredDocuments.length;
  
  // Apply pagination
  const paginatedDocuments = filteredDocuments.slice(offset, offset + limit);
  
  return {
    documents: paginatedDocuments,
    total,
  };
}


// ============ KIOSK SESSION QUERIES ============

/**
 * Create a new kiosk session when staff logs in
 */
export async function createKioskSession(data: {
  userId: number;
  locationId: number;
}): Promise<KioskSession | null> {
  const db = await getDb();
  if (!db) return null;

  const sessionToken = uuidv4().replace(/-/g, '') + uuidv4().replace(/-/g, '').substring(0, 32);
  
  // Session expires at end of day (11:59 PM)
  const now = new Date();
  const expiresAt = new Date(now);
  expiresAt.setHours(23, 59, 59, 999);

  // Deactivate any existing sessions for this user
  await db.update(kioskSessions)
    .set({ isActive: false })
    .where(eq(kioskSessions.userId, data.userId));

  const [session] = await db.insert(kioskSessions).values({
    userId: data.userId,
    locationId: data.locationId,
    sessionToken,
    isActive: true,
    lastActivityAt: now,
    expiresAt,
  }).returning();

  return session || null;
}

/**
 * Get active kiosk session by token
 */
export async function getKioskSessionByToken(token: string): Promise<(KioskSession & { location: Location; user: { id: number; name: string | null } }) | null> {
  const db = await getDb();
  if (!db) return null;

  const result = await db.select({
    session: kioskSessions,
    location: locations,
    user: {
      id: users.id,
      name: users.name,
    }
  })
    .from(kioskSessions)
    .innerJoin(locations, eq(kioskSessions.locationId, locations.id))
    .innerJoin(users, eq(kioskSessions.userId, users.id))
    .where(and(
      eq(kioskSessions.sessionToken, token),
      eq(kioskSessions.isActive, true),
      gt(kioskSessions.expiresAt, new Date())
    ))
    .limit(1);

  if (result.length === 0) return null;

  return {
    ...result[0].session,
    location: result[0].location,
    user: result[0].user,
  };
}

/**
 * Update kiosk session activity timestamp
 */
export async function updateKioskSessionActivity(sessionId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db.update(kioskSessions)
    .set({ lastActivityAt: new Date() })
    .where(eq(kioskSessions.id, sessionId));
}

/**
 * End a kiosk session
 */
export async function endKioskSession(sessionId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db.update(kioskSessions)
    .set({ isActive: false })
    .where(eq(kioskSessions.id, sessionId));
}

/**
 * Get active kiosk session for a user
 */
export async function getActiveKioskSessionForUser(userId: number): Promise<KioskSession | null> {
  const db = await getDb();
  if (!db) return null;

  const [session] = await db.select()
    .from(kioskSessions)
    .where(and(
      eq(kioskSessions.userId, userId),
      eq(kioskSessions.isActive, true),
      gt(kioskSessions.expiresAt, new Date())
    ))
    .limit(1);

  return session || null;
}

// ============ KIOSK PATIENT LOOKUP QUERIES ============

/**
 * Find patients by name and date of birth for kiosk check-in
 */
export async function findPatientsForKiosk(data: {
  firstName: string;
  lastName: string;
  dateOfBirth: string; // YYYY-MM-DD format
}): Promise<Array<{
  id: number;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
}>> {
  const db = await getDb();
  if (!db) return [];

  const result = await db.select({
    id: patients.id,
    firstName: patients.firstName,
    lastName: patients.lastName,
    dateOfBirth: patients.dateOfBirth,
    gender: patients.gender,
  })
    .from(patients)
    .where(and(
      eq(patients.isActive, true),
      sql`LOWER(${patients.firstName}) = LOWER(${data.firstName})`,
      sql`LOWER(${patients.lastName}) = LOWER(${data.lastName})`,
      eq(patients.dateOfBirth, data.dateOfBirth)
    ))
    .limit(10);

  return result;
}

/**
 * Get today's appointments for a patient at a specific location
 */
export async function getPatientAppointmentsForKiosk(data: {
  patientId: number;
  locationId: number;
  date?: Date; // Defaults to today
}): Promise<Array<{
  id: number;
  appointmentDate: Date;
  appointmentTime: string | null;
  visitCode: string;
  visitType: string;
  status: string;
  formSessionId: number | null;
  location: Location;
  visitTypeName: string | null;
}>> {
  const db = await getDb();
  if (!db) return [];

  const targetDate = data.date || new Date();
  const startOfDay = new Date(targetDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(targetDate);
  endOfDay.setHours(23, 59, 59, 999);

  const result = await db.select({
    appointment: appointments,
    location: locations,
    visitTypeName: visitTypes.name,
  })
    .from(appointments)
    .innerJoin(locations, eq(appointments.locationId, locations.id))
    .leftJoin(visitTypes, eq(appointments.visitTypeId, visitTypes.id))
    .where(and(
      eq(appointments.patientId, data.patientId),
      eq(appointments.locationId, data.locationId),
      gte(appointments.appointmentDate, startOfDay),
      lte(appointments.appointmentDate, endOfDay),
      eq(appointments.status, 'scheduled')
    ))
    .orderBy(asc(appointments.appointmentTime));

  return result.map(r => ({
    id: r.appointment.id,
    appointmentDate: r.appointment.appointmentDate,
    appointmentTime: r.appointment.appointmentTime,
    visitCode: r.appointment.visitCode,
    visitType: r.appointment.visitType,
    status: r.appointment.status,
    formSessionId: r.appointment.formSessionId,
    location: r.location,
    visitTypeName: r.visitTypeName,
  }));
}

/**
 * Get patient contacts for phone number selection
 */
export async function getPatientContactsForKiosk(patientId: number): Promise<Array<{
  id: number;
  phone: string | null;
  relationship: string;
  isPrimary: boolean;
  lastFourDigits: string | null;
}>> {
  const db = await getDb();
  if (!db) return [];

  const result = await db.select()
    .from(contactInformation)
    .where(and(
      eq(contactInformation.patientId, patientId),
      isNotNull(contactInformation.phone)
    ))
    .orderBy(desc(contactInformation.isPrimary));

  return result.map(c => ({
    id: c.id,
    phone: c.phone,
    relationship: c.relationship,
    isPrimary: c.isPrimary,
    lastFourDigits: c.phone ? c.phone.slice(-4) : null,
  }));
}

/**
 * Check if a phone number already exists for a patient
 */
export async function checkExistingContact(data: {
  patientId: number;
  phone: string;
}): Promise<ContactInformation | null> {
  const db = await getDb();
  if (!db) return null;

  // Normalize phone number for comparison (remove non-digits)
  const normalizedPhone = data.phone.replace(/\D/g, '');
  
  const result = await db.select()
    .from(contactInformation)
    .where(and(
      eq(contactInformation.patientId, data.patientId),
      sql`REPLACE(REPLACE(REPLACE(REPLACE(${contactInformation.phone}, '-', ''), '(', ''), ')', ''), ' ', '') LIKE ${'%' + normalizedPhone.slice(-10)}`
    ))
    .limit(1);

  return result[0] || null;
}

/**
 * Add a new contact for a patient from kiosk
 */
export async function addPatientContactFromKiosk(data: {
  patientId: number;
  phone: string;
  relationship: 'self' | 'mother' | 'father' | 'guardian' | 'grandparent' | 'sibling' | 'other';
}): Promise<ContactInformation | null> {
  const db = await getDb();
  if (!db) return null;

  // Format phone to E.164
  const normalizedPhone = data.phone.replace(/\D/g, '');
  const formattedPhone = normalizedPhone.length === 10 ? `+1${normalizedPhone}` : `+${normalizedPhone}`;

  const [contact] = await db.insert(contactInformation).values({
    patientId: data.patientId,
    contactType: 'phone',
    phone: formattedPhone,
    relationship: data.relationship,
    isPrimary: false,
  }).returning();

  return contact || null;
}

// ============ KIOSK CHECK-IN QUERIES ============

/**
 * Create a kiosk check-in record
 */
export async function createKioskCheckIn(data: {
  kioskSessionId: number;
  patientId: number;
  appointmentId: number;
  checkInMethod: 'kiosk_forms' | 'sent_to_phone';
  phoneNumberUsed?: string;
  contactId?: number;
  formSessionId?: number;
}): Promise<KioskCheckIn | null> {
  const db = await getDb();
  if (!db) return null;

  const [checkIn] = await db.insert(kioskCheckIns).values({
    kioskSessionId: data.kioskSessionId,
    patientId: data.patientId,
    appointmentId: data.appointmentId,
    checkInMethod: data.checkInMethod,
    phoneNumberUsed: data.phoneNumberUsed,
    contactId: data.contactId,
    formSessionId: data.formSessionId,
    status: data.checkInMethod === 'sent_to_phone' ? 'sent_to_phone' : 'checked_in',
  }).returning();

  return checkIn || null;
}

/**
 * Update kiosk check-in status
 */
export async function updateKioskCheckInStatus(data: {
  checkInId: number;
  status: 'checked_in' | 'forms_in_progress' | 'forms_completed' | 'sent_to_phone';
  formSessionId?: number;
}): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const updates: Partial<KioskCheckIn> = {
    status: data.status,
  };

  if (data.formSessionId) {
    updates.formSessionId = data.formSessionId;
  }

  if (data.status === 'forms_completed') {
    updates.completedAt = new Date();
  }

  await db.update(kioskCheckIns)
    .set(updates)
    .where(eq(kioskCheckIns.id, data.checkInId));
}

/**
 * Get or create form session for appointment
 * Reuses existing session if patient started forms at home
 */
export async function getOrCreateFormSessionForKiosk(data: {
  patientId: number;
  appointmentId: number;
}): Promise<PatientFormSession | null> {
  const db = await getDb();
  if (!db) return null;

  // Check if appointment already has a form session
  const [appointment] = await db.select()
    .from(appointments)
    .where(eq(appointments.id, data.appointmentId))
    .limit(1);

  if (!appointment) return null;

  // If appointment has a form session, return it
  if (appointment.formSessionId) {
    const [existingSession] = await db.select()
      .from(patientFormSessions)
      .where(eq(patientFormSessions.id, appointment.formSessionId))
      .limit(1);
    
    if (existingSession && existingSession.status !== 'completed' && existingSession.status !== 'expired') {
      return existingSession;
    }
  }

  // Check for any pending/in_progress session for this patient and appointment
  const [existingSession] = await db.select()
    .from(patientFormSessions)
    .where(and(
      eq(patientFormSessions.patientId, data.patientId),
      eq(patientFormSessions.appointmentId, data.appointmentId),
      inArray(patientFormSessions.status, ['pending', 'in_progress'])
    ))
    .orderBy(desc(patientFormSessions.createdAt))
    .limit(1);

  if (existingSession) {
    return existingSession;
  }

  // No existing session - need to create one based on visit type
  // Get the form packet for this visit type
  const [formPacket] = await db.select()
    .from(formPackets)
    .innerJoin(visitTypes, eq(formPackets.visitTypeId, visitTypes.id))
    .where(and(
      eq(visitTypes.code, appointment.visitCode),
      eq(formPackets.isActive, true)
    ))
    .limit(1);

  if (!formPacket) {
    // No form packet configured for this visit type
    return null;
  }

  // Create new form session
  const accessToken = uuidv4().replace(/-/g, '') + uuidv4().replace(/-/g, '').substring(0, 32);
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7); // 7 day expiration

  const [createdSession] = await db.insert(patientFormSessions).values({
    patientId: data.patientId,
    appointmentId: data.appointmentId,
    documentGroupId: formPacket.form_packets.documentGroupId,
    accessToken,
    status: 'pending',
    expiresAt,
  }).returning();

  // Link session to appointment
  await db.update(appointments)
    .set({ formSessionId: createdSession.id })
    .where(eq(appointments.id, data.appointmentId));

  return createdSession || null;
}


// ==================== Kiosk Analytics ====================

export async function getKioskAnalytics(params: {
  locationId?: number;
  startDate?: Date;
  endDate?: Date;
}) {
  const db = await getDb();
  if (!db) return { totalCheckIns: 0, methodBreakdown: {}, statusBreakdown: {}, averageCompletionTimeSeconds: null };
  const conditions = [];
  
  if (params.locationId) {
    conditions.push(eq(kioskCheckIns.kioskSessionId, sql`(
      SELECT id FROM ${kioskSessions} WHERE location_id = ${params.locationId}
    )`));
  }
  
  if (params.startDate) {
    conditions.push(gte(kioskCheckIns.checkedInAt, params.startDate));
  }
  
  if (params.endDate) {
    conditions.push(lte(kioskCheckIns.checkedInAt, params.endDate));
  }
  
  // Get total check-ins
  const [totalResult] = await db.select({
    total: sql<number>`COUNT(*)`,
  })
    .from(kioskCheckIns)
    .where(conditions.length > 0 ? and(...conditions) : undefined);
  
  // Get check-ins by method
  const methodBreakdown = await db.select({
    method: kioskCheckIns.checkInMethod,
    count: sql<number>`COUNT(*)`,
  })
    .from(kioskCheckIns)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(kioskCheckIns.checkInMethod);
  
  // Get check-ins by status
  const statusBreakdown = await db.select({
    status: kioskCheckIns.status,
    count: sql<number>`COUNT(*)`,
  })
    .from(kioskCheckIns)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(kioskCheckIns.status);
  
  // Get average completion time (for completed check-ins)
  const [avgTimeResult] = await db.select({
    avgSeconds: sql<number>`AVG(EXTRACT(EPOCH FROM (${kioskCheckIns.completedAt} - ${kioskCheckIns.checkedInAt})))`,
  })
    .from(kioskCheckIns)
    .where(and(
      eq(kioskCheckIns.status, 'forms_completed'),
      isNotNull(kioskCheckIns.completedAt),
      ...(conditions.length > 0 ? conditions : [])
    ));
  
  return {
    totalCheckIns: totalResult?.total || 0,
    methodBreakdown: methodBreakdown.reduce((acc, item) => {
      acc[item.method] = item.count;
      return acc;
    }, {} as Record<string, number>),
    statusBreakdown: statusBreakdown.reduce((acc, item) => {
      acc[item.status] = item.count;
      return acc;
    }, {} as Record<string, number>),
    averageCompletionTimeSeconds: avgTimeResult?.avgSeconds || null,
  };
}

export async function getKioskCheckInTrends(params: {
  locationId?: number;
  days?: number;
}) {
  const db = await getDb();
  if (!db) return [];
  const daysBack = params.days || 30;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - daysBack);
  
  const conditions = [gte(kioskCheckIns.checkedInAt, startDate)];
  
  if (params.locationId) {
    // Join with sessions to filter by location
    const trends = await db.select({
      date: sql<string>`DATE(${kioskCheckIns.checkedInAt})`,
      count: sql<number>`COUNT(*)`,
      kioskForms: sql<number>`SUM(CASE WHEN ${kioskCheckIns.checkInMethod} = 'kiosk_forms' THEN 1 ELSE 0 END)`,
      sentToPhone: sql<number>`SUM(CASE WHEN ${kioskCheckIns.checkInMethod} = 'sent_to_phone' THEN 1 ELSE 0 END)`,
    })
      .from(kioskCheckIns)
      .innerJoin(kioskSessions, eq(kioskCheckIns.kioskSessionId, kioskSessions.id))
      .where(and(
        gte(kioskCheckIns.checkedInAt, startDate),
        eq(kioskSessions.locationId, params.locationId)
      ))
      .groupBy(sql`DATE(${kioskCheckIns.checkedInAt})`)
      .orderBy(sql`DATE(${kioskCheckIns.checkedInAt})`);
    
    return trends;
  }
  
  const trends = await db.select({
    date: sql<string>`DATE(${kioskCheckIns.checkedInAt})`,
    count: sql<number>`COUNT(*)`,
    kioskForms: sql<number>`SUM(CASE WHEN ${kioskCheckIns.checkInMethod} = 'kiosk_forms' THEN 1 ELSE 0 END)`,
    sentToPhone: sql<number>`SUM(CASE WHEN ${kioskCheckIns.checkInMethod} = 'sent_to_phone' THEN 1 ELSE 0 END)`,
  })
    .from(kioskCheckIns)
    .where(gte(kioskCheckIns.checkedInAt, startDate))
    .groupBy(sql`DATE(${kioskCheckIns.checkedInAt})`)
    .orderBy(sql`DATE(${kioskCheckIns.checkedInAt})`);
  
  return trends;
}

export async function getKioskAnalyticsByLocation() {
  const db = await getDb();
  if (!db) return [];
  
  const analytics = await db.select({
    locationId: kioskSessions.locationId,
    locationName: locations.name,
    totalCheckIns: sql<number>`COUNT(${kioskCheckIns.id})`,
    kioskForms: sql<number>`SUM(CASE WHEN ${kioskCheckIns.checkInMethod} = 'kiosk_forms' THEN 1 ELSE 0 END)`,
    sentToPhone: sql<number>`SUM(CASE WHEN ${kioskCheckIns.checkInMethod} = 'sent_to_phone' THEN 1 ELSE 0 END)`,
    completed: sql<number>`SUM(CASE WHEN ${kioskCheckIns.status} = 'forms_completed' THEN 1 ELSE 0 END)`,
    avgCompletionSeconds: sql<number>`AVG(CASE WHEN ${kioskCheckIns.status} = 'forms_completed' AND ${kioskCheckIns.completedAt} IS NOT NULL
      THEN EXTRACT(EPOCH FROM (${kioskCheckIns.completedAt} - ${kioskCheckIns.checkedInAt})) ELSE NULL END)`,
  })
    .from(kioskCheckIns)
    .innerJoin(kioskSessions, eq(kioskCheckIns.kioskSessionId, kioskSessions.id))
    .innerJoin(locations, eq(kioskSessions.locationId, locations.id))
    .groupBy(kioskSessions.locationId, locations.name)
    .orderBy(sql`COUNT(${kioskCheckIns.id}) DESC`);
  
  return analytics;
}

// ==================== Kiosk Device Management ====================

export async function getActiveKioskSessions() {
  const db = await getDb();
  if (!db) return [];
  
  const sessions = await db.select({
    id: kioskSessions.id,
    sessionToken: kioskSessions.sessionToken,
    locationId: kioskSessions.locationId,
    locationName: locations.name,
    userId: kioskSessions.userId,
    userName: users.name,
    userEmail: users.email,
    isActive: kioskSessions.isActive,
    lastActivityAt: kioskSessions.lastActivityAt,
    expiresAt: kioskSessions.expiresAt,
    createdAt: kioskSessions.createdAt,
  })
    .from(kioskSessions)
    .innerJoin(locations, eq(kioskSessions.locationId, locations.id))
    .innerJoin(users, eq(kioskSessions.userId, users.id))
    .where(and(
      eq(kioskSessions.isActive, true),
      gt(kioskSessions.expiresAt, new Date())
    ))
    .orderBy(desc(kioskSessions.lastActivityAt));
  
  return sessions;
}

export async function endKioskSessionById(sessionId: number) {
  const db = await getDb();
  if (!db) return;
  
  await db.update(kioskSessions)
    .set({ isActive: false })
    .where(eq(kioskSessions.id, sessionId));
}

export async function getKioskSessionStats() {
  const db = await getDb();
  if (!db) return { activeSessions: 0, sessionsToday: 0, checkInsToday: 0 };

  // Get active sessions count
  const [activeCount] = await db.select({
    count: sql<number>`COUNT(*)`,
  })
    .from(kioskSessions)
    .where(and(
      eq(kioskSessions.isActive, true),
      gt(kioskSessions.expiresAt, new Date())
    ));

  // Get total sessions today
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [todayCount] = await db.select({
    count: sql<number>`COUNT(*)`,
  })
    .from(kioskSessions)
    .where(gte(kioskSessions.createdAt, today));

  // Get total check-ins today
  const [checkInsToday] = await db.select({
    count: sql<number>`COUNT(*)`,
  })
    .from(kioskCheckIns)
    .where(gte(kioskCheckIns.checkedInAt, today));

  return {
    activeSessions: activeCount?.count || 0,
    sessionsToday: todayCount?.count || 0,
    checkInsToday: checkInsToday?.count || 0,
  };
}

// ============ COMPLETED FORMS SYNC ============

/**
 * Sync missing PDFs for completed form sessions
 * Finds all completed sessions and generates PDFs for documents that don't have them yet
 * Also checks if S3 files actually exist and regenerates if missing
 */
export async function syncMissingCompletedFormPdfs(): Promise<{
  sessionsProcessed: number;
  pdfsGenerated: number;
  staleRecordsDeleted: number;
  errors: string[];
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const { storageExists } = await import('./storage');

  const errors: string[] = [];
  let sessionsProcessed = 0;
  let pdfsGenerated = 0;
  let staleRecordsDeleted = 0;

  // Get all completed sessions
  const completedSessions = await db.select({
    sessionId: patientFormSessions.id,
    documentGroupId: patientFormSessions.documentGroupId,
  })
  .from(patientFormSessions)
  .where(eq(patientFormSessions.status, 'completed'));

  console.log(`[Sync PDFs] Found ${completedSessions.length} completed sessions to check`);

  for (const session of completedSessions) {
    try {
      // First, check existing PDF records and verify S3 files exist
      const existingPdfRecords = await db.select({
        id: completedFormPdfs.id,
        documentId: completedFormPdfs.documentId,
        s3Key: completedFormPdfs.s3Key,
      })
      .from(completedFormPdfs)
      .where(eq(completedFormPdfs.sessionId, session.sessionId));

      // Check each record to see if S3 file exists
      for (const pdfRecord of existingPdfRecords) {
        if (pdfRecord.s3Key) {
          try {
            const exists = await storageExists(pdfRecord.s3Key);
            if (!exists) {
              console.log(`[Sync PDFs] S3 file missing for session ${session.sessionId}, doc ${pdfRecord.documentId}: ${pdfRecord.s3Key}`);
              // Delete the stale database record
              await db.delete(completedFormPdfs).where(eq(completedFormPdfs.id, pdfRecord.id));
              staleRecordsDeleted++;
            }
          } catch (err: any) {
            console.error(`[Sync PDFs] Error checking S3 for ${pdfRecord.s3Key}:`, err.message);
          }
        }
      }

      // Now get all documents for this session (primary + additional groups)
      const allDocIds = new Set<number>();

      // Get documents from primary group
      const primaryItems = await db.select({ documentId: documents.id })
        .from(documentGroupItems)
        .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
        .where(eq(documentGroupItems.documentGroupId, session.documentGroupId));

      primaryItems.forEach(item => allDocIds.add(item.documentId));

      // Get additional document groups
      const additionalGroups = await db.select({
        documentGroupId: sessionDocumentGroups.documentGroupId,
      })
      .from(sessionDocumentGroups)
      .where(eq(sessionDocumentGroups.sessionId, session.sessionId));

      for (const ag of additionalGroups) {
        if (ag.documentGroupId === session.documentGroupId) continue;
        const additionalItems = await db.select({ documentId: documents.id })
          .from(documentGroupItems)
          .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
          .where(eq(documentGroupItems.documentGroupId, ag.documentGroupId));
        additionalItems.forEach(item => allDocIds.add(item.documentId));
      }

      // Re-check which documents have valid PDFs (after deleting stale records)
      const validPdfs = await db.select({
        documentId: completedFormPdfs.documentId,
      })
      .from(completedFormPdfs)
      .where(eq(completedFormPdfs.sessionId, session.sessionId));

      const existingDocIds = new Set(validPdfs.map(p => p.documentId));
      const missingDocIds = Array.from(allDocIds).filter(id => !existingDocIds.has(id));

      if (missingDocIds.length > 0) {
        console.log(`[Sync PDFs] Session ${session.sessionId}: ${missingDocIds.length} missing PDFs out of ${allDocIds.size} documents`);

        // Generate PDFs for this session
        const { generateSessionPdfs } = await import('./services/pdfGenerationService');
        const results = await generateSessionPdfs(session.sessionId);
        pdfsGenerated += results.length;
        console.log(`[Sync PDFs] Session ${session.sessionId}: Generated ${results.length} PDFs`);
      }

      sessionsProcessed++;
    } catch (error: any) {
      const errorMsg = `Session ${session.sessionId}: ${error.message}`;
      console.error(`[Sync PDFs] Error: ${errorMsg}`);
      errors.push(errorMsg);
    }
  }

  console.log(`[Sync PDFs] Complete. Sessions: ${sessionsProcessed}, Stale records deleted: ${staleRecordsDeleted}, PDFs generated: ${pdfsGenerated}, Errors: ${errors.length}`);

  return {
    sessionsProcessed,
    pdfsGenerated,
    staleRecordsDeleted,
    errors,
  };
}

/**
 * Delete orphaned completed form PDFs
 * Orphaned = PDF records where the session no longer exists or patient was deleted
 */
export async function deleteOrphanedCompletedFormPdfs(): Promise<{
  orphanedDeleted: number;
  errors: string[];
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const errors: string[] = [];
  let orphanedDeleted = 0;

  // Get all completed form PDF records
  const allPdfs = await db.select({
    id: completedFormPdfs.id,
    sessionId: completedFormPdfs.sessionId,
    documentId: completedFormPdfs.documentId,
    s3Key: completedFormPdfs.s3Key,
  })
  .from(completedFormPdfs);

  console.log(`[Cleanup] Checking ${allPdfs.length} completed form PDFs for orphans`);

  for (const pdf of allPdfs) {
    try {
      // Check if the session exists and is completed
      const [session] = await db.select({
        id: patientFormSessions.id,
        status: patientFormSessions.status,
        patientId: patientFormSessions.patientId,
      })
      .from(patientFormSessions)
      .where(eq(patientFormSessions.id, pdf.sessionId));

      if (!session) {
        console.log(`[Cleanup] Orphan: PDF ${pdf.id} - session ${pdf.sessionId} doesn't exist`);
        await db.delete(completedFormPdfs).where(eq(completedFormPdfs.id, pdf.id));
        orphanedDeleted++;
        continue;
      }

      if (session.status !== 'completed') {
        console.log(`[Cleanup] Orphan: PDF ${pdf.id} - session ${pdf.sessionId} is not completed (status: ${session.status})`);
        await db.delete(completedFormPdfs).where(eq(completedFormPdfs.id, pdf.id));
        orphanedDeleted++;
        continue;
      }

      // Check if the patient exists
      const [patient] = await db.select({ id: patients.id })
        .from(patients)
        .where(eq(patients.id, session.patientId));

      if (!patient) {
        console.log(`[Cleanup] Orphan: PDF ${pdf.id} - patient ${session.patientId} doesn't exist`);
        await db.delete(completedFormPdfs).where(eq(completedFormPdfs.id, pdf.id));
        orphanedDeleted++;
        continue;
      }

      // Check if the document still exists
      const [doc] = await db.select({ id: documents.id })
        .from(documents)
        .where(eq(documents.id, pdf.documentId));

      if (!doc) {
        console.log(`[Cleanup] Orphan: PDF ${pdf.id} - document ${pdf.documentId} doesn't exist`);
        await db.delete(completedFormPdfs).where(eq(completedFormPdfs.id, pdf.id));
        orphanedDeleted++;
        continue;
      }
    } catch (error: any) {
      errors.push(`PDF ${pdf.id}: ${error.message}`);
    }
  }

  console.log(`[Cleanup] Complete. Orphaned PDFs deleted: ${orphanedDeleted}`);

  return {
    orphanedDeleted,
    errors,
  };
}

// ============ SMS QUEUE OPERATIONS ============

/**
 * Add a message to the SMS queue
 */
export async function createSmsQueueItem(item: InsertSmsQueueItem): Promise<SmsQueueItem> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [created] = await db.insert(smsQueue).values(item).returning();
  return created;
}

/**
 * Get pending SMS messages ready to be sent
 * Returns messages ordered by priority (ascending) and scheduled time
 */
export async function getPendingSmsMessages(limit: number = 50): Promise<SmsQueueItem[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const now = new Date();

  return db.select()
    .from(smsQueue)
    .where(
      and(
        eq(smsQueue.status, 'pending'),
        lte(smsQueue.scheduledAt, now)
      )
    )
    .orderBy(asc(smsQueue.priority), asc(smsQueue.scheduledAt))
    .limit(limit);
}

/**
 * Get messages that need retry (failed but not exceeded max retries)
 */
export async function getSmsMessagesForRetry(): Promise<SmsQueueItem[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const now = new Date();

  return db.select()
    .from(smsQueue)
    .where(
      and(
        eq(smsQueue.status, 'failed'),
        sql`${smsQueue.retryCount} < ${smsQueue.maxRetries}`,
        lte(smsQueue.scheduledAt, now)
      )
    )
    .orderBy(asc(smsQueue.priority), asc(smsQueue.scheduledAt));
}

/**
 * Update an SMS queue item
 */
export async function updateSmsQueueItem(
  id: number,
  updates: Partial<Pick<SmsQueueItem, 'status' | 'retryCount' | 'lastError' | 'gotoMessageId' | 'processedAt' | 'sentAt' | 'scheduledAt'>>
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(smsQueue).set(updates).where(eq(smsQueue.id, id));
}

/**
 * Mark an SMS as processing (claim it for sending)
 */
export async function claimSmsForProcessing(id: number): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Use optimistic locking: only update if status is still pending
  const result = await db.update(smsQueue)
    .set({
      status: 'processing',
      processedAt: new Date()
    })
    .where(
      and(
        eq(smsQueue.id, id),
        eq(smsQueue.status, 'pending')
      )
    );

  // Check if we actually updated a row
  return (result as any).rowCount > 0 || (result as any).count > 0;
}

/**
 * Get SMS queue statistics
 */
export async function getSmsQueueStats(): Promise<{
  pending: number;
  processing: number;
  sent: number;
  failed: number;
  cancelled: number;
  totalToday: number;
  failedNeedingRetry: number;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  // Get counts by status
  const statusCounts = await db.select({
    status: smsQueue.status,
    count: sql<number>`count(*)::int`
  })
  .from(smsQueue)
  .groupBy(smsQueue.status);

  // Get today's sent count
  const [todayCount] = await db.select({
    count: sql<number>`count(*)::int`
  })
  .from(smsQueue)
  .where(
    and(
      eq(smsQueue.status, 'sent'),
      gte(smsQueue.sentAt, startOfToday)
    )
  );

  // Get failed messages that can still be retried
  const [retryCount] = await db.select({
    count: sql<number>`count(*)::int`
  })
  .from(smsQueue)
  .where(
    and(
      eq(smsQueue.status, 'failed'),
      sql`${smsQueue.retryCount} < ${smsQueue.maxRetries}`
    )
  );

  const stats = {
    pending: 0,
    processing: 0,
    sent: 0,
    failed: 0,
    cancelled: 0,
    totalToday: todayCount?.count || 0,
    failedNeedingRetry: retryCount?.count || 0,
  };

  for (const row of statusCounts) {
    if (row.status in stats) {
      stats[row.status as keyof typeof stats] = row.count;
    }
  }

  return stats;
}

/**
 * Get failed SMS messages (for manual review)
 */
export async function getFailedSmsMessages(options?: {
  limit?: number;
  onlyPermanentlyFailed?: boolean;
}): Promise<SmsQueueItem[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  let query = db.select()
    .from(smsQueue)
    .where(eq(smsQueue.status, 'failed'));

  if (options?.onlyPermanentlyFailed) {
    query = db.select()
      .from(smsQueue)
      .where(
        and(
          eq(smsQueue.status, 'failed'),
          sql`${smsQueue.retryCount} >= ${smsQueue.maxRetries}`
        )
      );
  }

  return query
    .orderBy(desc(smsQueue.createdAt))
    .limit(options?.limit || 100);
}

/**
 * Cancel a pending SMS message
 */
export async function cancelSmsQueueItem(id: number): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.update(smsQueue)
    .set({ status: 'cancelled' })
    .where(
      and(
        eq(smsQueue.id, id),
        eq(smsQueue.status, 'pending')
      )
    );

  return (result as any).rowCount > 0 || (result as any).count > 0;
}

/**
 * Reset failed messages for retry (reschedule them as pending)
 * @param ids - Optional specific IDs to retry, or all retriable failures if not provided
 * @param delayMinutes - How long to wait before retry (defaults to 1 minute)
 */
export async function resetFailedSmsForRetry(ids?: number[], delayMinutes: number = 1): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const scheduledAt = new Date(Date.now() + delayMinutes * 60 * 1000);

  let condition = and(
    eq(smsQueue.status, 'failed'),
    sql`${smsQueue.retryCount} < ${smsQueue.maxRetries}`
  );

  if (ids && ids.length > 0) {
    condition = and(
      condition,
      inArray(smsQueue.id, ids)
    );
  }

  const result = await db.update(smsQueue)
    .set({
      status: 'pending',
      scheduledAt,
      lastError: null,
    })
    .where(condition);

  return (result as any).rowCount || (result as any).count || 0;
}

/**
 * Clean up old completed/cancelled queue items (for maintenance)
 * @param daysOld - Delete items older than this many days
 */
export async function cleanupOldSmsQueueItems(daysOld: number = 30): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysOld);

  const result = await db.delete(smsQueue)
    .where(
      and(
        or(
          eq(smsQueue.status, 'sent'),
          eq(smsQueue.status, 'cancelled')
        ),
        lt(smsQueue.createdAt, cutoffDate)
      )
    );

  return (result as any).rowCount || (result as any).count || 0;
}

// ============================================
// PATIENT FILE UPLOADS
// ============================================

/**
 * Get a document field by ID
 */
export async function getDocumentFieldById(fieldId: number): Promise<DocumentField | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [field] = await db.select()
    .from(documentFields)
    .where(eq(documentFields.id, fieldId));

  return field;
}

/**
 * Get patient file uploads for a specific field in a session
 */
export async function getPatientFileUploadsByField(sessionId: number, fieldId: number): Promise<PatientFileUpload[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return db.select()
    .from(patientFileUploads)
    .where(and(
      eq(patientFileUploads.sessionId, sessionId),
      eq(patientFileUploads.fieldId, fieldId)
    ))
    .orderBy(asc(patientFileUploads.sortOrder));
}

/**
 * Get all patient file uploads for a session
 */
export async function getPatientFileUploadsBySession(sessionId: number): Promise<PatientFileUpload[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return db.select()
    .from(patientFileUploads)
    .where(eq(patientFileUploads.sessionId, sessionId))
    .orderBy(asc(patientFileUploads.documentId), asc(patientFileUploads.fieldId), asc(patientFileUploads.sortOrder));
}

/**
 * Get a patient file upload by ID
 */
export async function getPatientFileUploadById(uploadId: number): Promise<PatientFileUpload | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [upload] = await db.select()
    .from(patientFileUploads)
    .where(eq(patientFileUploads.id, uploadId));

  return upload;
}

/**
 * Create a patient file upload record
 */
export async function createPatientFileUpload(data: InsertPatientFileUpload): Promise<PatientFileUpload> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [upload] = await db.insert(patientFileUploads)
    .values(data)
    .returning();

  return upload;
}

/**
 * Delete a patient file upload record
 */
export async function deletePatientFileUpload(uploadId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.delete(patientFileUploads)
    .where(eq(patientFileUploads.id, uploadId));
}
