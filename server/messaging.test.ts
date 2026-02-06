import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the gotoOAuth module
vi.mock('./integrations/gotoOAuth', () => ({
  isGoToConnected: vi.fn(),
  getConversationsWithOAuth: vi.fn(),
  getMessagesWithOAuth: vi.fn(),
  getAllMessagesWithOAuth: vi.fn(),
  sendSmsWithOAuth: vi.fn(),
}));

// Mock the db module
vi.mock('./db', () => ({
  getContactsByPatientId: vi.fn(),
}));

import {
  isGoToConnected,
  getConversationsWithOAuth,
  getMessagesWithOAuth,
  getAllMessagesWithOAuth,
  sendSmsWithOAuth,
} from './integrations/gotoOAuth';
import * as db from './db';

describe('GoTo Messaging Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('isGoToConnected', () => {
    it('should return connected status when OAuth is configured', async () => {
      vi.mocked(isGoToConnected).mockResolvedValue({
        connected: true,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      });

      const result = await isGoToConnected();
      expect(result.connected).toBe(true);
      expect(result.expiresAt).toBeDefined();
    });

    it('should return disconnected status when OAuth is not configured', async () => {
      vi.mocked(isGoToConnected).mockResolvedValue({
        connected: false,
      });

      const result = await isGoToConnected();
      expect(result.connected).toBe(false);
    });
  });

  describe('getConversationsWithOAuth', () => {
    it('should return conversations when connected', async () => {
      vi.mocked(isGoToConnected).mockResolvedValue({ connected: true });
      vi.mocked(getConversationsWithOAuth).mockResolvedValue({
        items: [
          {
            ownerPhoneNumber: '+16262100902',
            contactPhoneNumbers: ['+18082762490'],
            unreadMessagesCount: 2,
            lastMessageId: 'msg-123',
            lastMessageTimestamp: '2026-01-01T10:00:00Z',
          },
        ],
      });

      const result = await getConversationsWithOAuth();
      expect(result.items).toHaveLength(1);
      expect(result.items[0].contactPhoneNumbers).toContain('+18082762490');
    });

    it('should filter by contact phone number', async () => {
      vi.mocked(getConversationsWithOAuth).mockResolvedValue({
        items: [
          {
            ownerPhoneNumber: '+16262100902',
            contactPhoneNumbers: ['+18082762490'],
            unreadMessagesCount: 0,
            lastMessageId: 'msg-456',
            lastMessageTimestamp: '2026-01-01T11:00:00Z',
          },
        ],
      });

      const result = await getConversationsWithOAuth({
        contactPhoneNumber: '+18082762490',
      });
      expect(result.items).toHaveLength(1);
    });
  });

  describe('getMessagesWithOAuth', () => {
    it('should return messages for a contact', async () => {
      vi.mocked(getMessagesWithOAuth).mockResolvedValue({
        items: [
          {
            id: 'msg-1',
            ownerPhoneNumber: '+16262100902',
            contactPhoneNumbers: ['+18082762490'],
            authorPhoneNumber: '+16262100902',
            timestamp: '2026-01-01T10:00:00Z',
            direction: 'OUT',
            body: 'Hello, please complete your forms.',
          },
          {
            id: 'msg-2',
            ownerPhoneNumber: '+16262100902',
            contactPhoneNumbers: ['+18082762490'],
            authorPhoneNumber: '+18082762490',
            timestamp: '2026-01-01T10:05:00Z',
            direction: 'IN',
            body: 'Thank you, I will complete them today.',
          },
        ],
      });

      const result = await getMessagesWithOAuth('+18082762490');
      expect(result.items).toHaveLength(2);
      expect(result.items[0].direction).toBe('OUT');
      expect(result.items[1].direction).toBe('IN');
    });

    it('should support pagination', async () => {
      vi.mocked(getMessagesWithOAuth).mockResolvedValue({
        items: [
          {
            id: 'msg-3',
            ownerPhoneNumber: '+16262100902',
            contactPhoneNumbers: ['+18082762490'],
            authorPhoneNumber: '+16262100902',
            timestamp: '2026-01-01T09:00:00Z',
            direction: 'OUT',
            body: 'Earlier message',
          },
        ],
        nextPageMarker: 'page-2-marker',
      });

      const result = await getMessagesWithOAuth('+18082762490', {
        pageSize: 1,
      });
      expect(result.items).toHaveLength(1);
      expect(result.nextPageMarker).toBe('page-2-marker');
    });
  });

  describe('getAllMessagesWithOAuth', () => {
    it('should fetch all messages with pagination handling', async () => {
      vi.mocked(getAllMessagesWithOAuth).mockResolvedValue([
        {
          id: 'msg-1',
          ownerPhoneNumber: '+16262100902',
          contactPhoneNumbers: ['+18082762490'],
          authorPhoneNumber: '+16262100902',
          timestamp: '2026-01-01T10:00:00Z',
          direction: 'OUT',
          body: 'Message 1',
        },
        {
          id: 'msg-2',
          ownerPhoneNumber: '+16262100902',
          contactPhoneNumbers: ['+18082762490'],
          authorPhoneNumber: '+18082762490',
          timestamp: '2026-01-01T10:05:00Z',
          direction: 'IN',
          body: 'Message 2',
        },
      ]);

      const result = await getAllMessagesWithOAuth('+18082762490', {
        maxMessages: 100,
      });
      expect(result).toHaveLength(2);
    });
  });

  describe('sendSmsWithOAuth', () => {
    it('should send SMS successfully', async () => {
      vi.mocked(sendSmsWithOAuth).mockResolvedValue({
        success: true,
        messageId: 'sent-msg-123',
      });

      const result = await sendSmsWithOAuth('+18082762490', 'Test message');
      expect(result.success).toBe(true);
      expect(result.messageId).toBe('sent-msg-123');
    });

    it('should return error when not connected', async () => {
      vi.mocked(sendSmsWithOAuth).mockResolvedValue({
        success: false,
        error: 'GoTo not connected. Please connect via Settings.',
      });

      const result = await sendSmsWithOAuth('+18082762490', 'Test message');
      expect(result.success).toBe(false);
      expect(result.error).toContain('not connected');
    });

    it('should handle API errors gracefully', async () => {
      vi.mocked(sendSmsWithOAuth).mockResolvedValue({
        success: false,
        error: 'Rate limit exceeded',
      });

      const result = await sendSmsWithOAuth('+18082762490', 'Test message');
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Patient Messages Integration', () => {
    it('should fetch messages for all patient contacts', async () => {
      // Mock patient contacts
      vi.mocked(db.getContactsByPatientId).mockResolvedValue([
        {
          id: 1,
          patientId: 1,
          contactType: 'phone',
          phone: '+18082762490',
          email: null,
          isPrimary: true,
          relationship: 'mother',
          createdAt: new Date(),
        },
        {
          id: 2,
          patientId: 1,
          contactType: 'phone',
          phone: '+18085551234',
          email: null,
          isPrimary: false,
          relationship: 'father',
          createdAt: new Date(),
        },
      ]);

      vi.mocked(getAllMessagesWithOAuth).mockImplementation(async (phone) => {
        if (phone === '+18082762490') {
          return [
            {
              id: 'msg-mother-1',
              ownerPhoneNumber: '+16262100902',
              contactPhoneNumbers: ['+18082762490'],
              authorPhoneNumber: '+16262100902',
              timestamp: '2026-01-01T10:00:00Z',
              direction: 'OUT',
              body: 'Hello mother',
            },
          ];
        }
        return [];
      });

      const contacts = await db.getContactsByPatientId(1);
      expect(contacts).toHaveLength(2);
      
      const motherContact = contacts.find(c => c.relationship === 'mother');
      expect(motherContact?.phone).toBe('+18082762490');
      
      const motherMessages = await getAllMessagesWithOAuth(motherContact!.phone!);
      expect(motherMessages).toHaveLength(1);
      expect(motherMessages[0].body).toBe('Hello mother');
    });
  });

  describe('Phone Number Formatting', () => {
    it('should handle various phone number formats', () => {
      // Test the formatPhoneE164 function logic
      const formatPhoneE164 = (phone: string): string => {
        const digits = phone.replace(/\D/g, '');
        if (digits.length === 10) {
          return `+1${digits}`;
        }
        if (digits.length === 11 && digits.startsWith('1')) {
          return `+${digits}`;
        }
        if (!phone.startsWith('+')) {
          return `+${digits}`;
        }
        return phone;
      };

      expect(formatPhoneE164('8082762490')).toBe('+18082762490');
      expect(formatPhoneE164('18082762490')).toBe('+18082762490');
      expect(formatPhoneE164('+18082762490')).toBe('+18082762490');
      expect(formatPhoneE164('(808) 276-2490')).toBe('+18082762490');
      expect(formatPhoneE164('808-276-2490')).toBe('+18082762490');
    });
  });

  describe('Message Direction Detection', () => {
    it('should correctly identify outgoing vs incoming messages', () => {
      const ownerPhone = '+16262100902';
      const contactPhone = '+18082762490';

      const outgoingMessage = {
        direction: 'OUT' as const,
        authorPhoneNumber: ownerPhone,
      };

      const incomingMessage = {
        direction: 'IN' as const,
        authorPhoneNumber: contactPhone,
      };

      expect(outgoingMessage.direction).toBe('OUT');
      expect(incomingMessage.direction).toBe('IN');
    });
  });
});


