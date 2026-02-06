import cron, { ScheduledTask } from 'node-cron';
import { formsService } from '../services/formsService';
import { consentService } from '../services/consentService';
import { processAllPatientLocationChanges } from '../services/locationChangeService';
import { sendAppointmentReminders, sendRecallMessages } from '../services/appointmentReminderService';
import { archiveOldAuditLogs } from '../services/auditArchivalService';
import { processQueue as processSmsQueue, cleanupOldItems as cleanupOldSmsItems } from '../services/smsQueueService';
import * as db from '../db';
import { notifyOwner } from '../_core/notification';

/**
 * Scheduled Jobs for the Pediatric Forms Management System
 * All times are in Los Angeles timezone (PST/PDT)
 * - StatusCheckerJob: Runs every 15 minutes
 * - AutoFlagJob: Runs every hour
 * - ReminderJob: Runs daily at 9 AM LA time
 * - AppointmentReminderJob: Runs at the configured time from reminder_settings (LA time)
 */

// Los Angeles timezone
const LA_TIMEZONE = 'America/Los_Angeles';

let statusCheckerJob: ScheduledTask | null = null;
let autoFlagJob: ScheduledTask | null = null;
let reminderJob: ScheduledTask | null = null;
let consentExpirationJob: ScheduledTask | null = null;
let locationChangeJob: ScheduledTask | null = null;
let appointmentReminderJob: ScheduledTask | null = null;
let recallMessageJob: ScheduledTask | null = null;
let reminderTimeCheckJob: ScheduledTask | null = null;
let auditArchivalJob: ScheduledTask | null = null;
let smsQueueProcessorJob: ScheduledTask | null = null;
let smsQueueCleanupJob: ScheduledTask | null = null;

// Track the last configured reminder time to detect changes
let lastConfiguredReminderTime: string | null = null;

// Track when SMS processor last ran (for health monitoring)
let lastSmsProcessorRun: Date | null = null;
let lastSmsProcessorResult: { processed: number; sent: number; failed: number } | null = null;

// Watchdog interval for auto-healing
let smsWatchdogInterval: NodeJS.Timeout | null = null;
const WATCHDOG_CHECK_INTERVAL_MS = 30000; // Check every 30 seconds
const WATCHDOG_STALE_THRESHOLD_MS = 60000; // Consider stale if no run in 60 seconds

/**
 * Status Checker Job - Runs every 15 minutes
 * Previously checked SignNow API for status updates on pending forms.
 * Now using internal document system - status is tracked directly in patient_form_sessions.
 * This job is kept for future use (e.g., checking for stale sessions) but currently no-ops.
 */
async function runStatusChecker(): Promise<void> {
  console.log('[StatusChecker] Starting status check...');

  try {
    // With the internal document system, status is tracked directly in patient_form_sessions.
    // No external API polling needed. This job now just logs the count of pending sessions
    // for monitoring purposes.
    const { data: pendingForms, total } = await db.getPendingForms({ pageSize: 1 });

    console.log(`[StatusChecker] Completed. Pending sessions: ${total}`);
  } catch (error) {
    console.error('[StatusChecker] Job failed:', error);
  }
}

/**
 * Auto-Flag Job - Runs every hour
 * Flags forms that meet criteria:
 * - Sent >24h ago
 * - Appointment <48h away
 * - Status not completed
 */
async function runAutoFlag(): Promise<void> {
  console.log('[AutoFlag] Starting auto-flag check...');
  
  try {
    const flaggedCount = await formsService.flagIncomplete();
    
    if (flaggedCount > 0) {
      console.log(`[AutoFlag] Flagged ${flaggedCount} forms`);
      
      // Notify owner if multiple forms flagged
      if (flaggedCount >= 3) {
        await notifyOwner({
          title: 'Multiple Forms Flagged',
          content: `${flaggedCount} forms have been auto-flagged due to incomplete status with approaching appointments. Please review the flagged forms dashboard.`,
        });
      }
    } else {
      console.log('[AutoFlag] No forms needed flagging');
    }
  } catch (error) {
    console.error('[AutoFlag] Job failed:', error);
  }
}

/**
 * Reminder Job - Runs daily at 9 AM LA time
 * Sends reminders for:
 * - Forms not completed
 * - Appointment in 2 days
 * - reminder_count < 2
 */
async function runReminders(): Promise<void> {
  console.log('[Reminders] Starting reminder job...');
  
  try {
    const remindersSent = await formsService.sendReminders();
    console.log(`[Reminders] Sent ${remindersSent} reminders`);
  } catch (error) {
    console.error('[Reminders] Job failed:', error);
  }
}

