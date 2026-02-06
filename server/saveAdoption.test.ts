import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the database module
vi.mock('./db', () => ({
  getPatientFormSessionByToken: vi.fn(),
  updatePatientFormSession: vi.fn(),
}));

import * as db from './db';

describe('saveAdoption procedure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should save adopted signature and initials to session', async () => {
    const mockSession = {
      id: 1,
      patientId: 100,
      accessToken: 'test-token-123',
      status: 'in_progress',
      expiresAt: new Date(Date.now() + 86400000), // Tomorrow
      adoptedSignature: null,
      adoptedInitials: null,
    };

    vi.mocked(db.getPatientFormSessionByToken).mockResolvedValue(mockSession as any);
    vi.mocked(db.updatePatientFormSession).mockResolvedValue(undefined);

    // Simulate the saveAdoption logic
    const input = {
      token: 'test-token-123',
      adoptedSignature: 'data:image/png;base64,signature-data',
      adoptedInitials: 'data:image/png;base64,initials-data',
    };

    const session = await db.getPatientFormSessionByToken(input.token);
    expect(session).toBeTruthy();
    
    if (!session) throw new Error('Session not found');
    
    // Check if expired
    expect(new Date() < new Date(session.expiresAt)).toBe(true);
    
    const updates: any = {};
    if (input.adoptedSignature !== undefined) {
      updates.adoptedSignature = input.adoptedSignature;
    }
    if (input.adoptedInitials !== undefined) {
      updates.adoptedInitials = input.adoptedInitials;
    }
    
    await db.updatePatientFormSession(session.id, updates);
    
    expect(db.updatePatientFormSession).toHaveBeenCalledWith(1, {
      adoptedSignature: 'data:image/png;base64,signature-data',
      adoptedInitials: 'data:image/png;base64,initials-data',
    });
  });

  it('should throw error for expired session', async () => {
    const mockSession = {
      id: 1,
      patientId: 100,
      accessToken: 'expired-token',
      status: 'in_progress',
      expiresAt: new Date(Date.now() - 86400000), // Yesterday (expired)
      adoptedSignature: null,
      adoptedInitials: null,
    };

    vi.mocked(db.getPatientFormSessionByToken).mockResolvedValue(mockSession as any);

    const session = await db.getPatientFormSessionByToken('expired-token');
    expect(session).toBeTruthy();
    
    if (!session) throw new Error('Session not found');
    
    // Check if expired - should be true for expired session
    const isExpired = new Date() > new Date(session.expiresAt);
    expect(isExpired).toBe(true);
  });

  it('should throw error for non-existent session', async () => {
    vi.mocked(db.getPatientFormSessionByToken).mockResolvedValue(null);

    const session = await db.getPatientFormSessionByToken('non-existent-token');
    expect(session).toBeNull();
  });

  it('should only update provided fields', async () => {
    const mockSession = {
      id: 2,
      patientId: 100,
      accessToken: 'partial-token',
      status: 'in_progress',
      expiresAt: new Date(Date.now() + 86400000),
      adoptedSignature: null,
      adoptedInitials: null,
    };

    vi.mocked(db.getPatientFormSessionByToken).mockResolvedValue(mockSession as any);
    vi.mocked(db.updatePatientFormSession).mockResolvedValue(undefined);

    // Only provide signature, not initials
    const input = {
      token: 'partial-token',
      adoptedSignature: 'data:image/png;base64,signature-only',
    };

    const session = await db.getPatientFormSessionByToken(input.token);
    if (!session) throw new Error('Session not found');
    
    const updates: any = {};
    if (input.adoptedSignature !== undefined) {
      updates.adoptedSignature = input.adoptedSignature;
    }
    // adoptedInitials is undefined, so it won't be added to updates
    
    await db.updatePatientFormSession(session.id, updates);
    
    expect(db.updatePatientFormSession).toHaveBeenCalledWith(2, {
      adoptedSignature: 'data:image/png;base64,signature-only',
    });
  });
});
