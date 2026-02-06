import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import * as db from "../db";
import { storagePut, storageGet, storageDelete, storageList } from "../storage";
import { generateSessionPdfs } from "../services/pdfGenerationService";
import { sendFormLinkEmail } from "../services/emailService";
import { gotoClient } from "../integrations/gotoClient";
import { sendSmsWithOAuth } from "../integrations/gotoOAuth";
import { formatPhoneE164 } from "../../shared/visitCodes";
import { Location } from "../../drizzle/schema";
import { PDFDocument } from "pdf-lib";
// SignNow integration removed - using internal document system
import { v4 as uuidv4 } from 'uuid';

/**
 * Format full address from location object
 * Combines address, city, state, zipCode into a single formatted string
 */
function formatLocationAddress(location: Location | null | undefined): string {
  if (!location) return '';

  const parts: string[] = [];
  if (location.address) parts.push(location.address);

  // Build city, state ZIP portion
  const cityStateZip: string[] = [];
  if (location.city) cityStateZip.push(location.city);
  if (location.state) {
    if (location.zipCode) {
      cityStateZip.push(`${location.state} ${location.zipCode}`);
    } else {
      cityStateZip.push(location.state);
    }
  } else if (location.zipCode) {
    cityStateZip.push(location.zipCode);
  }

  if (cityStateZip.length > 0) {
    parts.push(cityStateZip.join(', '));
  }

  return parts.join(', ');
}

// Generate a random access token for patient form links
function generateAccessToken(): string {
  // Use uuid for browser-compatible random token generation
  return uuidv4().replace(/-/g, '') + uuidv4().replace(/-/g, '').slice(0, 32);
}

// Re-export the shared session expiration checker for use in this router
const isSessionExpired = db.isFormSessionExpired;

// ============ VISIT TYPES ROUTER ============
export const visitTypesRouter = router({
  list: protectedProcedure.query(async () => {
    return db.getAllVisitTypes();
  }),

  active: protectedProcedure.query(async () => {
    return db.getActiveVisitTypes();
  }),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return db.getVisitTypeById(input.id);
    }),

  create: protectedProcedure
    .input(z.object({
      code: z.string().min(1).max(50),
      name: z.string().min(1).max(100),
      description: z.string().optional(),
      category: z.enum(['well_visit', 'sick_visit', 'follow_up', 'shot_visit', 'telehealth', 'other', 'no_forms']).default('well_visit'),
      sortOrder: z.number().default(0),
    }))
    .mutation(async ({ ctx, input }) => {
      // Permission check
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'settings.visit_types');
      if (!hasPermission) {
        throw new Error('Permission denied: settings.visit_types required');
      }
      
      // Check if code already exists
      const existing = await db.getVisitTypeByCode(input.code);
      if (existing) {
        throw new Error('Visit type with this code already exists');
      }
      
      return db.createVisitType({
        code: input.code.toUpperCase().replace(/\s+/g, '_'),
        name: input.name,
        description: input.description || null,
        category: input.category,
        sortOrder: input.sortOrder,
        isActive: true,
      });
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().optional(),
      description: z.string().optional(),
      category: z.enum(['well_visit', 'sick_visit', 'follow_up', 'shot_visit', 'telehealth', 'other', 'no_forms']).optional(),
      sortOrder: z.number().optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Permission check
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'settings.visit_types');
      if (!hasPermission) {
        throw new Error('Permission denied: settings.visit_types required');
      }
      
      const { id, ...updates } = input;
      await db.updateVisitType(id, updates);
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      // Permission check
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'settings.visit_types');
      if (!hasPermission) {
        throw new Error('Permission denied: settings.visit_types required');
      }
      
      await db.deleteVisitType(input.id);
      return { success: true };
    }),

  seed: protectedProcedure.mutation(async ({ ctx }) => {
    // Permission check
    const hasPermission = await db.userHasPermission(ctx.user!.id, 'settings.visit_types');
    if (!hasPermission) {
      throw new Error('Permission denied: settings.visit_types required');
    }
    
    await db.seedDefaultVisitTypes();
    return { success: true };
  }),
});

// ============ DOCUMENTS ROUTER ============
export const documentsRouter = router({
  list: protectedProcedure.query(async () => {
    return db.getAllDocuments();
  }),

  templates: protectedProcedure.query(async () => {
    return db.getDocumentTemplates();
  }),

  // List unmapped documents (documents with no fields)
  // This is for regular users to download forms that haven't been mapped yet
  listUnmapped: protectedProcedure.query(async () => {
    return db.getUnmappedDocuments();
  }),

  // Get download URLs for documents (batch) - used for blank form downloads
  getUnmappedDownloadUrls: protectedProcedure
    .input(z.object({
      documentIds: z.array(z.number()).optional(),
    }))
    .query(async ({ input }) => {
      // Get all active documents (not just unmapped ones)
      const allDocs = await db.getActiveDocuments();

      // Filter by specific IDs if provided
      const docsToProcess = input.documentIds
        ? allDocs.filter(doc => input.documentIds!.includes(doc.id))
        : allDocs;

      // Generate fresh presigned URLs for each document
      const docsWithUrls = await Promise.all(
        docsToProcess.map(async (doc) => {
          try {
            const { url } = await storageGet(doc.s3Key);
            return {
              id: doc.id,
              name: doc.name,
              fileName: doc.originalFileName,
              language: doc.language,
              url: url,
              pageCount: doc.pageCount,
              createdAt: doc.createdAt,
            };
          } catch (error) {
            console.error(`Failed to get URL for document ${doc.id}:`, error);
            return null;
          }
        })
      );

      return docsWithUrls.filter((doc): doc is NonNullable<typeof doc> => doc !== null);
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const document = await db.getDocumentById(input.id);
      if (!document) {
        throw new Error('Document not found');
      }
      const fields = await db.getFieldsByDocumentId(input.id);
      return { ...document, fields };
    }),

  // Get a fresh presigned URL for viewing a document
  getFreshUrl: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const document = await db.getDocumentById(input.id);
      if (!document) {
        throw new Error('Document not found');
      }
      if (!document.s3Key) {
        throw new Error('Document has no S3 key');
      }
      const { url } = await storageGet(document.s3Key);
      return { url };
    }),

  // Get a fresh presigned URL for a completed form PDF by session ID
  getCompletedPdfUrl: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ input }) => {
      const pdfs = await db.getCompletedPdfsBySession(input.sessionId);
      if (!pdfs || pdfs.length === 0) {
        throw new Error('No completed PDFs found for this session');
      }
      // Get fresh URL for the first PDF (usually there's one merged PDF per session)
      const pdf = pdfs[0];
      if (!pdf.s3Key) {
        throw new Error('Completed PDF has no S3 key');
      }
      const { url } = await storageGet(pdf.s3Key);
      return { url };
    }),

  // Proxy endpoint to fetch PDF content - avoids CORS issues
  getPdfData: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const document = await db.getDocumentById(input.id);
      if (!document) {
        throw new Error('Document not found');
      }
      if (document.fileType !== 'pdf') {
        throw new Error('Document is not a PDF');
      }

      // Generate fresh presigned URL (stored URLs expire after 1 hour)
      let pdfUrl = document.s3Url;
      if (document.s3Key) {
        try {
          const { url } = await storageGet(document.s3Key);
          pdfUrl = url;
        } catch (e) {
          console.error(`Failed to get fresh URL for document ${input.id}:`, e);
        }
      }

      // Fetch the PDF from S3
      const response = await fetch(pdfUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch PDF: ${response.status}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString('base64');

      return {
        data: base64,
        contentType: 'application/pdf',
        name: document.name,
      };
    }),

  upload: protectedProcedure
    .input(z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      fileType: z.enum(['pdf', 'docx']),
      originalFileName: z.string(),
      fileData: z.string(), // Base64 encoded file data
      language: z.enum(['en', 'es']).default('en'),
      pageCount: z.number().default(1),
    }))
    .mutation(async ({ ctx, input }) => {
      // Permission check
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'documents.upload');
      if (!hasPermission) {
        throw new Error('Permission denied: documents.upload required');
      }
      
      // Decode base64 file data
      const fileBuffer = Buffer.from(input.fileData, 'base64');

      // Generate S3 key using document name - store templates in modulo-docs folder
      const extension = input.fileType === 'pdf' ? 'pdf' : 'docx';
      // Sanitize document name for filesystem: remove special chars, replace spaces with underscores
      const sanitizedName = input.name
        .replace(/[^a-zA-Z0-9\s-]/g, '')
        .replace(/\s+/g, '_')
        .substring(0, 100);
      // Add language suffix if Spanish
      const langSuffix = input.language === 'es' ? '_es' : '';
      const s3Key = `modulo-docs/${sanitizedName}${langSuffix}.${extension}`;
      
      // Upload to S3
      const contentType = input.fileType === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const { url } = await storagePut(s3Key, fileBuffer, contentType);
      
      // Create document record
      const document = await db.createDocument({
        name: input.name,
        description: input.description || null,
        fileType: input.fileType,
        originalFileName: input.originalFileName,
        s3Key,
        s3Url: url,
        pageCount: input.pageCount,
        language: input.language,
        isTemplate: false,
        isActive: true,
        createdBy: ctx.user?.id || null,
      });
      
      return document;
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().optional(),
      description: z.string().optional(),
      language: z.enum(['en', 'es']).optional(),
      isTemplate: z.boolean().optional(),
      isActive: z.boolean().optional(),
      editorHelpLink: z.string().nullable().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Permission check
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'documents.edit');
      if (!hasPermission) {
        throw new Error('Permission denied: documents.edit required');
      }
      
      const { id, ...updates } = input;
      await db.updateDocument(id, updates);
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      // Permission check
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'documents.delete');
      if (!hasPermission) {
        throw new Error('Permission denied: documents.delete required');
      }

      // Get document to retrieve S3 key before deleting
      const document = await db.getDocumentById(input.id);
      if (!document) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Document not found' });
      }

      // Delete from S3 first
      if (document.s3Key) {
        try {
          await storageDelete(document.s3Key);
        } catch (error) {
          console.error(`Failed to delete S3 object ${document.s3Key}:`, error);
          // Continue with database deletion even if S3 fails
        }
      }

      // Delete from database
      await db.deleteDocument(input.id);
      return { success: true };
    }),

  // Save as template (mark document as reusable template)
  saveAsTemplate: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await db.updateDocument(input.id, { isTemplate: true });
      return { success: true };
    }),

  // SignNow import functions removed - documents are now managed internally
});

