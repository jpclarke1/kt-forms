import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { visitTypes, documents, documentFields, documentGroups, documentGroupItems, formPackets } from '../drizzle/schema';
import { eq } from 'drizzle-orm';
import * as dbQueries from './db';
import { getDb } from './db';

describe('Document Management System', () => {
  let testVisitTypeId: number;
  let testDocumentId: number;
  let testDocumentGroupId: number;
  let testFormPacketId: number;
  
  // Generate unique codes to avoid conflicts with existing data
  const uniqueId = Date.now();
  const TEST_VISIT_TYPE_CODE = `TEST_VISIT_${uniqueId}`;
  const TEST_DOC_NAME = `Test Document ${uniqueId}`;
  const TEST_GROUP_NAME = `Test Group ${uniqueId}`;

  // Clean up test data after all tests
  afterAll(async () => {
    const db = await getDb();
    if (!db) return;
    
    // Clean up in reverse order of dependencies
    if (testFormPacketId) {
      await db.delete(formPackets).where(eq(formPackets.id, testFormPacketId));
    }
    if (testDocumentGroupId) {
      await db.delete(documentGroupItems).where(eq(documentGroupItems.documentGroupId, testDocumentGroupId));
      await db.delete(documentGroups).where(eq(documentGroups.id, testDocumentGroupId));
    }
    if (testDocumentId) {
      await db.delete(documentFields).where(eq(documentFields.documentId, testDocumentId));
      await db.delete(documents).where(eq(documents.id, testDocumentId));
    }
    if (testVisitTypeId) {
      await db.delete(visitTypes).where(eq(visitTypes.id, testVisitTypeId));
    }
  });

  describe('Visit Types', () => {
    it('should create a visit type', async () => {
      const result = await dbQueries.createVisitType({
        code: TEST_VISIT_TYPE_CODE,
        name: 'Test Visit Type',
        description: 'A test visit type for unit testing',
        sortOrder: 999,
        isActive: true,
      });

      expect(result).toBeDefined();
      expect(result.id).toBeGreaterThan(0);
      expect(result.code).toBe(TEST_VISIT_TYPE_CODE);
      expect(result.name).toBe('Test Visit Type');
      
      testVisitTypeId = result.id;
    });

    it('should get visit type by id', async () => {
      const result = await dbQueries.getVisitTypeById(testVisitTypeId);
      
      expect(result).toBeDefined();
      expect(result?.id).toBe(testVisitTypeId);
      expect(result?.code).toBe(TEST_VISIT_TYPE_CODE);
    });

    it('should get visit type by code', async () => {
      const result = await dbQueries.getVisitTypeByCode(TEST_VISIT_TYPE_CODE);
      
      expect(result).toBeDefined();
      expect(result?.id).toBe(testVisitTypeId);
    });

    it('should update visit type', async () => {
      await dbQueries.updateVisitType(testVisitTypeId, {
        name: 'Updated Test Visit Type',
        description: 'Updated description',
      });

      const result = await dbQueries.getVisitTypeById(testVisitTypeId);
      expect(result?.name).toBe('Updated Test Visit Type');
      expect(result?.description).toBe('Updated description');
    });

    it('should list all visit types', async () => {
      const result = await dbQueries.getAllVisitTypes();
      
      expect(Array.isArray(result)).toBe(true);
      expect(result.some(vt => vt.id === testVisitTypeId)).toBe(true);
    });

    it('should list active visit types', async () => {
      const result = await dbQueries.getActiveVisitTypes();
      
      expect(Array.isArray(result)).toBe(true);
      expect(result.every(vt => vt.isActive === true)).toBe(true);
    });
  });

  describe('Documents', () => {
    it('should create a document', async () => {
      const result = await dbQueries.createDocument({
        name: TEST_DOC_NAME,
        description: 'A test document for unit testing',
        fileType: 'pdf',
        originalFileName: 'test-document.pdf',
        s3Key: 'test/test-document.pdf',
        s3Url: 'https://example.com/test-document.pdf',
        pageCount: 2,
        language: 'en',
        isTemplate: false,
        isActive: true,
        createdBy: null,
      });

      expect(result).toBeDefined();
      expect(result.id).toBeGreaterThan(0);
      expect(result.name).toBe(TEST_DOC_NAME);
      expect(result.fileType).toBe('pdf');
      
      testDocumentId = result.id;
    });

    it('should get document by id', async () => {
      const result = await dbQueries.getDocumentById(testDocumentId);
      
      expect(result).toBeDefined();
      expect(result?.id).toBe(testDocumentId);
      expect(result?.name).toBe(TEST_DOC_NAME);
    });

    it('should update document', async () => {
      await dbQueries.updateDocument(testDocumentId, {
        name: 'Updated Test Document',
        isTemplate: true,
      });

      const result = await dbQueries.getDocumentById(testDocumentId);
      expect(result?.name).toBe('Updated Test Document');
      expect(result?.isTemplate).toBe(true);
    });

    it('should list all documents', async () => {
      const result = await dbQueries.getAllDocuments();
      
      expect(Array.isArray(result)).toBe(true);
      expect(result.some(doc => doc.id === testDocumentId)).toBe(true);
    });

    it('should list document templates', async () => {
      const result = await dbQueries.getDocumentTemplates();
      
      expect(Array.isArray(result)).toBe(true);
      expect(result.every(doc => doc.isTemplate === true)).toBe(true);
    });
  });

  describe('Document Fields', () => {
    it('should create a document field', async () => {
      const result = await dbQueries.createDocumentField({
        documentId: testDocumentId,
        fieldType: 'text',
        fieldName: 'test_field',
        label: 'Test Field',
        placeholder: 'Enter test value',
        groupName: null,
        pageNumber: 1,
        positionX: 100,
        positionY: 100,
        width: 200,
        height: 30,
        isRequired: true,
        defaultValue: null,
        validationPattern: null,
        sortOrder: 0,
      });

      expect(result).toBeDefined();
      expect(result.id).toBeGreaterThan(0);
      expect(result.fieldName).toBe('test_field');
      expect(result.fieldType).toBe('text');
    });

    it('should get fields by document id', async () => {
      const result = await dbQueries.getFieldsByDocumentId(testDocumentId);
      
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
      expect(result[0].documentId).toBe(testDocumentId);
    });

    it('should create multiple fields at once', async () => {
      const fields = [
        {
          documentId: testDocumentId,
          fieldType: 'checkbox' as const,
          fieldName: 'checkbox_1',
          label: 'Checkbox 1',
          placeholder: null,
          groupName: 'test_group',
          pageNumber: 1,
          positionX: 100,
          positionY: 200,
          width: 20,
          height: 20,
          isRequired: false,
          defaultValue: null,
          validationPattern: null,
          sortOrder: 1,
        },
        {
          documentId: testDocumentId,
          fieldType: 'checkbox' as const,
          fieldName: 'checkbox_2',
          label: 'Checkbox 2',
          placeholder: null,
          groupName: 'test_group',
          pageNumber: 1,
          positionX: 100,
          positionY: 230,
          width: 20,
          height: 20,
          isRequired: false,
          defaultValue: null,
          validationPattern: null,
          sortOrder: 2,
        },
      ];

      const result = await dbQueries.createDocumentFields(fields);
      
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Document Groups', () => {
    it('should create a document group', async () => {
      const result = await dbQueries.createDocumentGroup({
        name: TEST_GROUP_NAME,
        description: 'A test document group for unit testing',
        language: 'en',
        isActive: true,
        createdBy: null,
      });

      expect(result).toBeDefined();
      expect(result.id).toBeGreaterThan(0);
      expect(result.name).toBe(TEST_GROUP_NAME);
      
      testDocumentGroupId = result.id;
    });

    it('should add document to group', async () => {
      const result = await dbQueries.addDocumentToGroup(testDocumentGroupId, testDocumentId, 0);
      
      expect(result).toBeDefined();
      expect(result.groupId).toBe(testDocumentGroupId);
      expect(result.documentId).toBe(testDocumentId);
    });

    it('should get document group with items', async () => {
      const result = await dbQueries.getDocumentGroupWithItems(testDocumentGroupId);
      
      expect(result).toBeDefined();
      expect(result?.group.id).toBe(testDocumentGroupId);
      expect(result?.items.length).toBeGreaterThan(0);
      expect(result?.items[0].documentId).toBe(testDocumentId);
    });

    it('should update document group', async () => {
      await dbQueries.updateDocumentGroup(testDocumentGroupId, {
        name: 'Updated Test Document Group',
      });

      const result = await dbQueries.getDocumentGroupWithItems(testDocumentGroupId);
      expect(result?.group.name).toBe('Updated Test Document Group');
    });

    it('should list all document groups', async () => {
      const result = await dbQueries.getAllDocumentGroups();
      
      expect(Array.isArray(result)).toBe(true);
      expect(result.some(g => g.id === testDocumentGroupId)).toBe(true);
    });
  });

  describe('Form Packets', () => {
    it('should create a form packet', async () => {
      const result = await dbQueries.createFormPacket({
        visitTypeId: testVisitTypeId,
        documentGroupId: testDocumentGroupId,
        isDefault: true,
        isActive: true,
      });

      expect(result).toBeDefined();
      expect(result.id).toBeGreaterThan(0);
      expect(result.visitTypeId).toBe(testVisitTypeId);
      expect(result.documentGroupId).toBe(testDocumentGroupId);
      
      testFormPacketId = result.id;
    });

    it('should get form packets by visit type', async () => {
      const result = await dbQueries.getFormPacketsByVisitType(testVisitTypeId);
      
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
      expect(result[0].visitTypeId).toBe(testVisitTypeId);
    });

    it('should list all form packets', async () => {
      const result = await dbQueries.getAllFormPackets();
      
      expect(Array.isArray(result)).toBe(true);
      expect(result.some(p => p.id === testFormPacketId)).toBe(true);
    });

    it('should update form packet', async () => {
      await dbQueries.updateFormPacket(testFormPacketId, {
        isDefault: false,
      });

      const packets = await dbQueries.getAllFormPackets();
      const updated = packets.find(p => p.id === testFormPacketId);
      expect(updated?.isDefault).toBe(false);
    });
  });
});
