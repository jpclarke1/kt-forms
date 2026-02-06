import * as db from '../db';
import { MessageTemplate, Location } from '../../drizzle/schema';
import { queueSms } from './smsQueueService';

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
import { format, addDays, startOfDay, endOfDay, differenceInDays } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

// Los Angeles timezone for all date calculations
const LA_TIMEZONE = 'America/Los_Angeles';

/**
 * Get the current date in LA timezone (start of day)
 */
function getTodayLA(): Date {
  const nowInLA = toZonedTime(new Date(), LA_TIMEZONE);
  return startOfDay(nowInLA);
}

/**
 * Convert a date to LA timezone and get start of day
 */
function toStartOfDayLA(date: Date): Date {
  const dateInLA = toZonedTime(date, LA_TIMEZONE);
  return startOfDay(dateInLA);
}
import { es } from 'date-fns/locale';

interface ReminderResult {
  sent: number;
  failed: number;
  skipped: number;
  errors: string[];
}

/**
 * Replace placeholders in template with actual values
 */
function replacePlaceholders(
  template: string,
  data: {
    patientName: string;
    patientFirstName: string;
    appointmentDate: Date;
    appointmentTime: string;
    location: string;
    locationAddress?: string;
    formLink?: string;
    daysUntil: number;
    visitType?: string;
    language: 'en' | 'es';
    clinicName: string;
    clinicPhoneNumber: string;
  }
): string {
  const dateFormat = data.language === 'es' 
    ? format(data.appointmentDate, "d 'de' MMMM 'de' yyyy", { locale: es })
    : format(data.appointmentDate, 'MMMM d, yyyy');

  let result = template
    .replace(/\[patient_name\]/g, data.patientName)
    .replace(/\[patient_first_name\]/g, data.patientFirstName)
    .replace(/\[appointment_date\]/g, dateFormat)
    .replace(/\[appointment_time\]/g, data.appointmentTime)
    .replace(/\[location\]/g, data.location)
    .replace(/\[location_address\]/g, data.locationAddress || data.location)
    .replace(/\[form_link\]/g, data.formLink || '')
    .replace(/\[days_until\]/g, data.daysUntil.toString())
    .replace(/\[visit_type\]/g, data.visitType || (data.language === 'es' ? 'Cita médica' : 'Medical Appointment'))
    .replace(/\[clinic_name\]/g, data.clinicName)
    .replace(/\[clinic_phone\]/g, data.clinicPhoneNumber);

  return result;
}

/**
 * Get the form link for an appointment
 */
async function getAppointmentFormLink(appointmentId: number): Promise<string | null> {
  const sessions = await db.getPatientFormSessionsByAppointmentId(appointmentId);
  if (sessions.length === 0) return null;
  
  // Get the most recent active session
  const activeSession = sessions.find(s => s.status !== 'expired');
  if (!activeSession) return null;
  
  // Build the form link URL
  const baseUrl = process.env.VITE_APP_URL || 'https://modulo.manus.space';
  return `${baseUrl}/forms/${activeSession.accessToken}`;
}

/**
 * Check if forms are completed for an appointment
 */
async function areFormsCompleted(appointmentId: number): Promise<boolean> {
  const sessions = await db.getPatientFormSessionsByAppointmentId(appointmentId);
  if (sessions.length === 0) return true; // No forms = considered complete
  
  // Check if any active session has incomplete forms
  for (const session of sessions) {
    if (session.status === 'pending' || session.status === 'in_progress') {
      return false;
    }
    // Note: 'expired' status is handled by the query filtering
  }
  
  return true;
}

/**
 * Send appointment reminders based on configured settings
 */