// ============ DOCUMENT FIELDS ROUTER ============
export const documentFieldsRouter = router({
  getByDocument: protectedProcedure
    .input(z.object({ documentId: z.number() }))
    .query(async ({ input }) => {
      return db.getFieldsByDocumentId(input.documentId);
    }),

  create: protectedProcedure
    .input(z.object({
      documentId: z.number(),
      fieldType: z.enum(['text', 'checkbox', 'radio', 'signature', 'date', 'initials', 'number', 'phone', 'ssn']),
      fieldName: z.string().min(1),
      label: z.string().optional(),
      placeholder: z.string().optional(),
      questionGroupName: z.string().optional(), // For grouping radio/checkbox (controls selection mode)
      scoringGroupName: z.string().optional(), // For grouping questions for score aggregation
      pageNumber: z.number().default(1),
      positionX: z.number(),
      positionY: z.number(),
      width: z.number(),
      height: z.number(),
      isRequired: z.boolean().default(false),
      defaultValue: z.string().optional(),
      validationPattern: z.string().optional(),
      sortOrder: z.number().default(0),
    }))
    .mutation(async ({ input }) => {
      return db.createDocumentField({
        documentId: input.documentId,
        fieldType: input.fieldType,
        fieldName: input.fieldName,
        label: input.label || null,
        placeholder: input.placeholder || null,
        questionGroupName: input.questionGroupName || null,
        scoringGroupName: input.scoringGroupName || null,
        pageNumber: input.pageNumber,
        positionX: input.positionX,
        positionY: input.positionY,
        width: input.width,
        height: input.height,
        isRequired: input.isRequired,
        defaultValue: input.defaultValue || null,
        validationPattern: input.validationPattern || null,
        sortOrder: input.sortOrder,
      });
    }),

  bulkCreate: protectedProcedure
    .input(z.object({
      documentId: z.number(),
      fields: z.array(z.object({
        fieldType: z.enum(['text', 'checkbox', 'radio', 'signature', 'date', 'initials', 'number', 'phone', 'ssn', 'button', 'upload']),
        fieldName: z.string().min(1),
        label: z.string().optional(),
        placeholder: z.string().optional(),
        questionGroupName: z.string().optional(), // For grouping radio/checkbox (controls selection mode)
        scoringGroupName: z.string().optional(), // For grouping questions for score aggregation
        pageNumber: z.number().default(1),
        positionX: z.number(),
        positionY: z.number(),
        width: z.number(),
        height: z.number(),
        fontSize: z.number().optional(),
        isRequired: z.boolean().default(false),
        defaultValue: z.string().optional(),
        sortOrder: z.number().default(0),
        // Autofill options
        defaultToSigningDate: z.boolean().optional(),
        defaultChecked: z.boolean().optional(),
        demographicType: z.enum(['none', 'patient_full_name', 'patient_first_name', 'patient_last_name', 'patient_dob', 'patient_gender']).optional(),
        // Selection mode for radio/checkbox groups
        selectionMode: z.enum(['single', 'multi']).optional(),
        // Scoring
        scoreValue: z.number().nullable().optional(),
        // Button link
        linkUrl: z.string().optional(),
        // Upload field options
        acceptedFileTypes: z.string().optional(), // JSON array of MIME types
        maxFileSize: z.number().optional(), // Max file size in bytes
        maxFiles: z.number().optional(), // Max number of files
      })),
    }))
    .mutation(async ({ input }) => {
      // Delete existing fields first
      await db.deleteFieldsByDocumentId(input.documentId);

      // Create new fields
      const fieldsToCreate = input.fields.map(f => ({
        documentId: input.documentId,
        fieldType: f.fieldType,
        fieldName: f.fieldName,
        label: f.label || null,
        placeholder: f.placeholder || null,
        questionGroupName: f.questionGroupName || null,
        scoringGroupName: f.scoringGroupName || null,
        pageNumber: f.pageNumber,
        positionX: f.positionX,
        positionY: f.positionY,
        width: f.width,
        height: f.height,
        isRequired: f.isRequired,
        defaultValue: f.defaultValue || null,
        validationPattern: null,
        sortOrder: f.sortOrder,
        defaultToSigningDate: f.defaultToSigningDate || false,
        defaultChecked: f.defaultChecked || false,
        demographicType: f.demographicType || 'none',
        selectionMode: f.selectionMode || 'single',
        scoreValue: f.scoreValue ?? null,
        linkUrl: f.linkUrl || null,
        // Upload field options
        acceptedFileTypes: f.acceptedFileTypes || null,
        maxFileSize: f.maxFileSize || null,
        maxFiles: f.maxFiles || null,
      }));

      return db.createDocumentFields(fieldsToCreate);
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      fieldName: z.string().optional(),
      label: z.string().optional(),
      placeholder: z.string().optional(),
      questionGroupName: z.string().optional(),
      scoringGroupName: z.string().optional(),
      positionX: z.number().optional(),
      positionY: z.number().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      isRequired: z.boolean().optional(),
      defaultValue: z.string().optional(),
      sortOrder: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...updates } = input;
      await db.updateDocumentField(id, updates);
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await db.deleteDocumentField(input.id);
      return { success: true };
    }),
});

// ============ DOCUMENT SCORING CONFIGS ROUTER ============
export const scoringConfigsRouter = router({
  // Get all scoring configs for a document
  getByDocument: protectedProcedure
    .input(z.object({ documentId: z.number() }))
    .query(async ({ input }) => {
      return db.getScoringConfigsByDocumentId(input.documentId);
    }),

  // Save scoring config (upsert by documentId + scoringGroupName)
  save: protectedProcedure
    .input(z.object({
      documentId: z.number(),
      scoringGroupName: z.string().min(1),
      scoringEnabled: z.boolean().default(false),
      scoringMethod: z.enum(['sum', 'average', 'max', 'min', 'count']).default('sum'),
      scoreOutputFieldName: z.string().nullable().optional(),
      interpretationOutputFieldName: z.string().nullable().optional(),
      scoringRanges: z.string().optional(), // JSON string of [{min, max, label}]
    }))
    .mutation(async ({ input }) => {
      return db.upsertScoringConfig(input.documentId, input.scoringGroupName, {
        scoringEnabled: input.scoringEnabled,
        scoringMethod: input.scoringMethod,
        scoreOutputFieldName: input.scoreOutputFieldName ?? null,
        interpretationOutputFieldName: input.interpretationOutputFieldName ?? null,
        scoringRanges: input.scoringRanges ?? null,
      });
    }),

  // Bulk save scoring configs (for save all at once)
  bulkSave: protectedProcedure
    .input(z.object({
      documentId: z.number(),
      configs: z.array(z.object({
        scoringGroupName: z.string().min(1),
        scoringEnabled: z.boolean().default(false),
        scoringMethod: z.enum(['sum', 'average', 'max', 'min', 'count']).default('sum'),
        scoreOutputFieldName: z.string().nullable().optional(),
        interpretationOutputFieldName: z.string().nullable().optional(),
        scoringRanges: z.string().optional(),
      })),
    }))
    .mutation(async ({ input }) => {
      // First, delete all existing configs for this document that aren't in the new list
      const existingConfigs = await db.getScoringConfigsByDocumentId(input.documentId);
      const newGroupNames = new Set(input.configs.map(c => c.scoringGroupName));

      for (const existing of existingConfigs) {
        if (!newGroupNames.has(existing.scoringGroupName)) {
          await db.deleteScoringConfig(input.documentId, existing.scoringGroupName);
        }
      }

      // Then save all configs
      const results = [];
      for (const config of input.configs) {
        const result = await db.upsertScoringConfig(input.documentId, config.scoringGroupName, {
          scoringEnabled: config.scoringEnabled,
          scoringMethod: config.scoringMethod,
          scoreOutputFieldName: config.scoreOutputFieldName ?? null,
          interpretationOutputFieldName: config.interpretationOutputFieldName ?? null,
          scoringRanges: config.scoringRanges ?? null,
        });
        results.push(result);
      }
      return { success: true, saved: results.length };
    }),

  // Delete a scoring config
  delete: protectedProcedure
    .input(z.object({
      documentId: z.number(),
      scoringGroupName: z.string(),
    }))
    .mutation(async ({ input }) => {
      await db.deleteScoringConfig(input.documentId, input.scoringGroupName);
      return { success: true };
    }),
});

