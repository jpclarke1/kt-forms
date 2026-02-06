import { describe, it, expect } from 'vitest';
import { determinePacketType, isConsentExpired, SICK_VISIT_CODES, WELL_VISIT_CODES, NO_FORMS_CODES } from '../shared/visitCodes';

describe('Sick Visit Consent Logic', () => {
  describe('determinePacketType', () => {
    describe('Sick Visits', () => {
      const sickVisitCodes = ['SICK VIST', 'EST-SICK', 'WALKIN', 'NEWSICK', 'TELEVST'];
      
      it('should return consents_only for sick visits when consent is expired (no consent date)', () => {
        for (const code of sickVisitCodes) {
          const result = determinePacketType(code, null);
          expect(result.packetType).toBe('consents_only');
          expect(result.visitType).toBe('sick_visit');
          expect(result.requiresConsent).toBe(true);
        }
      });

      it('should return none for sick visits when consent is valid (within 365 days)', () => {
        const validConsentDate = new Date();
        validConsentDate.setDate(validConsentDate.getDate() - 100); // 100 days ago
        
        for (const code of sickVisitCodes) {
          const result = determinePacketType(code, validConsentDate);
          expect(result.packetType).toBe('none');
          expect(result.visitType).toBe('sick_visit');
          expect(result.requiresConsent).toBe(false);
        }
      });

      it('should return consents_only for sick visits when consent is expired (over 365 days)', () => {
        const expiredConsentDate = new Date();
        expiredConsentDate.setDate(expiredConsentDate.getDate() - 400); // 400 days ago
        
        for (const code of sickVisitCodes) {
          const result = determinePacketType(code, expiredConsentDate);
          expect(result.packetType).toBe('consents_only');
          expect(result.visitType).toBe('sick_visit');
          expect(result.requiresConsent).toBe(true);
        }
      });

      it('should correctly identify "SICK VIST" as a sick visit (not well visit)', () => {
        // This was a bug where "SICK VIST" was matching "VIST" pattern for well visits
        const result = determinePacketType('SICK VIST', null);
        expect(result.visitType).toBe('sick_visit');
        expect(result.packetType).toBe('consents_only');
      });
    });

    describe('Well Visits', () => {
      const wellVisitCodes = ['2 Year Visit', '4 Month Visit', 'WELL VISIT', 'NEWBORN'];
      
      it('should return full_well for well visits regardless of consent status', () => {
        for (const code of wellVisitCodes) {
          const resultNoConsent = determinePacketType(code, null);
          expect(resultNoConsent.packetType).toBe('full_well');
          expect(resultNoConsent.visitType).toBe('well_visit');
          expect(resultNoConsent.requiresConsent).toBe(true);
          
          const validConsentDate = new Date();
          validConsentDate.setDate(validConsentDate.getDate() - 100);
          const resultValidConsent = determinePacketType(code, validConsentDate);
          expect(resultValidConsent.packetType).toBe('full_well');
          expect(resultValidConsent.visitType).toBe('well_visit');
        }
      });
    });

    describe('No Forms Visits', () => {
      const noFormsCodes = ['SHOT VISIT', 'FLUSHOT', 'COVIDBOS'];
      
      it('should return none for no-forms visits regardless of consent status', () => {
        for (const code of noFormsCodes) {
          const result = determinePacketType(code, null);
          expect(result.packetType).toBe('none');
          expect(result.visitType).toBe('no_forms');
          expect(result.requiresConsent).toBe(false);
        }
      });
    });
  });

  describe('isConsentExpired', () => {
    it('should return true when no consent date is provided', () => {
      expect(isConsentExpired(null)).toBe(true);
    });

    it('should return false when consent is within 365 days', () => {
      const recentConsent = new Date();
      recentConsent.setDate(recentConsent.getDate() - 100);
      expect(isConsentExpired(recentConsent)).toBe(false);
    });

    it('should return true when consent is exactly 365 days old', () => {
      const exactlyExpired = new Date();
      exactlyExpired.setDate(exactlyExpired.getDate() - 365);
      expect(isConsentExpired(exactlyExpired)).toBe(true);
    });

    it('should return true when consent is over 365 days old', () => {
      const oldConsent = new Date();
      oldConsent.setDate(oldConsent.getDate() - 400);
      expect(isConsentExpired(oldConsent)).toBe(true);
    });
  });

  describe('Visit Code Arrays', () => {
    it('should include SICK VIST in SICK_VISIT_CODES', () => {
      expect(SICK_VISIT_CODES).toContain('SICK VIST');
    });

    it('should not have overlapping codes between sick and well visits', () => {
      const sickCodesUpper = SICK_VISIT_CODES.map(c => c.toUpperCase());
      const wellCodesUpper = WELL_VISIT_CODES.map(c => c.toUpperCase());
      
      for (const sickCode of sickCodesUpper) {
        expect(wellCodesUpper).not.toContain(sickCode);
      }
    });
  });
});
