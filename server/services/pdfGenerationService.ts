/**
 * PDF Generation Service
 * Generates PDFs from completed form sessions with filled data overlaid on original documents
 *
 * NOTE: pdf-lib and dropboxClient are lazy-loaded to reduce cold start time
 */

// Lazy load pdf-lib (~200KB savings on cold start)
// import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as db from '../db';
import { storagePut, storageGet } from '../storage';
// Lazy load dropboxClient
// import { dropboxClient } from '../integrations/dropboxClient';

// Lazy load helpers
let pdfLibModule: any = null;
async function getPdfLib() {
  if (!pdfLibModule) {
    pdfLibModule = await import('pdf-lib');
  }
  return pdfLibModule;
}

let dropboxClientInstance: any = null;
async function getDropboxClient() {
  if (!dropboxClientInstance) {
    const module = await import('../integrations/dropboxClient');
    dropboxClientInstance = module.dropboxClient;
  }
  return dropboxClientInstance;
}

// Field positions are stored at BASE_SCALE (1.5x) from the editor
const BASE_SCALE = 1.5;

interface GeneratedPdfResult {
  documentId: number;
  documentName: string;
  s3Url: string;
  s3Key: string;
}

/**
 * Generate PDFs for all documents in a completed form session
 * @param sessionId The form session ID
 * @returns Array of generated PDF results
 */
export async function generateSessionPdfs(sessionId: number): Promise<GeneratedPdfResult[]> {
  console.log(`[PDF Generation] Starting PDF generation for session ${sessionId}`);
  
  // Get the session
  const session = await db.getPatientFormSessionById(sessionId);
  if (!session) {
    throw new Error(`Session ${sessionId} not found`);
  }
  
  if (session.status !== 'completed') {
    throw new Error(`Session ${sessionId} is not completed (status: ${session.status})`);
  }
  
  // Get patient info for filename (LastName_FirstName format)
  const patient = await db.getPatientById(session.patientId);
  const patientName = patient
    ? `${patient.lastName}_${patient.firstName}`.replace(/[^a-zA-Z0-9_]/g, '').replace(/\s+/g, '_')
    : 'Unknown_Patient';
  
  // Get all form responses for this session
  const responses = await db.getFormResponsesBySession(sessionId);

  // Get all patient-uploaded files for this session
  const patientUploads = await db.getPatientFileUploadsBySession(sessionId);
  console.log(`[PDF Generation] Found ${patientUploads.length} patient-uploaded files for session ${sessionId}`);

  // Get all documents in the session via document groups
  const sessionDocuments = await getSessionDocuments(sessionId, session.documentGroupId);

  const results: GeneratedPdfResult[] = [];

  for (const doc of sessionDocuments) {
    try {
      // Skip non-PDF documents
      if (doc.fileType !== 'pdf') {
        console.log(`[PDF Generation] Skipping non-PDF document: ${doc.name}`);
        continue;
      }

      // Get uploads for this specific document
      const documentUploads = patientUploads.filter(u => u.documentId === doc.id);

      // Generate PDF for this document (with patient uploads appended)
      const pdfBytes = await generateDocumentPdf(
        doc,
        responses.filter(r => r.documentId === doc.id),
        session.adoptedSignature,
        session.adoptedInitials,
        documentUploads
      );
      
      // Upload to S3 with readable naming: completed-forms/LastName_FirstName/2025-01-14/Document_Name.pdf
      const completionDate = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
      const sanitizedDocName = doc.name
        .replace(/[^a-zA-Z0-9\s-]/g, '')
        .replace(/\s+/g, '_')
        .substring(0, 100);
      const s3Key = `completed-forms/${patientName}/${completionDate}/${sanitizedDocName}.pdf`;
      
      const { url: s3Url } = await storagePut(s3Key, Buffer.from(pdfBytes), 'application/pdf');

      // Save to database
      await db.saveCompletedFormPdf({
        sessionId,
        documentId: doc.id,
        s3Key,
        s3Url,
        generatedAt: new Date(),
      });

      // Upload to Dropbox (async, don't block on failure)
      // Use lazy-loaded dropbox client
      getDropboxClient().then(dropboxClient => {
        if (dropboxClient.isConfigured()) {
          const completedAt = new Date();
          dropboxClient.uploadCompletedForm(
            Buffer.from(pdfBytes),
            patientName,
            doc.name,
            completedAt
          ).then((dropboxResult: any) => {
            if (dropboxResult.success) {
              console.log(`[PDF Generation] Uploaded to Dropbox: ${dropboxResult.path}`);
            } else {
              console.error(`[PDF Generation] Dropbox upload failed for ${doc.name}: ${dropboxResult.error}`);
            }
          }).catch((err: any) => {
            console.error(`[PDF Generation] Dropbox upload error for ${doc.name}:`, err);
          });
        }
      }).catch(err => {
        console.error(`[PDF Generation] Failed to load dropbox client:`, err);
      });

      results.push({
        documentId: doc.id,
        documentName: doc.name,
        s3Url,
        s3Key,
      });

      console.log(`[PDF Generation] Generated PDF for document ${doc.id}: ${doc.name}`);
    } catch (error: any) {
      console.error(`[PDF Generation] Error generating PDF for document ${doc.id}:`, error);
      // Continue with other documents even if one fails
    }
  }
  
  console.log(`[PDF Generation] Completed. Generated ${results.length} PDFs for session ${sessionId}`);
  return results;
}

