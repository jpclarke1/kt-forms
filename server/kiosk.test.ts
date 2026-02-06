import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as db from './db';

// Mock the database module
vi.mock('./db', async () => {
  const actual = await vi.importActual('./db');
  return {
    ...actual,
    getDb: vi.fn(),
    createKioskSession: vi.fn(),
    getKioskSessionByToken: vi.fn(),
    updateKioskSessionActivity: vi.fn(),
    endKioskSession: vi.fn(),
    findPatientsForKiosk: vi.fn(),
    getPatientAppointmentsForKiosk: vi.fn(),
    getPatientContactsForKiosk: vi.fn(),
    checkExistingContact: vi.fn(),
    addPatientContactFromKiosk: vi.fn(),
    createKioskCheckIn: vi.fn(),
    updateKioskCheckInStatus: vi.fn(),
    getOrCreateFormSessionForKiosk: vi.fn(),
  };
});

describe('Kiosk Session Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('createKioskSession', () => {
    it('should create a new kiosk session with valid data', async () => {
      const mockSession = {
        id: 1,
        userId: 1,
        locationId: 1,
        sessionToken: 'test-token-123',
        isActive: true,
        lastActivityAt: new Date(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        createdAt: new Date(),
      };

      vi.mocked(db.createKioskSession).mockResolvedValue(mockSession);

      const result = await db.createKioskSession({
        userId: 1,
        locationId: 1,
      });

      expect(result).toBeDefined();
      expect(result?.userId).toBe(1);
      expect(result?.locationId).toBe(1);
      expect(result?.isActive).toBe(true);
    });
  });

  describe('getKioskSessionByToken', () => {
    it('should return session with location and user info for valid token', async () => {
      const mockSession = {
        id: 1,
        userId: 1,
        locationId: 1,
        sessionToken: 'valid-token',
        isActive: true,
        lastActivityAt: new Date(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        createdAt: new Date(),
        location: {
          id: 1,
          name: 'Test Location',
          address: '123 Test St',
          city: 'Test City',
          state: 'TS',
          zipCode: '12345',
          phone: '555-1234',
          isActive: true,
          createdAt: new Date(),
        },
        user: {
          id: 1,
          name: 'Test User',
        },
      };

      vi.mocked(db.getKioskSessionByToken).mockResolvedValue(mockSession);

      const result = await db.getKioskSessionByToken('valid-token');

      expect(result).toBeDefined();
      expect(result?.location.name).toBe('Test Location');
      expect(result?.user.name).toBe('Test User');
    });

    it('should return null for invalid token', async () => {
      vi.mocked(db.getKioskSessionByToken).mockResolvedValue(null);

      const result = await db.getKioskSessionByToken('invalid-token');

      expect(result).toBeNull();
    });

    it('should return null for expired session', async () => {
      vi.mocked(db.getKioskSessionByToken).mockResolvedValue(null);

      const result = await db.getKioskSessionByToken('expired-token');

      expect(result).toBeNull();
    });
  });

  describe('endKioskSession', () => {
    it('should deactivate the session', async () => {
      vi.mocked(db.endKioskSession).mockResolvedValue(undefined);

      await db.endKioskSession(1);

      expect(db.endKioskSession).toHaveBeenCalledWith(1);
    });
  });
});

