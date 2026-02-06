/**
 * SMS Queue Service
 *
 * Manages outbound SMS messages through a rate-limited queue system.
 * GoTo API has a 10 req/sec limit; this service ensures compliant sending
 * with 8 req/sec (80% capacity) for safety margin.
 *
 * Features:
 * - Rate-limited sending (8 messages/second max)
 * - Retry logic with exponential backoff (1min, 5min, 15min)
 * - Priority-based ordering
 * - Context tracking (patient, appointment, form session)
 * - Queue statistics and monitoring
 */

import * as db from '../db';
import { sendSmsWithOAuth } from '../integrations/gotoOAuth';
import { InsertSmsQueueItem, SmsQueueItem } from '../../drizzle/schema';

// Rate limiting constants
const MESSAGES_PER_SECOND = 8; // 80% of GoTo's 10/sec limit
const DELAY_BETWEEN_MESSAGES_MS = Math.ceil(1000 / MESSAGES_PER_SECOND); // ~125ms

// Retry delays in minutes (exponential backoff)
const RETRY_DELAYS_MINUTES = [1, 5, 15];

export interface QueueSmsOptions {
  phoneNumber: string;
  message: string;
  /** 1 = highest priority, 10 = lowest. Default: 5 */
  priority?: number;
  /** Context for tracking */
  patientId?: number;
  formsSentId?: number;
  appointmentId?: number;
  /** Message type for categorization */
  messageType?: 'form_link' | 'reminder' | 'recall' | 'manual';
  /** Schedule for future delivery */
  scheduledAt?: Date;
  /** Maximum retry attempts. Default: 3 */
  maxRetries?: number;
}

export interface QueueResult {
  success: boolean;
  queueItemId?: number;
  error?: string;
}

export interface ProcessQueueResult {
  processed: number;
  sent: number;
  failed: number;
  errors: string[];
}

/**
 * Add an SMS message to the queue for sending
 */