// ============ DOCUMENT GROUPS ROUTER ============
export const documentGroupsRouter = router({
  list: protectedProcedure.query(async () => {
    return db.getAllDocumentGroups();
  }),

  active: protectedProcedure.query(async () => {
    return db.getActiveDocumentGroups();
  }),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return db.getDocumentGroupWithItems(input.id);
    }),

  create: protectedProcedure
    .input(z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      language: z.enum(['en', 'es']).default('en'),
      isConsent: z.boolean().default(false), // If true, this is a consent form group (auto-added yearly)
      ageGroup: z.enum(['all', 'pediatric', 'adult']).default('all'), // For consent groups: pediatric (under 18), adult (18+), or all
    }))
    .mutation(async ({ ctx, input }) => {
      return db.createDocumentGroup({
        name: input.name,
        description: input.description || null,
        language: input.language,
        isConsent: input.isConsent,
        ageGroup: input.ageGroup,
        isActive: true,
        createdBy: ctx.user?.id || null,
      });
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      name: z.string().optional(),
      description: z.string().optional(),
      language: z.enum(['en', 'es']).optional(),
      isConsent: z.boolean().optional(),
      ageGroup: z.enum(['all', 'pediatric', 'adult']).optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...updates } = input;
      await db.updateDocumentGroup(id, updates);
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await db.deleteDocumentGroup(input.id);
      return { success: true };
    }),

  // Add document to group
  addDocument: protectedProcedure
    .input(z.object({
      groupId: z.number(),
      documentId: z.number(),
      sortOrder: z.number().default(0),
    }))
    .mutation(async ({ input }) => {
      return db.addDocumentToGroup(input.groupId, input.documentId, input.sortOrder);
    }),

  // Remove document from group
  removeDocument: protectedProcedure
    .input(z.object({
      groupId: z.number(),
      documentId: z.number(),
    }))
    .mutation(async ({ input }) => {
      await db.removeDocumentFromGroup(input.groupId, input.documentId);
      return { success: true };
    }),

  // Update document order in group
  updateOrder: protectedProcedure
    .input(z.object({
      groupId: z.number(),
      documentId: z.number(),
      sortOrder: z.number(),
    }))
    .mutation(async ({ input }) => {
      await db.updateGroupItemOrder(input.groupId, input.documentId, input.sortOrder);
      return { success: true };
    }),

  // Get documents in group
  getDocuments: protectedProcedure
    .input(z.object({ groupId: z.number() }))
    .query(async ({ input }) => {
      return db.getGroupItems(input.groupId);
    }),

  // Clean up orphaned document_group_items entries
  cleanupOrphaned: protectedProcedure
    .mutation(async () => {
      return db.cleanupOrphanedGroupItems();
    }),

  // Diagnose orphaned entries - shows what document IDs are missing
  diagnoseOrphaned: protectedProcedure
    .query(async () => {
      return db.diagnoseOrphanedGroupItems();
    }),

  // List S3 files and compare with database - helps find recoverable documents
  diagnoseS3: protectedProcedure
    .query(async () => {
      // Get all files from S3 (templates are stored in modulo-docs/)
      const s3Files = await storageList('modulo-docs/');

      // Get all documents from database
      const dbDocs = await db.getAllDocuments();
      const dbS3Keys = new Set(dbDocs.map(d => d.s3Key));

      // Find S3 files not in database (potentially recoverable)
      const orphanedS3Files = s3Files.filter(f => !dbS3Keys.has(f.key));

      // Find database records pointing to missing S3 files
      const s3Keys = new Set(s3Files.map(f => f.key));
      const missingS3Files = dbDocs.filter(d => !s3Keys.has(d.s3Key));

      return {
        totalS3Files: s3Files.length,
        totalDbDocs: dbDocs.length,
        orphanedS3Files: orphanedS3Files.map(f => ({
          key: f.key,
          size: f.size,
          lastModified: f.lastModified
        })),
        missingS3Files: missingS3Files.map(d => ({
          id: d.id,
          name: d.name,
          s3Key: d.s3Key
        }))
      };
    }),

  // Recovery: Import an orphaned S3 file and link it to an orphaned group item
  recoverFromS3: protectedProcedure
    .input(z.object({
      s3Key: z.string(),
      name: z.string(),
      language: z.enum(['en', 'es']).default('en'),
      groupItemId: z.number().optional(), // If provided, update this orphaned item to point to the new document
    }))
    .mutation(async ({ ctx, input }) => {
      // Create a new document record pointing to the existing S3 file
      const newDoc = await db.createDocument({
        name: input.name,
        description: null,
        fileType: 'pdf',
        originalFileName: input.s3Key.split('/').pop() || input.name,
        s3Key: input.s3Key,
        s3Url: '', // Will be generated on access
        pageCount: 1,
        language: input.language,
        isTemplate: false,
        isActive: true,
        createdBy: ctx.user?.id || null,
      });

      // If a group item ID was provided, update it to point to this new document
      if (input.groupItemId) {
        await db.updateOrphanedGroupItem(input.groupItemId, newDoc.id);
      }

      return { document: newDoc, linkedToGroupItem: !!input.groupItemId };
    }),

  // Bulk recovery: Link multiple S3 files to orphaned group items
  bulkRecoverMappings: protectedProcedure
    .input(z.object({
      mappings: z.array(z.object({
        s3Key: z.string(),
        name: z.string(),
        language: z.enum(['en', 'es']).default('en'),
        groupItemId: z.number(),
      }))
    }))
    .mutation(async ({ ctx, input }) => {
      const results = [];
      for (const mapping of input.mappings) {
        const newDoc = await db.createDocument({
          name: mapping.name,
          description: null,
          fileType: 'pdf',
          originalFileName: mapping.s3Key.split('/').pop() || mapping.name,
          s3Key: mapping.s3Key,
          s3Url: '',
          pageCount: 1,
          language: mapping.language,
          isTemplate: false,
          isActive: true,
          createdBy: ctx.user?.id || null,
        });
        await db.updateOrphanedGroupItem(mapping.groupItemId, newDoc.id);
        results.push({ documentId: newDoc.id, name: mapping.name, groupItemId: mapping.groupItemId });
      }
      return { recovered: results.length, details: results };
    }),
});

// ============ FORM PACKETS ROUTER ============
export const formPacketsRouter = router({
  list: protectedProcedure.query(async () => {
    return db.getAllFormPackets();
  }),

  byVisitType: protectedProcedure
    .input(z.object({ visitTypeId: z.number() }))
    .query(async ({ input }) => {
      return db.getFormPacketsByVisitType(input.visitTypeId);
    }),

  create: protectedProcedure
    .input(z.object({
      visitTypeId: z.number(),
      documentGroupId: z.number(),
      isDefault: z.boolean().default(false),
    }))
    .mutation(async ({ ctx, input }) => {
      // Permission check
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'form_packets.create');
      if (!hasPermission) {
        throw new Error('Permission denied: form_packets.create required');
      }
      
      return db.createFormPacket({
        visitTypeId: input.visitTypeId,
        documentGroupId: input.documentGroupId,
        isDefault: input.isDefault,
        isActive: true,
      });
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      isDefault: z.boolean().optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Permission check
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'form_packets.edit');
      if (!hasPermission) {
        throw new Error('Permission denied: form_packets.edit required');
      }
      
      const { id, ...updates } = input;
      await db.updateFormPacket(id, updates);
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      // Permission check
      const hasPermission = await db.userHasPermission(ctx.user!.id, 'form_packets.delete');
      if (!hasPermission) {
        throw new Error('Permission denied: form_packets.delete required');
      }

      await db.deleteFormPacket(input.id);
      return { success: true };
    }),

  // Get blank form packet download URLs for a visit type (for downloading unfilled forms)
  getBlankPacketDownloadUrls: protectedProcedure
    .input(z.object({
      visitTypeId: z.number().optional(), // Either visitTypeId or visitCode must be provided
      visitCode: z.string().optional(),   // Falls back to looking up by code if ID not provided
      language: z.enum(['en', 'es']).optional(), // Optional language filter
    }))
    .query(async ({ input }) => {
      // Resolve visitTypeId from visitCode if not provided directly
      let resolvedVisitTypeId = input.visitTypeId;
      if (!resolvedVisitTypeId && input.visitCode) {
        const visitType = await db.getVisitTypeByCode(input.visitCode);
        if (visitType) {
          resolvedVisitTypeId = visitType.id;
        }
      }

      if (!resolvedVisitTypeId) {
        return { documents: [], packetName: null, error: 'Visit type not found' };
      }

      // Get all form packets for this visit type
      const packets = await db.getFormPacketsByVisitType(resolvedVisitTypeId);

      if (packets.length === 0) {
        return { documents: [], packetName: null };
      }

      // Find the appropriate packet: prefer language match, then default, then first
      let selectedPacket = packets[0];
      if (input.language) {
        const langMatch = packets.find(p => p.documentGroup.language === input.language);
        if (langMatch) {
          selectedPacket = langMatch;
        }
      }
      const defaultPacket = packets.find(p => p.isDefault);
      if (defaultPacket && !input.language) {
        selectedPacket = defaultPacket;
      }

      // Get the document group with its documents
      const groupWithItems = await db.getDocumentGroupWithItems(selectedPacket.documentGroupId);
      console.log(`[BlankPacket] Selected packet documentGroupId: ${selectedPacket.documentGroupId}, group name: ${selectedPacket.documentGroup.name}`);
      console.log(`[BlankPacket] Group items count: ${groupWithItems?.items.length || 0}`);
      if (groupWithItems?.items) {
        console.log(`[BlankPacket] Documents in group:`, groupWithItems.items.map(i => ({ id: i.document.id, name: i.document.name })));
      }
      if (!groupWithItems || groupWithItems.items.length === 0) {
        return { documents: [], packetName: selectedPacket.documentGroup.name };
      }

      // Generate presigned URLs for each document
      const documentsWithUrls = await Promise.all(
        groupWithItems.items.map(async (item) => {
          try {
            const { url } = await storageGet(item.document.s3Key);
            return {
              id: item.document.id,
              name: item.document.name,
              fileName: item.document.originalFileName,
              language: item.document.language,
              pageCount: item.document.pageCount,
              url,
              sortOrder: item.sortOrder,
            };
          } catch (error) {
            console.error(`Failed to get URL for document ${item.document.id}:`, error);
            return null;
          }
        })
      );

      return {
        documents: documentsWithUrls.filter(Boolean).sort((a, b) => (a?.sortOrder || 0) - (b?.sortOrder || 0)),
        packetName: selectedPacket.documentGroup.name,
        language: selectedPacket.documentGroup.language,
      };
    }),

  // Get combined blank form packet PDF for a visit type (merges all documents into one)
  getCombinedBlankPacketPdf: protectedProcedure
    .input(z.object({
      visitTypeId: z.number().optional(),
      visitCode: z.string().optional(),
      language: z.enum(['en', 'es']).optional(),
    }))
    .query(async ({ input }) => {
      // Resolve visitTypeId from visitCode if not provided directly
      let resolvedVisitTypeId = input.visitTypeId;
      if (!resolvedVisitTypeId && input.visitCode) {
        const visitType = await db.getVisitTypeByCode(input.visitCode);
        if (visitType) {
          resolvedVisitTypeId = visitType.id;
        }
      }

      if (!resolvedVisitTypeId) {
        return { pdf: null, documentCount: 0, error: 'Visit type not found' };
      }

      // Get all form packets for this visit type
      const packets = await db.getFormPacketsByVisitType(resolvedVisitTypeId);

      if (packets.length === 0) {
        return { pdf: null, documentCount: 0, error: 'No form packet configured' };
      }

      // Find the appropriate packet
      let selectedPacket = packets[0];
      if (input.language) {
        const langMatch = packets.find(p => p.documentGroup.language === input.language);
        if (langMatch) selectedPacket = langMatch;
      }
      const defaultPacket = packets.find(p => p.isDefault);
      if (defaultPacket && !input.language) selectedPacket = defaultPacket;

      // Get the document group with its documents
      const groupWithItems = await db.getDocumentGroupWithItems(selectedPacket.documentGroupId);
      if (!groupWithItems || groupWithItems.items.length === 0) {
        return { pdf: null, documentCount: 0, error: 'No documents in packet' };
      }

      console.log(`[CombinedBlankPacketPdf] Merging ${groupWithItems.items.length} documents from ${selectedPacket.documentGroup.name}`);

      try {
        // Create a new PDF document to merge into
        const mergedPdf = await PDFDocument.create();

        // Fetch and merge each PDF
        for (const item of groupWithItems.items) {
          try {
            const { url } = await storageGet(item.document.s3Key);
            const response = await fetch(url);
            if (!response.ok) {
              console.error(`Failed to fetch PDF ${item.document.name}: ${response.status}`);
              continue;
            }
            const pdfBytes = await response.arrayBuffer();
            const sourcePdf = await PDFDocument.load(pdfBytes);
            const pages = await mergedPdf.copyPages(sourcePdf, sourcePdf.getPageIndices());
            pages.forEach(page => mergedPdf.addPage(page));
          } catch (e) {
            console.error(`Failed to merge PDF ${item.document.name}:`, e);
          }
        }

        // Save the merged PDF
        const mergedPdfBytes = await mergedPdf.save();
        const base64Pdf = Buffer.from(mergedPdfBytes).toString('base64');

        return {
          pdf: base64Pdf,
          documentCount: groupWithItems.items.length,
          pageCount: mergedPdf.getPageCount(),
          packetName: selectedPacket.documentGroup.name,
        };
      } catch (e) {
        console.error('[CombinedBlankPacketPdf] Failed to merge PDFs:', e);
        return { pdf: null, documentCount: groupWithItems.items.length, error: 'Failed to merge PDFs' };
      }
    }),
});