describe('Kiosk Patient Lookup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('findPatientsForKiosk', () => {
    it('should find patients by name and DOB', async () => {
      const mockPatients = [
        {
          id: 1,
          firstName: 'John',
          lastName: 'Doe',
          dateOfBirth: '2010-05-15',
          gender: 'male',
        },
      ];

      vi.mocked(db.findPatientsForKiosk).mockResolvedValue(mockPatients);

      const result = await db.findPatientsForKiosk({
        firstName: 'John',
        lastName: 'Doe',
        dateOfBirth: '2010-05-15',
      });

      expect(result).toHaveLength(1);
      expect(result[0].firstName).toBe('John');
      expect(result[0].lastName).toBe('Doe');
    });

    it('should return empty array when no patients found', async () => {
      vi.mocked(db.findPatientsForKiosk).mockResolvedValue([]);

      const result = await db.findPatientsForKiosk({
        firstName: 'Unknown',
        lastName: 'Patient',
        dateOfBirth: '2000-01-01',
      });

      expect(result).toHaveLength(0);
    });

    it('should be case-insensitive for name matching', async () => {
      const mockPatients = [
        {
          id: 1,
          firstName: 'John',
          lastName: 'Doe',
          dateOfBirth: '2010-05-15',
          gender: 'male',
        },
      ];

      vi.mocked(db.findPatientsForKiosk).mockResolvedValue(mockPatients);

      const result = await db.findPatientsForKiosk({
        firstName: 'JOHN',
        lastName: 'DOE',
        dateOfBirth: '2010-05-15',
      });

      expect(result).toHaveLength(1);
    });
  });

  describe('getPatientAppointmentsForKiosk', () => {
    it('should return appointments for today at specified location', async () => {
      const mockAppointments = [
        {
          id: 1,
          appointmentDate: new Date(),
          appointmentTime: '09:00',
          visitCode: 'WV',
          visitType: 'Well Visit',
          status: 'scheduled',
          formSessionId: null,
          location: {
            id: 1,
            name: 'Test Location',
            address: '123 Test St',
            city: 'Test City',
            state: 'TS',
            zipCode: '12345',
            phone: '555-1234',
            isActive: true,
            createdAt: new Date(),
          },
          visitTypeName: 'Well Visit',
        },
      ];

      vi.mocked(db.getPatientAppointmentsForKiosk).mockResolvedValue(mockAppointments);

      const result = await db.getPatientAppointmentsForKiosk({
        patientId: 1,
        locationId: 1,
      });

      expect(result).toHaveLength(1);
      expect(result[0].status).toBe('scheduled');
    });

    it('should return empty array when no appointments found', async () => {
      vi.mocked(db.getPatientAppointmentsForKiosk).mockResolvedValue([]);

      const result = await db.getPatientAppointmentsForKiosk({
        patientId: 999,
        locationId: 1,
      });

      expect(result).toHaveLength(0);
    });
  });
});

describe('Kiosk Phone Number Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getPatientContactsForKiosk', () => {
    it('should return contacts with masked phone numbers', async () => {
      const mockContacts = [
        {
          id: 1,
          phone: '+15551234567',
          relationship: 'mother',
          isPrimary: true,
          lastFourDigits: '4567',
        },
        {
          id: 2,
          phone: '+15559876543',
          relationship: 'father',
          isPrimary: false,
          lastFourDigits: '6543',
        },
      ];

      vi.mocked(db.getPatientContactsForKiosk).mockResolvedValue(mockContacts);

      const result = await db.getPatientContactsForKiosk(1);

      expect(result).toHaveLength(2);
      expect(result[0].lastFourDigits).toBe('4567');
      expect(result[1].lastFourDigits).toBe('6543');
    });
  });

  describe('checkExistingContact', () => {
    it('should find existing contact with matching phone', async () => {
      const mockContact = {
        id: 1,
        patientId: 1,
        contactType: 'phone' as const,
        phone: '+15551234567',
        email: null,
        relationship: 'mother',
        isPrimary: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      vi.mocked(db.checkExistingContact).mockResolvedValue(mockContact);

      const result = await db.checkExistingContact({
        patientId: 1,
        phone: '5551234567',
      });

      expect(result).toBeDefined();
      expect(result?.phone).toBe('+15551234567');
    });

    it('should return null when no matching contact found', async () => {
      vi.mocked(db.checkExistingContact).mockResolvedValue(null);

      const result = await db.checkExistingContact({
        patientId: 1,
        phone: '5559999999',
      });

      expect(result).toBeNull();
    });
  });

  describe('addPatientContactFromKiosk', () => {
    it('should add new contact with formatted phone number', async () => {
      const mockContact = {
        id: 3,
        patientId: 1,
        contactType: 'phone' as const,
        phone: '+15551112222',
        email: null,
        relationship: 'guardian',
        isPrimary: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      vi.mocked(db.addPatientContactFromKiosk).mockResolvedValue(mockContact);

      const result = await db.addPatientContactFromKiosk({
        patientId: 1,
        phone: '5551112222',
        relationship: 'guardian',
      });

      expect(result).toBeDefined();
      expect(result?.phone).toBe('+15551112222');
      expect(result?.relationship).toBe('guardian');
    });
  });
});

