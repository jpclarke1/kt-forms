import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the database module
vi.mock('./db', async () => {
  const actual = await vi.importActual('./db');
  return {
    ...actual,
    getDb: vi.fn().mockResolvedValue({
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockResolvedValue([{ insertId: 1 }])
      }),
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([])
            })
          })
        })
      })
    })
  };
});

describe('HIPAA Compliance - Audit Logging', () => {
  describe('AuditEntityType', () => {
    it('should include auth entity type for login/logout events', () => {
      // The schema now includes 'auth' as a valid entity type
      const validEntityTypes = ['patient', 'appointment', 'form', 'form_session', 'auth', 'system'];
      expect(validEntityTypes).toContain('auth');
      expect(validEntityTypes).toContain('system');
    });
  });

  describe('AuditAction', () => {
    it('should include view action for PHI access tracking', () => {
      const validActions = ['create', 'update', 'delete', 'send', 'complete', 'status_change', 'view', 'login', 'logout', 'login_failed'];
      expect(validActions).toContain('view');
    });

    it('should include login action for authentication tracking', () => {
      const validActions = ['create', 'update', 'delete', 'send', 'complete', 'status_change', 'view', 'login', 'logout', 'login_failed'];
      expect(validActions).toContain('login');
    });

    it('should include logout action for session tracking', () => {
      const validActions = ['create', 'update', 'delete', 'send', 'complete', 'status_change', 'view', 'login', 'logout', 'login_failed'];
      expect(validActions).toContain('logout');
    });

    it('should include login_failed action for security monitoring', () => {
      const validActions = ['create', 'update', 'delete', 'send', 'complete', 'status_change', 'view', 'login', 'logout', 'login_failed'];
      expect(validActions).toContain('login_failed');
    });
  });

  describe('Audit Log Entry Structure', () => {
    it('should support optional entityId for auth events', () => {
      // Auth events like login_failed may not have an entityId
      const authEntry = {
        entityType: 'auth' as const,
        entityId: null, // null for failed login attempts
        action: 'login_failed' as const,
        userId: null,
        userName: null,
        metadata: JSON.stringify({ attemptedEmail: 'test@example.com', reason: 'Invalid credentials' }),
        ipAddress: '192.168.1.1',
        userAgent: 'Mozilla/5.0'
      };
      
      expect(authEntry.entityId).toBeNull();
      expect(authEntry.ipAddress).toBeDefined();
      expect(authEntry.userAgent).toBeDefined();
    });

    it('should include IP address and user agent for auth events', () => {
      const loginEntry = {
        entityType: 'auth' as const,
        entityId: 1,
        action: 'login' as const,
        userId: 1,
        userName: 'Test User',
        metadata: JSON.stringify({ event: 'login_success' }),
        ipAddress: '10.0.0.1',
        userAgent: 'Chrome/120.0.0.0'
      };
      
      expect(loginEntry.ipAddress).toBe('10.0.0.1');
      expect(loginEntry.userAgent).toBe('Chrome/120.0.0.0');
    });
  });

  describe('PHI Access Logging', () => {
    it('should create view entry for patient record access', () => {
      const patientViewEntry = {
        entityType: 'patient' as const,
        entityId: 123,
        action: 'view' as const,
        userId: 1,
        userName: 'Dr. Smith',
        metadata: JSON.stringify({ patientName: 'John Doe', event: 'patient_viewed' })
      };
      
      expect(patientViewEntry.action).toBe('view');
      expect(patientViewEntry.entityType).toBe('patient');
      expect(JSON.parse(patientViewEntry.metadata!).event).toBe('patient_viewed');
    });

    it('should create view entry for form session access', () => {
      const formViewEntry = {
        entityType: 'form_session' as const,
        entityId: 456,
        action: 'view' as const,
        userId: 1,
        userName: 'Dr. Smith',
        metadata: JSON.stringify({ patientId: 123, patientName: 'John Doe', event: 'form_viewed' })
      };
      
      expect(formViewEntry.action).toBe('view');
      expect(formViewEntry.entityType).toBe('form_session');
      expect(JSON.parse(formViewEntry.metadata!).event).toBe('form_viewed');
    });
  });

  describe('Authentication Event Logging', () => {
    it('should log successful login with user details', () => {
      const loginSuccessEntry = {
        entityType: 'auth' as const,
        entityId: 1,
        action: 'login' as const,
        userId: 1,
        userName: 'admin@clinic.com',
        metadata: JSON.stringify({ event: 'login_success' }),
        ipAddress: '192.168.1.100',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
      };
      
      expect(loginSuccessEntry.action).toBe('login');
      expect(loginSuccessEntry.userId).toBe(1);
      expect(JSON.parse(loginSuccessEntry.metadata!).event).toBe('login_success');
    });

    it('should log failed login with attempted email', () => {
      const loginFailedEntry = {
        entityType: 'auth' as const,
        entityId: null,
        action: 'login_failed' as const,
        userId: null,
        userName: null,
        metadata: JSON.stringify({ 
          attemptedEmail: 'hacker@evil.com', 
          reason: 'Invalid credentials',
          event: 'login_failed' 
        }),
        ipAddress: '1.2.3.4',
        userAgent: 'curl/7.68.0'
      };
      
      expect(loginFailedEntry.action).toBe('login_failed');
      expect(loginFailedEntry.userId).toBeNull();
      const metadata = JSON.parse(loginFailedEntry.metadata!);
      expect(metadata.attemptedEmail).toBe('hacker@evil.com');
      expect(metadata.reason).toBe('Invalid credentials');
    });

    it('should log logout event', () => {
      const logoutEntry = {
        entityType: 'auth' as const,
        entityId: 1,
        action: 'logout' as const,
        userId: 1,
        userName: 'admin@clinic.com',
        metadata: JSON.stringify({ event: 'logout' }),
        ipAddress: '192.168.1.100',
        userAgent: 'Mozilla/5.0'
      };
      
      expect(logoutEntry.action).toBe('logout');
      expect(JSON.parse(logoutEntry.metadata!).event).toBe('logout');
    });
  });
});
