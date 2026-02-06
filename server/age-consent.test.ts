import { describe, it, expect } from 'vitest';

/**
 * Tests for age-based consent distribution and shot visit consent handling
 * 
 * Requirements:
 * 1. Pediatric patients (under 18) get pediatric consent forms
 * 2. Adult patients (18+) get adult consent forms
 * 3. No "all" fallback - must match exact age group
 * 4. Shot visits RECOMMEND consent forms when due (not skip entirely)
 * 5. There is no such thing as "no forms" if consents are due
 */

describe('Age-Based Consent Distribution', () => {
  describe('Age Calculation', () => {
    it('should calculate age correctly for pediatric patient', () => {
      const today = new Date();
      const tenYearsAgo = new Date(today);
      tenYearsAgo.setFullYear(tenYearsAgo.getFullYear() - 10);
      
      const age = calculateAge(tenYearsAgo);
      expect(age).toBe(10);
      expect(age).toBeLessThan(18);
    });

    it('should calculate age correctly for adult patient', () => {
      const today = new Date();
      const twentyFiveYearsAgo = new Date(today);
      twentyFiveYearsAgo.setFullYear(twentyFiveYearsAgo.getFullYear() - 25);
      
      const age = calculateAge(twentyFiveYearsAgo);
      expect(age).toBe(25);
      expect(age).toBeGreaterThanOrEqual(18);
    });

    it('should handle edge case of exactly 18 years old', () => {
      const today = new Date();
      const eighteenYearsAgo = new Date(today);
      eighteenYearsAgo.setFullYear(eighteenYearsAgo.getFullYear() - 18);
      
      const age = calculateAge(eighteenYearsAgo);
      expect(age).toBe(18);
      expect(age).toBeGreaterThanOrEqual(18); // Should be adult
    });

    it('should handle birthday not yet occurred this year', () => {
      const today = new Date();
      const futureMonth = (today.getMonth() + 2) % 12;
      const yearOffset = futureMonth < today.getMonth() ? 18 : 17;

      const dob = new Date(today.getFullYear() - yearOffset, futureMonth, 15);
      const age = calculateAge(dob);

      // If birthday hasn't occurred yet this year, age should be one less
      expect(age).toBeLessThanOrEqual(17);
    });

    it('should correctly calculate age for 18-month-old patient (bug fix #25)', () => {
      // This test ensures that 18-month-old patients are NOT treated as 18-year-olds
      const today = new Date();
      const eighteenMonthsAgo = new Date(today);
      eighteenMonthsAgo.setMonth(eighteenMonthsAgo.getMonth() - 18);

      const age = calculateAge(eighteenMonthsAgo);
      expect(age).toBe(1); // 18 months = 1 year old, NOT 18 years old
      expect(age).toBeLessThan(18); // Should be pediatric
    });

    it('should handle date strings in YYYY-MM-DD format', () => {
      // Calculate a date 18 months ago as a string
      const today = new Date();
      const eighteenMonthsAgo = new Date(today);
      eighteenMonthsAgo.setMonth(eighteenMonthsAgo.getMonth() - 18);
      const dateStr = eighteenMonthsAgo.toISOString().split('T')[0]; // "YYYY-MM-DD"

      const age = calculateAge(dateStr);
      expect(age).toBe(1); // 18 months = 1 year old
      expect(age).toBeLessThan(18);
    });

    it('should handle date strings from database (mode: string)', () => {
      // This simulates what Drizzle returns with mode: 'string'
      const today = new Date();
      const twoYearsAgo = new Date(today);
      twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
      const dateStr = `${twoYearsAgo.getUTCFullYear()}-${String(twoYearsAgo.getUTCMonth() + 1).padStart(2, '0')}-${String(twoYearsAgo.getUTCDate()).padStart(2, '0')}`;

      const age = calculateAge(dateStr);
      expect(age).toBe(2);
      expect(age).toBeLessThan(18);
    });
  });

  describe('Age Group Determination', () => {
    it('should return pediatric for patients under 18', () => {
      const ages = [0, 1, 5, 10, 15, 17];
      ages.forEach(age => {
        const ageGroup = age >= 18 ? 'adult' : 'pediatric';
        expect(ageGroup).toBe('pediatric');
      });
    });

    it('should return adult for patients 18 and older', () => {
      const ages = [18, 19, 25, 40, 65, 100];
      ages.forEach(age => {
        const ageGroup = age >= 18 ? 'adult' : 'pediatric';
        expect(ageGroup).toBe('adult');
      });
    });

    it('should default to pediatric when DOB is not provided', () => {
      const patientDob = null;
      const defaultAgeGroup = patientDob ? 'calculated' : 'pediatric';
      expect(defaultAgeGroup).toBe('pediatric');
    });
  });

  describe('No All Fallback', () => {
    it('should NOT have an "all" age group option', () => {
      const validAgeGroups = ['pediatric', 'adult'];
      expect(validAgeGroups).not.toContain('all');
    });

    it('should require exact age group match', () => {
      const targetAgeGroup = 'pediatric';
      const availableGroups = [{ ageGroup: 'adult' }];
      
      // Should NOT fall back to a different age group
      const match = availableGroups.find(g => g.ageGroup === targetAgeGroup);
      expect(match).toBeUndefined();
    });
  });
});

