import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as db from './db';

describe('Recent Communications', () => {
  let testUserId: number;
  let testPatientId: number;

  beforeAll(async () => {
    // Create a test user using upsertUser
    const testOpenId = `test-comm-${Date.now()}`;
    await db.upsertUser({
      email: `test-comm-${Date.now()}@test.com`,
      name: 'Test Communication User',
      openId: testOpenId,
      role: 'user',
    });
    const user = await db.getUserByOpenId(testOpenId);
    testUserId = user!.id;

    // Create a test patient
    const patientResult = await db.createPatient({
      firstName: 'Test',
      lastName: `CommPatient-${Date.now()}`,
      dateOfBirth: '2020-01-15',
      preferredLanguage: 'en',
    });
    testPatientId = patientResult.id;
  });

  afterAll(async () => {
    // Clean up test data
    if (testPatientId) {
      try {
        await db.deletePatient(testPatientId);
      } catch (e) {
        // Ignore cleanup errors
      }
    }
    // Note: We don't delete users as they may be referenced elsewhere
  });

  describe('recordUserPatientInteraction', () => {
    it('should record a new interaction', async () => {
      const result = await db.recordUserPatientInteraction(
        testUserId,
        testPatientId,
        'patient_viewed'
      );
      
      expect(result).toBeDefined();
      expect(result.id).toBeDefined();
    });

    it('should update existing interaction within 5 minutes', async () => {
      // Record first interaction
      const first = await db.recordUserPatientInteraction(
        testUserId,
        testPatientId,
        'message_sent'
      );
      
      // Record same type of interaction immediately
      const second = await db.recordUserPatientInteraction(
        testUserId,
        testPatientId,
        'message_sent'
      );
      
      // Should return the same interaction (updated)
      expect(second.id).toBe(first.id);
    });

    it('should record different interaction types separately', async () => {
      // Use unique interaction types for this test
      const formInteraction = await db.recordUserPatientInteraction(
        testUserId,
        testPatientId,
        'form_sent'
      );
      
      const callInteraction = await db.recordUserPatientInteraction(
        testUserId,
        testPatientId,
        'call_made'
      );
      
      // Different types should create different records
      expect(callInteraction.id).not.toBe(formInteraction.id);
    });

    it('should accept notes', async () => {
      const result = await db.recordUserPatientInteraction(
        testUserId,
        testPatientId,
        'note_added',
        'Test note content'
      );
      
      expect(result).toBeDefined();
      expect(result.id).toBeDefined();
    });
  });

  describe('getRecentCommunicationsForUser', () => {
    it('should return recent communications for a user', async () => {
      // First record an interaction to ensure there's data
      await db.recordUserPatientInteraction(
        testUserId,
        testPatientId,
        'chat_opened'
      );
      
      const result = await db.getRecentCommunicationsForUser(testUserId, {
        limit: 10,
        offset: 0,
      });
      
      expect(result).toBeDefined();
      expect(result.data).toBeInstanceOf(Array);
      expect(result.total).toBeGreaterThanOrEqual(1);
    });

    it('should support pagination', async () => {
      const result = await db.getRecentCommunicationsForUser(testUserId, {
        limit: 5,
        offset: 0,
      });
      
      expect(result.data.length).toBeLessThanOrEqual(5);
    });

    it('should support language filtering', async () => {
      const result = await db.getRecentCommunicationsForUser(testUserId, {
        limit: 10,
        offset: 0,
        language: 'en',
      });
      
      expect(result).toBeDefined();
      // All returned patients should have English as preferred language
      result.data.forEach((patient: any) => {
        expect(patient.preferredLanguage).toBe('en');
      });
    });

    it('should support sorting by dateOfBirth', async () => {
      const result = await db.getRecentCommunicationsForUser(testUserId, {
        limit: 10,
        offset: 0,
        sortBy: 'dateOfBirth',
        sortOrder: 'desc',
      });
      
      expect(result).toBeDefined();
      expect(result.data).toBeInstanceOf(Array);
    });
  });

  describe('searchPatientsForRecentComm', () => {
    it('should search patients by name', async () => {
      const result = await db.searchPatientsForRecentComm({
        search: 'Test',
        limit: 20,
      });
      
      expect(result).toBeInstanceOf(Array);
    });

    it('should filter by language', async () => {
      const result = await db.searchPatientsForRecentComm({
        language: 'es',
        limit: 20,
      });
      
      expect(result).toBeInstanceOf(Array);
      // All returned patients should have Spanish as preferred language
      result.forEach((patient: any) => {
        expect(patient.preferredLanguage).toBe('es');
      });
    });

    it('should return empty array for non-matching search', async () => {
      const result = await db.searchPatientsForRecentComm({
        search: 'NonExistentPatientName12345',
        limit: 20,
      });
      
      expect(result).toBeInstanceOf(Array);
      expect(result.length).toBe(0);
    });
  });
});
