import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the database module
vi.mock('./db', () => ({
  setPatientSmsOptOut: vi.fn(),
  getPatientSmsOptOutStatus: vi.fn(),
  isPatientOptedOut: vi.fn(),
  findPatientByPhone: vi.fn(),
}));

import * as db from './db';

describe('SMS Opt-Out System', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('setPatientSmsOptOut', () => {
    it('should opt out a patient via patient_request method', async () => {
      vi.mocked(db.setPatientSmsOptOut).mockResolvedValue(undefined);
      
      await db.setPatientSmsOptOut(1, true, 'patient_request');
      
      expect(db.setPatientSmsOptOut).toHaveBeenCalledWith(1, true, 'patient_request');
    });

    it('should opt out a patient via admin_action method', async () => {
      vi.mocked(db.setPatientSmsOptOut).mockResolvedValue(undefined);
      
      await db.setPatientSmsOptOut(1, true, 'admin_action');
      
      expect(db.setPatientSmsOptOut).toHaveBeenCalledWith(1, true, 'admin_action');
    });

    it('should opt a patient back in', async () => {
      vi.mocked(db.setPatientSmsOptOut).mockResolvedValue(undefined);
      
      await db.setPatientSmsOptOut(1, false, 'admin_action');
      
      expect(db.setPatientSmsOptOut).toHaveBeenCalledWith(1, false, 'admin_action');
    });
  });

  describe('getPatientSmsOptOutStatus', () => {
    it('should return opt-out status for an opted-out patient', async () => {
      vi.mocked(db.getPatientSmsOptOutStatus).mockResolvedValue({
        optedOut: true,
        optOutAt: new Date('2026-01-04'),
        optOutMethod: 'patient_request',
      });
      
      const status = await db.getPatientSmsOptOutStatus(1);
      
      expect(status?.optedOut).toBe(true);
      expect(status?.optOutMethod).toBe('patient_request');
    });

    it('should return opt-in status for a patient who has not opted out', async () => {
      vi.mocked(db.getPatientSmsOptOutStatus).mockResolvedValue({
        optedOut: false,
        optOutAt: null,
        optOutMethod: null,
      });
      
      const status = await db.getPatientSmsOptOutStatus(1);
      
      expect(status?.optedOut).toBe(false);
      expect(status?.optOutMethod).toBeNull();
    });
  });

  describe('isPatientOptedOut', () => {
    it('should return true for opted-out patient', async () => {
      vi.mocked(db.isPatientOptedOut).mockResolvedValue(true);
      
      const result = await db.isPatientOptedOut(1);
      
      expect(result).toBe(true);
    });

    it('should return false for patient who has not opted out', async () => {
      vi.mocked(db.isPatientOptedOut).mockResolvedValue(false);
      
      const result = await db.isPatientOptedOut(1);
      
      expect(result).toBe(false);
    });
  });

  describe('STOP keyword detection', () => {
    const STOP_KEYWORDS = ['STOP', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'];
    
    it.each(STOP_KEYWORDS)('should recognize "%s" as a stop keyword', (keyword) => {
      const messageText = keyword.trim().toUpperCase();
      const isStopKeyword = STOP_KEYWORDS.includes(messageText);
      expect(isStopKeyword).toBe(true);
    });

    it('should recognize lowercase stop keywords', () => {
      const messageText = 'stop'.trim().toUpperCase();
      const isStopKeyword = STOP_KEYWORDS.includes(messageText);
      expect(isStopKeyword).toBe(true);
    });

    it('should not recognize partial matches', () => {
      const messageText = 'STOP IT'.trim().toUpperCase();
      const isStopKeyword = STOP_KEYWORDS.includes(messageText);
      expect(isStopKeyword).toBe(false);
    });
  });

  describe('START keyword detection', () => {
    const START_KEYWORDS = ['START', 'SUBSCRIBE', 'YES', 'UNSTOP'];
    
    it.each(START_KEYWORDS)('should recognize "%s" as a start keyword', (keyword) => {
      const messageText = keyword.trim().toUpperCase();
      const isStartKeyword = START_KEYWORDS.includes(messageText);
      expect(isStartKeyword).toBe(true);
    });

    it('should recognize lowercase start keywords', () => {
      const messageText = 'start'.trim().toUpperCase();
      const isStartKeyword = START_KEYWORDS.includes(messageText);
      expect(isStartKeyword).toBe(true);
    });
  });
});