// ============ PATIENT FORM SESSIONS ROUTER ============
export const patientFormSessionsRouter = router({
  // Create a new form session for a patient (generates unique link)
  create: protectedProcedure
    .input(z.object({
      patientId: z.number(),
      appointmentId: z.number().optional(),
      documentGroupId: z.number(),
      expiresInDays: z.number().default(7),
    }))
    .mutation(async ({ input }) => {
      const accessToken = generateAccessToken();
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + input.expiresInDays);
      
      const session = await db.createPatientFormSession({
        patientId: input.patientId,
        appointmentId: input.appointmentId || null,
        documentGroupId: input.documentGroupId,
        accessToken,
        status: 'pending',
        expiresAt,
      });
      
      return {
        ...session,
        formLink: `/forms/${accessToken}`,
      };
    }),

  // Public PDF proxy for patient form filling (no auth required, but needs valid token)
  getPdfDataByToken: publicProcedure
    .input(z.object({ token: z.string(), documentId: z.number() }))
    .query(async ({ input }) => {
      // Verify the token is valid
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new Error('Form session not found');
      }

      // Check if expired (48 hours after appointment, or fallback to expiresAt)
      if (await isSessionExpired(session)) {
        throw new Error('Form session has expired');
      }

      // Get ALL document groups for this session and verify document is in one of them
      const allDocumentGroups = await db.getSessionDocumentGroups(session.id);
      
      let foundDocument: any = null;
      for (const groupEntry of allDocumentGroups) {
        const groupData = await db.getDocumentGroupWithItems(groupEntry.documentGroup.id);
        if (groupData) {
          const documentInGroup = groupData.items.find(item => item.documentId === input.documentId);
          if (documentInGroup) {
            foundDocument = documentInGroup.document;
            break;
          }
        }
      }
      
      if (!foundDocument) {
        throw new Error('Document not found in this form session');
      }

      if (foundDocument.fileType !== 'pdf') {
        throw new Error('Document is not a PDF');
      }

      // Generate fresh presigned URL (stored URLs expire after 1 hour)
      let pdfUrl = foundDocument.s3Url;
      if (foundDocument.s3Key) {
        try {
          const { url } = await storageGet(foundDocument.s3Key);
          pdfUrl = url;
        } catch (e) {
          console.error(`Failed to get fresh URL for document ${input.documentId}:`, e);
        }
      }

      // Fetch the PDF from S3
      const response = await fetch(pdfUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch PDF: ${response.status}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString('base64');

      return {
        data: base64,
        contentType: 'application/pdf',
        name: foundDocument.name,
      };
    }),

  // Get session by token (for patient form filling)
  getByToken: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new Error('Form session not found');
      }

      // Check if expired (48 hours after appointment, or fallback to expiresAt)
      if (await isSessionExpired(session)) {
        throw new Error('Form session has expired');
      }

      // Get patient data for demographics pre-fill
      const patient = await db.getPatientById(session.patientId);
      
      // Get ALL document groups for this session (primary + additional from session_document_groups)
      const allDocumentGroups = await db.getSessionDocumentGroups(session.id);
      
      if (allDocumentGroups.length === 0) {
        throw new Error('No document groups found for this session');
      }
      
      // Get the primary group for display name
      const primaryGroup = allDocumentGroups.find(g => g.isPrimary)?.documentGroup || allDocumentGroups[0].documentGroup;
      
      // Collect all documents from all groups
      const allDocumentsWithFields: Array<{
        id: number;
        name: string;
        fields: any[];
        sortOrder: number;
        groupId: number;
        groupName: string;
        pdfUrl: string | null;
        storedPdfPath: string | null;
        pageCount: number;
        status: string;
        fileType: string;
        isConsent: boolean;
        hasPrefilledFields: boolean;
      }> = [];
      
      let globalSortOrder = 0;
      for (const groupEntry of allDocumentGroups) {
        const groupData = await db.getDocumentGroupWithItems(groupEntry.documentGroup.id);
        if (groupData) {
          for (const item of groupData.items) {
            const fields = await db.getFieldsByDocumentId(item.documentId);
            const doc = item.document;
            // Generate fresh presigned URL (stored URLs expire after 1 hour)
            let freshPdfUrl: string | null = null;
            if (doc.s3Key) {
              try {
                const { url } = await storageGet(doc.s3Key);
                freshPdfUrl = url;
              } catch (e) {
                console.error(`Failed to get fresh URL for document ${doc.id}:`, e);
                freshPdfUrl = doc.s3Url || null; // Fallback to stored URL
              }
            }
            // Check if this specific document has pre-filled fields
            const docHasPrefilledFields = fields.some(field =>
              field.demographicType !== 'none' ||
              field.defaultChecked ||
              field.defaultToSigningDate
            );

            allDocumentsWithFields.push({
              id: doc.id,
              name: doc.name,
              fields,
              sortOrder: globalSortOrder++,
              groupId: groupEntry.documentGroup.id,
              groupName: groupEntry.documentGroup.name,
              pdfUrl: freshPdfUrl,
              storedPdfPath: freshPdfUrl,
              pageCount: doc.pageCount,
              status: doc.isActive ? 'active' : 'inactive',
              fileType: doc.fileType,
              isConsent: groupEntry.documentGroup.isConsent || false,
              hasPrefilledFields: docHasPrefilledFields,
            });
          }
        }
      }
      
      // Get existing responses
      const responses = await db.getFormResponsesBySession(session.id);
      
      // Check if any document has pre-filled fields (demographics, defaults, or signing date)
      const hasPrefilledFields = allDocumentsWithFields.some(doc =>
        doc.fields.some(field =>
          field.demographicType !== 'none' ||
          field.defaultChecked ||
          field.defaultToSigningDate
        )
      );

      // Get scoring configs for all documents
      const scoringConfigsMap: Record<number, any[]> = {};
      for (const doc of allDocumentsWithFields) {
        const configs = await db.getScoringConfigsByDocumentId(doc.id);
        if (configs.length > 0) {
          scoringConfigsMap[doc.id] = configs.map(c => ({
            ...c,
            scoringRanges: c.scoringRanges ? JSON.parse(c.scoringRanges) : [],
          }));
        }
      }

      return {
        session,
        group: primaryGroup,
        documents: allDocumentsWithFields,
        responses,
        patient: patient ? {
          firstName: patient.firstName,
          lastName: patient.lastName,
          dateOfBirth: patient.dateOfBirth,
          gender: patient.gender,
          preferredLanguage: patient.preferredLanguage || 'en',
        } : null,
        hasPrefilledFields,
        // Use patient's preferred language for UI, fallback to document group language
        language: patient?.preferredLanguage || primaryGroup.language || 'en',
        // Return adopted signature/initials if already saved
        adoptedSignature: session.adoptedSignature || null,
        adoptedInitials: session.adoptedInitials || null,
        // Return page initials for pre-filled document review confirmation
        pageInitials: session.pageInitials ? JSON.parse(session.pageInitials) : null,
        // Include info about all document groups for display
        documentGroups: allDocumentGroups.map(g => ({
          id: g.documentGroup.id,
          name: g.documentGroup.name,
          isPrimary: g.isPrimary,
          isConsent: g.documentGroup.isConsent,
        })),
        // Scoring configurations for all documents
        scoringConfigs: scoringConfigsMap,
      };
    }),

  // Get combined blank forms PDF for a session (merges all documents into one)
  getBlankFormsForSession: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ input }) => {
      // Get all document groups for this session (primary + additional)
      const allDocumentGroups = await db.getSessionDocumentGroups(input.sessionId);

      if (allDocumentGroups.length === 0) {
        return { pdf: null, documentCount: 0, error: 'No document groups found' };
      }

      // Collect all document S3 keys
      const documentInfos: Array<{ s3Key: string; name: string }> = [];

      for (const groupEntry of allDocumentGroups) {
        const groupData = await db.getDocumentGroupWithItems(groupEntry.documentGroup.id);
        if (groupData) {
          for (const item of groupData.items) {
            const doc = item.document;
            if (doc.s3Key) {
              documentInfos.push({ s3Key: doc.s3Key, name: doc.name });
            }
          }
        }
      }

      if (documentInfos.length === 0) {
        return { pdf: null, documentCount: 0, error: 'No documents found' };
      }

      console.log(`[BlankFormsForSession] Session ${input.sessionId}: Merging ${documentInfos.length} documents`);

      try {
        // Create a new PDF document to merge into
        const mergedPdf = await PDFDocument.create();

        // Fetch and merge each PDF
        for (const docInfo of documentInfos) {
          try {
            const { url } = await storageGet(docInfo.s3Key);
            const response = await fetch(url);
            if (!response.ok) {
              console.error(`Failed to fetch PDF ${docInfo.name}: ${response.status}`);
              continue;
            }
            const pdfBytes = await response.arrayBuffer();
            const sourcePdf = await PDFDocument.load(pdfBytes);
            const pages = await mergedPdf.copyPages(sourcePdf, sourcePdf.getPageIndices());
            pages.forEach(page => mergedPdf.addPage(page));
          } catch (e) {
            console.error(`Failed to merge PDF ${docInfo.name}:`, e);
          }
        }

        // Save the merged PDF
        const mergedPdfBytes = await mergedPdf.save();
        const base64Pdf = Buffer.from(mergedPdfBytes).toString('base64');

        console.log(`[BlankFormsForSession] Successfully merged ${documentInfos.length} documents, ${mergedPdf.getPageCount()} pages total`);

        return {
          pdf: base64Pdf,
          documentCount: documentInfos.length,
          pageCount: mergedPdf.getPageCount(),
          groupCount: allDocumentGroups.length,
        };
      } catch (e) {
        console.error('[BlankFormsForSession] Failed to merge PDFs:', e);
        return { pdf: null, documentCount: documentInfos.length, error: 'Failed to merge PDFs' };
      }
    }),

  // Update session status (start, complete)
  updateStatus: publicProcedure
    .input(z.object({
      token: z.string(),
      status: z.enum(['in_progress', 'completed']),
      ipAddress: z.string().optional(),
      userAgent: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new Error('Form session not found');
      }
      
      const oldStatus = session.status;
      const updates: any = { status: input.status };
      
      if (input.status === 'in_progress' && !session.startedAt) {
        updates.startedAt = new Date();
        updates.ipAddress = input.ipAddress || null;
        updates.userAgent = input.userAgent || null;
      }
      
      if (input.status === 'completed') {
        updates.completedAt = new Date();
        
        // Mark all documents in this session as completed
        // Get all documents in the session and update their completion status
        const sessionDocs = await db.getSessionDocumentsWithStatus(session.id);
        for (const doc of sessionDocs) {
          // Force update each document to completed status (forceComplete=true)
          await db.updateDocumentCompletionStatus(session.id, doc.documentId, true);
        }
      }
      
      await db.updatePatientFormSession(session.id, updates);
      
      // Log form session status change
      const patient = await db.getPatientById(session.patientId);
      await db.logFormAction(
        session.id,
        input.status === 'completed' ? 'complete' : 'status_change',
        { status: { old: oldStatus, new: input.status } },
        null, // Patient action, no user ID
        null,
        {
          patientId: session.patientId,
          patientName: patient ? `${patient.firstName} ${patient.lastName}` : undefined,
          appointmentId: session.appointmentId || undefined,
        }
      );
      
      // Generate PDFs for completed forms (async, don't block the response)
      if (input.status === 'completed') {
        // Run PDF generation in background - don't await to avoid blocking
        generateSessionPdfs(session.id).catch((err) => {
          console.error(`[PDF Generation] Failed to generate PDFs for session ${session.id}:`, err);
        });
      }
      
      return { success: true };
    }),

  // Save adopted signature and initials
  saveAdoption: publicProcedure
    .input(z.object({
      token: z.string(),
      adoptedSignature: z.string().optional(),
      adoptedInitials: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new Error('Form session not found');
      }
      
      // Check if expired
      if (await isSessionExpired(session)) {
        throw new Error('Form session has expired');
      }
      
      const updates: any = {};
      if (input.adoptedSignature !== undefined) {
        updates.adoptedSignature = input.adoptedSignature;
      }
      if (input.adoptedInitials !== undefined) {
        updates.adoptedInitials = input.adoptedInitials;
      }
      
      await db.updatePatientFormSession(session.id, updates);
      return { success: true };
    }),

  // Save page initial (for confirming review of pre-filled data)
  savePageInitial: publicProcedure
    .input(z.object({
      token: z.string(),
      documentId: z.number(),
      pageNum: z.number(),
      initialData: z.string().nullable(), // Base64 initials image, or null to clear
    }))
    .mutation(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new Error('Form session not found');
      }

      // Check if expired
      if (await isSessionExpired(session)) {
        throw new Error('Form session has expired');
      }

      // Parse existing page initials or start fresh
      const existingInitials: Record<string, string> = session.pageInitials
        ? JSON.parse(session.pageInitials)
        : {};

      const key = `${input.documentId}-${input.pageNum}`;

      if (input.initialData) {
        existingInitials[key] = input.initialData;
      } else {
        delete existingInitials[key];
      }

      await db.updatePatientFormSession(session.id, {
        pageInitials: JSON.stringify(existingInitials),
      });

      return { success: true, savedAt: new Date().toISOString() };
    }),

  // Save form response
  saveResponse: publicProcedure
    .input(z.object({
      token: z.string(),
      documentId: z.number(),
      fieldId: z.number(),
      fieldValue: z.string().optional(),
      signatureData: z.string().optional(), // Base64 signature image
    }))
    .mutation(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new Error('Form session not found');
      }
      
      // Check if expired
      if (await isSessionExpired(session)) {
        throw new Error('Form session has expired');
      }
      
      return db.saveFormResponse({
        sessionId: session.id,
        documentId: input.documentId,
        fieldId: input.fieldId,
        fieldValue: input.fieldValue || null,
        signatureData: input.signatureData || null,
      });
    }),

  // Bulk save responses
  bulkSaveResponses: publicProcedure
    .input(z.object({
      token: z.string(),
      responses: z.array(z.object({
        documentId: z.number(),
        fieldId: z.number(),
        fieldValue: z.string().optional(),
        signatureData: z.string().optional(),
      })),
    }))
    .mutation(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new Error('Form session not found');
      }
      
      // Check if expired
      if (await isSessionExpired(session)) {
        throw new Error('Form session has expired');
      }
      
      // Save all responses
      for (const response of input.responses) {
        await db.saveFormResponse({
          sessionId: session.id,
          documentId: response.documentId,
          fieldId: response.fieldId,
          fieldValue: response.fieldValue || null,
          signatureData: response.signatureData || null,
        });
      }
      
      return { success: true, saved: input.responses.length };
    }),

  // Get pending sessions (admin view)
  pending: protectedProcedure.query(async () => {
    return db.getPendingFormSessions();
  }),

  // Get sessions for a patient
  byPatient: protectedProcedure
    .input(z.object({ patientId: z.number() }))
    .query(async ({ input }) => {
      return db.getPatientFormSessions(input.patientId);
    }),

  // Get sessions by location (for schedule view)
  listByLocation: protectedProcedure
    .input(z.object({ locationId: z.number() }))
    .query(async ({ input }) => {
      return db.getFormSessionsByLocation(input.locationId);
    }),

  // Get completion stats for a form session
  getCompletionStats: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ input }) => {
      return db.getFormCompletionStats(input.sessionId);
    }),

  // Get all sessions for a patient with completion stats
  byPatientWithStats: protectedProcedure
    .input(z.object({ patientId: z.number() }))
    .query(async ({ input }) => {
      return db.getPatientFormSessionsWithCompletion(input.patientId);
    }),

  // Auto-save a single field response (for real-time saving)
  autoSave: publicProcedure
    .input(z.object({
      token: z.string(),
      documentId: z.number(),
      fieldId: z.number(),
      fieldValue: z.string().nullable().optional(),
      signatureData: z.string().nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new Error('Form session not found');
      }
      
      // Check if expired
      if (await isSessionExpired(session)) {
        throw new Error('Form session has expired');
      }
      
      // Update session status to in_progress if pending
      if (session.status === 'pending') {
        await db.updatePatientFormSession(session.id, {
          status: 'in_progress',
          startedAt: new Date(),
        });
      }
      
      // Save the response
      const response = await db.autoSaveFormResponse(
        session.id,
        input.documentId,
        input.fieldId,
        input.fieldValue || null,
        input.signatureData || null
      );
      
      // Update document completion status
      const status = await db.updateDocumentCompletionStatus(
        session.id,
        input.documentId
      );
      
      return {
        success: true,
        savedAt: new Date().toISOString(),
        documentStatus: status,
      };
    }),

  // Upload a file for an upload field (patient-initiated)
  uploadFile: publicProcedure
    .input(z.object({
      token: z.string(),
      documentId: z.number(),
      fieldId: z.number(),
      fileName: z.string(),
      mimeType: z.string(),
      fileSize: z.number(),
      fileData: z.string(), // Base64 encoded file data
    }))
    .mutation(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Form session not found' });
      }

      // Check if expired
      if (await isSessionExpired(session)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Form session has expired' });
      }

      // Get the field to validate it's an upload field
      const field = await db.getDocumentFieldById(input.fieldId);
      if (!field || field.fieldType !== 'upload') {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid upload field' });
      }

      // Validate file type
      const acceptedTypes: string[] = field.acceptedFileTypes
        ? JSON.parse(field.acceptedFileTypes)
        : ['application/pdf', 'image/jpeg', 'image/png'];
      if (!acceptedTypes.includes(input.mimeType)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: `File type not allowed. Accepted: ${acceptedTypes.join(', ')}` });
      }

      // Validate file size
      const maxFileSize = field.maxFileSize || 10485760; // 10MB default
      if (input.fileSize > maxFileSize) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: `File too large. Max size: ${Math.round(maxFileSize / 1024 / 1024)}MB` });
      }

      // Check max files limit
      const maxFiles = field.maxFiles || 5;
      const existingUploads = await db.getPatientFileUploadsByField(session.id, input.fieldId);
      if (existingUploads.length >= maxFiles) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: `Maximum ${maxFiles} files allowed` });
      }

      // Decode base64 and upload to S3
      const fileBuffer = Buffer.from(input.fileData, 'base64');
      const fileExt = input.fileName.split('.').pop() || 'bin';
      const sanitizedFileName = input.fileName
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .substring(0, 100);
      const s3Key = `patient-uploads/${session.id}/${input.documentId}/${input.fieldId}/${Date.now()}_${sanitizedFileName}`;

      const { url: s3Url } = await storagePut(s3Key, fileBuffer, input.mimeType);

      // Save to database
      const upload = await db.createPatientFileUpload({
        sessionId: session.id,
        documentId: input.documentId,
        fieldId: input.fieldId,
        originalFileName: input.fileName,
        mimeType: input.mimeType,
        fileSize: input.fileSize,
        s3Key,
        s3Url,
        sortOrder: existingUploads.length,
      });

      console.log(`[PatientUpload] Session ${session.id} uploaded file ${input.fileName} to ${s3Key}`);

      return {
        id: upload.id,
        s3Key: upload.s3Key,
        s3Url: upload.s3Url,
      };
    }),

  // Delete a patient-uploaded file
  deleteFile: publicProcedure
    .input(z.object({
      token: z.string(),
      uploadId: z.number(),
    }))
    .mutation(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Form session not found' });
      }

      // Check if expired
      if (await isSessionExpired(session)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Form session has expired' });
      }

      // Get and verify the upload belongs to this session
      const upload = await db.getPatientFileUploadById(input.uploadId);
      if (!upload || upload.sessionId !== session.id) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Upload not found' });
      }

      // Delete from S3 and database
      await storageDelete(upload.s3Key);
      await db.deletePatientFileUpload(input.uploadId);

      console.log(`[PatientUpload] Session ${session.id} deleted file ${upload.originalFileName}`);

      return { success: true };
    }),

  // Get session progress with document-level status (public for patient view)
  getProgress: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new Error('Form session not found');
      }
      
      return db.getFormSessionWithProgress(session.id);
    }),

  // Get session progress by ID (admin view)
  getProgressById: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ input }) => {
      return db.getFormSessionWithProgress(input.sessionId);
    }),

  // Get document completion statuses for a session
  getDocumentStatuses: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new Error('Form session not found');
      }

      return db.getSessionDocumentStatuses(session.id);
    }),

  // Send form link via email and/or SMS
  sendLink: protectedProcedure
    .input(z.object({
      sessionId: z.number().optional(),
      accessToken: z.string().optional(),
      patientId: z.number(),
      formLink: z.string(),
      sendVia: z.enum(['email', 'sms', 'both']),
      contactId: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const { patientId, formLink, sendVia, contactId } = input;

      // Get patient info
      const patient = await db.getPatientById(patientId);
      if (!patient) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Patient not found' });
      }

      // Get contact info
      const contacts = await db.getContactsByPatientId(patientId);
      const selectedContact = contactId
        ? contacts.find((c: any) => c.id === contactId)
        : contacts.find((c: any) => c.isPrimary) || contacts[0];

      if (!selectedContact) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'No contact found for patient' });
      }

      const patientName = `${patient.firstName} ${patient.lastName}`;
      const clinicSettings = await db.getClinicSettings();
      const results: { email?: { success: boolean; error?: string }; sms?: { success: boolean; error?: string } } = {};

      // Try to get location and appointment info from session's appointment
      let location = null;
      let appointment = null;

      // Get session either by sessionId, accessToken, or extract from formLink URL
      let session = null;
      if (input.sessionId) {
        session = await db.getPatientFormSessionById(input.sessionId);
      } else if (input.accessToken) {
        session = await db.getPatientFormSessionByToken(input.accessToken);
      } else if (formLink) {
        // Extract accessToken from formLink URL (e.g., https://example.com/forms/TOKEN)
        const tokenMatch = formLink.match(/\/forms\/([a-f0-9]{64})(?:\?|$)/i);
        if (tokenMatch && tokenMatch[1]) {
          session = await db.getPatientFormSessionByToken(tokenMatch[1]);
        }
      }

      if (session?.appointmentId) {
        appointment = await db.getAppointmentById(session.appointmentId);
        if (appointment?.locationId) {
          location = await db.getLocationById(appointment.locationId);
        }
      }

      // DEBUG: Log location data for troubleshooting placeholder substitution
      console.log('[sendLink DEBUG] Location placeholder data:', {
        sessionId: input.sessionId,
        accessToken: input.accessToken ? 'provided' : 'not provided',
        formLinkTokenExtracted: !input.sessionId && !input.accessToken && !!session,
        sessionFound: !!session,
        appointmentId: session?.appointmentId || null,
        appointmentLocationId: appointment?.locationId || null,
        locationFound: !!location,
        locationName: location?.name || null,
        formattedAddress: formatLocationAddress(location),
      });

      // Send email if requested
      if ((sendVia === 'email' || sendVia === 'both') && selectedContact.email) {
        try {
          const emailResult = await sendFormLinkEmail(
            selectedContact.email,
            patient.preferredLanguage || 'en',
            {
              patientName,
              patientFirstName: patient.firstName,
              formLink,
              clinicName: clinicSettings.clinicName,
              clinicPhone: clinicSettings.clinicPhoneNumber,
              clinicEmail: clinicSettings.clinicEmail || undefined,
              location: location?.name || undefined,
              locationAddress: formatLocationAddress(location) || undefined,
            }
          );
          results.email = { success: emailResult.success, error: emailResult.error };
        } catch (error: any) {
          results.email = { success: false, error: error.message };
        }
      } else if ((sendVia === 'email' || sendVia === 'both') && !selectedContact.email) {
        results.email = { success: false, error: 'No email address for contact' };
      }

      // Send SMS if requested
      if ((sendVia === 'sms' || sendVia === 'both') && selectedContact.phone) {
        try {
          const formattedPhone = formatPhoneE164(selectedContact.phone);

          // Get the SMS template based on patient's preferred language
          const language = patient.preferredLanguage || 'en';
          const smsTemplate = language === 'es'
            ? (clinicSettings as any).formsMessageTemplateEs || 'Hola [patient_first_name], por favor complete sus formularios médicos. Haga clic aquí: [form_link]'
            : (clinicSettings as any).formsMessageTemplateEn || 'Hi [patient_first_name], please complete your medical forms. Click here: [form_link]';

          // Format appointment date/time if available
          let formattedDate = '';
          let formattedTime = '';
          if (appointment?.appointmentDate) {
            const appointmentDate = new Date(appointment.appointmentDate);
            formattedDate = appointmentDate.toLocaleDateString(language === 'es' ? 'es-US' : 'en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            });
            formattedTime = appointment.appointmentTime || appointmentDate.toLocaleTimeString(language === 'es' ? 'es-US' : 'en-US', {
              hour: 'numeric',
              minute: '2-digit',
              hour12: true,
            });
          }

          // DEBUG: Log template before substitution
          console.log('[sendLink DEBUG] SMS Template:', smsTemplate);
          console.log('[sendLink DEBUG] Template contains [location]:', smsTemplate.includes('[location]'));
          console.log('[sendLink DEBUG] Template contains [location_address]:', smsTemplate.includes('[location_address]'));

          // Replace placeholders in the SMS template
          const smsMessage = smsTemplate
            .replace(/\[patient_name\]/g, patientName)
            .replace(/\[patient_first_name\]/g, patient.firstName)
            .replace(/\[appointment_date\]/g, formattedDate)
            .replace(/\[appointment_time\]/g, formattedTime)
            .replace(/\[form_link\]/g, formLink)
            .replace(/\[clinic_name\]/g, clinicSettings.clinicName || '')
            .replace(/\[clinic_phone\]/g, clinicSettings.clinicPhoneNumber || '')
            .replace(/\[clinic_email\]/g, clinicSettings.clinicEmail || '')
            .replace(/\[location\]/g, location?.name || clinicSettings.clinicName || '')
            .replace(/\[location_address\]/g, formatLocationAddress(location));

          // DEBUG: Log message after substitution
          console.log('[sendLink DEBUG] SMS Message after substitution:', smsMessage);

          const smsResult = await sendSmsWithOAuth(formattedPhone, smsMessage);
          results.sms = { success: smsResult.success, error: smsResult.error };
        } catch (error: any) {
          results.sms = { success: false, error: error.message };
        }
      } else if ((sendVia === 'sms' || sendVia === 'both') && !selectedContact.phone) {
        results.sms = { success: false, error: 'No phone number for contact' };
      }

      return {
        success: (results.email?.success || sendVia === 'sms') && (results.sms?.success || sendVia === 'email'),
        emailSent: results.email?.success ?? false,
        smsSent: results.sms?.success ?? false,
        emailError: results.email?.error,
        smsError: results.sms?.error,
      };
    }),

  // Get completed form download URLs for patient (public - uses token)
  getCompletedFormDownloads: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const session = await db.getPatientFormSessionByToken(input.token);
      if (!session) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Form session not found' });
      }

      // Only allow downloads for completed sessions
      if (session.status !== 'completed') {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Forms have not been completed yet' });
      }

      // Get patient name for display
      const patient = await db.getPatientById(session.patientId);
      const patientName = patient ? `${patient.firstName} ${patient.lastName}` : 'Patient';

      // Get all completed PDFs for this session (with document names)
      let completedPdfs = await db.getCompletedPdfsWithNames(session.id);

      // If no PDFs exist yet (still generating), try to generate them
      if (completedPdfs.length === 0) {
        try {
          await generateSessionPdfs(session.id);
          // Fetch again after generation
          completedPdfs = await db.getCompletedPdfsWithNames(session.id);
          if (completedPdfs.length === 0) {
            return {
              ready: false,
              message: 'Forms are still being processed. Please try again in a moment.',
              documents: [],
              patientName,
            };
          }
        } catch (error) {
          console.error('[Patient Download] Failed to generate PDFs:', error);
          return {
            ready: false,
            message: 'Forms are being processed. Please try again in a moment.',
            documents: [],
            patientName,
          };
        }
      }

      // Generate fresh presigned URLs for each completed PDF
      const documentsWithUrls = await Promise.all(
        completedPdfs.map(async (pdf) => {
          try {
            const { url } = await storageGet(pdf.s3Key);
            return {
              documentId: pdf.documentId,
              documentName: pdf.documentName,
              downloadUrl: url,
              generatedAt: pdf.generatedAt,
            };
          } catch (error) {
            console.error(`[Patient Download] Failed to get URL for document ${pdf.documentId}:`, error);
            return null;
          }
        })
      );

      const validDocuments = documentsWithUrls.filter((doc): doc is NonNullable<typeof doc> => doc !== null);

      return {
        ready: validDocuments.length > 0,
        message: validDocuments.length > 0 ? 'Forms are ready for download' : 'Forms are still being processed',
        documents: validDocuments,
        patientName,
      };
    }),
});

