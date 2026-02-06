/**
 * Audit Log Archival Service
 *
 * Handles archiving old audit logs to S3 with gzip compression.
 * HIPAA Compliance: Maintains audit trail while managing storage growth.
 *
 * Archive Strategy:
 * - Archives logs older than configurable retention period (default: 2 years in hot storage)
 * - Compresses with gzip (typically 80-90% size reduction on JSON)
 * - Stores in S3 with path: archives/audit-logs/YYYY/MM/audit-logs-{startDate}-to-{endDate}.json.gz
 * - Tracks archives in audit_log_archives table for compliance
 * - Deletes archived records from main table to free space
 */

import { gzipSync } from 'zlib';
import { storagePut, storageGet } from '../storage';
import * as db from '../db';

export interface ArchivalConfig {
  // How old logs must be before archiving (in months)
  archiveAfterMonths: number;
  // HIPAA retention period in years (archives kept this long)
  retentionYears: number;
  // Maximum records to archive per batch (prevents memory issues)
  batchSize: number;
  // Whether to actually delete after archiving (false = dry run)
  deleteAfterArchive: boolean;
}

export interface ArchivalResult {
  success: boolean;
  recordsArchived: number;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  compressionRatio: number;
  s3Key: string | null;
  startDate: Date | null;
  endDate: Date | null;
  error?: string;
}

const DEFAULT_CONFIG: ArchivalConfig = {
  archiveAfterMonths: 24, // Archive logs older than 2 years
  retentionYears: 7, // HIPAA: keep archives for 7 years
  batchSize: 50000, // Process 50k records at a time
  deleteAfterArchive: true,
};

/**
 * Archive old audit logs to S3
 *
 * @param config - Archival configuration options
 * @param triggeredByUserId - User ID if manually triggered (null for scheduled)
 * @returns ArchivalResult with details of the operation
 */
