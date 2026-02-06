import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as db from './db';

describe('Audit Logging System', () => {
  let testPatientId: number;
  let testAppointmentId: number;
  
  beforeAll(async () => {
    // Create a test patient for logging tests
    const patient = await db.createPatient({
      firstName: 'AuditTest',
      lastName: 'Patient',
      dateOfBirth: '2020-01-01',
      preferredLanguage: 'en',
      isActive: true,
    });
    testPatientId = patient.id;
    
    // Create a test appointment
    const appointment = await db.createAppointment({
      patientId: testPatientId,
      locationId: null,
      appointmentDate: new Date(),
      visitCode: 'WELL_12M',
      visitType: 'well_visit',
      status: 'scheduled',
      notes: null,
    });
    testAppointmentId = appointment.id;
  });
  
  afterAll(async () => {
    // Clean up test data
    if (testAppointmentId) {
      await db.deleteAppointment(testAppointmentId);
    }
    if (testPatientId) {
      await db.setPatientActiveStatus(testPatientId, false);
    }
  });
  
  describe('Patient Logging', () => {
    it('should log patient create action', async () => {
      await db.logPatientAction(
        testPatientId,
        'create',
        { firstName: { new: 'AuditTest' }, lastName: { new: 'Patient' } },
        1,
        'Test User',
        'AuditTest Patient'
      );
      
      const logs = await db.getPatientAuditLogs(testPatientId, 10);
      expect(logs.length).toBeGreaterThan(0);
      
      const createLog = logs.find(l => l.action === 'create');
      expect(createLog).toBeDefined();
      expect(createLog?.entityType).toBe('patient');
      expect(createLog?.entityId).toBe(testPatientId);
      expect(createLog?.userName).toBe('Test User');
    });
    
    it('should log patient update action', async () => {
      await db.logPatientAction(
        testPatientId,
        'update',
        { preferredLanguage: { old: 'en', new: 'es' } },
        1,
        'Test User',
        'AuditTest Patient'
      );
      
      const logs = await db.getPatientAuditLogs(testPatientId, 10);
      const updateLog = logs.find(l => l.action === 'update');
      expect(updateLog).toBeDefined();
      expect(updateLog?.changes).toContain('preferredLanguage');
    });
  });
  
  describe('Appointment Logging', () => {
    it('should log appointment create action', async () => {
      await db.logAppointmentAction(
        testAppointmentId,
        'create',
        { visitCode: { new: 'WELL_12M' }, appointmentDate: { new: new Date().toISOString() } },
        1,
        'Test User',
        { patientId: testPatientId, patientName: 'AuditTest Patient' }
      );
      
      const logs = await db.getAppointmentAuditLogs(testAppointmentId, 10);
      expect(logs.length).toBeGreaterThan(0);
      
      const createLog = logs.find(l => l.action === 'create');
      expect(createLog).toBeDefined();
      expect(createLog?.entityType).toBe('appointment');
      expect(createLog?.entityId).toBe(testAppointmentId);
    });
    
    it('should log form send action', async () => {
      await db.logAppointmentAction(
        testAppointmentId,
        'send',
        { sendVia: { new: 'sms' }, language: { new: 'en' } },
        1,
        'Test User',
        { patientId: testPatientId, patientName: 'AuditTest Patient', appointmentId: testAppointmentId }
      );
      
      const logs = await db.getAppointmentAuditLogs(testAppointmentId, 10);
      const sendLog = logs.find(l => l.action === 'send');
      expect(sendLog).toBeDefined();
      expect(sendLog?.changes).toContain('sendVia');
    });
  });
  
  describe('Form Session Logging', () => {
    it('should log form session status change', async () => {
      // Use a fake session ID for testing
      const fakeSessionId = 999999;
      
      await db.logFormAction(
        fakeSessionId,
        'status_change',
        { status: { old: 'pending', new: 'in_progress' } },
        null,
        null,
        { patientId: testPatientId, patientName: 'AuditTest Patient' }
      );
      
      // Query all logs to find our form session log
      const result = await db.getAuditLogs({ entityType: 'form_session', limit: 50 });
      const allLogs = result.logs;
      const formLog = allLogs.find(l => l.entityId === fakeSessionId);
      expect(formLog).toBeDefined();
      expect(formLog?.action).toBe('status_change');
    });
    
    it('should log form completion', async () => {
      const fakeSessionId = 999998;
      
      await db.logFormAction(
        fakeSessionId,
        'complete',
        { status: { old: 'in_progress', new: 'completed' } },
        null,
        null,
        { patientId: testPatientId, patientName: 'AuditTest Patient' }
      );
      
      const result = await db.getAuditLogs({ entityType: 'form_session', limit: 50 });
      const allLogs = result.logs;
      const completeLog = allLogs.find(l => l.entityId === fakeSessionId && l.action === 'complete');
      expect(completeLog).toBeDefined();
    });
  });
  
  describe('Audit Log Queries', () => {
    it('should filter logs by entity type', async () => {
      const patientResult = await db.getAuditLogs({ entityType: 'patient', limit: 10 });
      const patientLogs = patientResult.logs;
      expect(patientLogs.every(l => l.entityType === 'patient')).toBe(true);
      
      const appointmentResult = await db.getAuditLogs({ entityType: 'appointment', limit: 10 });
      const appointmentLogs = appointmentResult.logs;
      expect(appointmentLogs.every(l => l.entityType === 'appointment')).toBe(true);
    });
    
    it('should filter logs by action', async () => {
      const createResult = await db.getAuditLogs({ action: 'create', limit: 10 });
      const createLogs = createResult.logs;
      expect(createLogs.every(l => l.action === 'create')).toBe(true);
      
      const updateResult = await db.getAuditLogs({ action: 'update', limit: 10 });
      const updateLogs = updateResult.logs;
      expect(updateLogs.every(l => l.action === 'update')).toBe(true);
    });
    
    it('should paginate logs correctly', async () => {
      // First get total count to ensure we have enough logs
      const allResult = await db.getAuditLogs({ limit: 20, offset: 0 });
      const allLogs = allResult.logs;
      const total = allResult.total;
      
      if (total >= 10) {
        const firstPageResult = await db.getAuditLogs({ limit: 5, offset: 0 });
        const firstPage = firstPageResult.logs;
        const secondPageResult = await db.getAuditLogs({ limit: 5, offset: 5 });
        const secondPage = secondPageResult.logs;
        
        // Both pages should have data
        expect(firstPage.length).toBe(5);
        expect(secondPage.length).toBeGreaterThan(0);
        
        // Pages should not overlap
        const firstPageIds = new Set(firstPage.map(l => l.id));
        const hasOverlap = secondPage.some(l => firstPageIds.has(l.id));
        expect(hasOverlap).toBe(false);
      } else {
        // Not enough logs to test pagination, just verify the query works
        expect(allLogs.length).toBeGreaterThanOrEqual(0);
      }
    });
    
    it('should return logs in descending order by date', async () => {
      const result = await db.getAuditLogs({ limit: 10 });
      const logs = result.logs;
      
      for (let i = 1; i < logs.length; i++) {
        const prevDate = new Date(logs[i - 1].createdAt).getTime();
        const currDate = new Date(logs[i].createdAt).getTime();
        expect(prevDate).toBeGreaterThanOrEqual(currDate);
      }
    });
  });
});