/**
 * Consent Expiration Check - Runs daily at 8 AM LA time
 * Checks for expiring consents and sends notifications
 */
async function runConsentExpirationCheck(): Promise<void> {
  console.log('[ConsentExpiration] Starting consent expiration check...');
  
  try {
    const notificationCount = await consentService.checkAndNotifyExpiringConsents();
    console.log(`[ConsentExpiration] Created ${notificationCount} notifications for expiring consents`);
  } catch (error) {
    console.error('[ConsentExpiration] Job failed:', error);
  }
}

/**
 * Location Change Detection - Runs daily at 7 AM LA time
 * Detects when patients have permanently moved to a new location
 */
async function runLocationChangeDetection(): Promise<void> {
  console.log('[LocationChange] Starting location change detection...');
  
  try {
    const result = await processAllPatientLocationChanges();
    console.log(`[LocationChange] Processed ${result.processed} patients, updated ${result.updated} locations`);
  } catch (error) {
    console.error('[LocationChange] Job failed:', error);
  }
}

/**
 * Appointment Reminder Job - Runs at the configured time (LA timezone)
 * Sends appointment reminders based on configured settings
 */
async function runAppointmentReminders(): Promise<void> {
  console.log('[AppointmentReminders] Starting appointment reminder job...');
  
  try {
    const result = await sendAppointmentReminders();
    console.log(`[AppointmentReminders] Completed: sent=${result.sent}, failed=${result.failed}, skipped=${result.skipped}`);
    if (result.errors.length > 0) {
      console.error('[AppointmentReminders] Errors:', result.errors);
    }
  } catch (error) {
    console.error('[AppointmentReminders] Job failed:', error);
  }
}

/**
 * Recall Message Job - Runs daily at 10 AM LA time
 * Sends recall campaign messages
 */
async function runRecallMessages(): Promise<void> {
  console.log('[RecallMessages] Starting recall message job...');

  try {
    const result = await sendRecallMessages();
    console.log(`[RecallMessages] Completed: sent=${result.sent}, failed=${result.failed}, skipped=${result.skipped}`);
    if (result.errors.length > 0) {
      console.error('[RecallMessages] Errors:', result.errors);
    }
  } catch (error) {
    console.error('[RecallMessages] Job failed:', error);
  }
}

/**
 * SMS Queue Processor Job - Runs every 10 seconds
 * Processes pending SMS messages with rate limiting (8 messages/second)
 * GoTo API has 10 req/sec limit; this ensures compliant sending
 */
async function runSmsQueueProcessor(): Promise<void> {
  // Track that we ran (for health monitoring)
  lastSmsProcessorRun = new Date();

  // Don't log every run to avoid noise - only log when there's activity
  try {
    // Process up to 80 messages per cycle (8/sec × 10 sec)
    const result = await processSmsQueue(80);

    // Track result for monitoring
    lastSmsProcessorResult = {
      processed: result.processed,
      sent: result.sent,
      failed: result.failed,
    };

    if (result.processed > 0) {
      console.log(`[SmsQueueProcessor] Processed ${result.processed}: sent=${result.sent}, failed=${result.failed}`);
      if (result.errors.length > 0) {
        console.error('[SmsQueueProcessor] Errors:', result.errors.slice(0, 5)); // Log first 5 errors
      }
    }
  } catch (error) {
    console.error('[SmsQueueProcessor] Job failed:', error);
  }
}

/**
 * SMS Queue Cleanup Job - Runs daily at 3 AM LA time
 * Removes old completed/cancelled messages to prevent table bloat
 */
async function runSmsQueueCleanup(): Promise<void> {
  console.log('[SmsQueueCleanup] Starting cleanup...');

  try {
    // Clean up items older than 30 days
    const deletedCount = await cleanupOldSmsItems(30);
    console.log(`[SmsQueueCleanup] Removed ${deletedCount} old queue items`);
  } catch (error) {
    console.error('[SmsQueueCleanup] Job failed:', error);
  }
}

/**
 * SMS Processor Watchdog - Auto-healing mechanism
 * Checks if the SMS processor has run recently; if not, restarts all jobs
 * This prevents the queue from silently backing up when jobs stop running
 */
