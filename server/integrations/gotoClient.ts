import axios, { AxiosInstance } from 'axios';

/**
 * GoTo/Jive API Client for SMS integration
 * Handles authentication and SMS sending with delivery tracking
 */

interface GoToConfig {
  apiUrl: string;
  clientId: string;
  clientSecret: string;
  phoneNumber: string;
}

interface AccessToken {
  accessToken: string;
  expiresIn: number;
  tokenType: string;
  refreshToken?: string;
}

interface SmsDeliveryStatus {
  messageId: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed';
  phoneNumber: string;
  sentAt: string;
  deliveredAt?: string;
  errorCode?: string;
  errorMessage?: string;
}

interface SendSmsResult {
  messageId: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed';
  phoneNumber: string;
}

// GoTo Messaging API Types
export interface GoToMessage {
  id: string;
  ownerPhoneNumber: string;
  contactPhoneNumbers: string[];
  authorPhoneNumber: string;
  authorExternalUserKey?: string;
  timestamp: string;
  direction: 'IN' | 'OUT';
  body?: string;
  media?: Array<{
    id: string;
    filename: string;
    contentType: string;
    size: number;
  }>;
  deliveryStatuses?: Array<{
    phoneNumber: string;
    status: string;
    timestamp?: string;
  }>;
  deletedTimestamp?: string;
}

export interface GoToConversation {
  ownerPhoneNumber: string;
  contactPhoneNumbers: string[];
  unreadMessagesCount: number;
  lastMessageId: string;
  lastMessageTimestamp: string;
  lastReadMessageId?: string;
  lastReadMessageTimestamp?: string;
  lastMessage?: GoToMessage;
}

export interface GoToConversationsResponse {
  items: GoToConversation[];
  nextPageMarker?: string;
}

export interface GoToMessagesResponse {
  items: GoToMessage[];
  nextPageMarker?: string;
}

export class GoToClient {
  private config: GoToConfig;
  private accessToken: string | null = null;
  private tokenExpiry: number = 0;
  private client: AxiosInstance;
  private personalAccessToken: string = '';

  constructor(config?: Partial<GoToConfig>) {
    // Support user's personal access token naming convention
    const personalAccessToken = process.env.GoTo_Personal_Access_Token || '';

    this.config = {
      apiUrl: config?.apiUrl || 'https://api.goto.com',
      clientId: config?.clientId || process.env.GoTo_CLIENT_ID || '',
      clientSecret: config?.clientSecret || process.env.GoTo_CLIENT_SECRET || '',
      phoneNumber: config?.phoneNumber || process.env.GOTO_PHONE_NUMBER || '',
    };

    // Store personal access token for direct API access
    this.personalAccessToken = personalAccessToken;

    this.client = axios.create({
      baseURL: this.config.apiUrl,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  }

  /**
   * Check if GoTo is properly configured
   * Supports OAuth2 or Personal Access Token
   */
  isConfigured(): boolean {
    // Check for Personal Access Token
    const hasPersonalToken = !!this.personalAccessToken;
    // Check for OAuth2 credentials
    const hasOAuth = !!(this.config.clientId && this.config.clientSecret);
    
    return hasPersonalToken || hasOAuth;
  }

  /**
   * Get the configured phone number
   */
  getPhoneNumber(): string {
    return this.config.phoneNumber;
  }

  /**
   * Set access token externally (e.g., from OAuth flow)
   */
  setAccessToken(token: string): void {
    this.accessToken = token;
    this.tokenExpiry = Date.now() + (3600 * 1000); // 1 hour
  }

  /**
   * Authenticate with GoTo API using Personal Access Token or OAuth2
   */
  async authenticate(): Promise<AccessToken> {
    if (!this.isConfigured()) {
      // Return mock token for demo mode
      console.log('[GoTo] Running in demo mode - credentials not configured');
      return {
        accessToken: 'demo_token',
        expiresIn: 3600,
        tokenType: 'Bearer',
      };
    }

    // If we have a Personal Access Token, use it directly
    if (this.personalAccessToken) {
      console.log('[GoTo] Using Personal Access Token');
      this.accessToken = this.personalAccessToken;
      this.tokenExpiry = Date.now() + (3600 * 1000); // PATs don't expire but we refresh hourly
      return {
        accessToken: this.personalAccessToken,
        expiresIn: 3600,
        tokenType: 'Bearer',
      };
    }

    // Fall back to OAuth2 client credentials
    try {
      console.log('[GoTo] Authenticating with OAuth2...');
      const credentials = Buffer.from(
        `${this.config.clientId}:${this.config.clientSecret}`
      ).toString('base64');

      const response = await this.client.post(
        '/oauth/v2/token',
        'grant_type=client_credentials',
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Authorization: `Basic ${credentials}`,
          },
        }
      );

      this.accessToken = response.data.access_token;
      this.tokenExpiry = Date.now() + (response.data.expires_in * 1000);

      return {
        accessToken: response.data.access_token,
        expiresIn: response.data.expires_in,
        tokenType: response.data.token_type,
        refreshToken: response.data.refresh_token,
      };
    } catch (error) {
      console.error('[GoTo] Authentication failed:', error);
      throw new Error('GoTo authentication failed');
    }
  }

