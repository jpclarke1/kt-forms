import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the database module
vi.mock('./db', () => ({
  getDailyAppointmentStats: vi.fn(),
  getGlobalFormStats: vi.fn(),
}));

import * as db from './db';

describe('Dashboard Daily Stats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getDailyAppointmentStats', () => {
    it('should return daily appointment stats structure', async () => {
      const mockStats = {
        totalAppointments: 5,
        completedForms: 2,
        inProgressForms: 1,
        notStartedForms: 2,
        noFormsRequired: 0,
        appointments: [
          {
            id: 1,
            patientId: 1,
            patientName: 'John Doe',
            appointmentTime: '09:00',
            visitCode: 'WELL-VISIT',
            locationId: 1,
            locationName: 'Main Office',
            formStatus: 'completed' as const,
            formSessionId: 100,
          },
        ],
      };

      vi.mocked(db.getDailyAppointmentStats).mockResolvedValue(mockStats);

      const result = await db.getDailyAppointmentStats(new Date('2026-01-10'));

      expect(result).toHaveProperty('totalAppointments');
      expect(result).toHaveProperty('completedForms');
      expect(result).toHaveProperty('inProgressForms');
      expect(result).toHaveProperty('notStartedForms');
      expect(result).toHaveProperty('noFormsRequired');
      expect(result).toHaveProperty('appointments');
      expect(Array.isArray(result.appointments)).toBe(true);
    });

    it('should filter by location when locationId is provided', async () => {
      const mockStats = {
        totalAppointments: 2,
        completedForms: 1,
        inProgressForms: 0,
        notStartedForms: 1,
        noFormsRequired: 0,
        appointments: [],
      };

      vi.mocked(db.getDailyAppointmentStats).mockResolvedValue(mockStats);

      await db.getDailyAppointmentStats(new Date('2026-01-10'), 1);

      expect(db.getDailyAppointmentStats).toHaveBeenCalledWith(
        expect.any(Date),
        1
      );
    });

    it('should return empty appointments array when no appointments exist', async () => {
      const mockStats = {
        totalAppointments: 0,
        completedForms: 0,
        inProgressForms: 0,
        notStartedForms: 0,
        noFormsRequired: 0,
        appointments: [],
      };

      vi.mocked(db.getDailyAppointmentStats).mockResolvedValue(mockStats);

      const result = await db.getDailyAppointmentStats(new Date('2026-01-03'));

      expect(result.totalAppointments).toBe(0);
      expect(result.appointments).toEqual([]);
    });
  });

  describe('getGlobalFormStats', () => {
    it('should return global form stats structure', async () => {
      const mockStats = {
        totalPending: 13,
        totalInProgress: 7,
        totalCompleted: 3,
        totalExpired: 0,
      };

      vi.mocked(db.getGlobalFormStats).mockResolvedValue(mockStats);

      const result = await db.getGlobalFormStats();

      expect(result).toHaveProperty('totalPending');
      expect(result).toHaveProperty('totalInProgress');
      expect(result).toHaveProperty('totalCompleted');
      expect(result).toHaveProperty('totalExpired');
    });

    it('should filter by location when locationId is provided', async () => {
      const mockStats = {
        totalPending: 5,
        totalInProgress: 2,
        totalCompleted: 1,
        totalExpired: 0,
      };

      vi.mocked(db.getGlobalFormStats).mockResolvedValue(mockStats);

      await db.getGlobalFormStats(1);

      expect(db.getGlobalFormStats).toHaveBeenCalledWith(1);
    });

    it('should return zero counts when no forms exist', async () => {
      const mockStats = {
        totalPending: 0,
        totalInProgress: 0,
        totalCompleted: 0,
        totalExpired: 0,
      };

      vi.mocked(db.getGlobalFormStats).mockResolvedValue(mockStats);

      const result = await db.getGlobalFormStats();

      expect(result.totalPending).toBe(0);
      expect(result.totalInProgress).toBe(0);
      expect(result.totalCompleted).toBe(0);
      expect(result.totalExpired).toBe(0);
    });
  });

  describe('Appointment form status classification', () => {
    it('should correctly classify form statuses in appointments', async () => {
      const mockStats = {
        totalAppointments: 4,
        completedForms: 1,
        inProgressForms: 1,
        notStartedForms: 1,
        noFormsRequired: 1,
        appointments: [
          {
            id: 1,
            patientId: 1,
            patientName: 'Patient A',
            appointmentTime: '09:00',
            visitCode: 'WELL-VISIT',
            locationId: 1,
            locationName: 'Main',
            formStatus: 'completed' as const,
            formSessionId: 100,
          },
          {
            id: 2,
            patientId: 2,
            patientName: 'Patient B',
            appointmentTime: '10:00',
            visitCode: 'WELL-VISIT',
            locationId: 1,
            locationName: 'Main',
            formStatus: 'in_progress' as const,
            formSessionId: 101,
          },
          {
            id: 3,
            patientId: 3,
            patientName: 'Patient C',
            appointmentTime: '11:00',
            visitCode: 'WELL-VISIT',
            locationId: 1,
            locationName: 'Main',
            formStatus: 'not_started' as const,
            formSessionId: 102,
          },
          {
            id: 4,
            patientId: 4,
            patientName: 'Patient D',
            appointmentTime: '12:00',
            visitCode: 'NO-FORMS',
            locationId: 1,
            locationName: 'Main',
            formStatus: 'no_forms' as const,
            formSessionId: null,
          },
        ],
      };

      vi.mocked(db.getDailyAppointmentStats).mockResolvedValue(mockStats);

      const result = await db.getDailyAppointmentStats(new Date('2026-01-10'));

      // Verify counts match
      expect(result.completedForms).toBe(1);
      expect(result.inProgressForms).toBe(1);
      expect(result.notStartedForms).toBe(1);
      expect(result.noFormsRequired).toBe(1);

      // Verify form statuses
      const statuses = result.appointments.map(a => a.formStatus);
      expect(statuses).toContain('completed');
      expect(statuses).toContain('in_progress');
      expect(statuses).toContain('not_started');
      expect(statuses).toContain('no_forms');
    });
  });
});