function runSmsWatchdog(): void {
  const now = Date.now();

  // Skip if processor has never run (jobs might still be initializing)
  if (!lastSmsProcessorRun) {
    return;
  }

  const msSinceLastRun = now - lastSmsProcessorRun.getTime();

  if (msSinceLastRun > WATCHDOG_STALE_THRESHOLD_MS) {
    console.warn(`[SmsWatchdog] SMS processor stale (${Math.round(msSinceLastRun / 1000)}s since last run). Auto-restarting jobs...`);

    // Stop and restart all jobs
    stopScheduledJobs();
    initializeScheduledJobs().catch(err => {
      console.error('[SmsWatchdog] Failed to restart jobs:', err);
    });
  }
}

/**
 * Start the watchdog interval
 */
function startSmsWatchdog(): void {
  if (smsWatchdogInterval) {
    clearInterval(smsWatchdogInterval);
  }
  smsWatchdogInterval = setInterval(runSmsWatchdog, WATCHDOG_CHECK_INTERVAL_MS);
  console.log(`[Jobs] SmsWatchdog started: checks every ${WATCHDOG_CHECK_INTERVAL_MS / 1000}s, restarts if stale > ${WATCHDOG_STALE_THRESHOLD_MS / 1000}s`);
}

/**
 * Stop the watchdog interval
 */
function stopSmsWatchdog(): void {
  if (smsWatchdogInterval) {
    clearInterval(smsWatchdogInterval);
    smsWatchdogInterval = null;
  }
}

/**
 * Audit Log Archival Job - Runs monthly on the 1st at 2 AM LA time
 * Archives old audit logs to S3 with gzip compression
 * HIPAA Compliance: Maintains audit trail while managing storage growth
 */
async function runAuditArchival(): Promise<void> {
  console.log('[AuditArchival] Starting scheduled audit log archival...');

  try {
    // Archive logs older than 24 months, keep archives for 7 years
    const result = await archiveOldAuditLogs({
      archiveAfterMonths: 24,
      retentionYears: 7,
      batchSize: 50000,
      deleteAfterArchive: true,
    });

    if (result.success) {
      if (result.recordsArchived > 0) {
        console.log(`[AuditArchival] Archived ${result.recordsArchived} records to ${result.s3Key}`);
        console.log(`[AuditArchival] Compression: ${(result.originalSizeBytes / 1024).toFixed(2)}KB -> ${(result.compressedSizeBytes / 1024).toFixed(2)}KB (${result.compressionRatio.toFixed(1)}% reduction)`);

        // Notify owner of successful archival
        await notifyOwner({
          title: 'Audit Log Archival Complete',
          content: `Successfully archived ${result.recordsArchived} audit log records to S3. Compression ratio: ${result.compressionRatio.toFixed(1)}%`,
        });
      } else {
        console.log('[AuditArchival] No logs to archive');
      }
    } else {
      console.error('[AuditArchival] Archival failed:', result.error);
      await notifyOwner({
        title: 'Audit Log Archival Failed',
        content: `Failed to archive audit logs: ${result.error}`,
      });
    }
  } catch (error) {
    console.error('[AuditArchival] Job failed:', error);
    await notifyOwner({
      title: 'Audit Log Archival Error',
      content: `Audit log archival job threw an error: ${error instanceof Error ? error.message : 'Unknown error'}`,
    });
  }
}

/**
 * Get the configured reminder time from the database
 * Returns the time in HH:MM format, defaults to "09:00" if not set
 */
async function getConfiguredReminderTime(): Promise<string> {
  try {
    const allSettings = await db.getAllReminderSettings();
    const enabledSettings = allSettings.filter(s => s.settings.isEnabled);
    
    // Use the global settings (locationId = null) or the first enabled setting
    const globalSettings = enabledSettings.find(s => s.settings.locationId === null);
    const settings = globalSettings || enabledSettings[0];
    
    if (settings?.settings?.reminderTime) {
      return settings.settings.reminderTime;
    }
    
    return "09:00"; // Default
  } catch (error) {
    console.error('[Jobs] Error getting reminder time:', error);
    return "09:00";
  }
}

/**
 * Schedule the appointment reminder job at the configured time (LA timezone)
 */
