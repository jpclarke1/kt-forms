import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { oauthTokens } from "../../drizzle/schema";

const GOTO_AUTH_URL = 'https://authentication.logmeininc.com/oauth/authorize';
const GOTO_TOKEN_URL = 'https://authentication.logmeininc.com/oauth/token';

interface GoToTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
  account_key?: string;
  organizer_key?: string;
}

/**
 * Get the GoTo OAuth authorization URL
 */
export function getGoToAuthUrl(redirectUri: string): string {
  const clientId = process.env.GoTo_OAuth_Client_ID;

  // Log debug info
  console.log('[GoTo OAuth] Checking credentials...');
  console.log('[GoTo OAuth] Client ID exists:', !!clientId);
  console.log('[GoTo OAuth] Client ID length:', clientId?.length || 0);

  if (!clientId || clientId.trim() === '') {
    console.error('[GoTo OAuth] ERROR: GoTo_OAuth_Client_ID is not configured or empty');
    throw new Error('GoTo_OAuth_Client_ID not configured. Please add it to your environment variables.');
  }

  // Don't specify scopes - let GoTo use the scopes configured in the OAuth client
  // This avoids scope mismatch issues
  const params = new URLSearchParams({
    client_id: clientId.trim(),
    response_type: 'code',
    redirect_uri: redirectUri,
  });

  const fullUrl = `${GOTO_AUTH_URL}?${params.toString()}`;
  console.log('[GoTo OAuth] Auth URL redirect_uri:', redirectUri);
  console.log('[GoTo OAuth] Generated auth URL (length):', fullUrl.length);

  return fullUrl;
}

/**
 * Exchange authorization code for access token
 */
export async function exchangeCodeForToken(code: string, redirectUri: string): Promise<GoToTokenResponse> {
  const clientId = process.env.GoTo_OAuth_Client_ID;
  const clientSecret = process.env.GoTo_OAuth_Secret;

  if (!clientId || !clientSecret) {
    throw new Error('GoTo OAuth credentials not configured');
  }

  const response = await fetch(GOTO_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[GoTo OAuth] Token exchange failed:', errorText);
    throw new Error(`Failed to exchange code: ${errorText}`);
  }

  return response.json();
}

/**
 * Refresh an expired access token
 */
export async function refreshAccessToken(refreshToken: string): Promise<GoToTokenResponse> {
  const clientId = process.env.GoTo_OAuth_Client_ID;
  const clientSecret = process.env.GoTo_OAuth_Secret;

  if (!clientId || !clientSecret) {
    throw new Error('GoTo OAuth credentials not configured');
  }

  const response = await fetch(GOTO_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Authorization': `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[GoTo OAuth] Token refresh failed:', errorText);
    throw new Error(`Failed to refresh token: ${errorText}`);
  }

  return response.json();
}

/**
 * Save OAuth token to database
 */
export async function saveGoToToken(tokenData: GoToTokenResponse): Promise<void> {
  const db = await getDb();
  if (!db) {
    throw new Error('Database not available');
  }

  const expiresAt = new Date(Date.now() + (tokenData.expires_in * 1000));

  // Check if we already have a GoTo token
  const existing = await db.select().from(oauthTokens).where(eq(oauthTokens.provider, 'goto')).limit(1);

  if (existing.length > 0) {
    // Update existing token
    await db.update(oauthTokens)
      .set({
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        tokenType: tokenData.token_type,
        expiresAt,
        scope: tokenData.scope,
        accountKey: tokenData.account_key,
        organizerId: tokenData.organizer_key,
      })
      .where(eq(oauthTokens.provider, 'goto'));
  } else {
    // Insert new token
    await db.insert(oauthTokens).values({
      provider: 'goto',
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || '',
      tokenType: tokenData.token_type,
      expiresAt,
      scope: tokenData.scope,
      accountKey: tokenData.account_key,
      organizerId: tokenData.organizer_key,
    });
  }

  console.log('[GoTo OAuth] Token saved successfully');
}