export async function archiveOldAuditLogs(
  config: Partial<ArchivalConfig> = {},
  triggeredByUserId: number | null = null
): Promise<ArchivalResult> {
  const finalConfig = { ...DEFAULT_CONFIG, ...config };

  console.log('[AuditArchival] Starting audit log archival...');
  console.log(`[AuditArchival] Config: archiveAfterMonths=${finalConfig.archiveAfterMonths}, batchSize=${finalConfig.batchSize}`);

  try {
    // Calculate cutoff date
    const cutoffDate = new Date();
    cutoffDate.setMonth(cutoffDate.getMonth() - finalConfig.archiveAfterMonths);

    console.log(`[AuditArchival] Archiving logs older than: ${cutoffDate.toISOString()}`);

    // Fetch logs to archive
    const logsToArchive = await db.getAuditLogsForArchival(cutoffDate, finalConfig.batchSize);

    if (logsToArchive.length === 0) {
      console.log('[AuditArchival] No logs to archive');
      return {
        success: true,
        recordsArchived: 0,
        originalSizeBytes: 0,
        compressedSizeBytes: 0,
        compressionRatio: 0,
        s3Key: null,
        startDate: null,
        endDate: null,
      };
    }

    console.log(`[AuditArchival] Found ${logsToArchive.length} logs to archive`);

    // Determine date range
    const dates = logsToArchive.map(log => new Date(log.createdAt));
    const startDate = new Date(Math.min(...dates.map(d => d.getTime())));
    const endDate = new Date(Math.max(...dates.map(d => d.getTime())));

    // Convert to JSON
    const jsonData = JSON.stringify({
      archiveMetadata: {
        createdAt: new Date().toISOString(),
        recordCount: logsToArchive.length,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        archiveAfterMonths: finalConfig.archiveAfterMonths,
        retentionYears: finalConfig.retentionYears,
      },
      logs: logsToArchive,
    }, null, 0); // No pretty printing to save space

    const originalSizeBytes = Buffer.byteLength(jsonData, 'utf8');

    // Compress with gzip
    const compressedData = gzipSync(jsonData, { level: 9 }); // Maximum compression
    const compressedSizeBytes = compressedData.length;
    const compressionRatio = ((1 - compressedSizeBytes / originalSizeBytes) * 100);

    console.log(`[AuditArchival] Compression: ${(originalSizeBytes / 1024).toFixed(2)}KB -> ${(compressedSizeBytes / 1024).toFixed(2)}KB (${compressionRatio.toFixed(1)}% reduction)`);

    // Generate S3 key
    const year = startDate.getFullYear();
    const month = String(startDate.getMonth() + 1).padStart(2, '0');
    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];
    const timestamp = Date.now();
    const s3Key = `archives/audit-logs/${year}/${month}/audit-logs-${startDateStr}-to-${endDateStr}-${timestamp}.json.gz`;

    // Upload to S3
    console.log(`[AuditArchival] Uploading to S3: ${s3Key}`);
    await storagePut(s3Key, compressedData, 'application/gzip');

    // Calculate delete-after date
    const deleteAfter = new Date();
    deleteAfter.setFullYear(deleteAfter.getFullYear() + finalConfig.retentionYears);

    // Record the archive in the database
    await db.createAuditLogArchive({
      s3Key,
      startDate,
      endDate,
      recordCount: logsToArchive.length,
      originalSizeBytes,
      compressedSizeBytes,
      archivedByUserId: triggeredByUserId,
      retentionYears: finalConfig.retentionYears,
      deleteAfter,
    });

    // Delete archived records from main table
    if (finalConfig.deleteAfterArchive) {
      const logIds = logsToArchive.map(log => log.id);
      console.log(`[AuditArchival] Deleting ${logIds.length} archived records from database...`);
      await db.deleteArchivedAuditLogs(logIds);
      console.log('[AuditArchival] Archived records deleted from database');
    } else {
      console.log('[AuditArchival] Dry run - records not deleted from database');
    }

    console.log(`[AuditArchival] Archive complete: ${logsToArchive.length} records archived to ${s3Key}`);

    return {
      success: true,
      recordsArchived: logsToArchive.length,
      originalSizeBytes,
      compressedSizeBytes,
      compressionRatio,
      s3Key,
      startDate,
      endDate,
    };
  } catch (error) {
    console.error('[AuditArchival] Error during archival:', error);
    return {
      success: false,
      recordsArchived: 0,
      originalSizeBytes: 0,
      compressedSizeBytes: 0,
      compressionRatio: 0,
      s3Key: null,
      startDate: null,
      endDate: null,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Get archive statistics for admin dashboard
 */
export async function getArchiveStats(): Promise<{
  totalArchives: number;
  totalRecordsArchived: number;
  totalOriginalSize: number;
  totalCompressedSize: number;
  oldestArchive: Date | null;
  newestArchive: Date | null;
  averageCompressionRatio: number;
}> {
  return db.getAuditLogArchiveStats();
}

/**
 * List all archives with pagination
 */
export async function listArchives(
  page: number = 1,
  pageSize: number = 20
): Promise<{
  archives: Awaited<ReturnType<typeof db.listAuditLogArchives>>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  const offset = (page - 1) * pageSize;
  const [archives, total] = await Promise.all([
    db.listAuditLogArchives(pageSize, offset),
    db.countAuditLogArchives(),
  ]);

  return {
    archives,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

/**
 * Get a presigned URL to download an archive
 */
export async function getArchiveDownloadUrl(archiveId: number): Promise<string | null> {
  const archive = await db.getAuditLogArchiveById(archiveId);
  if (!archive) {
    return null;
  }

  const { url } = await storageGet(archive.s3Key);
  return url;
}

/**
 * Run archival multiple times until all old logs are archived
 * Useful for initial cleanup of large backlogs
 */
export async function archiveAllOldLogs(
  config: Partial<ArchivalConfig> = {},
  triggeredByUserId: number | null = null
): Promise<{
  totalRecordsArchived: number;
  totalBatches: number;
  totalOriginalSize: number;
  totalCompressedSize: number;
}> {
  let totalRecordsArchived = 0;
  let totalBatches = 0;
  let totalOriginalSize = 0;
  let totalCompressedSize = 0;

  console.log('[AuditArchival] Starting full archival of all old logs...');

  while (true) {
    const result = await archiveOldAuditLogs(config, triggeredByUserId);

    if (!result.success) {
      console.error('[AuditArchival] Batch failed, stopping:', result.error);
      break;
    }

    if (result.recordsArchived === 0) {
      console.log('[AuditArchival] No more logs to archive');
      break;
    }

    totalRecordsArchived += result.recordsArchived;
    totalBatches++;
    totalOriginalSize += result.originalSizeBytes;
    totalCompressedSize += result.compressedSizeBytes;

    console.log(`[AuditArchival] Batch ${totalBatches} complete: ${result.recordsArchived} records. Total so far: ${totalRecordsArchived}`);
  }

  console.log(`[AuditArchival] Full archival complete: ${totalRecordsArchived} records in ${totalBatches} batches`);

  return {
    totalRecordsArchived,
    totalBatches,
    totalOriginalSize,
    totalCompressedSize,
  };
}