export async function queueSms(options: QueueSmsOptions): Promise<QueueResult> {
  try {
    const queueItem: InsertSmsQueueItem = {
      phoneNumber: options.phoneNumber,
      message: options.message,
      status: 'pending',
      priority: options.priority ?? 5,
      patientId: options.patientId,
      formsSentId: options.formsSentId,
      appointmentId: options.appointmentId,
      messageType: options.messageType,
      scheduledAt: options.scheduledAt ?? new Date(),
      maxRetries: options.maxRetries ?? 3,
      retryCount: 0,
    };

    const created = await db.createSmsQueueItem(queueItem);

    console.log(`[SmsQueue] Message queued: ID=${created.id}, phone=${options.phoneNumber.slice(-4)}, type=${options.messageType || 'unknown'}`);

    return {
      success: true,
      queueItemId: created.id,
    };
  } catch (error: any) {
    console.error('[SmsQueue] Failed to queue message:', error);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Process the SMS queue - send pending messages with rate limiting
 *
 * @param maxMessages - Maximum messages to process in this batch (default: 80)
 * @returns Statistics about processed messages
 */
export async function processQueue(maxMessages: number = 80): Promise<ProcessQueueResult> {
  const result: ProcessQueueResult = {
    processed: 0,
    sent: 0,
    failed: 0,
    errors: [],
  };

  try {
    // Get pending messages
    const pendingMessages = await db.getPendingSmsMessages(maxMessages);

    if (pendingMessages.length === 0) {
      return result;
    }

    console.log(`[SmsQueue] Processing ${pendingMessages.length} pending messages`);

    for (const item of pendingMessages) {
      try {
        // Claim the message for processing (optimistic lock)
        const claimed = await db.claimSmsForProcessing(item.id);
        if (!claimed) {
          // Another process claimed it, skip
          continue;
        }

        result.processed++;

        // Send the SMS
        const sendResult = await sendSmsWithOAuth(item.phoneNumber, item.message);

        if (sendResult.success) {
          // Mark as sent
          await db.updateSmsQueueItem(item.id, {
            status: 'sent',
            gotoMessageId: sendResult.messageId,
            sentAt: new Date(),
          });
          result.sent++;
          console.log(`[SmsQueue] Sent: ID=${item.id}, messageId=${sendResult.messageId}`);
        } else {
          // Handle failure
          const newRetryCount = item.retryCount + 1;
          const canRetry = newRetryCount < item.maxRetries;

          if (canRetry) {
            // Schedule retry with exponential backoff
            const delayMinutes = RETRY_DELAYS_MINUTES[Math.min(newRetryCount - 1, RETRY_DELAYS_MINUTES.length - 1)];
            const nextRetryAt = new Date(Date.now() + delayMinutes * 60 * 1000);

            await db.updateSmsQueueItem(item.id, {
              status: 'pending', // Back to pending for retry
              retryCount: newRetryCount,
              lastError: sendResult.error,
              scheduledAt: nextRetryAt,
            });

            console.log(`[SmsQueue] Failed (will retry in ${delayMinutes}m): ID=${item.id}, error=${sendResult.error}`);
          } else {
            // Max retries exceeded
            await db.updateSmsQueueItem(item.id, {
              status: 'failed',
              retryCount: newRetryCount,
              lastError: sendResult.error,
            });

            console.error(`[SmsQueue] Permanently failed: ID=${item.id}, error=${sendResult.error}`);
          }

          result.failed++;
          result.errors.push(`ID ${item.id}: ${sendResult.error}`);
        }

        // Rate limiting: wait between messages
        await sleep(DELAY_BETWEEN_MESSAGES_MS);

      } catch (error: any) {
        // Handle unexpected errors
        await db.updateSmsQueueItem(item.id, {
          status: 'failed',
          lastError: error.message,
          retryCount: item.retryCount + 1,
        });

        result.failed++;
        result.errors.push(`ID ${item.id}: ${error.message}`);
        console.error(`[SmsQueue] Unexpected error processing ID=${item.id}:`, error);
      }
    }

    console.log(`[SmsQueue] Batch complete: processed=${result.processed}, sent=${result.sent}, failed=${result.failed}`);

  } catch (error: any) {
    console.error('[SmsQueue] Queue processing failed:', error);
    result.errors.push(`Queue error: ${error.message}`);
  }

  return result;
}

/**
 * Get current queue statistics
 */
export async function getQueueStatus(): Promise<{
  pending: number;
  processing: number;
  sent: number;
  failed: number;
  cancelled: number;
  totalToday: number;
  failedNeedingRetry: number;
  messagesPerSecond: number;
}> {
  const stats = await db.getSmsQueueStats();
  return {
    ...stats,
    messagesPerSecond: MESSAGES_PER_SECOND,
  };
}

/**
 * Retry all failed messages that haven't exceeded max retries
 */
export async function retryFailedMessages(delayMinutes: number = 1): Promise<number> {
  const count = await db.resetFailedSmsForRetry(undefined, delayMinutes);
  console.log(`[SmsQueue] Reset ${count} failed messages for retry`);
  return count;
}

/**
 * Retry specific failed messages
 */
export async function retrySpecificMessages(ids: number[], delayMinutes: number = 1): Promise<number> {
  const count = await db.resetFailedSmsForRetry(ids, delayMinutes);
  console.log(`[SmsQueue] Reset ${count} specific messages for retry`);
  return count;
}

/**
 * Cancel a pending message
 */
export async function cancelQueuedMessage(id: number): Promise<boolean> {
  const cancelled = await db.cancelSmsQueueItem(id);
  if (cancelled) {
    console.log(`[SmsQueue] Cancelled message ID=${id}`);
  }
  return cancelled;
}

/**
 * Get failed messages for review
 */
export async function getFailedMessages(options?: {
  limit?: number;
  onlyPermanentlyFailed?: boolean;
}): Promise<SmsQueueItem[]> {
  return db.getFailedSmsMessages(options);
}

/**
 * Clean up old queue items (maintenance task)
 */
export async function cleanupOldItems(daysOld: number = 30): Promise<number> {
  const count = await db.cleanupOldSmsQueueItems(daysOld);
  console.log(`[SmsQueue] Cleaned up ${count} old queue items`);
  return count;
}

// Helper function
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Export types for consumers
export type { SmsQueueItem };
