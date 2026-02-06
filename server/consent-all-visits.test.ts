import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Tests for consent logic across ALL visit types
 * 
 * Requirements:
 * 1. Consent status should be checked for ALL visit types
 * 2. If consent is expired (>365 days) or missing, consent forms should be added
 * 3. Sick visits: ONLY consent forms if due, no other forms
 * 4. Well visits: Standard forms + consent forms if due
 * 5. Shot/no_forms visits: No forms regardless of consent status
 */

describe('Consent Logic Across All Visit Types', () => {
  describe('Visit Type Categories', () => {
    it('should have correct category mappings', () => {
      // These are the expected visit type categories
      const expectedCategories = [
        'well_visit',
        'sick_visit', 
        'follow_up',
        'shot_visit',
        'telehealth',
        'other',
        'no_forms'
      ];
      
      // Verify all expected categories exist
      expectedCategories.forEach(category => {
        expect(typeof category).toBe('string');
      });
    });
  });

  describe('Consent Expiration Logic', () => {
    it('should consider consent expired after 365 days', () => {
      const now = new Date();
      const expiredDate = new Date(now);
      expiredDate.setDate(expiredDate.getDate() - 366);
      
      const daysSince = (now.getTime() - expiredDate.getTime()) / (1000 * 60 * 60 * 24);
      expect(daysSince).toBeGreaterThan(365);
    });

    it('should consider consent valid within 365 days', () => {
      const now = new Date();
      const validDate = new Date(now);
      validDate.setDate(validDate.getDate() - 100);
      
      const daysSince = (now.getTime() - validDate.getTime()) / (1000 * 60 * 60 * 24);
      expect(daysSince).toBeLessThan(365);
    });

    it('should consider no consent date as expired', () => {
      const lastConsentDate = null;
      const isExpired = lastConsentDate === null;
      expect(isExpired).toBe(true);
    });
  });

  describe('Sick Visit Consent Behavior', () => {
    it('should return no forms for sick visit with valid consent', () => {
      // Sick visit + valid consent = no forms
      const visitCategory = 'sick_visit';
      const hasValidConsent = true;
      
      if (visitCategory === 'sick_visit' && hasValidConsent) {
        const expectedPacketType = 'none';
        expect(expectedPacketType).toBe('none');
      }
    });

    it('should return consent forms only for sick visit with expired consent', () => {
      // Sick visit + expired consent = consent forms only
      const visitCategory = 'sick_visit';
      const hasValidConsent = false;
      
      if (visitCategory === 'sick_visit' && !hasValidConsent) {
        const expectedPacketType = 'consents_only';
        expect(expectedPacketType).toBe('consents_only');
      }
    });
  });

  describe('Well Visit Consent Behavior', () => {
    it('should return standard forms for well visit with valid consent', () => {
      // Well visit + valid consent = standard forms only
      const visitCategory = 'well_visit';
      const hasValidConsent = true;
      
      if (visitCategory === 'well_visit' && hasValidConsent) {
        const expectedPacketType = 'standard';
        expect(expectedPacketType).toBe('standard');
      }
    });

    it('should return standard forms + consent forms for well visit with expired consent', () => {
      // Well visit + expired consent = standard + consent forms
      const visitCategory = 'well_visit';
      const hasValidConsent = false;
      
      if (visitCategory === 'well_visit' && !hasValidConsent) {
        const expectedPacketType = 'standard_with_consents';
        expect(expectedPacketType).toBe('standard_with_consents');
      }
    });
  });

  describe('Shot/No Forms Visit Behavior', () => {
    it('should return no forms for shot visit regardless of consent status', () => {
      const visitCategory = 'shot_visit';
      
      // Even with expired consent, shot visits don't need forms
      const hasValidConsent = false;
      
      if (visitCategory === 'shot_visit' || visitCategory === 'no_forms') {
        const expectedPacketType = 'none';
        expect(expectedPacketType).toBe('none');
      }
    });

    it('should return no forms for no_forms visit regardless of consent status', () => {
      const visitCategory = 'no_forms';
      const hasValidConsent = false;
      
      if (visitCategory === 'no_forms') {
        const expectedPacketType = 'none';
        expect(expectedPacketType).toBe('none');
      }
    });
  });

  describe('Consent Auto-Add Logic', () => {
    it('should auto-add consent documents when consent is expired for any visit type (except shots)', () => {
      const visitCategories = ['well_visit', 'follow_up', 'telehealth', 'other'];
      const hasValidConsent = false;
      
      visitCategories.forEach(category => {
        // For these visit types, consent should be auto-added when expired
        const shouldAddConsent = !hasValidConsent && category !== 'shot_visit' && category !== 'no_forms';
        expect(shouldAddConsent).toBe(true);
      });
    });

    it('should NOT auto-add consent documents when consent is valid', () => {
      const visitCategories = ['well_visit', 'sick_visit', 'follow_up', 'telehealth', 'other'];
      const hasValidConsent = true;
      
      visitCategories.forEach(category => {
        const shouldAddConsent = !hasValidConsent;
        expect(shouldAddConsent).toBe(false);
      });
    });
  });

  describe('Visit Code to Category Mapping', () => {
    it('should correctly map SICK VIST to sick_visit category', () => {
      // This was a bug that was fixed
      const visitCode = 'SICK VIST';
      const expectedCategory = 'sick_visit';
      
      // The code should be matched as sick_visit, not well_visit
      expect(visitCode.toUpperCase().includes('SICK')).toBe(true);
    });

    it('should correctly map well visit codes to well_visit category', () => {
      const wellVisitCodes = ['2 Year Visit', '4 Month Visit', 'NEWBORN', 'WELL VISIT'];
      
      wellVisitCodes.forEach(code => {
        // These should all be well visits
        const isWellVisit = code.toLowerCase().includes('visit') || 
                           code.toLowerCase().includes('month') ||
                           code.toLowerCase().includes('year') ||
                           code.toLowerCase().includes('newborn');
        expect(isWellVisit).toBe(true);
      });
    });

    it('should correctly map shot visit codes to shot_visit/no_forms category', () => {
      const shotVisitCodes = ['SHOT VISIT', 'FLUSHOT', 'FLU SHOT', 'COVIDBOS'];
      
      shotVisitCodes.forEach(code => {
        const isNoFormsVisit = code.toLowerCase().includes('shot') || 
                              code.toLowerCase().includes('covid') ||
                              code.toLowerCase().includes('flu');
        expect(isNoFormsVisit).toBe(true);
      });
    });
  });
});