// ============ APPOINTMENTS ROUTER (Enhanced) ============
export const appointmentsRouter = router({
  // Create appointment with form session
  createWithForms: protectedProcedure
    .input(z.object({
      patientId: z.number(),
      locationId: z.number(), // Required - appointments must have a location
      visitTypeId: z.number().optional(),
      appointmentDate: z.string(), // ISO date string
      appointmentTime: z.string().optional(), // HH:MM format
      visitCode: z.string(),
      visitType: z.enum(['well_visit', 'sick_visit', 'follow_up', 'shot_visit', 'telehealth', 'other', 'no_forms']),
      documentGroupId: z.number().optional(), // Optional for sick visits
      notes: z.string().optional(),
      includeConsents: z.boolean().default(false),
      consentGroupId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Check for existing appointment
      const existingAppointment = await db.findExistingAppointment(
        input.patientId,
        new Date(input.appointmentDate),
        input.appointmentTime,
        input.locationId
      );
      
      if (existingAppointment) {
        throw new TRPCError({
          code: 'CONFLICT',
          message: 'An appointment already exists for this patient at this date/time/location. Use the existing appointment or modify the details.',
        });
      }
      
      // Check if patient already has valid consents for the year
      // This prevents duplicate consent forms from being sent
      let shouldIncludeConsents = input.includeConsents && input.consentGroupId;
      if (shouldIncludeConsents) {
        const hasValidConsent = await db.checkPatientHasValidConsent(input.patientId);
        if (hasValidConsent) {
          // Patient already has valid consents, don't add consent group
          shouldIncludeConsents = false;
        }
      }
      
      // Create appointment
      const appointment = await db.createAppointmentWithDetails({
        patientId: input.patientId,
        locationId: input.locationId,
        visitTypeId: input.visitTypeId,
        appointmentDate: new Date(input.appointmentDate),
        appointmentTime: input.appointmentTime,
        visitCode: input.visitCode,
        visitType: input.visitType,
        notes: input.notes,
      });
      
      // For sick visits without document group, only create session if consents are needed
      let session = null;
      let formLink = null;
      
      if (input.documentGroupId) {
        // Create form session for this appointment with document group
        const result = await db.getOrCreateAppointmentFormSession(
          appointment.id,
          input.patientId,
          input.documentGroupId
        );
        session = result.session;
        formLink = `/forms/${session.accessToken}`;
        
        // Add consent group if needed and patient doesn't have valid consents
        if (shouldIncludeConsents) {
          await db.addDocumentGroupToSession(session.id, input.consentGroupId!, ctx.user!.id);
        }
      } else if (shouldIncludeConsents) {
        // Sick visit with only consents - create session with just consent group
        const result = await db.getOrCreateAppointmentFormSession(
          appointment.id,
          input.patientId,
          input.consentGroupId!
        );
        session = result.session;
        formLink = `/forms/${session.accessToken}`;
      }
      
      return {
        appointment,
        session,
        formLink,
      };
    }),

  // Get or create form session for existing appointment
  getOrCreateFormSession: protectedProcedure
    .input(z.object({
      appointmentId: z.number(),
      documentGroupId: z.number(),
      includeConsents: z.boolean().default(false),
      consentGroupId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const appointment = await db.getAppointmentById(input.appointmentId);
      if (!appointment) {
        throw new Error('Appointment not found');
      }

      const { session, isNew } = await db.getOrCreateAppointmentFormSession(
        input.appointmentId,
        appointment.patientId,
        input.documentGroupId
      );

      // Add consent group if needed, session is new, and patient doesn't already have valid consents
      if (input.includeConsents && input.consentGroupId && isNew) {
        const hasValidConsent = await db.checkPatientHasValidConsent(appointment.patientId);
        if (!hasValidConsent) {
          await db.addDocumentGroupToSession(session.id, input.consentGroupId, ctx.user!.id);
        }
      }

      // Log audit entry for form link generation
      if (isNew) {
        const patient = await db.getPatientById(appointment.patientId);
        await db.logFormAction(
          session.id,
          'create',
          null,
          ctx.user!.id,
          ctx.user!.name || ctx.user!.email,
          {
            patientId: appointment.patientId,
            patientName: patient ? `${patient.firstName} ${patient.lastName}` : undefined,
            appointmentId: input.appointmentId,
            formType: input.includeConsents ? 'forms_with_consents' : 'forms',
          }
        );
      }

      return {
        session,
        formLink: `/forms/${session.accessToken}`,
        isNew,
      };
    }),

  // Record form link send
  recordSend: protectedProcedure
    .input(z.object({
      appointmentId: z.number(),
      sessionId: z.number(),
      sentVia: z.enum(['sms', 'email', 'manual_copy']),
      recipientPhone: z.string().optional(),
      recipientEmail: z.string().optional(),
      contactId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      return db.recordFormLinkSend({
        appointmentId: input.appointmentId,
        sessionId: input.sessionId,
        sentBy: ctx.user!.id,
        sentVia: input.sentVia,
        recipientPhone: input.recipientPhone,
        recipientEmail: input.recipientEmail,
        contactId: input.contactId,
      });
    }),

  // Get send history for appointment
  getSendHistory: protectedProcedure
    .input(z.object({ appointmentId: z.number() }))
    .query(async ({ input }) => {
      return db.getAppointmentSendHistory(input.appointmentId);
    }),

  // Add document group to existing session
  addDocumentGroup: protectedProcedure
    .input(z.object({
      sessionId: z.number(),
      documentGroupId: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Get the session to find the patient
      const session = await db.getPatientFormSessionById(input.sessionId);
      if (!session) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Session not found' });
      }

      // Get the document group to check if it's a consent group with age restrictions
      const docGroup = await db.getDocumentGroupById(input.documentGroupId);
      if (!docGroup) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Document group not found' });
      }

      // If this is a consent group with a specific age group (not 'all'), validate the patient's age
      if (docGroup.isConsent && docGroup.ageGroup !== 'all') {
        const patient = await db.getPatientById(session.patientId);
        if (patient?.dateOfBirth) {
          // Pass dateOfBirth directly - calculateAge handles both Date and string types
          const age = db.calculateAge(patient.dateOfBirth);
          const patientAgeGroup = age >= 18 ? 'adult' : 'pediatric';

          if (patientAgeGroup !== docGroup.ageGroup) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: `Cannot add ${docGroup.ageGroup} consent forms to a ${patientAgeGroup} patient`
            });
          }
        }
      }

      const result = await db.addDocumentGroupToSession(input.sessionId, input.documentGroupId, ctx.user!.id);
      return {
        ...result,
        sessionId: input.sessionId, // Return sessionId so caller can use it for sendLink
        accessToken: session?.accessToken || '',
      };
    }),

  // Get patient appointments with form status
  getPatientAppointments: protectedProcedure
    .input(z.object({ patientId: z.number() }))
    .query(async ({ input }) => {
      return db.getPatientAppointmentsWithFormStatus(input.patientId);
    }),

  // Get upcoming appointments for patient
  getUpcoming: protectedProcedure
    .input(z.object({ patientId: z.number() }))
    .query(async ({ input }) => {
      return db.getUpcomingPatientAppointments(input.patientId);
    }),

  // Get past appointments for patient
  getPast: protectedProcedure
    .input(z.object({ patientId: z.number(), days: z.number().default(90) }))
    .query(async ({ input }) => {
      return db.getPastPatientAppointments(input.patientId, input.days);
    }),

  // Get document groups for a session
  getSessionDocumentGroups: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ input }) => {
      return db.getSessionDocumentGroups(input.sessionId);
    }),

  // Update appointment
  update: protectedProcedure
    .input(z.object({
      appointmentId: z.number(),
      locationId: z.number().optional(),
      visitTypeId: z.number().optional(),
      appointmentDate: z.string().optional(),
      appointmentTime: z.string().optional(),
      visitCode: z.string().optional(),
      visitType: z.enum(['well_visit', 'sick_visit', 'follow_up', 'shot_visit', 'telehealth', 'other', 'no_forms']).optional(),
      status: z.enum(['scheduled', 'completed', 'cancelled', 'no_show']).optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const { appointmentId, appointmentDate, ...updates } = input;
      await db.updateAppointmentDetails(appointmentId, {
        ...updates,
        appointmentDate: appointmentDate ? new Date(appointmentDate) : undefined,
      });
      return { success: true };
    }),

  // Remove document group from session
  removeDocumentGroup: protectedProcedure
    .input(z.object({
      sessionId: z.number(),
      documentGroupId: z.number(),
    }))
    .mutation(async ({ input }) => {
      await db.removeDocumentGroupFromSession(input.sessionId, input.documentGroupId);
      return { success: true };
    }),

  // Get standalone documents (not tied to appointments) for a patient
  getStandaloneDocuments: protectedProcedure
    .input(z.object({ patientId: z.number() }))
    .query(async ({ input }) => {
      return db.getStandalonePatientDocuments(input.patientId);
    }),

  // Get all documents for a patient with pagination, filtering, and sorting
  getDocumentHistory: protectedProcedure
    .input(z.object({
      patientId: z.number(),
      limit: z.number().optional().default(20),
      offset: z.number().optional().default(0),
      search: z.string().optional().default(''),
      filterConsentsOnly: z.boolean().optional().default(false),
      sortBy: z.enum(['date', 'name', 'status']).optional().default('date'),
      sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    }))
    .query(async ({ input }) => {
      return db.getPatientDocumentHistory(input.patientId, {
        limit: input.limit,
        offset: input.offset,
        search: input.search,
        filterConsentsOnly: input.filterConsentsOnly,
        sortBy: input.sortBy,
        sortOrder: input.sortOrder,
        startDate: input.startDate ? new Date(input.startDate) : undefined,
        endDate: input.endDate ? new Date(input.endDate) : undefined,
      });
    }),

  // Delete an appointment
  delete: protectedProcedure
    .input(z.object({ appointmentId: z.number() }))
    .mutation(async ({ input }) => {
      // Get the appointment first to check if it exists
      const appointment = await db.getAppointmentById(input.appointmentId);
      if (!appointment) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Appointment not found',
        });
      }
      
      // Delete the appointment (this will cascade delete related records)
      await db.deleteAppointment(input.appointmentId);
      
      return { success: true };
    }),

  // Check for appointment conflicts at the same location and time
  checkConflicts: protectedProcedure
    .input(z.object({
      locationId: z.number(),
      appointmentDate: z.string(), // ISO date string
      appointmentTime: z.string(), // HH:MM format (24h)
      durationMinutes: z.number().optional().default(15),
      excludeAppointmentId: z.number().optional(),
    }))
    .query(async ({ input }) => {
      const conflicts = await db.checkAppointmentConflicts({
        locationId: input.locationId,
        appointmentDate: new Date(input.appointmentDate),
        appointmentTime: input.appointmentTime,
        durationMinutes: input.durationMinutes,
        excludeAppointmentId: input.excludeAppointmentId,
      });
      
      return conflicts.map(c => ({
        appointmentId: c.appointment.id,
        patientId: c.appointment.patientId,
        patientName: `${c.patient.firstName} ${c.patient.lastName}`,
        appointmentTime: c.appointment.appointmentTime,
        visitCode: c.appointment.visitCode,
        conflictType: c.conflictType,
      }));
    }),
});