  /**
   * Ensure we have a valid access token
   */
  private async ensureAuthenticated(): Promise<void> {
    if (!this.accessToken || Date.now() >= this.tokenExpiry - 60000) {
      await this.authenticate();
    }
  }

  /**
   * Get authorization header
   */
  private getAuthHeader(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.accessToken}`,
    };
  }

  /**
   * Format phone number to E.164 format
   */
  formatPhoneNumber(phone: string): string {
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
  }

  /**
   * Get all conversations for the configured phone number
   * Uses GoTo Messaging API: GET /messaging/v1/conversations
   */
  async getConversations(options?: {
    contactPhoneNumber?: string;
    pageSize?: number;
    pageMarker?: string;
    unreadOnly?: boolean;
    oldestTimestamp?: string;
    newestTimestamp?: string;
  }): Promise<GoToConversationsResponse> {
    if (!this.isConfigured()) {
      // Return mock data for demo mode
      console.log('[GoTo Demo] Returning mock conversations');
      return {
        items: [],
      };
    }

    if (!this.config.phoneNumber) {
      console.error('[GoTo] No sender phone number configured (GOTO_PHONE_NUMBER)');
      return { items: [] };
    }

    await this.ensureAuthenticated();

    try {
      const params: Record<string, string> = {
        ownerPhoneNumber: this.formatPhoneNumber(this.config.phoneNumber),
      };

      if (options?.contactPhoneNumber) {
        params.contactPhoneNumber = this.formatPhoneNumber(options.contactPhoneNumber);
      }
      if (options?.pageSize) {
        params.pageSize = options.pageSize.toString();
      }
      if (options?.pageMarker) {
        params.pageMarker = options.pageMarker;
      }
      if (options?.unreadOnly) {
        params.unreadOnly = 'true';
      }
      if (options?.oldestTimestamp) {
        params.oldestTimestamp = options.oldestTimestamp;
      }
      if (options?.newestTimestamp) {
        params.newestTimestamp = options.newestTimestamp;
      }

      const response = await this.client.get('/messaging/v1/conversations', {
        params,
        headers: this.getAuthHeader(),
      });

      console.log('[GoTo] Conversations fetched:', response.data.items?.length || 0);
      return response.data;
    } catch (error: any) {
      const errorDetails = error?.response?.data || error.message;
      console.error('[GoTo] Failed to get conversations:', JSON.stringify(errorDetails, null, 2));
      return { items: [] };
    }
  }

  /**
   * Get messages for a specific conversation
   * Uses GoTo Messaging API: GET /messaging/v1/messages
   */
  async getMessages(contactPhoneNumber: string, options?: {
    pageSize?: number;
    pageMarker?: string;
    oldestTimestamp?: string;
    newestTimestamp?: string;
  }): Promise<GoToMessagesResponse> {
    if (!this.isConfigured()) {
      // Return mock data for demo mode
      console.log('[GoTo Demo] Returning mock messages');
      return {
        items: [],
      };
    }

    if (!this.config.phoneNumber) {
      console.error('[GoTo] No sender phone number configured (GOTO_PHONE_NUMBER)');
      return { items: [] };
    }

    await this.ensureAuthenticated();

    try {
      const params: Record<string, string> = {
        ownerPhoneNumber: this.formatPhoneNumber(this.config.phoneNumber),
        contactPhoneNumber: this.formatPhoneNumber(contactPhoneNumber),
      };

      if (options?.pageSize) {
        params.pageSize = options.pageSize.toString();
      }
      if (options?.pageMarker) {
        params.pageMarker = options.pageMarker;
      }
      if (options?.oldestTimestamp) {
        params.oldestTimestamp = options.oldestTimestamp;
      }
      if (options?.newestTimestamp) {
        params.newestTimestamp = options.newestTimestamp;
      }

      const response = await this.client.get('/messaging/v1/messages', {
        params,
        headers: this.getAuthHeader(),
      });

      console.log('[GoTo] Messages fetched:', response.data.items?.length || 0);
      return response.data;
    } catch (error: any) {
      const errorDetails = error?.response?.data || error.message;
      console.error('[GoTo] Failed to get messages:', JSON.stringify(errorDetails, null, 2));
      return { items: [] };
    }
  }

  /**
   * Get all messages for a conversation (handles pagination)
   */
  async getAllMessages(contactPhoneNumber: string, options?: {
    oldestTimestamp?: string;
    newestTimestamp?: string;
    maxMessages?: number;
  }): Promise<GoToMessage[]> {
    const allMessages: GoToMessage[] = [];
    let pageMarker: string | undefined;
    const maxMessages = options?.maxMessages || 200;

    do {
      const response = await this.getMessages(contactPhoneNumber, {
        pageSize: 100,
        pageMarker,
        oldestTimestamp: options?.oldestTimestamp,
        newestTimestamp: options?.newestTimestamp,
      });

      allMessages.push(...response.items);
      pageMarker = response.nextPageMarker;

      // Stop if we've reached the max
      if (allMessages.length >= maxMessages) {
        break;
      }
    } while (pageMarker);

    return allMessages;
  }

  /**
   * Send SMS message
   * Uses GoTo Messaging API: https://developer.goto.com/guides/GoToConnect/12_Send_SMS/
   */
  async sendSMS(phoneNumber: string, message: string): Promise<SendSmsResult> {
    const formattedPhone = this.formatPhoneNumber(phoneNumber);

    if (!this.isConfigured()) {
      // Return mock result for demo mode
      const mockId = `demo_sms_${Date.now()}`;
      console.log(`[GoTo Demo] Mock SMS sent to ${formattedPhone}: ${message.substring(0, 50)}...`);
      return {
        messageId: mockId,
        status: 'sent',
        phoneNumber: formattedPhone,
      };
    }

    // Check if we have a sender phone number configured
    if (!this.config.phoneNumber) {
      console.error('[GoTo] No sender phone number configured (GoTo_SMS_NUMBER)');
      return {
        messageId: '',
        status: 'failed',
        phoneNumber: formattedPhone,
      };
    }

    await this.ensureAuthenticated();

    try {
      // GoTo API uses ownerPhoneNumber and contactPhoneNumbers format
      const response = await this.client.post(
        '/messaging/v1/messages',
        {
          ownerPhoneNumber: this.formatPhoneNumber(this.config.phoneNumber),
          contactPhoneNumbers: [formattedPhone],
          body: message,
        },
        { headers: this.getAuthHeader() }
      );

      console.log('[GoTo] SMS sent successfully:', response.data);
      return {
        messageId: response.data.id || response.data.messageId || `goto_${Date.now()}`,
        status: 'sent',
        phoneNumber: formattedPhone,
      };
    } catch (error: any) {
      const errorDetails = error?.response?.data || error.message;
      console.error('[GoTo] Failed to send SMS:', JSON.stringify(errorDetails, null, 2));
      
      // Return failed status with more details
      return {
        messageId: '',
        status: 'failed',
        phoneNumber: formattedPhone,
      };
    }
  }

  /**
   * Get SMS delivery status
   */
  async getDeliveryStatus(messageId: string): Promise<SmsDeliveryStatus> {
    if (!this.isConfigured()) {
      // Return mock status for demo mode
      const statuses: SmsDeliveryStatus['status'][] = ['sent', 'delivered'];
      const randomStatus = statuses[Math.floor(Math.random() * statuses.length)];
      
      return {
        messageId,
        status: randomStatus,
        phoneNumber: '+1XXXXXXXXXX',
        sentAt: new Date().toISOString(),
        deliveredAt: randomStatus === 'delivered' ? new Date().toISOString() : undefined,
      };
    }

    await this.ensureAuthenticated();

    try {
      const response = await this.client.get(
        `/messaging/v1/messages/${messageId}`,
        { headers: this.getAuthHeader() }
      );

      return {
        messageId: response.data.id,
        status: response.data.status,
        phoneNumber: response.data.to,
        sentAt: response.data.created,
        deliveredAt: response.data.delivered,
        errorCode: response.data.errorCode,
        errorMessage: response.data.errorMessage,
      };
    } catch (error) {
      console.error('[GoTo] Failed to get delivery status:', error);
      throw new Error('Failed to get SMS delivery status');
    }
  }

  /**
   * Get a specific message by ID
   */
  async getMessage(messageId: string): Promise<GoToMessage | null> {
    if (!this.isConfigured()) {
      return null;
    }

    await this.ensureAuthenticated();

    try {
      const response = await this.client.get(
        `/messaging/v1/messages/${messageId}`,
        { headers: this.getAuthHeader() }
      );

      return response.data;
    } catch (error: any) {
      console.error('[GoTo] Failed to get message:', error?.response?.data || error.message);
      return null;
    }
  }

  /**
   * Send forms link via SMS
   */
  async sendFormsLink(
    phoneNumber: string,
    patientName: string,
    formsLink: string,
    appointmentDate?: string
  ): Promise<SendSmsResult> {
    const dateStr = appointmentDate 
      ? new Date(appointmentDate).toLocaleDateString('en-US', { 
          month: 'short', 
          day: 'numeric',
          year: 'numeric'
        })
      : '';

    const message = `Hi ${patientName.split(' ')[0]}, please complete your medical forms${dateStr ? ` for your appointment on ${dateStr}` : ''}. Click here: ${formsLink}`;

    return this.sendSMS(phoneNumber, message);
  }

  /**
   * Send reminder SMS
   */
  async sendReminder(
    phoneNumber: string,
    patientName: string,
    formsLink: string,
    appointmentDate: string,
    reminderNumber: number
  ): Promise<SendSmsResult> {
    const dateStr = new Date(appointmentDate).toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: 'numeric'
    });

    let message: string;
    if (reminderNumber === 1) {
      message = `Reminder: ${patientName.split(' ')[0]}, your medical forms are still incomplete. Your appointment is on ${dateStr}. Please complete: ${formsLink}`;
    } else {
      message = `Final reminder: ${patientName.split(' ')[0]}, please complete your forms before your appointment on ${dateStr}. Link: ${formsLink}`;
    }

    return this.sendSMS(phoneNumber, message);
  }
}

// Export singleton instance
export const gotoClient = new GoToClient();