/**
 * Get a valid GoTo access token (refreshes if expired)
 */
export async function getValidGoToToken(): Promise<string | null> {
  const db = await getDb();
  if (!db) {
    return null;
  }

  const tokens = await db.select().from(oauthTokens).where(eq(oauthTokens.provider, 'goto')).limit(1);

  if (tokens.length === 0) {
    console.log('[GoTo OAuth] No token found');
    return null;
  }

  const token = tokens[0];

  // Check if token is expired (with 5 minute buffer)
  const now = new Date();
  const expiresAt = token.expiresAt ? new Date(token.expiresAt) : null;
  const isExpired = expiresAt && (expiresAt.getTime() - 5 * 60 * 1000) < now.getTime();

  if (isExpired && token.refreshToken) {
    console.log('[GoTo OAuth] Token expired, refreshing...');
    try {
      const newTokenData = await refreshAccessToken(token.refreshToken);
      await saveGoToToken(newTokenData);
      return newTokenData.access_token;
    } catch (error) {
      console.error('[GoTo OAuth] Failed to refresh token:', error);
      return null;
    }
  }

  return token.accessToken;
}

/**
 * Check if GoTo OAuth is connected
 */
export async function isGoToConnected(): Promise<{ connected: boolean; expiresAt?: Date }> {
  const db = await getDb();
  if (!db) {
    return { connected: false };
  }

  const tokens = await db.select().from(oauthTokens).where(eq(oauthTokens.provider, 'goto')).limit(1);

  if (tokens.length === 0) {
    return { connected: false };
  }

  const token = tokens[0];
  return {
    connected: true,
    expiresAt: token.expiresAt || undefined,
  };
}

/**
 * Disconnect GoTo (remove token)
 */
export async function disconnectGoTo(): Promise<void> {
  const db = await getDb();
  if (!db) {
    return;
  }

  await db.delete(oauthTokens).where(eq(oauthTokens.provider, 'goto'));
  console.log('[GoTo OAuth] Disconnected');
}

/**
 * Send SMS using OAuth token
 */
export async function sendSmsWithOAuth(toNumber: string, message: string): Promise<{ success: boolean; error?: string; messageId?: string }> {
  const accessToken = await getValidGoToToken();
  
  if (!accessToken) {
    return { success: false, error: 'GoTo not connected. Please connect via Settings.' };
  }

  const fromNumber = process.env.GOTO_PHONE_NUMBER;
  if (!fromNumber) {
    return { success: false, error: 'GOTO_PHONE_NUMBER not configured' };
  }

  // Format phone number
  let formattedTo = toNumber.replace(/\D/g, '');
  if (!formattedTo.startsWith('1') && formattedTo.length === 10) {
    formattedTo = '1' + formattedTo;
  }
  formattedTo = '+' + formattedTo;

  try {
    // Use the official GoTo API endpoint as per documentation
    const response = await fetch('https://api.goto.com/messaging/v1/messages', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        ownerPhoneNumber: fromNumber,
        contactPhoneNumbers: [formattedTo],
        body: message,
      }),
    });

    const responseText = await response.text();
    
    if (response.ok) {
      const data = JSON.parse(responseText);
      console.log('[GoTo SMS] Message sent successfully');
      return { success: true, messageId: data.id };
    } else {
      console.error('[GoTo SMS] Failed:', responseText);
      return { success: false, error: responseText };
    }
  } catch (error: any) {
    console.error('[GoTo SMS] Error:', error.message);
    return { success: false, error: error.message };
  }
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

/**
 * Format phone number to E.164 format
 */