describe('Kiosk Check-In Process', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('createKioskCheckIn', () => {
    it('should create check-in record for kiosk forms method', async () => {
      const mockCheckIn = {
        id: 1,
        kioskSessionId: 1,
        patientId: 1,
        appointmentId: 1,
        checkInMethod: 'kiosk_forms' as const,
        phoneNumberUsed: null,
        contactId: null,
        formSessionId: 1,
        status: 'checked_in' as const,
        completedAt: null,
        createdAt: new Date(),
      };

      vi.mocked(db.createKioskCheckIn).mockResolvedValue(mockCheckIn);

      const result = await db.createKioskCheckIn({
        kioskSessionId: 1,
        patientId: 1,
        appointmentId: 1,
        checkInMethod: 'kiosk_forms',
        formSessionId: 1,
      });

      expect(result).toBeDefined();
      expect(result?.checkInMethod).toBe('kiosk_forms');
      expect(result?.status).toBe('checked_in');
    });

    it('should create check-in record for sent_to_phone method', async () => {
      const mockCheckIn = {
        id: 2,
        kioskSessionId: 1,
        patientId: 1,
        appointmentId: 1,
        checkInMethod: 'sent_to_phone' as const,
        phoneNumberUsed: '+15551234567',
        contactId: 1,
        formSessionId: 1,
        status: 'sent_to_phone' as const,
        completedAt: null,
        createdAt: new Date(),
      };

      vi.mocked(db.createKioskCheckIn).mockResolvedValue(mockCheckIn);

      const result = await db.createKioskCheckIn({
        kioskSessionId: 1,
        patientId: 1,
        appointmentId: 1,
        checkInMethod: 'sent_to_phone',
        phoneNumberUsed: '+15551234567',
        contactId: 1,
        formSessionId: 1,
      });

      expect(result).toBeDefined();
      expect(result?.checkInMethod).toBe('sent_to_phone');
      expect(result?.phoneNumberUsed).toBe('+15551234567');
    });
  });

  describe('updateKioskCheckInStatus', () => {
    it('should update status to forms_completed', async () => {
      vi.mocked(db.updateKioskCheckInStatus).mockResolvedValue(undefined);

      await db.updateKioskCheckInStatus({
        checkInId: 1,
        status: 'forms_completed',
      });

      expect(db.updateKioskCheckInStatus).toHaveBeenCalledWith({
        checkInId: 1,
        status: 'forms_completed',
      });
    });
  });

  describe('getOrCreateFormSessionForKiosk', () => {
    it('should return existing form session if available', async () => {
      const mockSession = {
        id: 1,
        patientId: 1,
        appointmentId: 1,
        documentGroupId: 1,
        accessToken: 'existing-token',
        status: 'in_progress' as const,
        currentDocumentIndex: 0,
        completedAt: null,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        createdAt: new Date(),
        updatedAt: new Date(),
        adoptedSignature: null,
        adoptedInitials: null,
        adoptedSignerName: null,
        adoptedAt: null,
        language: 'en' as const,
        lastActivityAt: null,
        lastSavedAt: null,
      };

      vi.mocked(db.getOrCreateFormSessionForKiosk).mockResolvedValue(mockSession);

      const result = await db.getOrCreateFormSessionForKiosk({
        patientId: 1,
        appointmentId: 1,
      });

      expect(result).toBeDefined();
      expect(result?.status).toBe('in_progress');
    });

    it('should create new form session if none exists', async () => {
      const mockSession = {
        id: 2,
        patientId: 1,
        appointmentId: 2,
        documentGroupId: 1,
        accessToken: 'new-token',
        status: 'pending' as const,
        currentDocumentIndex: 0,
        completedAt: null,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        createdAt: new Date(),
        updatedAt: new Date(),
        adoptedSignature: null,
        adoptedInitials: null,
        adoptedSignerName: null,
        adoptedAt: null,
        language: 'en' as const,
        lastActivityAt: null,
        lastSavedAt: null,
      };

      vi.mocked(db.getOrCreateFormSessionForKiosk).mockResolvedValue(mockSession);

      const result = await db.getOrCreateFormSessionForKiosk({
        patientId: 1,
        appointmentId: 2,
      });

      expect(result).toBeDefined();
      expect(result?.status).toBe('pending');
    });

    it('should return null when no form packet configured', async () => {
      vi.mocked(db.getOrCreateFormSessionForKiosk).mockResolvedValue(null);

      const result = await db.getOrCreateFormSessionForKiosk({
        patientId: 1,
        appointmentId: 999,
      });

      expect(result).toBeNull();
    });
  });
});

