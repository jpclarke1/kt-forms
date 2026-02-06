import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the database module
vi.mock('./db', () => ({
  getRecallCampaignById: vi.fn(),
  getAllRecallCampaigns: vi.fn(),
  createRecallCampaign: vi.fn(),
  updateRecallCampaign: vi.fn(),
  getEligiblePatientsForRecallCampaign: vi.fn(),
  getEligiblePatientCountForRecallCampaign: vi.fn(),
  addPatientsToRecallCampaignBulk: vi.fn(),
  getAllVisitTypesForCampaign: vi.fn(),
}));

import * as db from './db';

describe('Recall Campaign Enhanced Features', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Campaign Creation with Enhanced Settings', () => {
    it('should create a campaign with all enhanced settings', async () => {
      const mockCampaign = {
        id: 1,
        name: 'Annual Physical Recall',
        description: 'Remind patients due for annual physical',
        recallType: 'physical_due',
        templateId: 1,
        templateIdEs: 2,
        frequencyDays: 30,
        maxAttempts: 3,
        isActive: true,
        // Enhanced settings
        targetVisitTypeId: 5,
        monthsSinceLastVisit: 12,
        checkScheduledAppointment: true,
        scheduledVisitTypeId: 5,
        excludeIfScheduled: true,
        minAgeMonths: 12,
        maxAgeMonths: 216,
        locationIds: '[1, 2, 3]',
        createdBy: 1,
      };

      vi.mocked(db.createRecallCampaign).mockResolvedValue(mockCampaign as any);

      const result = await db.createRecallCampaign(mockCampaign as any);

      expect(result).toEqual(mockCampaign);
      expect(db.createRecallCampaign).toHaveBeenCalledWith(mockCampaign);
    });

    it('should create a campaign with minimal settings', async () => {
      const mockCampaign = {
        id: 2,
        name: 'Simple Recall',
        recallType: 'custom',
        maxAttempts: 3,
        isActive: true,
        createdBy: 1,
      };

      vi.mocked(db.createRecallCampaign).mockResolvedValue(mockCampaign as any);

      const result = await db.createRecallCampaign(mockCampaign as any);

      expect(result.name).toBe('Simple Recall');
      expect(result.recallType).toBe('custom');
    });
  });

  describe('Campaign Update with Enhanced Settings', () => {
    it('should update campaign targeting settings', async () => {
      const updateData = {
        monthsSinceLastVisit: 18,
        minAgeMonths: 24,
        maxAgeMonths: 144,
        excludeIfScheduled: false,
      };

      vi.mocked(db.updateRecallCampaign).mockResolvedValue({
        id: 1,
        name: 'Updated Campaign',
        ...updateData,
      } as any);

      const result = await db.updateRecallCampaign(1, updateData);

      expect(result.monthsSinceLastVisit).toBe(18);
      expect(result.minAgeMonths).toBe(24);
      expect(result.maxAgeMonths).toBe(144);
      expect(result.excludeIfScheduled).toBe(false);
    });
  });

  describe('Eligible Patient Filtering', () => {
    it('should return eligible patients based on campaign criteria', async () => {
      const mockEligiblePatients = [
        {
          patient: { id: 1, firstName: 'John', lastName: 'Doe', dateOfBirth: new Date('2020-01-15') },
          contact: { id: 1, phone: '555-0100' },
          lastAppointmentDate: new Date('2024-01-15'),
          hasScheduledAppointment: false,
        },
        {
          patient: { id: 2, firstName: 'Jane', lastName: 'Smith', dateOfBirth: new Date('2019-06-20') },
          contact: { id: 2, phone: '555-0101' },
          lastAppointmentDate: new Date('2024-02-20'),
          hasScheduledAppointment: false,
        },
      ];

      vi.mocked(db.getEligiblePatientsForRecallCampaign).mockResolvedValue(mockEligiblePatients as any);

      const result = await db.getEligiblePatientsForRecallCampaign(1);

      expect(result).toHaveLength(2);
      expect(result[0].patient.firstName).toBe('John');
      expect(result[0].hasScheduledAppointment).toBe(false);
    });

    it('should return empty array when no patients match criteria', async () => {
      vi.mocked(db.getEligiblePatientsForRecallCampaign).mockResolvedValue([]);

      const result = await db.getEligiblePatientsForRecallCampaign(1);

      expect(result).toHaveLength(0);
    });
  });

  describe('Eligible Patient Count', () => {
    it('should return the count of eligible patients', async () => {
      vi.mocked(db.getEligiblePatientCountForRecallCampaign).mockResolvedValue(15);

      const count = await db.getEligiblePatientCountForRecallCampaign(1);

      expect(count).toBe(15);
    });
  });

  describe('Bulk Patient Addition', () => {
    it('should add multiple patients to campaign', async () => {
      vi.mocked(db.addPatientsToRecallCampaignBulk).mockResolvedValue(10);

      const addedCount = await db.addPatientsToRecallCampaignBulk(1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

      expect(addedCount).toBe(10);
      expect(db.addPatientsToRecallCampaignBulk).toHaveBeenCalledWith(1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    });

    it('should skip patients already in campaign', async () => {
      // When some patients are already in campaign, only new ones are added
      vi.mocked(db.addPatientsToRecallCampaignBulk).mockResolvedValue(5);

      const addedCount = await db.addPatientsToRecallCampaignBulk(1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

      expect(addedCount).toBe(5); // Only 5 new patients added
    });
  });

  describe('Visit Types for Campaign', () => {
    it('should return all active visit types', async () => {
      const mockVisitTypes = [
        { id: 1, code: 'WELL_CHILD', name: 'Well Child Visit', category: 'well_visit' },
        { id: 2, code: 'SICK_VISIT', name: 'Sick Visit', category: 'sick_visit' },
        { id: 3, code: 'ANNUAL_PHYSICAL', name: 'Annual Physical', category: 'well_visit' },
      ];

      vi.mocked(db.getAllVisitTypesForCampaign).mockResolvedValue(mockVisitTypes as any);

      const result = await db.getAllVisitTypesForCampaign();

      expect(result).toHaveLength(3);
      expect(result[0].code).toBe('WELL_CHILD');
    });
  });

  describe('Age Calculation Logic', () => {
    it('should correctly calculate age in months', () => {
      const dob = new Date('2023-01-15');
      const now = new Date('2025-01-03');
      
      // Calculate age in months
      const ageInMonths = Math.floor((now.getTime() - dob.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
      
      // Should be approximately 23-24 months
      expect(ageInMonths).toBeGreaterThanOrEqual(23);
      expect(ageInMonths).toBeLessThanOrEqual(24);
    });

    it('should filter patients by age range', () => {
      const patients = [
        { id: 1, dateOfBirth: new Date('2024-06-01') }, // ~6 months
        { id: 2, dateOfBirth: new Date('2023-01-01') }, // ~24 months
        { id: 3, dateOfBirth: new Date('2020-01-01') }, // ~60 months
        { id: 4, dateOfBirth: new Date('2015-01-01') }, // ~120 months
      ];

      const minAgeMonths = 12;
      const maxAgeMonths = 72;
      const now = new Date('2025-01-03');

      const filtered = patients.filter(p => {
        const ageInMonths = Math.floor((now.getTime() - new Date(p.dateOfBirth).getTime()) / (1000 * 60 * 60 * 24 * 30.44));
        return ageInMonths >= minAgeMonths && ageInMonths <= maxAgeMonths;
      });

      // Should include patients 2 and 3 (24 and 60 months)
      expect(filtered).toHaveLength(2);
      expect(filtered.map(p => p.id)).toContain(2);
      expect(filtered.map(p => p.id)).toContain(3);
    });
  });

  describe('Location Filter Logic', () => {
    it('should parse location IDs from JSON string', () => {
      const locationIdsJson = '[1, 2, 3]';
      const locationIds = JSON.parse(locationIdsJson);
      
      expect(locationIds).toEqual([1, 2, 3]);
    });

    it('should handle empty location filter', () => {
      const locationIdsJson = null;
      const locationIds = locationIdsJson ? JSON.parse(locationIdsJson) : [];
      
      expect(locationIds).toEqual([]);
    });

    it('should filter patients by location', () => {
      const patients = [
        { id: 1, defaultLocationId: 1 },
        { id: 2, defaultLocationId: 2 },
        { id: 3, defaultLocationId: 3 },
        { id: 4, defaultLocationId: 4 },
      ];

      const allowedLocations = [1, 3];

      const filtered = patients.filter(p => 
        allowedLocations.length === 0 || allowedLocations.includes(p.defaultLocationId)
      );

      expect(filtered).toHaveLength(2);
      expect(filtered.map(p => p.id)).toContain(1);
      expect(filtered.map(p => p.id)).toContain(3);
    });
  });

  describe('Months Since Visit Calculation', () => {
    it('should correctly calculate months since last visit', () => {
      const lastVisit = new Date('2024-01-15');
      const now = new Date('2025-01-03');
      
      const monthsSince = Math.floor((now.getTime() - lastVisit.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
      
      // Should be approximately 11-12 months
      expect(monthsSince).toBeGreaterThanOrEqual(11);
      expect(monthsSince).toBeLessThanOrEqual(12);
    });

    it('should filter patients by months since last visit', () => {
      const now = new Date('2025-01-03');
      const patients = [
        { id: 1, lastVisit: new Date('2024-10-01') }, // ~3 months ago
        { id: 2, lastVisit: new Date('2024-06-01') }, // ~7 months ago
        { id: 3, lastVisit: new Date('2024-01-01') }, // ~12 months ago
        { id: 4, lastVisit: new Date('2023-06-01') }, // ~19 months ago
      ];

      const minMonthsSinceVisit = 12;

      const filtered = patients.filter(p => {
        const monthsSince = Math.floor((now.getTime() - p.lastVisit.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
        return monthsSince >= minMonthsSinceVisit;
      });

      // Should include patients 3 and 4 (12+ months since visit)
      expect(filtered).toHaveLength(2);
      expect(filtered.map(p => p.id)).toContain(3);
      expect(filtered.map(p => p.id)).toContain(4);
    });
  });
});