async function scheduleAppointmentReminderJob(): Promise<void> {
  let reminderTime: string;
  try {
    reminderTime = await getConfiguredReminderTime();
  } catch (err) {
    console.warn('[Jobs] Failed to get reminder time from database, using default 09:00:', err);
    reminderTime = '09:00';
  }

  // Parse the time (HH:MM format)
  const [hours, minutes] = reminderTime.split(':').map(Number);
  
  // Stop existing job if running
  if (appointmentReminderJob) {
    appointmentReminderJob.stop();
    appointmentReminderJob = null;
  }
  
  // Create cron expression for the configured time (minutes hours * * *)
  const cronExpression = `${minutes} ${hours} * * *`;
  
  // Schedule with LA timezone
  appointmentReminderJob = cron.schedule(cronExpression, runAppointmentReminders, {
    timezone: LA_TIMEZONE
  });
  lastConfiguredReminderTime = reminderTime;
  
  console.log(`[Jobs] AppointmentReminders scheduled: daily at ${reminderTime} LA time (cron: ${cronExpression})`);
}

/**
 * Check if the reminder time has changed and reschedule if needed
 * This runs every minute to detect configuration changes
 */
async function checkAndUpdateReminderSchedule(): Promise<void> {
  try {
    const currentTime = await getConfiguredReminderTime();
    
    if (currentTime !== lastConfiguredReminderTime) {
      console.log(`[Jobs] Reminder time changed from ${lastConfiguredReminderTime} to ${currentTime}, rescheduling...`);
      await scheduleAppointmentReminderJob();
    }
  } catch (error) {
    console.error('[Jobs] Error checking reminder schedule:', error);
  }
}

/**
 * Initialize all scheduled jobs
 * All times are in Los Angeles timezone (PST/PDT)
 */
export async function initializeScheduledJobs(): Promise<void> {
  console.log('[Jobs] Initializing scheduled jobs (LA timezone)...');

  // Status Checker - Every 15 minutes (timezone doesn't matter for interval jobs)
  statusCheckerJob = cron.schedule('*/15 * * * *', runStatusChecker);
  console.log('[Jobs] StatusChecker scheduled: every 15 minutes');

  // Auto-Flag - Every hour (timezone doesn't matter for interval jobs)
  autoFlagJob = cron.schedule('0 * * * *', runAutoFlag);
  console.log('[Jobs] AutoFlag scheduled: every hour');

  // Reminders - Daily at 9 AM LA time
  reminderJob = cron.schedule('0 9 * * *', runReminders, {
    timezone: LA_TIMEZONE
  });
  console.log('[Jobs] Reminders scheduled: daily at 9 AM LA time');

  // Consent Expiration - Daily at 8 AM LA time
  consentExpirationJob = cron.schedule('0 8 * * *', runConsentExpirationCheck, {
    timezone: LA_TIMEZONE
  });
  console.log('[Jobs] ConsentExpiration scheduled: daily at 8 AM LA time');

  // Location Change Detection - Daily at 7 AM LA time
  locationChangeJob = cron.schedule('0 7 * * *', runLocationChangeDetection, {
    timezone: LA_TIMEZONE
  });
  console.log('[Jobs] LocationChange scheduled: daily at 7 AM LA time');

  // Appointment Reminders - Schedule at the configured time from database (LA timezone)
  try {
    await scheduleAppointmentReminderJob();
  } catch (err) {
    console.warn('[Jobs] Failed to schedule appointment reminders, will retry on next check:', err);
  }

  // Check for reminder time changes every 15 minutes (reduced from every minute)
  reminderTimeCheckJob = cron.schedule('*/15 * * * *', checkAndUpdateReminderSchedule);
  console.log('[Jobs] ReminderTimeCheck scheduled: every 15 minutes');

  // Recall Messages - Daily at 10 AM LA time
  recallMessageJob = cron.schedule('0 10 * * *', runRecallMessages, {
    timezone: LA_TIMEZONE
  });
  console.log('[Jobs] RecallMessages scheduled: daily at 10 AM LA time');

  // Audit Log Archival - Monthly on the 1st at 2 AM LA time
  auditArchivalJob = cron.schedule('0 2 1 * *', runAuditArchival, {
    timezone: LA_TIMEZONE
  });
  console.log('[Jobs] AuditArchival scheduled: monthly on the 1st at 2 AM LA time');

  // SMS Queue Processor - Every 10 seconds
  // Processes pending SMS with rate limiting (8 msg/sec, up to 80 per cycle)
  smsQueueProcessorJob = cron.schedule('*/10 * * * * *', runSmsQueueProcessor);
  console.log('[Jobs] SmsQueueProcessor scheduled: every 10 seconds');

  // SMS Queue Cleanup - Daily at 3 AM LA time
  smsQueueCleanupJob = cron.schedule('0 3 * * *', runSmsQueueCleanup, {
    timezone: LA_TIMEZONE
  });
  console.log('[Jobs] SmsQueueCleanup scheduled: daily at 3 AM LA time');

  // Start the SMS processor watchdog for auto-healing
  startSmsWatchdog();

  console.log('[Jobs] All scheduled jobs initialized');
}