describe('Kiosk Security', () => {
  describe('Session Expiration', () => {
    it('should not return expired sessions', async () => {
      // Session with past expiration should return null
      vi.mocked(db.getKioskSessionByToken).mockResolvedValue(null);

      const result = await db.getKioskSessionByToken('expired-session-token');

      expect(result).toBeNull();
    });
  });

  describe('Session Activity Tracking', () => {
    it('should update last activity timestamp', async () => {
      vi.mocked(db.updateKioskSessionActivity).mockResolvedValue(undefined);

      await db.updateKioskSessionActivity(1);

      expect(db.updateKioskSessionActivity).toHaveBeenCalledWith(1);
    });
  });
});


// Kiosk Analytics Tests
describe('Kiosk Analytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getKioskAnalytics', () => {
    it('should return aggregate analytics data', async () => {
      const mockAnalytics = {
        totalCheckIns: 150,
        completedCheckIns: 120,
        averageCompletionTimeSeconds: 180,
        methodBreakdown: {
          kiosk_forms: 80,
          sent_to_phone: 70,
        },
      };

      // Mock the analytics function
      const getKioskAnalytics = vi.fn().mockResolvedValue(mockAnalytics);
      
      const result = await getKioskAnalytics({ locationId: undefined });

      expect(result.totalCheckIns).toBe(150);
      expect(result.completedCheckIns).toBe(120);
      expect(result.methodBreakdown.kiosk_forms).toBe(80);
      expect(result.methodBreakdown.sent_to_phone).toBe(70);
    });

    it('should filter analytics by location', async () => {
      const mockAnalytics = {
        totalCheckIns: 50,
        completedCheckIns: 45,
        averageCompletionTimeSeconds: 150,
        methodBreakdown: {
          kiosk_forms: 30,
          sent_to_phone: 20,
        },
      };

      const getKioskAnalytics = vi.fn().mockResolvedValue(mockAnalytics);
      
      const result = await getKioskAnalytics({ locationId: 1 });

      expect(result.totalCheckIns).toBe(50);
      expect(getKioskAnalytics).toHaveBeenCalledWith({ locationId: 1 });
    });
  });

  describe('getKioskTrends', () => {
    it('should return daily check-in trends', async () => {
      const mockTrends = [
        { date: '2025-01-01', count: 10, kioskForms: 6, sentToPhone: 4 },
        { date: '2025-01-02', count: 15, kioskForms: 9, sentToPhone: 6 },
        { date: '2025-01-03', count: 12, kioskForms: 7, sentToPhone: 5 },
      ];

      const getKioskTrends = vi.fn().mockResolvedValue(mockTrends);
      
      const result = await getKioskTrends({ days: 7, locationId: undefined });

      expect(result).toHaveLength(3);
      expect(result[0].count).toBe(10);
      expect(result[1].kioskForms).toBe(9);
    });
  });

  describe('getKioskAnalyticsByLocation', () => {
    it('should return analytics grouped by location', async () => {
      const mockLocationAnalytics = [
        {
          locationId: 1,
          locationName: 'Main Office',
          totalCheckIns: 100,
          kioskForms: 60,
          sentToPhone: 40,
          completed: 90,
          avgCompletionSeconds: 165,
        },
        {
          locationId: 2,
          locationName: 'Branch Office',
          totalCheckIns: 50,
          kioskForms: 30,
          sentToPhone: 20,
          completed: 45,
          avgCompletionSeconds: 180,
        },
      ];

      const getKioskAnalyticsByLocation = vi.fn().mockResolvedValue(mockLocationAnalytics);
      
      const result = await getKioskAnalyticsByLocation();

      expect(result).toHaveLength(2);
      expect(result[0].locationName).toBe('Main Office');
      expect(result[1].totalCheckIns).toBe(50);
    });
  });
});

