import * as db from '../db';
import { notifyOwner } from '../_core/notification';
import { getConsentType, daysUntilConsentExpires, isConsentExpired } from '../../shared/visitCodes';
import { ConsentHistory, Patient } from '../../drizzle/schema';

interface ConsentValidityResult {
  isValid: boolean;
  daysRemaining: number;
  lastConsentDate: Date | null;
  expiresAt: Date | null;
}

interface ExpiringConsent {
  consent: ConsentHistory;
  patient: Patient;
  daysRemaining: number;
}

/**
 * ConsentService - Handles consent validity checking and expiration tracking
 */
export class ConsentService {
  /**
   * Check if a patient's consent is valid
   */
  async checkConsentValidity(
    patientId: number,
    consentType?: ConsentHistory['consentType']
  ): Promise<ConsentValidityResult> {
    const patient = await db.getPatientById(patientId);
    if (!patient) {
      throw new Error('Patient not found');
    }

    // Determine consent type based on age if not provided
    // Pass dateOfBirth directly - getConsentType handles both Date and string types
    const effectiveConsentType = consentType || getConsentType(patient.dateOfBirth);
    
    const latestConsent = await db.getLatestConsent(patientId, effectiveConsentType);

    if (!latestConsent) {
      return {
        isValid: false,
        daysRemaining: -1,
        lastConsentDate: null,
        expiresAt: null,
      };
    }

    const daysRemaining = daysUntilConsentExpires(latestConsent.signedAt);
    const isValid = daysRemaining > 0;

    return {
      isValid,
      daysRemaining,
      lastConsentDate: latestConsent.signedAt,
      expiresAt: latestConsent.expiresAt,
    };
  }

  /**
   * Get all consents expiring within specified days
   */
  async getExpiringConsents(daysUntilExpiration: number = 30): Promise<ExpiringConsent[]> {
    const expiringConsents = await db.getExpiringConsents(daysUntilExpiration);

    return expiringConsents.map(item => ({
      consent: item,
      patient: item.patient,
      daysRemaining: daysUntilConsentExpires(item.signedAt),
    }));
  }

  /**
   * Record a new consent for a patient
   */
  async recordConsent(
    patientId: number,
    consentType: ConsentHistory['consentType'],
    signNowDocumentId?: string
  ): Promise<ConsentHistory> {
    const signedAt = new Date();
    const expiresAt = new Date(signedAt.getTime() + 365 * 24 * 60 * 60 * 1000);

    // Invalidate any existing valid consents of the same type
    const existingConsents = await db.getConsentsByPatientId(patientId);
    for (const consent of existingConsents) {
      if (consent.consentType === consentType && consent.isValid) {
        await db.invalidateConsent(consent.id);
      }
    }

    // Create new consent record
    const newConsent = await db.createConsent({
      patientId,
      consentType,
      signedAt,
      expiresAt,
      signNowDocumentId: signNowDocumentId || null,
      isValid: true,
    });

    return newConsent;
  }

  /**
   * Get consent history for a patient
   */
  async getConsentHistory(patientId: number): Promise<ConsentHistory[]> {
    return db.getConsentsByPatientId(patientId);
  }

  /**
   * Check and notify about expiring consents
   * Called by scheduled job - notifies owner for consents expiring within 7 days
   */
  async checkAndNotifyExpiringConsents(): Promise<number> {
    const expiringConsents = await this.getExpiringConsents(7); // Only check consents expiring within 7 days
    let notificationCount = 0;

    for (const { consent, patient, daysRemaining } of expiringConsents) {
      // Notify owner for consents expiring within 7 days
      await notifyOwner({
        title: 'Consent Expiring Soon',
        content: `${consent.consentType} consent for ${patient.firstName} ${patient.lastName} expires in ${daysRemaining} days. Please ensure patient completes new consent forms.`,
      });
      notificationCount++;
    }

    return notificationCount;
  }

  /**
   * Get consent status summary for a patient
   */
  async getConsentSummary(patientId: number): Promise<{
    hasValidConsent: boolean;
    consentType: 'pediatric' | 'adult';
    consents: Array<{
      type: ConsentHistory['consentType'];
      isValid: boolean;
      daysRemaining: number;
      signedAt: Date | null;
      expiresAt: Date | null;
    }>;
  }> {
    const patient = await db.getPatientById(patientId);
    if (!patient) {
      throw new Error('Patient not found');
    }

    // Pass dateOfBirth directly - getConsentType handles both Date and string types
    const consentType = getConsentType(patient.dateOfBirth);
    const allConsents = await db.getConsentsByPatientId(patientId);

    // Group by consent type and get latest valid for each
    const consentTypes: ConsentHistory['consentType'][] = ['pediatric', 'adult', 'hipaa', 'financial', 'treatment'];
    const consentSummary = consentTypes.map(type => {
      const latestOfType = allConsents
        .filter(c => c.consentType === type)
        .sort((a, b) => new Date(b.signedAt).getTime() - new Date(a.signedAt).getTime())[0];

      if (!latestOfType) {
        return {
          type,
          isValid: false,
          daysRemaining: -1,
          signedAt: null,
          expiresAt: null,
        };
      }

      const daysRemaining = daysUntilConsentExpires(latestOfType.signedAt);
      return {
        type,
        isValid: latestOfType.isValid && daysRemaining > 0,
        daysRemaining,
        signedAt: latestOfType.signedAt,
        expiresAt: latestOfType.expiresAt,
      };
    });

    // Check if the primary consent type is valid
    const primaryConsent = consentSummary.find(c => c.type === consentType);
    const hasValidConsent = primaryConsent?.isValid || false;

    return {
      hasValidConsent,
      consentType,
      consents: consentSummary,
    };
  }
}

// Export singleton instance
export const consentService = new ConsentService();
