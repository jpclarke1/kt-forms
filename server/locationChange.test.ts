import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the db module
vi.mock('./db', () => ({
  getPatientById: vi.fn(),
  getAppointmentsByPatientId: vi.fn(),
  updatePatient: vi.fn(),
  getAllPatients: vi.fn(),
}));

import * as db from './db';
import { 
  analyzeLocationChange, 
  checkAndUpdateDefaultLocation,
  processAllPatientLocationChanges 
} from './services/locationChangeService';

describe('Location Change Detection Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('analyzeLocationChange', () => {
    it('should return shouldUpdate=false when patient not found', async () => {
      vi.mocked(db.getPatientById).mockResolvedValue(undefined);

      const result = await analyzeLocationChange(999);

      expect(result.shouldUpdate).toBe(false);
      expect(result.reason).toBe('Patient not found');
    });

    it('should return shouldUpdate=false when not enough visit history', async () => {
      vi.mocked(db.getPatientById).mockResolvedValue({
        id: 1,
        firstName: 'Test',
        lastName: 'Patient',
        dateOfBirth: '2020-01-01',
        preferredLanguage: 'en',
        defaultLocationId: null,
        isActive: true,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      vi.mocked(db.getAppointmentsByPatientId).mockResolvedValue([
        {
          id: 1,
          patientId: 1,
          appointmentDate: new Date(),
          visitTypeId: 1,
          locationId: 1,
          status: 'completed',
          notes: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);

      const result = await analyzeLocationChange(1);

      expect(result.shouldUpdate).toBe(false);
      expect(result.reason).toContain('Not enough visit history');
    });

    it('should detect location change when 3+ consecutive visits to new location', async () => {
      vi.mocked(db.getPatientById).mockResolvedValue({
        id: 1,
        firstName: 'Test',
        lastName: 'Patient',
        dateOfBirth: '2020-01-01',
        preferredLanguage: 'en',
        defaultLocationId: 1, // Old location
        isActive: true,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      
      // 3 recent visits to location 2, older visits to location 1
      vi.mocked(db.getAppointmentsByPatientId).mockResolvedValue([
        { id: 5, patientId: 1, appointmentDate: new Date('2026-01-02'), visitTypeId: 1, locationId: 2, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 4, patientId: 1, appointmentDate: new Date('2025-12-15'), visitTypeId: 1, locationId: 2, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 3, patientId: 1, appointmentDate: new Date('2025-12-01'), visitTypeId: 1, locationId: 2, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 2, patientId: 1, appointmentDate: new Date('2025-06-01'), visitTypeId: 1, locationId: 1, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 1, patientId: 1, appointmentDate: new Date('2025-01-01'), visitTypeId: 1, locationId: 1, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
      ]);

      const result = await analyzeLocationChange(1);

      expect(result.shouldUpdate).toBe(true);
      expect(result.newLocationId).toBe(2);
      expect(result.reason).toContain('consecutive visits');
    });

    it('should not update when recent visits match current default', async () => {
      vi.mocked(db.getPatientById).mockResolvedValue({
        id: 1,
        firstName: 'Test',
        lastName: 'Patient',
        dateOfBirth: '2020-01-01',
        preferredLanguage: 'en',
        defaultLocationId: 1,
        isActive: true,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      
      vi.mocked(db.getAppointmentsByPatientId).mockResolvedValue([
        { id: 3, patientId: 1, appointmentDate: new Date('2026-01-02'), visitTypeId: 1, locationId: 1, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 2, patientId: 1, appointmentDate: new Date('2025-12-15'), visitTypeId: 1, locationId: 1, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 1, patientId: 1, appointmentDate: new Date('2025-12-01'), visitTypeId: 1, locationId: 1, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
      ]);

      const result = await analyzeLocationChange(1);

      expect(result.shouldUpdate).toBe(false);
      expect(result.reason).toBe('Recent visits match current default location');
    });

    it('should not update when recent visits are at different locations (no pattern)', async () => {
      vi.mocked(db.getPatientById).mockResolvedValue({
        id: 1,
        firstName: 'Test',
        lastName: 'Patient',
        dateOfBirth: '2020-01-01',
        preferredLanguage: 'en',
        defaultLocationId: 1,
        isActive: true,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      
      // Mixed recent visits - no clear pattern
      vi.mocked(db.getAppointmentsByPatientId).mockResolvedValue([
        { id: 3, patientId: 1, appointmentDate: new Date('2026-01-02'), visitTypeId: 1, locationId: 2, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 2, patientId: 1, appointmentDate: new Date('2025-12-15'), visitTypeId: 1, locationId: 3, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 1, patientId: 1, appointmentDate: new Date('2025-12-01'), visitTypeId: 1, locationId: 1, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
      ]);

      const result = await analyzeLocationChange(1);

      expect(result.shouldUpdate).toBe(false);
      expect(result.reason).toContain('no clear pattern');
    });

    it('should set default location for patient with no default but clear pattern', async () => {
      vi.mocked(db.getPatientById).mockResolvedValue({
        id: 1,
        firstName: 'Test',
        lastName: 'Patient',
        dateOfBirth: '2020-01-01',
        preferredLanguage: 'en',
        defaultLocationId: null, // No default set
        isActive: true,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      
      vi.mocked(db.getAppointmentsByPatientId).mockResolvedValue([
        { id: 3, patientId: 1, appointmentDate: new Date('2026-01-02'), visitTypeId: 1, locationId: 2, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 2, patientId: 1, appointmentDate: new Date('2025-12-15'), visitTypeId: 1, locationId: 2, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 1, patientId: 1, appointmentDate: new Date('2025-12-01'), visitTypeId: 1, locationId: 2, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
      ]);

      const result = await analyzeLocationChange(1);

      expect(result.shouldUpdate).toBe(true);
      expect(result.newLocationId).toBe(2);
      expect(result.reason).toContain('no previous default');
    });
  });

  describe('checkAndUpdateDefaultLocation', () => {
    it('should update patient when location change detected', async () => {
      vi.mocked(db.getPatientById).mockResolvedValue({
        id: 1,
        firstName: 'Test',
        lastName: 'Patient',
        dateOfBirth: '2020-01-01',
        preferredLanguage: 'en',
        defaultLocationId: 1,
        isActive: true,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      
      vi.mocked(db.getAppointmentsByPatientId).mockResolvedValue([
        { id: 5, patientId: 1, appointmentDate: new Date('2026-01-02'), visitTypeId: 1, locationId: 2, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 4, patientId: 1, appointmentDate: new Date('2025-12-15'), visitTypeId: 1, locationId: 2, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 3, patientId: 1, appointmentDate: new Date('2025-12-01'), visitTypeId: 1, locationId: 2, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
      ]);
      
      vi.mocked(db.updatePatient).mockResolvedValue(undefined);

      const { updated, result } = await checkAndUpdateDefaultLocation(1);

      expect(updated).toBe(true);
      expect(db.updatePatient).toHaveBeenCalledWith(1, { defaultLocationId: 2 });
    });

    it('should not update patient when no location change needed', async () => {
      vi.mocked(db.getPatientById).mockResolvedValue({
        id: 1,
        firstName: 'Test',
        lastName: 'Patient',
        dateOfBirth: '2020-01-01',
        preferredLanguage: 'en',
        defaultLocationId: 1,
        isActive: true,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      
      vi.mocked(db.getAppointmentsByPatientId).mockResolvedValue([
        { id: 3, patientId: 1, appointmentDate: new Date('2026-01-02'), visitTypeId: 1, locationId: 1, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 2, patientId: 1, appointmentDate: new Date('2025-12-15'), visitTypeId: 1, locationId: 1, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 1, patientId: 1, appointmentDate: new Date('2025-12-01'), visitTypeId: 1, locationId: 1, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
      ]);

      const { updated, result } = await checkAndUpdateDefaultLocation(1);

      expect(updated).toBe(false);
      expect(db.updatePatient).not.toHaveBeenCalled();
    });
  });

  describe('processAllPatientLocationChanges', () => {
    it('should process all patients and return summary', async () => {
      vi.mocked(db.getAllPatients).mockResolvedValue([
        { id: 1, firstName: 'Test1', lastName: 'Patient', dateOfBirth: '2020-01-01', preferredLanguage: 'en', defaultLocationId: null, isActive: true, notes: null, createdAt: new Date(), updatedAt: new Date() },
        { id: 2, firstName: 'Test2', lastName: 'Patient', dateOfBirth: '2020-01-01', preferredLanguage: 'en', defaultLocationId: 1, isActive: true, notes: null, createdAt: new Date(), updatedAt: new Date() },
      ]);
      
      // Patient 1 has no appointments
      vi.mocked(db.getPatientById).mockImplementation(async (id) => {
        if (id === 1) return { id: 1, firstName: 'Test1', lastName: 'Patient', dateOfBirth: '2020-01-01', preferredLanguage: 'en', defaultLocationId: null, isActive: true, notes: null, createdAt: new Date(), updatedAt: new Date() };
        if (id === 2) return { id: 2, firstName: 'Test2', lastName: 'Patient', dateOfBirth: '2020-01-01', preferredLanguage: 'en', defaultLocationId: 1, isActive: true, notes: null, createdAt: new Date(), updatedAt: new Date() };
        return undefined;
      });
      
      vi.mocked(db.getAppointmentsByPatientId).mockImplementation(async (patientId) => {
        if (patientId === 1) return [];
        if (patientId === 2) return [
          { id: 1, patientId: 2, appointmentDate: new Date('2026-01-02'), visitTypeId: 1, locationId: 1, status: 'completed', notes: null, createdAt: new Date(), updatedAt: new Date() },
        ];
        return [];
      });

      const result = await processAllPatientLocationChanges();

      expect(result.processed).toBe(2);
      expect(result.updated).toBe(0); // Neither should be updated
      expect(result.results).toHaveLength(2);
    });
  });
});