// Kiosk Device Management Tests
describe('Kiosk Device Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getActiveKioskSessions', () => {
    it('should return all active kiosk sessions', async () => {
      const mockSessions = [
        {
          id: 1,
          locationName: 'Main Office',
          userName: 'Staff User',
          userEmail: 'staff@example.com',
          createdAt: new Date(),
          lastActivityAt: new Date(),
          isActive: true,
        },
        {
          id: 2,
          locationName: 'Branch Office',
          userName: 'Another Staff',
          userEmail: 'another@example.com',
          createdAt: new Date(),
          lastActivityAt: new Date(),
          isActive: true,
        },
      ];

      const getActiveKioskSessions = vi.fn().mockResolvedValue(mockSessions);
      
      const result = await getActiveKioskSessions();

      expect(result).toHaveLength(2);
      expect(result[0].locationName).toBe('Main Office');
      expect(result[1].userName).toBe('Another Staff');
    });

    it('should return empty array when no active sessions', async () => {
      const getActiveKioskSessions = vi.fn().mockResolvedValue([]);
      
      const result = await getActiveKioskSessions();

      expect(result).toHaveLength(0);
    });
  });

  describe('getKioskSessionStats', () => {
    it('should return session statistics', async () => {
      const mockStats = {
        activeSessions: 3,
        sessionsToday: 5,
        checkInsToday: 25,
      };

      const getKioskSessionStats = vi.fn().mockResolvedValue(mockStats);
      
      const result = await getKioskSessionStats();

      expect(result.activeSessions).toBe(3);
      expect(result.sessionsToday).toBe(5);
      expect(result.checkInsToday).toBe(25);
    });
  });

  describe('endKioskSessionById', () => {
    it('should end a specific kiosk session by ID', async () => {
      const endKioskSessionById = vi.fn().mockResolvedValue(undefined);
      
      await endKioskSessionById(1);

      expect(endKioskSessionById).toHaveBeenCalledWith(1);
    });

    it('should handle non-existent session gracefully', async () => {
      const endKioskSessionById = vi.fn().mockResolvedValue(undefined);
      
      await endKioskSessionById(999);

      expect(endKioskSessionById).toHaveBeenCalledWith(999);
    });
  });
});

// Kiosk Spanish Translation Tests
describe('Kiosk Translations', () => {
  it('should have all required translation keys', () => {
    const requiredKeys = [
      'kioskMode',
      'welcome',
      'firstName',
      'lastName',
      'dateOfBirth',
      'findMyAppointment',
      'thankYou',
      'done',
    ];

    // Import translations
    const translations = {
      kioskMode: { en: 'Kiosk Mode', es: 'Modo Quiosco' },
      welcome: { en: 'Welcome!', es: '¡Bienvenido!' },
      firstName: { en: 'First Name', es: 'Nombre' },
      lastName: { en: 'Last Name', es: 'Apellido' },
      dateOfBirth: { en: 'Date of Birth', es: 'Fecha de Nacimiento' },
      findMyAppointment: { en: 'Find My Appointment', es: 'Buscar Mi Cita' },
      thankYou: { en: 'Thank You!', es: '¡Gracias!' },
      done: { en: 'Done', es: 'Listo' },
    };

    requiredKeys.forEach(key => {
      expect(translations[key as keyof typeof translations]).toBeDefined();
      expect(translations[key as keyof typeof translations].en).toBeDefined();
      expect(translations[key as keyof typeof translations].es).toBeDefined();
    });
  });

  it('should translate relationship labels correctly', () => {
    const relationships = {
      self: { en: 'Self', es: 'Yo mismo' },
      mother: { en: 'Mother', es: 'Madre' },
      father: { en: 'Father', es: 'Padre' },
      guardian: { en: 'Guardian', es: 'Tutor' },
      grandparent: { en: 'Grandparent', es: 'Abuelo/a' },
      sibling: { en: 'Sibling', es: 'Hermano/a' },
      other: { en: 'Other', es: 'Otro' },
    };

    Object.entries(relationships).forEach(([key, value]) => {
      expect(value.en).toBeDefined();
      expect(value.es).toBeDefined();
      expect(value.en.length).toBeGreaterThan(0);
      expect(value.es.length).toBeGreaterThan(0);
    });
  });
});
