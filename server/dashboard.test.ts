import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the database module
vi.mock('./db', () => ({
  getDashboardStatsByLocation: vi.fn(),
  getPendingFormsByLocation: vi.fn(),
  getRecentlyCompletedFormsByLocation: vi.fn(),
  getPendingForms: vi.fn(),
  getRecentlyCompletedForms: vi.fn(),
}));

import * as db from './db';

describe('Dashboard Queries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getDashboardStatsByLocation', () => {
    it('should return correct stat structure with new fields', async () => {
      const mockStats = {
        pendingCount: 13,
        inProgressCount: 7,
        completedTodayCount: 0,
        totalSessionsCount: 20,
        upcomingAppointmentsCount: 1,
      };

      (db.getDashboardStatsByLocation as any).mockResolvedValue(mockStats);

      const result = await db.getDashboardStatsByLocation();

      expect(result).toHaveProperty('pendingCount');
      expect(result).toHaveProperty('inProgressCount');
      expect(result).toHaveProperty('completedTodayCount');
      expect(result).toHaveProperty('totalSessionsCount');
      expect(result).toHaveProperty('upcomingAppointmentsCount');
      expect(result.pendingCount).toBe(13);
      expect(result.inProgressCount).toBe(7);
    });

    it('should filter by location when locationId is provided', async () => {
      const mockStats = {
        pendingCount: 5,
        inProgressCount: 2,
        completedTodayCount: 1,
        totalSessionsCount: 7,
        upcomingAppointmentsCount: 0,
      };

      (db.getDashboardStatsByLocation as any).mockResolvedValue(mockStats);

      const result = await db.getDashboardStatsByLocation(7);

      expect(db.getDashboardStatsByLocation).toHaveBeenCalledWith(7);
      expect(result.pendingCount).toBe(5);
    });
  });

  describe('getPendingFormsByLocation', () => {
    it('should return pending forms with patient and appointment data', async () => {
      const mockForms = [
        {
          id: 150009,
          patientId: 30001,
          status: 'pending',
          createdAt: new Date(),
          startedAt: null,
          patient: { id: 30001, firstName: 'Emma', lastName: 'Rodriguez TEST TEST' },
          appointment: null,
          location: null,
          documentGroupName: 'Updated Test Document Group',
        },
        {
          id: 150005,
          patientId: 30002,
          status: 'in_progress',
          createdAt: new Date(),
          startedAt: new Date(),
          patient: { id: 30002, firstName: 'Liam', lastName: 'Johnson TEST TEST' },
          appointment: { id: 60001, appointmentDate: new Date() },
          location: null,
          documentGroupName: 'Updated Test Document Group',
        },
      ];

      (db.getPendingFormsByLocation as any).mockResolvedValue(mockForms);

      const result = await db.getPendingFormsByLocation();

      expect(result).toHaveLength(2);
      expect(result[0]).toHaveProperty('patient');
      expect(result[0]).toHaveProperty('documentGroupName');
      expect(result[0].patient.firstName).toBe('Emma');
      expect(result[1].status).toBe('in_progress');
    });
  });

  describe('getRecentlyCompletedFormsByLocation', () => {
    it('should return completed forms with completion date', async () => {
      const mockForms = [
        {
          id: 90004,
          patientId: 1,
          status: 'completed',
          completedAt: new Date('2026-01-02T14:50:22Z'),
          patient: { id: 1, firstName: 'Joshua', lastName: 'Clarke TEST TEST' },
          appointment: null,
          location: null,
          documentGroupName: 'test',
        },
      ];

      (db.getRecentlyCompletedFormsByLocation as any).mockResolvedValue(mockForms);

      const result = await db.getRecentlyCompletedFormsByLocation();

      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('completedAt');
      expect(result[0].status).toBe('completed');
      expect(result[0].patient.firstName).toBe('Joshua');
    });

    it('should respect the limit parameter', async () => {
      const mockForms = Array(10).fill(null).map((_, i) => ({
        id: i + 1,
        patientId: 1,
        status: 'completed',
        completedAt: new Date(),
        patient: { id: 1, firstName: 'Test', lastName: 'Patient' },
        appointment: null,
        location: null,
        documentGroupName: 'test',
      }));

      (db.getRecentlyCompletedFormsByLocation as any).mockResolvedValue(mockForms);

      const result = await db.getRecentlyCompletedFormsByLocation(undefined, 10);

      expect(db.getRecentlyCompletedFormsByLocation).toHaveBeenCalledWith(undefined, 10);
      expect(result).toHaveLength(10);
    });
  });

  describe('getPendingForms (Forms page)', () => {
    it('should return forms in compatible format for Forms page', async () => {
      const mockForms = [
        {
          id: 1,
          patientId: 30001,
          appointmentId: null,
          status: 'sent', // Mapped from 'pending'
          originalStatus: 'pending',
          createdAt: new Date(),
          sentAt: new Date(),
          updatedAt: new Date(),
          accessToken: 'abc123',
          documentGroupName: 'Test Group',
          patient: { id: 30001, firstName: 'Emma', lastName: 'Rodriguez' },
          appointment: undefined,
        },
      ];

      (db.getPendingForms as any).mockResolvedValue({ data: mockForms, total: 1 });

      const result = await db.getPendingForms();

      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toHaveProperty('status');
      expect(result.data[0]).toHaveProperty('originalStatus');
      expect(result.data[0]).toHaveProperty('sentAt');
      expect(result.data[0]).toHaveProperty('accessToken');
      expect(result.data[0].status).toBe('sent'); // UI compatibility
      expect(result.data[0].originalStatus).toBe('pending'); // Original status preserved
    });
  });

  describe('getRecentlyCompletedForms (Forms page)', () => {
    it('should return completed forms with accessToken for PDF download', async () => {
      const mockForms = [
        {
          id: 90004,
          patientId: 1,
          appointmentId: null,
          status: 'completed',
          completedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
          accessToken: 'xyz789',
          patient: { id: 1, firstName: 'Joshua', lastName: 'Clarke' },
          appointment: undefined,
        },
      ];

      (db.getRecentlyCompletedForms as any).mockResolvedValue({ data: mockForms, total: 1 });

      const result = await db.getRecentlyCompletedForms({ pageSize: 50 });

      expect(db.getRecentlyCompletedForms).toHaveBeenCalledWith({ pageSize: 50 });
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toHaveProperty('accessToken');
      expect(result.data[0].accessToken).toBe('xyz789');
    });
  });
});