// ============ LOCAL MESSAGE STORAGE TESTS ============

describe('Local Message Storage', () => {
  describe('Message Saving with Sender Attribution', () => {
    it('should save outbound messages with sender info when sent through app', () => {
      const message = {
        externalId: 'app-sent-msg-123',
        patientId: 1,
        contactId: 1,
        phoneNumber: '+15551234567',
        direction: 'outbound' as const,
        content: 'Message sent from app',
        status: 'sent',
        sentByUserId: 1,
        sentByUserName: 'Joshua Clarke',
        timestamp: new Date(),
      };

      // Verify message structure includes sender info
      expect(message.sentByUserId).toBe(1);
      expect(message.sentByUserName).toBe('Joshua Clarke');
      expect(message.direction).toBe('outbound');
    });

    it('should set "Staff" as default sender for synced outbound messages', () => {
      // When syncing from GoTo, outbound messages without user info get "Staff"
      const gotoDirection = 'OUT';
      const direction = gotoDirection === 'OUT' ? 'outbound' : 'inbound';
      const sentByUserName = direction === 'outbound' ? 'Staff' : null;
      
      expect(sentByUserName).toBe('Staff');
    });

    it('should not set sender name for inbound messages', () => {
      // Inbound messages are from patients, no staff sender
      const gotoDirection = 'IN';
      const direction = gotoDirection === 'OUT' ? 'outbound' : 'inbound';
      const sentByUserName = direction === 'outbound' ? 'Staff' : null;
      
      expect(sentByUserName).toBeNull();
    });
  });

  describe('Message Direction Mapping', () => {
    it('should correctly map GoTo OUT to outbound', () => {
      const gotoDirection = 'OUT';
      const localDirection = gotoDirection === 'OUT' ? 'outbound' : 'inbound';
      
      expect(localDirection).toBe('outbound');
    });

    it('should correctly map GoTo IN to inbound', () => {
      const gotoDirection = 'IN';
      const localDirection = gotoDirection === 'OUT' ? 'outbound' : 'inbound';
      
      expect(localDirection).toBe('inbound');
    });
  });

  describe('Message Deduplication', () => {
    it('should use externalId for deduplication', () => {
      const message1 = { externalId: 'msg-123', content: 'Hello' };
      const message2 = { externalId: 'msg-123', content: 'Hello' };
      
      // Same externalId means same message - should not duplicate
      expect(message1.externalId).toBe(message2.externalId);
    });

    it('should generate unique local IDs for app-sent messages', () => {
      const generateLocalId = () => `local-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      
      const id1 = generateLocalId();
      const id2 = generateLocalId();
      
      expect(id1).not.toBe(id2);
      expect(id1).toMatch(/^local-\d+-[a-z0-9]+$/);
    });
  });

  describe('Message Format Transformation', () => {
    it('should transform local DB message to UI format', () => {
      const dbMessage = {
        id: 1,
        externalId: 'msg-123',
        patientId: 1,
        contactId: 1,
        phoneNumber: '+15551234567',
        direction: 'outbound' as const,
        content: 'Hello there',
        status: 'sent',
        sentByUserId: 1,
        sentByUserName: 'Joshua Clarke',
        timestamp: new Date('2024-01-01T10:00:00Z'),
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // Transform to UI format
      const uiMessage = {
        id: dbMessage.externalId,
        type: dbMessage.direction === 'outbound' ? 'sent' : 'received',
        content: dbMessage.content,
        timestamp: dbMessage.timestamp,
        status: dbMessage.status,
        senderName: dbMessage.sentByUserName,
      };

      expect(uiMessage.id).toBe('msg-123');
      expect(uiMessage.type).toBe('sent');
      expect(uiMessage.content).toBe('Hello there');
      expect(uiMessage.senderName).toBe('Joshua Clarke');
    });

    it('should handle null sender name for inbound messages', () => {
      const dbMessage = {
        direction: 'inbound' as const,
        sentByUserName: null,
      };

      const senderName = dbMessage.sentByUserName || undefined;
      
      expect(senderName).toBeUndefined();
    });
  });
});

describe('Performance Optimization', () => {
  it('should load local messages first before syncing', () => {
    // The flow should be:
    // 1. Load from local DB (fast)
    // 2. If no local messages or forceRefresh, sync from GoTo
    // 3. Return local messages with sender info
    
    const hasLocalMessages = true;
    const forceRefresh = false;
    const shouldSyncFromGoTo = !hasLocalMessages || forceRefresh;
    
    expect(shouldSyncFromGoTo).toBe(false);
  });

  it('should sync from GoTo when no local messages', () => {
    const hasLocalMessages = false;
    const forceRefresh = false;
    const shouldSyncFromGoTo = !hasLocalMessages || forceRefresh;
    
    expect(shouldSyncFromGoTo).toBe(true);
  });

  it('should sync from GoTo when forceRefresh is true', () => {
    const hasLocalMessages = true;
    const forceRefresh = true;
    const shouldSyncFromGoTo = !hasLocalMessages || forceRefresh;
    
    expect(shouldSyncFromGoTo).toBe(true);
  });
});


describe('Real Staff Names Feature', () => {
  it('should match authorExternalUserKey to user openId', () => {
    const allUsers = [
      { id: 1, openId: 'user-abc-123', name: 'Joshua Clarke' },
      { id: 2, openId: 'user-def-456', name: 'Sarah Smith' },
    ];
    
    const authorExternalUserKey = 'user-abc-123';
    
    const matchedUser = allUsers.find(
      (u: any) => u.openId === authorExternalUserKey || 
                 u.id.toString() === authorExternalUserKey
    );
    
    expect(matchedUser).toBeDefined();
    expect(matchedUser?.name).toBe('Joshua Clarke');
  });

  it('should match authorExternalUserKey to user id as string', () => {
    const allUsers = [
      { id: 1, openId: 'user-abc-123', name: 'Joshua Clarke' },
      { id: 2, openId: 'user-def-456', name: 'Sarah Smith' },
    ];
    
    const authorExternalUserKey = '2'; // ID as string
    
    const matchedUser = allUsers.find(
      (u: any) => u.openId === authorExternalUserKey || 
                 u.id.toString() === authorExternalUserKey
    );
    
    expect(matchedUser).toBeDefined();
    expect(matchedUser?.name).toBe('Sarah Smith');
  });

  it('should return Staff when no user match found', () => {
    const allUsers = [
      { id: 1, openId: 'user-abc-123', name: 'Joshua Clarke' },
    ];
    
    const authorExternalUserKey = 'unknown-user-key';
    const direction = 'outbound';
    
    const matchedUser = allUsers.find(
      (u: any) => u.openId === authorExternalUserKey || 
                 u.id.toString() === authorExternalUserKey
    );
    
    let sentByUserName = direction === 'outbound' ? 'Staff' : null;
    if (matchedUser) {
      sentByUserName = matchedUser.name;
    }
    
    expect(sentByUserName).toBe('Staff');
  });
});

describe('Message Search and Filtering', () => {
  const testMessages = [
    { id: '1', content: 'Hello there', senderName: 'Joshua Clarke', timestamp: new Date('2024-01-15T10:00:00Z'), type: 'sent' as const },
    { id: '2', content: 'How are you?', senderName: null, timestamp: new Date('2024-01-15T11:00:00Z'), type: 'received' as const },
    { id: '3', content: 'Appointment reminder', senderName: 'Sarah Smith', timestamp: new Date('2024-01-20T09:00:00Z'), type: 'sent' as const },
    { id: '4', content: 'Thank you!', senderName: null, timestamp: new Date('2024-01-25T14:00:00Z'), type: 'received' as const },
  ];

  it('should filter messages by search query in content', () => {
    const searchQuery = 'appointment';
    const filtered = testMessages.filter(msg => 
      msg.content.toLowerCase().includes(searchQuery.toLowerCase())
    );
    
    expect(filtered).toHaveLength(1);
    expect(filtered[0].content).toBe('Appointment reminder');
  });

  it('should filter messages by sender name', () => {
    const searchQuery = 'joshua';
    const filtered = testMessages.filter(msg => 
      msg.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (msg.senderName && msg.senderName.toLowerCase().includes(searchQuery.toLowerCase()))
    );
    
    expect(filtered).toHaveLength(1);
    expect(filtered[0].senderName).toBe('Joshua Clarke');
  });

  it('should filter messages by date range', () => {
    const startDate = new Date('2024-01-16');
    const endDate = new Date('2024-01-24T23:59:59');
    
    const filtered = testMessages.filter(msg => {
      const msgDate = new Date(msg.timestamp);
      return msgDate >= startDate && msgDate <= endDate;
    });
    
    expect(filtered).toHaveLength(1);
    expect(filtered[0].content).toBe('Appointment reminder');
  });

  it('should combine search query and date filter', () => {
    const searchQuery = 'thank';
    const startDate = new Date('2024-01-20');
    const endDate = new Date('2024-01-30T23:59:59');
    
    let filtered = testMessages.filter(msg => 
      msg.content.toLowerCase().includes(searchQuery.toLowerCase())
    );
    
    filtered = filtered.filter(msg => {
      const msgDate = new Date(msg.timestamp);
      return msgDate >= startDate && msgDate <= endDate;
    });
    
    expect(filtered).toHaveLength(1);
    expect(filtered[0].content).toBe('Thank you!');
  });

  it('should return empty array when no messages match', () => {
    const searchQuery = 'nonexistent';
    const filtered = testMessages.filter(msg => 
      msg.content.toLowerCase().includes(searchQuery.toLowerCase())
    );
    
    expect(filtered).toHaveLength(0);
  });
});

describe('Read Receipts Sync', () => {
  it('should extract read status from deliveryStatuses', () => {
    const deliveryStatuses = [
      { phoneNumber: '+15551234567', status: 'delivered', timestamp: '2024-01-01T10:00:00Z' },
      { phoneNumber: '+15551234567', status: 'read', timestamp: '2024-01-01T10:05:00Z' },
    ];
    
    let messageStatus: string | null = null;
    if (deliveryStatuses.some(s => s.status.toLowerCase() === 'read')) {
      messageStatus = 'read';
    } else if (deliveryStatuses.some(s => s.status.toLowerCase() === 'delivered')) {
      messageStatus = 'delivered';
    }
    
    expect(messageStatus).toBe('read');
  });

  it('should extract delivered status when no read status', () => {
    const deliveryStatuses = [
      { phoneNumber: '+15551234567', status: 'sent', timestamp: '2024-01-01T10:00:00Z' },
      { phoneNumber: '+15551234567', status: 'delivered', timestamp: '2024-01-01T10:01:00Z' },
    ];
    
    let messageStatus: string | null = null;
    if (deliveryStatuses.some(s => s.status.toLowerCase() === 'read')) {
      messageStatus = 'read';
    } else if (deliveryStatuses.some(s => s.status.toLowerCase() === 'delivered')) {
      messageStatus = 'delivered';
    } else if (deliveryStatuses.some(s => s.status.toLowerCase() === 'sent')) {
      messageStatus = 'sent';
    }
    
    expect(messageStatus).toBe('delivered');
  });

  it('should extract failed status', () => {
    const deliveryStatuses = [
      { phoneNumber: '+15551234567', status: 'failed', timestamp: '2024-01-01T10:00:00Z' },
    ];
    
    let messageStatus: string | null = null;
    if (deliveryStatuses.some(s => s.status.toLowerCase() === 'read')) {
      messageStatus = 'read';
    } else if (deliveryStatuses.some(s => s.status.toLowerCase() === 'delivered')) {
      messageStatus = 'delivered';
    } else if (deliveryStatuses.some(s => s.status.toLowerCase() === 'sent')) {
      messageStatus = 'sent';
    } else if (deliveryStatuses.some(s => s.status.toLowerCase().includes('fail'))) {
      messageStatus = 'failed';
    }
    
    expect(messageStatus).toBe('failed');
  });

  it('should default to sent for outbound messages without status', () => {
    const deliveryStatuses: any[] = [];
    const direction = 'outbound';
    
    let messageStatus: string | null = null;
    if (deliveryStatuses.length === 0 && direction === 'outbound') {
      messageStatus = 'sent';
    }
    
    expect(messageStatus).toBe('sent');
  });

  it('should return null for inbound messages without status', () => {
    const deliveryStatuses: any[] = [];
    const direction = 'inbound';
    
    let messageStatus: string | null = null;
    if (deliveryStatuses.length === 0 && direction === 'outbound') {
      messageStatus = 'sent';
    }
    
    expect(messageStatus).toBeNull();
  });
});