export async function sendAppointmentReminders(): Promise<ReminderResult> {
  const result: ReminderResult = {
    sent: 0,
    failed: 0,
    skipped: 0,
    errors: [],
  };

  try {
    // Get all reminder settings
    const allSettings = await db.getAllReminderSettings();
    const enabledSettings = allSettings.filter(s => s.settings.isEnabled);

    if (enabledSettings.length === 0) {
      console.log('[AppointmentReminders] No enabled reminder settings found');
      return result;
    }

    // Get all upcoming appointments
    const upcomingAppointments = await db.getUpcomingAppointmentsForReminders();

    for (const appointment of upcomingAppointments) {
      try {
        // Find applicable reminder settings (location-specific or global)
        const locationSettings = enabledSettings.find(s => s.settings.locationId === appointment.locationId);
        const globalSettings = enabledSettings.find(s => s.settings.locationId === null);
        const settings = locationSettings || globalSettings;

        if (!settings) {
          result.skipped++;
          continue;
        }

        // Parse reminder days (e.g., "3,2,1")
        const reminderDays = settings.settings.reminderDays.split(',').map((d: string) => parseInt(d.trim())).filter((d: number) => !isNaN(d));
        
        // Calculate days until appointment using LA timezone
        const appointmentDate = new Date(appointment.appointmentDate);
        const today = getTodayLA();
        const appointmentDayLA = toStartOfDayLA(appointmentDate);
        const daysUntil = differenceInDays(appointmentDayLA, today);
        
        console.log(`[AppointmentReminders] Checking appointment ${appointment.id}: date=${appointmentDate.toISOString()}, today=${today.toISOString()}, daysUntil=${daysUntil}, reminderDays=${reminderDays.join(',')}`);

        // Check if today is a reminder day
        if (!reminderDays.includes(daysUntil)) {
          result.skipped++;
          continue;
        }

        // Check if we already sent a reminder today for this appointment
        const existingReminder = await db.getAppointmentReminderForDate(appointment.id, today);
        if (existingReminder) {
          result.skipped++;
          continue;
        }

        // Get patient info
        const patient = await db.getPatientById(appointment.patientId);
        if (!patient) {
          result.skipped++;
          continue;
        }

        // Get primary contact with phone
        const contacts = await db.getContactsByPatientId(patient.id);
        const primaryContact = contacts.find((c: any) => c.isPrimary && c.phone) || contacts.find((c: any) => c.phone);
        if (!primaryContact?.phone) {
          result.skipped++;
          continue;
        }

        // Check if patient has opted out of SMS
        const isOptedOut = await db.isPatientOptedOut(patient.id);
        if (isOptedOut) {
          console.log(`[Reminder] Skipping patient ${patient.id} - opted out of SMS`);
          result.skipped++;
          continue;
        }

        // Check if forms are completed
        const formsCompleted = await areFormsCompleted(appointment.id);
        const formLink = formsCompleted ? null : await getAppointmentFormLink(appointment.id);

        // Get the appropriate template based on form status and language
        const patientLanguage = patient.preferredLanguage || 'en';
        let templateId: number | null = null;
        
        if (formsCompleted) {
          templateId = patientLanguage === 'es' 
            ? settings.settings.templateIdFormsCompleteEs 
            : settings.settings.templateIdFormsComplete;
        } else {
          templateId = patientLanguage === 'es'
            ? settings.settings.templateIdFormsIncompleteEs
            : settings.settings.templateIdFormsIncomplete;
        }

        // Get the template
        let template = templateId ? await db.getMessageTemplateById(templateId) : null;
        
        // Fall back to default template if not found
        if (!template) {
          const defaultTemplates = await db.getDefaultMessageTemplates();
          const templateType = formsCompleted ? 'appointment_reminder_forms_complete' : 'appointment_reminder_forms_incomplete';
          template = defaultTemplates.find((t: MessageTemplate) => t.type === templateType && t.language === patientLanguage) || null;
        }

        if (!template) {
          result.errors.push(`No template found for appointment ${appointment.id}`);
          result.failed++;
          continue;
        }

        // Get location info
        const location = appointment.locationId ? await db.getLocationById(appointment.locationId) : null;
        const visitType = appointment.visitTypeId ? await db.getVisitTypeById(appointment.visitTypeId) : null;
        
        // Get clinic settings
        const clinicSettings = await db.getClinicSettings();

        // Build message
        const message = replacePlaceholders(template.content, {
          patientName: `${patient.firstName} ${patient.lastName}`,
          patientFirstName: patient.firstName,
          appointmentDate: appointmentDate,
          appointmentTime: appointment.appointmentTime || '9:00 AM',
          location: location?.name || 'Our office',
          locationAddress: formatLocationAddress(location) || undefined,
          formLink: formLink || undefined,
          daysUntil: daysUntil,
          visitType: visitType?.name || undefined,
          language: patientLanguage as 'en' | 'es',
          clinicName: clinicSettings.clinicName,
          clinicPhoneNumber: clinicSettings.clinicPhoneNumber,
        });

        // Queue SMS for rate-limited delivery
        const queueResult = await queueSms({
          phoneNumber: primaryContact.phone,
          message: message,
          priority: 4, // Higher priority for appointment reminders
          patientId: patient.id,
          appointmentId: appointment.id,
          messageType: 'reminder',
        });

        if (queueResult.success) {
          // Save the sent message to the messages table for chat history
          await db.saveMessage({
            externalId: `queued:${queueResult.queueItemId}`,
            patientId: patient.id,
            contactId: primaryContact.id,
            phoneNumber: primaryContact.phone,
            direction: 'outbound',
            content: message,
            status: 'pending', // Will be updated when actually sent
            sentByUserId: null,
            sentByUserName: 'Automated Reminder',
            timestamp: new Date(),
          });

          // Record the sent message in automations tracking
          await db.recordSentMessage({
            patientId: patient.id,
            appointmentId: appointment.id,
            templateId: template.id,
            messageType: 'appointment_reminder',
            content: message,
            phoneNumber: primaryContact.phone,
            status: 'pending',
            externalMessageId: `queued:${queueResult.queueItemId}`,
          });

          result.sent++;
        } else {
          result.errors.push(`Failed to queue reminder for appointment ${appointment.id}: ${queueResult.error}`);
          result.failed++;
        }
      } catch (error: any) {
        result.errors.push(`Error processing appointment ${appointment.id}: ${error.message}`);
        result.failed++;
      }
    }

    console.log(`[AppointmentReminders] Completed: sent=${result.sent}, failed=${result.failed}, skipped=${result.skipped}`);
    return result;
  } catch (error: any) {
    console.error('[AppointmentReminders] Job failed:', error);
    result.errors.push(`Job failed: ${error.message}`);
    return result;
  }
}

