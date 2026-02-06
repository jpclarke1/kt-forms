import {
  determinePacketType,
  PacketType,
  getConsentType,
  formatPhoneE164,
  PacketDetermination
} from '../../shared/visitCodes';
import { Location } from '../../drizzle/schema';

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
// SignNow integration removed - using internal document system
import { queueSms } from './smsQueueService';
import { sendFormLinkEmail } from './emailService';
import * as db from '../db';
import { notifyOwner } from '../_core/notification';
import { Patient, Appointment, ContactInformation, FormsSent, ConsentHistory } from '../../drizzle/schema';
import { v4 as uuidv4 } from 'uuid';

interface SendFormsInput {
  patient: Patient;
  appointment: Appointment;
  contactInfo: ContactInformation;
  language: 'en' | 'es';
  sendVia: 'email' | 'sms' | 'both';
}

interface SendFormsResult {
  success: boolean;
  formsSentId?: number;
  packetType: PacketType;
  formSessionId?: number;
  formLink?: string;
  smsMessageId?: string;
  emailMessageId?: string;
  error?: string;
}

interface FormStatusResult {
  id: number;
  status: FormsSent['status'];
  viewedAt?: Date | null;
  completedAt?: Date | null;
  completionProgress?: {
    completedDocuments: number;
    totalDocuments: number;
  };
}

/**
 * FormsService - Handles all forms-related business logic
 * Now uses internal document system instead of SignNow
 */
export class FormsService {
  /**
   * Check if patient has valid consent
   */
  private async hasValidConsent(patientId: number): Promise<boolean> {
    const consents = await db.getConsentsByPatientId(patientId);
    const now = new Date();
    return consents.some(c => c.isValid && c.expiresAt && new Date(c.expiresAt) > now);
  }

  /**
   * Determine packet type based on visit code and consent status
   */
  async determinePacketType(
    patient: Patient,
    visitCode: string
  ): Promise<PacketDetermination> {
    // Get last consent date for the patient
    const consents = await db.getConsentsByPatientId(patient.id);
    const validConsent = consents.find(c => c.isValid && c.expiresAt && new Date(c.expiresAt) > new Date());
    const lastConsentDate = validConsent?.signedAt ? new Date(validConsent.signedAt) : null;
    
    // Determine packet type based on visit code and consent status
    return determinePacketType(visitCode, lastConsentDate);
  }