/**
 * Stop all scheduled jobs
 */
export function stopScheduledJobs(): void {
  console.log('[Jobs] Stopping scheduled jobs...');

  // Stop watchdog first to prevent it from restarting jobs while we're stopping
  stopSmsWatchdog();

  if (statusCheckerJob) {
    statusCheckerJob.stop();
    statusCheckerJob = null;
  }
  
  if (autoFlagJob) {
    autoFlagJob.stop();
    autoFlagJob = null;
  }
  
  if (reminderJob) {
    reminderJob.stop();
    reminderJob = null;
  }
  
  if (consentExpirationJob) {
    consentExpirationJob.stop();
    consentExpirationJob = null;
  }

  if (locationChangeJob) {
    locationChangeJob.stop();
    locationChangeJob = null;
  }

  if (appointmentReminderJob) {
    appointmentReminderJob.stop();
    appointmentReminderJob = null;
  }

  if (reminderTimeCheckJob) {
    reminderTimeCheckJob.stop();
    reminderTimeCheckJob = null;
  }

  if (recallMessageJob) {
    recallMessageJob.stop();
    recallMessageJob = null;
  }

  if (auditArchivalJob) {
    auditArchivalJob.stop();
    auditArchivalJob = null;
  }

  if (smsQueueProcessorJob) {
    smsQueueProcessorJob.stop();
    smsQueueProcessorJob = null;
  }

  if (smsQueueCleanupJob) {
    smsQueueCleanupJob.stop();
    smsQueueCleanupJob = null;
  }

  console.log('[Jobs] All scheduled jobs stopped');
}

/**
 * Manually trigger jobs (for testing/admin purposes)
 */
export const manualTriggers = {
  statusChecker: runStatusChecker,
  autoFlag: runAutoFlag,
  reminders: runReminders,
  consentExpiration: runConsentExpirationCheck,
  locationChange: runLocationChangeDetection,
  appointmentReminders: runAppointmentReminders,
  recallMessages: runRecallMessages,
  auditArchival: runAuditArchival,
  smsQueueProcessor: runSmsQueueProcessor,
  smsQueueCleanup: runSmsQueueCleanup,
};

/**
 * Get job status
 */
export function getJobStatus(): {
  statusChecker: boolean;
  autoFlag: boolean;
  reminders: boolean;
  consentExpiration: boolean;
  locationChange: boolean;
  appointmentReminders: boolean;
  recallMessages: boolean;
  auditArchival: boolean;
  smsQueueProcessor: boolean;
  smsQueueCleanup: boolean;
  configuredReminderTime: string | null;
  smsProcessorHealth: {
    lastRun: Date | null;
    lastResult: { processed: number; sent: number; failed: number } | null;
    isHealthy: boolean;
    secondsSinceLastRun: number | null;
  };
} {
  const now = new Date();
  const secondsSinceLastRun = lastSmsProcessorRun
    ? Math.floor((now.getTime() - lastSmsProcessorRun.getTime()) / 1000)
    : null;

  // Consider unhealthy if no run in last 30 seconds (should run every 10s)
  const isHealthy = secondsSinceLastRun !== null && secondsSinceLastRun < 30;

  return {
    statusChecker: statusCheckerJob !== null,
    autoFlag: autoFlagJob !== null,
    reminders: reminderJob !== null,
    consentExpiration: consentExpirationJob !== null,
    locationChange: locationChangeJob !== null,
    appointmentReminders: appointmentReminderJob !== null,
    recallMessages: recallMessageJob !== null,
    auditArchival: auditArchivalJob !== null,
    smsQueueProcessor: smsQueueProcessorJob !== null,
    smsQueueCleanup: smsQueueCleanupJob !== null,
    configuredReminderTime: lastConfiguredReminderTime,
    smsProcessorHealth: {
      lastRun: lastSmsProcessorRun,
      lastResult: lastSmsProcessorResult,
      isHealthy,
      secondsSinceLastRun,
    },
  };
}

/**
 * Restart all scheduled jobs (useful for recovery)
 */
export async function restartScheduledJobs(): Promise<void> {
  console.log('[Jobs] Restarting all scheduled jobs...');
  stopScheduledJobs();
  await initializeScheduledJobs();
  console.log('[Jobs] All scheduled jobs restarted');
}