// ============ COMPLETED FORMS REPOSITORY ROUTER ============
export const completedFormsRouter = router({
  // List all completed forms with pagination and filtering (individual documents)
  list: protectedProcedure
    .input(z.object({
      limit: z.number().optional().default(50),
      offset: z.number().optional().default(0),
      search: z.string().optional().default(''),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      sortBy: z.enum(['date', 'patient', 'document']).optional().default('date'),
      sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
      uploadedToEcw: z.boolean().optional(), // Filter by upload status
    }))
    .query(async ({ input }) => {
      return db.getAllCompletedForms({
        limit: input.limit,
        offset: input.offset,
        search: input.search,
        startDate: input.startDate ? new Date(input.startDate) : undefined,
        endDate: input.endDate ? new Date(input.endDate) : undefined,
        sortBy: input.sortBy,
        sortOrder: input.sortOrder,
        uploadedToEcw: input.uploadedToEcw,
      });
    }),

  // List completed forms grouped by session (one row per appointment/form packet)
  listBySession: protectedProcedure
    .input(z.object({
      limit: z.number().optional().default(50),
      offset: z.number().optional().default(0),
      search: z.string().optional().default(''),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      sortBy: z.enum(['date', 'patient']).optional().default('date'),
      locationId: z.number().optional(), // Filter by appointment location
      sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
      uploadedToEcw: z.boolean().optional(), // Filter by upload status
    }))
    .query(async ({ input }) => {
      return db.getCompletedSessionsGrouped({
        limit: input.limit,
        offset: input.offset,
        search: input.search,
        startDate: input.startDate ? new Date(input.startDate) : undefined,
        endDate: input.endDate ? new Date(input.endDate) : undefined,
        sortBy: input.sortBy,
        sortOrder: input.sortOrder,
        uploadedToEcw: input.uploadedToEcw,
        locationId: input.locationId,
      });
    }),

  // Get counts for tabs (pending vs uploaded) - individual documents
  getCounts: protectedProcedure
    .query(async () => {
      return db.getCompletedFormsCounts();
    }),

  // Get counts for tabs (pending vs uploaded) - grouped by session
  getSessionCounts: protectedProcedure
    .query(async () => {
      return db.getCompletedSessionsCounts();
    }),

  // Mark a form as uploaded to ECW
  markAsUploaded: protectedProcedure
    .input(z.object({
      sessionId: z.number(),
      documentId: z.number(),
    }))
    .mutation(async ({ input, ctx }) => {
      const result = await db.markFormAsUploadedToEcw(
        input.sessionId,
        input.documentId,
        ctx.user.id,
        ctx.user.name || ctx.user.email || 'Unknown'
      );
      return result;
    }),

  // Restore a form to pending (unmark as uploaded)
  restoreToPending: protectedProcedure
    .input(z.object({
      sessionId: z.number(),
      documentId: z.number(),
    }))
    .mutation(async ({ input }) => {
      const result = await db.restoreFormToPending(
        input.sessionId,
        input.documentId
      );
      return result;
    }),

  // Mark all documents in a session as uploaded to ECW
  markSessionAsUploaded: protectedProcedure
    .input(z.object({
      sessionId: z.number(),
    }))
    .mutation(async ({ input, ctx }) => {
      const result = await db.markSessionAsUploadedToEcw(
        input.sessionId,
        ctx.user.id,
        ctx.user.name || ctx.user.email || 'Unknown'
      );
      return result;
    }),

  // Restore all documents in a session to pending
  restoreSessionToPending: protectedProcedure
    .input(z.object({
      sessionId: z.number(),
    }))
    .mutation(async ({ input }) => {
      const result = await db.restoreSessionToPending(input.sessionId);
      return result;
    }),

  // Get download URL for a specific completed form (generates PDF on-demand if needed)
  getDownloadUrl: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const result = await db.getOrCreatePdfDownloadUrl(input.id);
      if (!result) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Completed form not found or could not be generated' });
      }
      return result;
    }),

  // Batch download - returns URLs for multiple forms (generates PDFs on-demand if needed)
  getBatchDownloadUrls: protectedProcedure
    .input(z.object({ ids: z.array(z.number()) }))
    .query(async ({ input }) => {
      const results = await Promise.all(
        input.ids.map(async (id) => {
          const result = await db.getOrCreatePdfDownloadUrl(id);
          return result ? { id, ...result } : null;
        })
      );
      return results.filter(Boolean);
    }),

  // Sync missing PDFs - generates PDFs for completed sessions that don't have them
  syncMissingPdfs: protectedProcedure
    .mutation(async () => {
      const result = await db.syncMissingCompletedFormPdfs();
      return result;
    }),

  // Delete orphaned completed form PDFs (records without valid sessions/patients)
  deleteOrphaned: protectedProcedure
    .mutation(async () => {
      const result = await db.deleteOrphanedCompletedFormPdfs();
      return result;
    }),
});