function formatPhoneE164(phone: string): string {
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
 * Get conversations for the configured phone number using OAuth token
 */
export async function getConversationsWithOAuth(options?: {
  contactPhoneNumber?: string;
  pageSize?: number;
  pageMarker?: string;
  unreadOnly?: boolean;
}): Promise<GoToConversationsResponse> {
  const accessToken = await getValidGoToToken();
  
  if (!accessToken) {
    console.log('[GoTo] Not connected - cannot fetch conversations');
    return { items: [] };
  }

  const ownerPhoneNumber = process.env.GOTO_PHONE_NUMBER;
  if (!ownerPhoneNumber) {
    console.error('[GoTo] GOTO_PHONE_NUMBER not configured');
    return { items: [] };
  }

  try {
    const params = new URLSearchParams({
      ownerPhoneNumber: formatPhoneE164(ownerPhoneNumber),
    });

    if (options?.contactPhoneNumber) {
      params.append('contactPhoneNumber', formatPhoneE164(options.contactPhoneNumber));
    }
    if (options?.pageSize) {
      params.append('pageSize', options.pageSize.toString());
    }
    if (options?.pageMarker) {
      params.append('pageMarker', options.pageMarker);
    }
    if (options?.unreadOnly) {
      params.append('unreadOnly', 'true');
    }

    const response = await fetch(`https://api.goto.com/messaging/v1/conversations?${params.toString()}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/json',
      },
    });

    if (response.ok) {
      const data = await response.json();
      console.log('[GoTo] Conversations fetched:', data.items?.length || 0);
      return data;
    } else {
      const errorText = await response.text();
      console.error('[GoTo] Failed to fetch conversations:', errorText);
      return { items: [] };
    }
  } catch (error: any) {
    console.error('[GoTo] Error fetching conversations:', error.message);
    return { items: [] };
  }
}

/**
 * Get messages for a specific conversation using OAuth token
 */
export async function getMessagesWithOAuth(contactPhoneNumber: string, options?: {
  pageSize?: number;
  pageMarker?: string;
  oldestTimestamp?: string;
  newestTimestamp?: string;
}): Promise<GoToMessagesResponse> {
  const accessToken = await getValidGoToToken();
  
  if (!accessToken) {
    console.log('[GoTo] Not connected - cannot fetch messages');
    return { items: [] };
  }

  const ownerPhoneNumber = process.env.GOTO_PHONE_NUMBER;
  if (!ownerPhoneNumber) {
    console.error('[GoTo] GOTO_PHONE_NUMBER not configured');
    return { items: [] };
  }

  try {
    const params = new URLSearchParams({
      ownerPhoneNumber: formatPhoneE164(ownerPhoneNumber),
      contactPhoneNumber: formatPhoneE164(contactPhoneNumber),
    });

    if (options?.pageSize) {
      params.append('pageSize', options.pageSize.toString());
    }
    if (options?.pageMarker) {
      params.append('pageMarker', options.pageMarker);
    }
    if (options?.oldestTimestamp) {
      params.append('oldestTimestamp', options.oldestTimestamp);
    }
    if (options?.newestTimestamp) {
      params.append('newestTimestamp', options.newestTimestamp);
    }

    const response = await fetch(`https://api.goto.com/messaging/v1/messages?${params.toString()}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/json',
      },
    });

    if (response.ok) {
      const data = await response.json();
      console.log('[GoTo] Messages fetched:', data.items?.length || 0);
      return data;
    } else {
      const errorText = await response.text();
      console.error('[GoTo] Failed to fetch messages:', errorText);
      return { items: [] };
    }
  } catch (error: any) {
    console.error('[GoTo] Error fetching messages:', error.message);
    return { items: [] };
  }
}

/**
 * Get all messages for a conversation (handles pagination)
 */
export async function getAllMessagesWithOAuth(contactPhoneNumber: string, options?: {
  maxMessages?: number;
  oldestTimestamp?: string;
}): Promise<GoToMessage[]> {
  const allMessages: GoToMessage[] = [];
  let pageMarker: string | undefined;
  const maxMessages = options?.maxMessages || 200;

  do {
    const response = await getMessagesWithOAuth(contactPhoneNumber, {
      pageSize: 100,
      pageMarker,
      oldestTimestamp: options?.oldestTimestamp,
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