/**
 * Get all documents in a session (from primary and additional document groups)
 */
async function getSessionDocuments(sessionId: number, primaryGroupId: number): Promise<Array<{
  id: number;
  name: string;
  fileType: string;
  s3Url: string;
  s3Key: string;
}>> {
  const documents: Array<{
    id: number;
    name: string;
    fileType: string;
    s3Url: string;
    s3Key: string;
  }> = [];

  // Get primary document group items
  const primaryGroup = await db.getDocumentGroupWithItems(primaryGroupId);
  if (primaryGroup) {
    for (const item of primaryGroup.items) {
      if (item.document) {
        documents.push({
          id: item.document.id,
          name: item.document.name,
          fileType: item.document.fileType,
          s3Url: item.document.s3Url,
          s3Key: item.document.s3Key,
        });
      }
    }
  }

  // Get additional document groups for this session
  const additionalGroups = await db.getSessionDocumentGroups(sessionId);
  for (const ag of additionalGroups) {
    // Skip if it's the same as primary group
    if (ag.documentGroup.id === primaryGroupId) continue;

    const group = await db.getDocumentGroupWithItems(ag.documentGroup.id);
    if (group) {
      for (const item of group.items) {
        if (item.document && !documents.find(d => d.id === item.document!.id)) {
          documents.push({
            id: item.document.id,
            name: item.document.name,
            fileType: item.document.fileType,
            s3Url: item.document.s3Url,
            s3Key: item.document.s3Key,
          });
        }
      }
    }
  }

  return documents;
}

/**
 * Patient file upload type for PDF generation
 */
interface PatientUploadForPdf {
  s3Key: string;
  s3Url: string;
  mimeType: string;
  originalFileName: string;
}

/**
 * Generate a PDF for a single document with filled form data
 * Optionally appends patient-uploaded files at the end
 */
