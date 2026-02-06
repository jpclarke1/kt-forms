/**
 * Visit Code Mappings for Pediatric Forms Management System
 * These codes determine which forms packet to send based on visit type
 */

export const WELL_VISIT_CODES = [
  'Newborn Visit',
  '1 Week Developmental Screening',
  '2 Week Developmental Screening',
  '1 Month Visit', '1M Visit', 'Newborn - 1M Visit', '1M ES', 'Newborn - 1M ES',
  '2 Month Visit', '2M Visit', '2M ES',
  '4 Month Visit', '4M Visit', '4M ES',
  '6 Month Visit', '6M Visit',
  '9 Month Visit', '9M Visit',
  '12 Month Visit', '12M Visit',
  '15 Month Visit', '15M Visit', 'EST 15 M', 'NEW15 M',
  '18 Month Visit', '18M Visit', '18M well',
  '2 Year Visit', '2Y Visit', 'EST 18M-2Y', 'NEW 18M-2Y',
  '30 Months Well Visit', '30M Well', '30M Visit',
  '3 Year Visit', '3Y Visit', 'EST 3-4 YR', 'NEW 3-4 YR',
  '4 Year Visit', '4Y Visit',
  '5-8 Year Visit', '5Y-8Y Visit', 'EST 5-8YR', 'NEW 5-8 YR',
  'EST 9-11YR', 'NEW 9-11YR',
  'EST 12-17Y', 'NEW 12-17Y',
  'EST 18-21Y', 'NEW 18-21Y',
  'ADULT WELL', 'WELLEST', 'SPORTS', 'IHA',
  'Est7-12 m', 'New 7-12 m', 'EST 0-6M', 'New-0-6 m', 'NEWBORN'
];

export const SICK_VISIT_CODES = [
  'SICK VIST', 'SICK VISIT', 'EST-SICK', 'WALKIN', 'NEWSICK',
  'TELEVST', 'NEWTELE', 'TELEFU',
  'F/U', 'PHFU',
  'ADULT SICK', 'ADULT F/U',
  'THLABS', 'ADDMEDFU', 'ADDEVAL', 'MED CHECK'
];

export const NO_FORMS_CODES = [
  'SHOT VISIT', 'Shot Visit', 'FLUSHOT', 'FLU SHOT',
  'COVIDBOS', 'COVID 1', 'COVID 2',
  'FORMS', 'FORMAPPT',
  'WEIGHT CK', 'Lead Test', 'TBREAD', 'TB TEST',
  'INTIALWT', 'WART TX', 'PREOP', 'TOMEET',
  'COURTESY', 'INHSLABS', '2ND OPIN', 'INGRNTN',
  'IDCONS', 'VISION', 'CIRCUMC', 'HOSPITAL',
  'NEXHEALTH', 'No Visit Type', 'Migrated'
];

// All visit codes combined for dropdown selection
export const ALL_VISIT_CODES = [
  ...WELL_VISIT_CODES,
  ...SICK_VISIT_CODES,
  ...NO_FORMS_CODES
].sort();

export type PacketType = 'full_well' | 'consents_only' | 'none';
export type VisitType = 'well_visit' | 'sick_visit' | 'no_forms';

export interface PacketDetermination {
  packetType: PacketType;
  visitType: VisitType;
  requiresConsent: boolean;
}

/**
 * Determines the packet type based on visit code and consent status
 * @param visitCode - The appointment visit code
 * @param lastConsentDate - Date of last valid consent, or null if none
 * @returns PacketDetermination with packet type and consent requirements
 */
export function determinePacketType(
  visitCode: string,
  lastConsentDate: Date | null
): PacketDetermination {
  const code = visitCode.toUpperCase().trim();

  // No forms needed for certain visit types
  if (NO_FORMS_CODES.some(c => code.includes(c.toUpperCase()))) {
    return { packetType: 'none', visitType: 'no_forms', requiresConsent: false };
  }

  // Check sick visits BEFORE well visits to avoid "SICK VIST" matching "VIST" pattern
  // Sick visit = consents only if expired
  if (SICK_VISIT_CODES.some(c => code.includes(c.toUpperCase()))) {
    const expired = isConsentExpired(lastConsentDate);
    return {
      packetType: expired ? 'consents_only' : 'none',
      visitType: 'sick_visit',
      requiresConsent: expired
    };
  }

  // Well visit = full packet with all forms
  if (WELL_VISIT_CODES.some(c => code.includes(c.toUpperCase()))) {
    return { packetType: 'full_well', visitType: 'well_visit', requiresConsent: true };
  }

  // Default to well visit for unknown codes
  return { packetType: 'full_well', visitType: 'well_visit', requiresConsent: true };
}

/**
 * Checks if consent has expired (365 days validity)
 * @param lastConsentDate - Date of last valid consent
 * @returns true if consent is expired or doesn't exist
 */
export function isConsentExpired(lastConsentDate: Date | null): boolean {
  if (!lastConsentDate) return true;
  const daysSince = (Date.now() - lastConsentDate.getTime()) / (1000 * 60 * 60 * 24);
  return daysSince >= 365;
}

/**
 * Calculates days until consent expires
 * @param lastConsentDate - Date of last valid consent
 * @returns Number of days until expiration, or -1 if already expired
 */
export function daysUntilConsentExpires(lastConsentDate: Date | null): number {
  if (!lastConsentDate) return -1;
  const expirationDate = new Date(lastConsentDate.getTime() + 365 * 24 * 60 * 60 * 1000);
  const daysRemaining = Math.ceil((expirationDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  return daysRemaining;
}

/**
 * Determines consent type based on patient age
 * @param dateOfBirth - Patient's date of birth (Date object or string)
 * @returns 'pediatric' if under 18, 'adult' otherwise
 */
export function getConsentType(dateOfBirth: Date | string): 'pediatric' | 'adult' {
  const age = calculateAgeRobust(dateOfBirth);
  return age < 18 ? 'pediatric' : 'adult';
}

/**
 * Robust age calculation that handles both Date objects and date strings.
 * Uses UTC methods to avoid timezone issues when the database returns dates as strings.
 *
 * This fixes a bug where "18 months old" patients were treated as "18 years old"
 * because the date parsing was timezone-sensitive.
 *
 * @param dateInput - Date object or date string (YYYY-MM-DD or MM/DD/YYYY format)
 * @returns Age in years
 */
function calculateAgeRobust(dateInput: Date | string | null | undefined): number {
  if (!dateInput) return 0;

  let year: number, month: number, day: number;

  if (dateInput instanceof Date) {
    if (isNaN(dateInput.getTime())) return 0;
    // Use UTC methods to avoid timezone issues
    year = dateInput.getUTCFullYear();
    month = dateInput.getUTCMonth();
    day = dateInput.getUTCDate();
  } else {
    // Parse string date
    const dateStr = String(dateInput);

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
 * Formats phone number to E.164 format
 * @param phone - Phone number in any format
 * @returns Phone number in E.164 format (+1XXXXXXXXXX)
 */
export function formatPhoneE164(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+${digits}`;
  }
  return phone; // Return as-is if format is unexpected
}

/**
 * Calculates patient age from date of birth
 * @param dateOfBirth - Patient's date of birth (Date object or string)
 * @returns Age in years
 */
export function calculateAge(dateOfBirth: Date | string): number {
  return calculateAgeRobust(dateOfBirth);
}
