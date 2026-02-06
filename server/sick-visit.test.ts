import { describe, it, expect, vi, beforeEach } from 'vitest';
import { determinePacketType, isConsentExpired } from '../shared/visitCodes';

describe('Sick Visit Consent Logic', () => {
  describe('isConsentExpired', () => {
    it('returns true when consent date is null', () => {
      expect(isConsentExpired(null)).toBe(true);
    });

    it('returns true when consent is older than 365 days', () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 366);
      expect(isConsentExpired(oldDate)).toBe(true);
    });

    it('returns false when consent is within 365 days', () => {
      const recentDate = new Date();
      recentDate.setDate(recentDate.getDate() - 100);
      expect(isConsentExpired(recentDate)).toBe(false);
    });

    it('returns false when consent is exactly 364 days old', () => {
      const borderDate = new Date();
      borderDate.setDate(borderDate.getDate() - 364);
      expect(isConsentExpired(borderDate)).toBe(false);
    });

    it('returns true when consent is exactly 365 days old', () => {
      const expiredDate = new Date();
      expiredDate.setDate(expiredDate.getDate() - 365);
      expect(isConsentExpired(expiredDate)).toBe(true);
    });
  });

  describe('determinePacketType for sick visits', () => {
    it('returns consents_only when consent is expired for sick visit', () => {
      const result = determinePacketType('EST-SICK', null);
      expect(result.packetType).toBe('consents_only');
      expect(result.visitType).toBe('sick_visit');
      expect(result.requiresConsent).toBe(true);
    });

    it('returns none when consent is valid for sick visit', () => {
      const validConsentDate = new Date();
      validConsentDate.setDate(validConsentDate.getDate() - 100);
      
      const result = determinePacketType('EST-SICK', validConsentDate);
      expect(result.packetType).toBe('none');
      expect(result.visitType).toBe('sick_visit');
      expect(result.requiresConsent).toBe(false);
    });

    it('returns consents_only for WALKIN sick visit with expired consent', () => {
      const result = determinePacketType('WALKIN', null);
      expect(result.packetType).toBe('consents_only');
      expect(result.visitType).toBe('sick_visit');
    });

    it('returns none for WALKIN sick visit with valid consent', () => {
      const validConsentDate = new Date();
      validConsentDate.setDate(validConsentDate.getDate() - 200);
      
      const result = determinePacketType('WALKIN', validConsentDate);
      expect(result.packetType).toBe('none');
      expect(result.visitType).toBe('sick_visit');
    });

    it('returns consents_only for NEWSICK with expired consent', () => {
      const expiredDate = new Date();
      expiredDate.setDate(expiredDate.getDate() - 400);
      
      const result = determinePacketType('NEWSICK', expiredDate);
      expect(result.packetType).toBe('consents_only');
      expect(result.visitType).toBe('sick_visit');
    });

    it('returns consents_only for telehealth visits with expired consent', () => {
      const result = determinePacketType('TELEVST', null);
      expect(result.packetType).toBe('consents_only');
      expect(result.visitType).toBe('sick_visit');
    });
  });

  describe('determinePacketType for well visits', () => {
    it('returns full_well for well visit regardless of consent status', () => {
      const result = determinePacketType('2 Year Visit', null);
      expect(result.packetType).toBe('full_well');
      expect(result.visitType).toBe('well_visit');
      expect(result.requiresConsent).toBe(true);
    });

    it('returns full_well for well visit even with valid consent', () => {
      const validConsentDate = new Date();
      validConsentDate.setDate(validConsentDate.getDate() - 100);
      
      const result = determinePacketType('4 Month Visit', validConsentDate);
      expect(result.packetType).toBe('full_well');
      expect(result.visitType).toBe('well_visit');
    });
  });

  describe('determinePacketType for no-forms visits', () => {
    it('returns none for shot visits', () => {
      const result = determinePacketType('SHOT VISIT', null);
      expect(result.packetType).toBe('none');
      expect(result.visitType).toBe('no_forms');
      expect(result.requiresConsent).toBe(false);
    });

    it('returns none for flu shot visits', () => {
      const result = determinePacketType('FLUSHOT', null);
      expect(result.packetType).toBe('none');
      expect(result.visitType).toBe('no_forms');
    });

    it('returns none for COVID vaccine visits', () => {
      const result = determinePacketType('COVIDBOS', null);
      expect(result.packetType).toBe('none');
      expect(result.visitType).toBe('no_forms');
    });
  });

  describe('Visit code matching', () => {
    it('handles case-insensitive matching', () => {
      const result1 = determinePacketType('est-sick', null);
      const result2 = determinePacketType('EST-SICK', null);
      const result3 = determinePacketType('Est-Sick', null);
      
      expect(result1.visitType).toBe('sick_visit');
      expect(result2.visitType).toBe('sick_visit');
      expect(result3.visitType).toBe('sick_visit');
    });

    it('handles codes with extra whitespace', () => {
      const result = determinePacketType('  EST-SICK  ', null);
      expect(result.visitType).toBe('sick_visit');
    });

    it('handles partial matches for well visits', () => {
      const result = determinePacketType('1 Month Visit', null);
      expect(result.visitType).toBe('well_visit');
      expect(result.packetType).toBe('full_well');
    });
  });
});