async function generateDocumentPdf(
  document: { id: number; name: string; s3Url: string; s3Key: string },
  responses: Array<{ fieldId: number; fieldValue: string | null; signatureData: string | null; documentId: number }>,
  adoptedSignature: string | null,
  adoptedInitials: string | null,
  patientUploads: PatientUploadForPdf[] = []
): Promise<Uint8Array> {
  // Lazy load pdf-lib
  const { PDFDocument, rgb, StandardFonts } = await getPdfLib();

  // Generate fresh presigned URL (stored URLs expire after 1 hour)
  let pdfUrl = document.s3Url;
  if (document.s3Key) {
    try {
      const { url } = await storageGet(document.s3Key);
      pdfUrl = url;
    } catch (e) {
      console.error(`[PDF Generation] Failed to get fresh URL for document ${document.id}:`, e);
    }
  }

  // Fetch the original PDF
  const pdfResponse = await fetch(pdfUrl);
  if (!pdfResponse.ok) {
    throw new Error(`Failed to fetch PDF: ${pdfUrl}`);
  }

  const pdfBytes = await pdfResponse.arrayBuffer();
  const pdfDoc = await PDFDocument.load(pdfBytes);

  // Embed fonts
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  
  // Get fields for this document
  const fields = await db.getFieldsByDocumentId(document.id);
  
  // Process each page
  const pages = pdfDoc.getPages();
  
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const page = pages[pageIndex];
    const { height } = page.getSize();
    const pageNumber = pageIndex + 1;
    
    // Get fields for this page
    const pageFields = fields.filter(f => f.pageNumber === pageNumber);
    
    for (const field of pageFields) {
      const response = responses.find(r => r.fieldId === field.id);
      
      // Convert from scaled screen coordinates to actual PDF coordinates
      const scaledX = field.positionX / BASE_SCALE;
      const scaledY = field.positionY / BASE_SCALE;
      const scaledWidth = field.width / BASE_SCALE;
      const scaledHeight = field.height / BASE_SCALE;
      
      // Calculate position (convert from top-left origin to bottom-left origin)
      const x = scaledX;
      const y = height - scaledY - scaledHeight;
      
      if (field.fieldType === 'signature') {
        // Use adopted signature if available, otherwise use response signature
        const signatureData = response?.signatureData || adoptedSignature;
        if (signatureData) {
          await drawSignature(pdfDoc, page, signatureData, x, y, scaledWidth, scaledHeight);
        }
      } else if (field.fieldType === 'initials') {
        // Use adopted initials if available, otherwise use response signature
        const initialsData = response?.signatureData || adoptedInitials;
        if (initialsData) {
          await drawSignature(pdfDoc, page, initialsData, x, y, scaledWidth, scaledHeight);
        }
      } else if (field.fieldType === 'checkbox') {
        if (response?.fieldValue === 'true' || response?.fieldValue === '1') {
          drawCheckmark(page, x, y, scaledWidth, scaledHeight, rgb);
        }
      } else if (field.fieldType === 'radio') {
        if (response?.fieldValue === 'true' || response?.fieldValue === '1') {
          drawRadioFill(page, x, y, scaledWidth, scaledHeight, rgb);
        }
      } else if (response?.fieldValue) {
        // Text, date, number, phone, ssn fields
        let displayValue = response.fieldValue;
        
        // Format date from YYYY-MM-DD to MM/DD/YYYY
        if (field.fieldType === 'date' && displayValue) {
          const dateMatch = displayValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          if (dateMatch) {
            displayValue = `${dateMatch[2]}/${dateMatch[3]}/${dateMatch[1]}`;
          }
        }
        
        const fontSize = field.fontSize || 12;
        page.drawText(displayValue, {
          x: x + 2,
          y: y + (scaledHeight - fontSize) / 2,
          size: fontSize,
          font: helvetica,
          color: rgb(0, 0, 0),
          maxWidth: scaledWidth - 4,
        });
      }
    }
  }

  // Append patient-uploaded files at the end of the PDF
  if (patientUploads.length > 0) {
    console.log(`[PDF Generation] Appending ${patientUploads.length} patient uploads to document ${document.id}`);

    for (const upload of patientUploads) {
      try {
        // Get fresh presigned URL
        const { url: uploadUrl } = await storageGet(upload.s3Key);

        // Fetch the file
        const fileResponse = await fetch(uploadUrl);
        if (!fileResponse.ok) {
          console.error(`[PDF Generation] Failed to fetch patient upload: ${upload.originalFileName}`);
          continue;
        }

        const fileBuffer = await fileResponse.arrayBuffer();
        const fileBytes = new Uint8Array(fileBuffer);

        if (upload.mimeType === 'application/pdf') {
          // Append PDF pages
          try {
            const uploadedPdf = await PDFDocument.load(fileBytes);
            const pageIndices = uploadedPdf.getPageIndices();
            const copiedPages = await pdfDoc.copyPages(uploadedPdf, pageIndices);
            for (const page of copiedPages) {
              pdfDoc.addPage(page);
            }
            console.log(`[PDF Generation] Appended ${copiedPages.length} pages from PDF: ${upload.originalFileName}`);
          } catch (pdfErr) {
            console.error(`[PDF Generation] Failed to append PDF ${upload.originalFileName}:`, pdfErr);
          }
        } else if (upload.mimeType.startsWith('image/')) {
          // Convert image to PDF page
          try {
            let image;
            if (upload.mimeType === 'image/png') {
              image = await pdfDoc.embedPng(fileBytes);
            } else if (upload.mimeType === 'image/jpeg' || upload.mimeType === 'image/jpg') {
              image = await pdfDoc.embedJpg(fileBytes);
            } else {
              // Try PNG first for other image types
              try {
                image = await pdfDoc.embedPng(fileBytes);
              } catch {
                image = await pdfDoc.embedJpg(fileBytes);
              }
            }

            // Create a new page sized to fit the image (max Letter size: 612x792 points)
            const maxWidth = 612;
            const maxHeight = 792;
            const padding = 36; // 0.5 inch margin

            const availableWidth = maxWidth - 2 * padding;
            const availableHeight = maxHeight - 2 * padding;

            // Scale image to fit while maintaining aspect ratio
            const imgWidth = image.width;
            const imgHeight = image.height;
            const scale = Math.min(availableWidth / imgWidth, availableHeight / imgHeight, 1);
            const scaledWidth = imgWidth * scale;
            const scaledHeight = imgHeight * scale;

            // Add a new page
            const imagePage = pdfDoc.addPage([maxWidth, maxHeight]);

            // Center the image on the page
            const x = (maxWidth - scaledWidth) / 2;
            const y = (maxHeight - scaledHeight) / 2;

            imagePage.drawImage(image, {
              x,
              y,
              width: scaledWidth,
              height: scaledHeight,
            });

            console.log(`[PDF Generation] Converted image to PDF page: ${upload.originalFileName}`);
          } catch (imgErr) {
            console.error(`[PDF Generation] Failed to embed image ${upload.originalFileName}:`, imgErr);
          }
        }
      } catch (err) {
        console.error(`[PDF Generation] Error processing patient upload ${upload.originalFileName}:`, err);
      }
    }
  }

  return pdfDoc.save();
}