  /**
   * Send forms to patient using internal document system
   */
  async sendForms(input: SendFormsInput): Promise<SendFormsResult> {
    const { patient, appointment, contactInfo, language, sendVia } = input;

    try {
      // Get visit type to check category
      const visitType = await db.getVisitTypeByCode(appointment.visitCode);
      if (!visitType) {
        return {
          success: false,
          packetType: 'none',
          error: 'Visit type not found',
        };
      }

      // Check if consent is expired - applies to ALL visit types
      const hasValidConsent = await this.hasValidConsent(patient.id);
      
      // Determine packet type based on visit category and consent status
      let documentGroupId: number | null = null;
      let consentGroupId: number | null = null;
      let packetType: PacketType = 'none';

      // Get consent group if consent is expired (for ANY visit type including shots)
      // Use patient DOB to get age-appropriate consent group (pediatric vs adult)
      // Pass dateOfBirth directly - function handles both Date and string types
      if (!hasValidConsent) {
        const consentGroup = await db.getConsentDocumentGroup(patient.dateOfBirth || null);
        if (consentGroup) {
          consentGroupId = consentGroup.id;
        }
      }

      // For shot visits - ONLY consent forms if due (no other forms)
      // There is no such thing as "no forms" if consents are due
      if (visitType.category === 'no_forms' || visitType.category === 'shot_visit') {
        if (hasValidConsent) {
          // Consents are current - truly no forms needed
          return {
            success: true,
            packetType: 'none',
            formsSentId: undefined,
          };
        } else if (consentGroupId) {
          // Consents are due - send consent forms even for shot visits
          documentGroupId = consentGroupId;
          packetType = 'consents_only';
        } else {
          // No consent group configured for this age group
          return {
            success: false,
            packetType: 'consents_only',
            error: 'Annual consents are due but no consent document group is configured for this patient\'s age group.',
          };
        }
      }
      // For sick visits - ONLY consent forms if due, no other forms
      else if (visitType.category === 'sick_visit') {
        if (hasValidConsent) {
          // No forms needed for sick visit with valid consent
          return {
            success: true,
            packetType: 'none',
            formsSentId: undefined,
          };
        } else if (consentGroupId) {
          // Send consent forms only for sick visit
          documentGroupId = consentGroupId;
          packetType = 'consents_only';
        } else {
          return {
            success: false,
            packetType: 'consents_only',
            error: 'Annual consents are due but no consent document group is configured for this patient\'s age group.',
          };
        }
      } else {
        // For well visits and other types, get the standard form packet
        // Pass patient DOB to filter by age group (pediatric vs adult)
        // Pass dateOfBirth directly - function handles both Date and string types
        const formPackets = await db.getFormPacketsByVisitType(visitType.id, patient.dateOfBirth || null);

        // Smart packet selection: prefer packet matching the requested language,
        // then fall back to default packet, then fall back to first packet
        let packet = formPackets.find(p => p.documentGroup?.language === language);
        if (!packet) {
          packet = formPackets.find(p => p.isDefault);
        }
        if (!packet) {
          // Last resort: prefer English over Spanish if no match
          packet = formPackets.find(p => p.documentGroup?.language === 'en') || formPackets[0];
        }

        // DEBUG: Log form packet and document group details for troubleshooting
        console.log('[FormsService DEBUG] Visit type:', {
          code: appointment.visitCode,
          id: visitType.id,
          name: visitType.name,
          category: visitType.category,
        });
        console.log('[FormsService DEBUG] Form packets found:', formPackets.length,
          formPackets.map(p => ({ id: p.id, lang: p.documentGroup?.language, isDefault: p.isDefault })));
        if (packet) {
          console.log('[FormsService DEBUG] Selected packet:', {
            packetId: packet.id,
            documentGroupId: packet.documentGroupId,
            documentGroupName: packet.documentGroup?.name,
            documentGroupLanguage: packet.documentGroup?.language,
            isDefault: packet.isDefault,
          });
        }
        console.log('[FormsService DEBUG] Input language from user:', language);

        if (packet) {
          documentGroupId = packet.documentGroupId;
          packetType = !hasValidConsent && consentGroupId ? 'full_well' : 'full_well';
        } else if (!hasValidConsent && consentGroupId) {
          // No form packet but consent is due - send consent forms only
          documentGroupId = consentGroupId;
          packetType = 'consents_only';
        } else {
          return {
            success: false,
            packetType: 'none',
            error: 'No form packet found for this visit type',
          };
        }
      }

      if (!documentGroupId) {
        return {
          success: false,
          packetType: 'none',
          error: 'No document group determined for this visit',
        };
      }

      // Create patient form session
      const patientName = `${patient.firstName} ${patient.lastName}`;
      const appointmentDateStr = new Date(appointment.appointmentDate).toLocaleDateString();
      
      // Generate access token
      const accessToken = uuidv4().replace(/-/g, '') + uuidv4().replace(/-/g, '').slice(0, 32);
      
      const session = await db.createPatientFormSession({
        patientId: patient.id,
        documentGroupId,
        appointmentId: appointment.id,
        accessToken,
        status: 'pending',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      });

      // Generate form link
      const baseUrl = process.env.VITE_APP_URL || 'https://forms.example.com';
      const formLink = `${baseUrl}/forms/${session.accessToken}`;

      // Create forms_sent record
      const formsSent = await db.createFormsSent({
        patientId: patient.id,
        appointmentId: appointment.id,
        packetType: packetType,
        language,
        status: 'sent',
        sentVia: sendVia,
        signNowDocumentGroupId: null, // No longer using SignNow
        signNowInviteId: null,
        signNowInviteLink: formLink, // Store our internal form link here
        flagged: false,
        reminderCount: 0,
        sentAt: new Date(),
      });

      // Send SMS if requested
      let smsMessageId = '';
      if (contactInfo.phone && (sendVia === 'sms' || sendVia === 'both')) {
        const formattedPhone = formatPhoneE164(contactInfo.phone);

        // Get clinic settings for SMS template
        const clinicSettings = await db.getClinicSettings();

        // Get location info for placeholders
        const location = appointment.locationId ? await db.getLocationById(appointment.locationId) : null;

        // DEBUG: Log location data for troubleshooting placeholder substitution
        console.log('[FormsService DEBUG] Location placeholder data:', {
          appointmentId: appointment.id,
          appointmentLocationId: appointment.locationId,
          locationFound: !!location,
          locationName: location?.name || null,
          locationAddress: location?.address || null,
          locationCity: location?.city || null,
          locationState: location?.state || null,
          locationZipCode: location?.zipCode || null,
          formattedAddress: formatLocationAddress(location),
        });

        // Get the SMS template based on patient's preferred language
        const smsTemplate = language === 'es'
          ? (clinicSettings as any).formsMessageTemplateEs || 'Hola [patient_first_name], por favor complete sus formularios médicos. Haga clic aquí: [form_link]'
          : (clinicSettings as any).formsMessageTemplateEn || 'Hi [patient_first_name], please complete your medical forms. Click here: [form_link]';

        // Format appointment date for SMS
        const appointmentDate = new Date(appointment.appointmentDate);
        const formattedDate = appointmentDate.toLocaleDateString(language === 'es' ? 'es-US' : 'en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        // Use the appointmentTime field if available, otherwise fall back to extracting from date
        const formattedTime = appointment.appointmentTime || appointmentDate.toLocaleTimeString(language === 'es' ? 'es-US' : 'en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        });

        // DEBUG: Log template before substitution
        console.log('[FormsService DEBUG] SMS Template before substitution:', smsTemplate);
        console.log('[FormsService DEBUG] Template contains [location]:', smsTemplate.includes('[location]'));
        console.log('[FormsService DEBUG] Template contains [location_address]:', smsTemplate.includes('[location_address]'));

        // Replace placeholders in the SMS template
        const smsMessage = smsTemplate
          .replace(/\[patient_name\]/g, patientName)
          .replace(/\[patient_first_name\]/g, patient.firstName)
          .replace(/\[appointment_date\]/g, formattedDate)
          .replace(/\[appointment_time\]/g, formattedTime)
          .replace(/\[form_link\]/g, formLink)
          .replace(/\[clinic_name\]/g, clinicSettings.clinicName || '')
          .replace(/\[clinic_phone\]/g, clinicSettings.clinicPhoneNumber || '')
          .replace(/\[clinic_email\]/g, clinicSettings.clinicEmail || '')
          .replace(/\[location\]/g, location?.name || clinicSettings.clinicName || '')
          .replace(/\[location_address\]/g, formatLocationAddress(location));

        // DEBUG: Log message after substitution
        console.log('[FormsService DEBUG] SMS Message after substitution:', smsMessage);

        // Queue the SMS for rate-limited delivery
        const queueResult = await queueSms({
          phoneNumber: formattedPhone,
          message: smsMessage,
          priority: 3, // Higher priority for initial form sends
          patientId: patient.id,
          formsSentId: formsSent.id,
          appointmentId: appointment.id,
          messageType: 'form_link',
        });

        if (queueResult.success) {
          smsMessageId = `queued:${queueResult.queueItemId}`;

          // Track SMS delivery as pending (will be updated when actually sent)
          await db.createSmsDelivery({
            formsSentId: formsSent.id,
            phoneNumber: formattedPhone,
            messageType: 'initial',
            gotoMessageId: '',
            status: 'pending',
            sentAt: new Date(),
          });
        } else {
          console.error('[FormsService] SMS queue failed:', queueResult.error);
          // Track failed SMS delivery
          await db.createSmsDelivery({
            formsSentId: formsSent.id,
            phoneNumber: formattedPhone,
            messageType: 'initial',
            gotoMessageId: '',
            status: 'failed',
            sentAt: new Date(),
          });
          // If SMS was the only delivery method, return error
          if (sendVia === 'sms') {
            return {
              success: false,
              packetType,
              error: `SMS failed to queue: ${queueResult.error}`,
            };
          }
        }
      }

      // Send email if requested
      let emailMessageId = '';
      if (contactInfo.email && (sendVia === 'email' || sendVia === 'both')) {
        // Get clinic settings for email template
        const clinicSettings = await db.getClinicSettings();

        // Get location info for placeholders
        const location = appointment.locationId ? await db.getLocationById(appointment.locationId) : null;

        // DEBUG: Log location data for email placeholder substitution
        console.log('[FormsService DEBUG] Email location data:', {
          appointmentId: appointment.id,
          appointmentLocationId: appointment.locationId,
          locationFound: !!location,
          locationName: location?.name || null,
          formattedAddress: formatLocationAddress(location),
        });

        // Format appointment date for email
        const appointmentDate = new Date(appointment.appointmentDate);
        const formattedDate = appointmentDate.toLocaleDateString('en-US', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        const formattedTime = appointmentDate.toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        });

        const emailResult = await sendFormLinkEmail(
          contactInfo.email,
          language,
          {
            patientName,
            patientFirstName: patient.firstName,
            appointmentDate: formattedDate,
            appointmentTime: formattedTime,
            formLink,
            clinicName: clinicSettings.clinicName,
            clinicPhone: clinicSettings.clinicPhoneNumber,
            clinicEmail: clinicSettings.clinicEmail || undefined,
            location: location?.name || undefined,
            locationAddress: formatLocationAddress(location) || undefined,
          }
        );

        if (emailResult.success && emailResult.messageId) {
          emailMessageId = emailResult.messageId;
          console.log('[FormsService] Email sent successfully:', emailResult.messageId);
        } else if (!emailResult.success) {
          console.warn('[FormsService] Email sending failed:', emailResult.error);
          // Don't fail the whole operation if email fails but SMS succeeded
        }
      }

      return {
        success: true,
        formsSentId: formsSent.id,
        packetType: packetType,
        formSessionId: session.id,
        formLink,
        smsMessageId,
        emailMessageId,
      };
    } catch (error: any) {
      console.error('[FormsService] Failed to send forms:', error);
      return {
        success: false,
        packetType: 'none',
        error: error.message || 'Failed to send forms',
      };
    }
  }

  /**
   * Check form status from internal system
   */
  async checkFormStatus(formsSentId: number): Promise<FormStatusResult> {
    const form = await db.getFormsSentById(formsSentId);
    if (!form) {
      throw new Error('Form not found');
    }

    const result: FormStatusResult = {
      id: form.id,
      status: form.status,
      viewedAt: form.viewedAt,
      completedAt: form.completedAt,
    };

    // For now, we rely on the form status in the forms_sent table
    // Form session tracking can be implemented later
    result.completionProgress = {
      completedDocuments: form.status === 'completed' ? 1 : 0,
      totalDocuments: 1,
    };

    return result;
  }

  /**
   * Auto-flag incomplete forms based on criteria
   */
  async flagIncomplete(): Promise<number> {
    const formsToFlag = await db.getFormsNeedingAutoFlag();
    let flaggedCount = 0;

    for (const form of formsToFlag) {
      await db.toggleFormFlag(
        form.id,
        true,
        'Auto-flagged: Forms incomplete for more than 24 hours'
      );
      flaggedCount++;
    }

    return flaggedCount;
  }

  /**
   * Send reminder for incomplete forms
   */
  async sendReminder(formsSentId: number): Promise<{ success: boolean; error?: string }> {
    const form = await db.getFormsSentById(formsSentId);
    if (!form) {
      return { success: false, error: 'Form not found' };
    }

    // Get patient and contact info
    const patient = await db.getPatientById(form.patientId);
    if (!patient) {
      return { success: false, error: 'Patient not found' };
    }

    const contacts = await db.getContactsByPatientId(patient.id);
    const primaryContact = contacts.find((c: any) => c.isPrimary) || contacts[0];
    if (!primaryContact?.phone) {
      return { success: false, error: 'No phone number available' };
    }

    try {
      const formattedPhone = formatPhoneE164(primaryContact.phone);
      const patientName = `${patient.firstName} ${patient.lastName}`;

      // Use the stored form link
      const formLink = form.signNowInviteLink || `https://forms.example.com/${form.id}`;

      // Get appointment date for reminder
      const appointment = form.appointmentId ? await db.getAppointmentById(form.appointmentId) : null;

      // Get clinic settings for SMS template
      const clinicSettings = await db.getClinicSettings();
      const language = form.language || patient.preferredLanguage || 'en';

      // Get location info for placeholders
      const location = appointment?.locationId ? await db.getLocationById(appointment.locationId) : null;

      // Get the SMS template based on patient's preferred language
      const smsTemplate = language === 'es'
        ? (clinicSettings as any).formsMessageTemplateEs || 'Hola [patient_first_name], por favor complete sus formularios médicos. Haga clic aquí: [form_link]'
        : (clinicSettings as any).formsMessageTemplateEn || 'Hi [patient_first_name], please complete your medical forms. Click here: [form_link]';

      // Format appointment date for SMS
      let formattedDate = '';
      let formattedTime = '';
      if (appointment?.appointmentDate) {
        const appointmentDate = new Date(appointment.appointmentDate);
        formattedDate = appointmentDate.toLocaleDateString(language === 'es' ? 'es-US' : 'en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        formattedTime = appointmentDate.toLocaleTimeString(language === 'es' ? 'es-US' : 'en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        });
      }

      // Replace placeholders in the SMS template
      const smsMessage = smsTemplate
        .replace(/\[patient_name\]/g, patientName)
        .replace(/\[patient_first_name\]/g, patient.firstName)
        .replace(/\[appointment_date\]/g, formattedDate)
        .replace(/\[appointment_time\]/g, formattedTime)
        .replace(/\[form_link\]/g, formLink)
        .replace(/\[clinic_name\]/g, clinicSettings.clinicName || '')
        .replace(/\[clinic_phone\]/g, clinicSettings.clinicPhoneNumber || '')
        .replace(/\[clinic_email\]/g, clinicSettings.clinicEmail || '')
        .replace(/\[location\]/g, location?.name || clinicSettings.clinicName || '')
        .replace(/\[location_address\]/g, formatLocationAddress(location));

      // Queue the SMS for rate-limited delivery
      const queueResult = await queueSms({
        phoneNumber: formattedPhone,
        message: smsMessage,
        priority: 5, // Normal priority for reminders
        patientId: patient.id,
        formsSentId: form.id,
        appointmentId: form.appointmentId || undefined,
        messageType: 'reminder',
      });

      if (!queueResult.success) {
        console.error('[FormsService] Reminder SMS queue failed:', queueResult.error);
        // Track failed SMS delivery
        await db.createSmsDelivery({
          formsSentId: form.id,
          phoneNumber: formattedPhone,
          messageType: 'reminder',
          gotoMessageId: '',
          status: 'failed',
          sentAt: new Date(),
        });
        return { success: false, error: `SMS queue failed: ${queueResult.error}` };
      }

      // Track SMS delivery as pending
      await db.createSmsDelivery({
        formsSentId: form.id,
        phoneNumber: formattedPhone,
        messageType: 'reminder',
        gotoMessageId: '',
        status: 'pending',
        sentAt: new Date(),
      });

      // Increment reminder count
      await db.incrementReminderCount(formsSentId);

      return { success: true };
    } catch (error: any) {
      console.error('[FormsService] Failed to send reminder:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Send reminders for all incomplete forms that need them
   */
  async sendReminders(): Promise<number> {
    const formsNeedingReminder = await db.getFormsNeedingReminder();
    let remindersSent = 0;

    for (const form of formsNeedingReminder) {
      const result = await this.sendReminder(form.id);
      if (result.success) {
        remindersSent++;
      }
    }

    return remindersSent;
  }

  /**
   * Cancel pending forms
   */
  async cancelForms(formsSentId: number): Promise<{ success: boolean; error?: string }> {
    const form = await db.getFormsSentById(formsSentId);
    if (!form) {
      return { success: false, error: 'Form not found' };
    }

    try {
      // Update form status to flagged (closest to cancelled)
      await db.updateFormStatus(formsSentId, 'flagged');

      return { success: true };
    } catch (error: any) {
      console.error('[FormsService] Failed to cancel forms:', error);
      return { success: false, error: error.message };
    }
  }
}

// Export singleton instance
export const formsService = new FormsService();