/**
 * Send recall campaign messages
 */
export async function sendRecallMessages(): Promise<ReminderResult> {
  const result: ReminderResult = {
    sent: 0,
    failed: 0,
    skipped: 0,
    errors: [],
  };

  try {
    // Get all active recall campaigns
    const campaigns = await db.getActiveRecallCampaigns();

    for (const campaign of campaigns) {
      // Get patients in this campaign that need messages
      const campaignPatients = await db.getRecallCampaignPatients(campaign.id);
      const pendingPatients = campaignPatients.filter(cp => 
        cp.campaignPatient.status === 'pending' && 
        cp.campaignPatient.attemptsCount < campaign.maxAttempts
      );

      for (const cp of pendingPatients) {
        try {
          // Check if enough time has passed since last attempt
          if (cp.campaignPatient.lastSentAt && campaign.frequencyDays) {
            const daysSinceLastAttempt = differenceInDays(new Date(), new Date(cp.campaignPatient.lastSentAt));
            if (daysSinceLastAttempt < campaign.frequencyDays) {
              result.skipped++;
              continue;
            }
          }

          // Get patient info
          const patient = await db.getPatientById(cp.campaignPatient.patientId);
          if (!patient) {
            result.skipped++;
            continue;
          }

          // Get primary contact with phone
          const contacts = await db.getContactsByPatientId(patient.id);
          const primaryContact = contacts.find((c: any) => c.isPrimary && c.phone) || contacts.find((c: any) => c.phone);
          if (!primaryContact?.phone) {
            result.skipped++;
            continue;
          }

          // Check if patient has opted out of SMS
          const isOptedOut = await db.isPatientOptedOut(patient.id);
          if (isOptedOut) {
            console.log(`[Recall] Skipping patient ${patient.id} - opted out of SMS`);
            result.skipped++;
            continue;
          }

          // Get the appropriate template
          const patientLanguage = patient.preferredLanguage || 'en';
          const templateId = patientLanguage === 'es' ? campaign.templateIdEs : campaign.templateId;
          
          let template = templateId ? await db.getMessageTemplateById(templateId) : null;
          
          if (!template) {
            result.errors.push(`No template found for campaign ${campaign.id}`);
            result.failed++;
            continue;
          }

          // Get clinic settings and location for placeholder replacement
          const clinicSettings = await db.getClinicSettings();

          // Get the first location from the campaign if specified (for [location] tag)
          let location: Location | null | undefined = null;
          if (campaign.locationIds) {
            try {
              const locationIds = JSON.parse(campaign.locationIds) as number[];
              if (locationIds.length > 0) {
                location = await db.getLocationById(locationIds[0]);
              }
            } catch {
              // Invalid JSON, ignore
            }
          }

          // Build message with all standard placeholders
          const message = template.content
            .replace(/\[patient_name\]/g, `${patient.firstName} ${patient.lastName}`)
            .replace(/\[patient_first_name\]/g, patient.firstName)
            .replace(/\[clinic_name\]/g, clinicSettings.clinicName || '')
            .replace(/\[clinic_phone\]/g, clinicSettings.clinicPhoneNumber || '')
            .replace(/\[location\]/g, location?.name || clinicSettings.clinicName || '')
            .replace(/\[location_address\]/g, formatLocationAddress(location) || '');

          // Queue SMS for rate-limited delivery
          const queueResult = await queueSms({
            phoneNumber: primaryContact.phone,
            message: message,
            priority: 6, // Lower priority for recall messages (not time-sensitive)
            patientId: patient.id,
            messageType: 'recall',
          });

          if (queueResult.success) {
            // Save the sent message to the messages table for chat history
            await db.saveMessage({
              externalId: `queued:${queueResult.queueItemId}`,
              patientId: patient.id,
              contactId: primaryContact.id,
              phoneNumber: primaryContact.phone,
              direction: 'outbound',
              content: message,
              status: 'pending', // Will be updated when actually sent
              sentByUserId: null,
              sentByUserName: `Recall: ${campaign.name}`,
              timestamp: new Date(),
            });

            // Record the sent message
            await db.recordSentMessage({
              patientId: cp.campaignPatient.patientId,
              campaignId: campaign.id,
              templateId: template.id,
              messageType: 'recall',
              content: message,
              phoneNumber: primaryContact.phone,
              status: 'pending',
              externalMessageId: `queued:${queueResult.queueItemId}`,
            });

            // Update campaign patient status
            await db.updateRecallCampaignPatient(cp.campaignPatient.id, {
              status: 'sent',
              attemptsCount: cp.campaignPatient.attemptsCount + 1,
              lastSentAt: new Date(),
            });

            result.sent++;
          } else {
            result.errors.push(`Failed to queue recall for patient ${cp.campaignPatient.patientId}: ${queueResult.error}`);
            result.failed++;
          }
        } catch (error: any) {
          result.errors.push(`Error processing recall patient ${cp.campaignPatient.patientId}: ${error.message}`);
          result.failed++;
        }
      }
    }

    console.log(`[RecallMessages] Completed: sent=${result.sent}, failed=${result.failed}, skipped=${result.skipped}`);
    return result;
  } catch (error: any) {
    console.error('[RecallMessages] Job failed:', error);
    result.errors.push(`Job failed: ${error.message}`);
    return result;
  }
}