/**
 * Draw a signature image on the PDF page
 */
async function drawSignature(
  pdfDoc: any,
  page: any,
  signatureData: string,
  x: number,
  y: number,
  width: number,
  height: number
): Promise<void> {
  try {
    if (signatureData.startsWith('data:image/png;base64,')) {
      const base64Data = signatureData.replace('data:image/png;base64,', '');
      const signatureBytes = Buffer.from(base64Data, 'base64');
      const signatureImage = await pdfDoc.embedPng(signatureBytes);
      page.drawImage(signatureImage, { x, y, width, height });
    }
  } catch (err) {
    console.error('[PDF Generation] Failed to embed signature:', err);
  }
}

/**
 * Draw a checkmark (X) for checked checkboxes
 */
function drawCheckmark(
  page: any,
  x: number,
  y: number,
  width: number,
  height: number,
  rgb: any
): void {
  const size = Math.min(width, height) * 0.6;
  const padding = (Math.min(width, height) - size) / 2;

  // Draw X using two lines
  page.drawLine({
    start: { x: x + padding, y: y + padding },
    end: { x: x + padding + size, y: y + padding + size },
    thickness: 2,
    color: rgb(0, 0, 0),
  });
  page.drawLine({
    start: { x: x + padding + size, y: y + padding },
    end: { x: x + padding, y: y + padding + size },
    thickness: 2,
    color: rgb(0, 0, 0),
  });
}

/**
 * Draw a filled circle for selected radio buttons
 */
function drawRadioFill(
  page: any,
  x: number,
  y: number,
  width: number,
  height: number,
  rgb: any
): void {
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  const radius = Math.min(width, height) / 4;

  page.drawCircle({
    x: centerX,
    y: centerY,
    size: radius,
    color: rgb(0, 0, 0),
  });
}

/**
 * Generate PDFs for a session if they don't already exist
 * This is a safe wrapper that checks for existing PDFs first
 */
export async function ensureSessionPdfsGenerated(sessionId: number): Promise<GeneratedPdfResult[]> {
  // Check if PDFs already exist for this session
  const existingPdfs = await db.getCompletedPdfsBySession(sessionId);
  
  if (existingPdfs.length > 0) {
    console.log(`[PDF Generation] PDFs already exist for session ${sessionId}`);
    return existingPdfs.map(pdf => ({
      documentId: pdf.documentId,
      documentName: '', // We don't have the name in the existing record
      s3Url: pdf.s3Url,
      s3Key: pdf.s3Key,
    }));
  }
  
  // Generate new PDFs
  return generateSessionPdfs(sessionId);
}