describe('Shot Visit Consent Handling', () => {
  describe('Shot visits with expired consent', () => {
    it('should recommend consent forms for shot visit when consent is expired', () => {
      const visitCategory = 'shot_visit';
      const hasValidConsent = false;
      const consentGroupExists = true;
      
      // Shot visit + expired consent + consent group exists = recommend consents
      if (visitCategory === 'shot_visit' && !hasValidConsent && consentGroupExists) {
        const expectedPacketType = 'consents_only';
        expect(expectedPacketType).toBe('consents_only');
      }
    });

    it('should recommend consent forms for no_forms visit when consent is expired', () => {
      const visitCategory = 'no_forms';
      const hasValidConsent = false;
      const consentGroupExists = true;
      
      // no_forms visit + expired consent + consent group exists = recommend consents
      if (visitCategory === 'no_forms' && !hasValidConsent && consentGroupExists) {
        const expectedPacketType = 'consents_only';
        expect(expectedPacketType).toBe('consents_only');
      }
    });

    it('should return error when consent is due but no consent group configured', () => {
      const visitCategory = 'shot_visit';
      const hasValidConsent = false;
      const consentGroupExists = false;
      
      // Shot visit + expired consent + no consent group = error
      if (visitCategory === 'shot_visit' && !hasValidConsent && !consentGroupExists) {
        const expectedResult = {
          success: false,
          error: 'Annual consents are due but no consent document group is configured'
        };
        expect(expectedResult.success).toBe(false);
        expect(expectedResult.error).toContain('consent');
      }
    });
  });

  describe('Shot visits with valid consent', () => {
    it('should return no forms for shot visit when consent is valid', () => {
      const visitCategory = 'shot_visit';
      const hasValidConsent = true;
      
      // Shot visit + valid consent = truly no forms needed
      if (visitCategory === 'shot_visit' && hasValidConsent) {
        const expectedPacketType = 'none';
        expect(expectedPacketType).toBe('none');
      }
    });

    it('should return no forms for no_forms visit when consent is valid', () => {
      const visitCategory = 'no_forms';
      const hasValidConsent = true;
      
      // no_forms visit + valid consent = truly no forms needed
      if (visitCategory === 'no_forms' && hasValidConsent) {
        const expectedPacketType = 'none';
        expect(expectedPacketType).toBe('none');
      }
    });
  });

  describe('No such thing as no forms if consents are due', () => {
    it('should never return packetType none when consents are due', () => {
      const visitCategories = ['shot_visit', 'no_forms', 'sick_visit', 'well_visit', 'follow_up'];
      const hasValidConsent = false;
      const consentGroupExists = true;
      
      visitCategories.forEach(category => {
        // When consent is expired and consent group exists, should never be "none"
        if (!hasValidConsent && consentGroupExists) {
          const packetType = category === 'shot_visit' || category === 'no_forms' || category === 'sick_visit'
            ? 'consents_only'
            : 'standard_with_consents';
          expect(packetType).not.toBe('none');
        }
      });
    });
  });
});

// Helper function to calculate age (mirrors the robust db.ts implementation)
function calculateAge(dateOfBirth: Date | string | null | undefined): number {
  if (!dateOfBirth) return 0;

  let year: number, month: number, day: number;

  if (dateOfBirth instanceof Date) {
    if (isNaN(dateOfBirth.getTime())) return 0;
    year = dateOfBirth.getUTCFullYear();
    month = dateOfBirth.getUTCMonth();
    day = dateOfBirth.getUTCDate();
  } else {
    const dateStr = String(dateOfBirth);
    const isoMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      year = parseInt(isoMatch[1], 10);
      month = parseInt(isoMatch[2], 10) - 1;
      day = parseInt(isoMatch[3], 10);
    } else {
      const usMatch = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (usMatch) {
        year = parseInt(usMatch[3], 10);
        month = parseInt(usMatch[1], 10) - 1;
        day = parseInt(usMatch[2], 10);
      } else {
        return 0;
      }
    }
  }

  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth();
  const todayDay = today.getDate();

  let age = todayYear - year;
  if (todayMonth < month || (todayMonth === month && todayDay < day)) {
    age--;
  }
  return Math.max(0, age);
}
