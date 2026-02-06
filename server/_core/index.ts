import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { exchangeCodeForToken, saveGoToToken } from "../integrations/gotoOAuth";
import { initializeScheduledJobs } from "../jobs/scheduledJobs";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { parse as parseCookie } from "cookie";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);

  // Cookie parsing middleware
  app.use((req, res, next) => {
    const cookieHeader = req.headers.cookie;
    if (cookieHeader) {
      req.cookies = parseCookie(cookieHeader);
    } else {
      req.cookies = {};
    }
    next();
  });

  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // TEMPORARY: Diagnostic endpoint to debug document group items
  app.get('/api/debug/document-groups/:groupId', async (req, res) => {
    try {
      const { getDb } = await import('../db');
      const { documentGroups, documentGroupItems, documents } = await import('../../drizzle/schema');
      const { eq } = await import('drizzle-orm');

      const db = await getDb();
      const groupId = parseInt(req.params.groupId);

      // Get the document group
      const group = await db.select().from(documentGroups).where(eq(documentGroups.id, groupId));

      // Get items in this group (raw query)
      const items = await db.select().from(documentGroupItems).where(eq(documentGroupItems.documentGroupId, groupId));

      // Get all documents
      const allDocs = await db.select({ id: documents.id, name: documents.name, isActive: documents.isActive }).from(documents).limit(20);

      // Try the join that getDocumentGroupWithItems uses
      const joinedItems = await db.select({
        item: documentGroupItems,
        document: documents
      })
      .from(documentGroupItems)
      .innerJoin(documents, eq(documentGroupItems.documentId, documents.id))
      .where(eq(documentGroupItems.documentGroupId, groupId));

      res.json({
        groupId,
        group: group[0] || null,
        itemsInGroup: items,
        joinedItems: joinedItems.map(i => ({ itemId: i.item.id, docId: i.item.documentId, docName: i.document.name })),
        sampleDocuments: allDocs,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // PDF download endpoint for completed forms
  // Uses pre-generated PDFs from completedFormPdfs table for consistency with other views
  app.get('/api/forms/:token/download', async (req, res) => {
    const { token } = req.params;

    try {
      // Import db functions dynamically to avoid circular dependencies
      const db = await import('../db');
      const { storageGet } = await import('../storage');
      const { PDFDocument } = await import('pdf-lib');
      const { ensureSessionPdfsGenerated } = await import('../services/pdfGenerationService');

      // Get the session by token
      const session = await db.getPatientFormSessionByToken(token);
      if (!session) {
        return res.status(404).json({ error: 'Form session not found' });
      }

      // Check if completed
      if (session.status !== 'completed') {
        return res.status(400).json({ error: 'Form is not completed yet' });
      }

      // Get patient info for filename
      const patient = await db.getPatientById(session.patientId);
      const patientName = patient ? `${patient.firstName}_${patient.lastName}` : 'patient';

      // Ensure PDFs are generated (uses pdfGenerationService for consistency)
      await ensureSessionPdfsGenerated(session.id);

      // Get the pre-generated PDFs for this session
      const completedPdfs = await db.getCompletedPdfsBySession(session.id);

      if (completedPdfs.length === 0) {
        return res.status(404).json({ error: 'No completed PDFs found for this session' });
      }

      // If only one PDF, return it directly (no merging needed)
      if (completedPdfs.length === 1) {
        const pdf = completedPdfs[0];
        const { url } = await storageGet(pdf.s3Key);
        const pdfResponse = await fetch(url);
        if (!pdfResponse.ok) {
          throw new Error(`Failed to fetch PDF from storage`);
        }
        const pdfBytes = await pdfResponse.arrayBuffer();

        const filename = `${patientName}_forms_${new Date().toISOString().split('T')[0]}.pdf`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Length', pdfBytes.byteLength);

        return res.send(Buffer.from(pdfBytes));
      }

      // Multiple PDFs - merge them
      // Sort by document ID to maintain consistent order
      const sortedPdfs = completedPdfs.sort((a, b) => a.documentId - b.documentId);

      // Create merged PDF
      const mergedPdf = await PDFDocument.create();

      for (const pdf of sortedPdfs) {
        try {
          const { url } = await storageGet(pdf.s3Key);
          const pdfResponse = await fetch(url);
          if (!pdfResponse.ok) {
            console.error(`Failed to fetch PDF ${pdf.s3Key}`);
            continue;
          }

          const pdfBytes = await pdfResponse.arrayBuffer();
          const sourcePdf = await PDFDocument.load(pdfBytes);

          // Copy all pages from this PDF to the merged document
          const pageIndices = sourcePdf.getPageIndices();
          const copiedPages = await mergedPdf.copyPages(sourcePdf, pageIndices);

          for (const page of copiedPages) {
            mergedPdf.addPage(page);
          }
        } catch (err) {
          console.error(`Error processing PDF ${pdf.s3Key}:`, err);
        }
      }

      // Generate the final merged PDF
      const pdfBytes = await mergedPdf.save();

      // Set response headers
      const filename = `${patientName}_forms_${new Date().toISOString().split('T')[0]}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', pdfBytes.length);

      res.send(Buffer.from(pdfBytes));
    } catch (error: any) {
      console.error('[PDF Download] Error:', error);
      res.status(500).json({ error: error.message || 'Failed to generate PDF' });
    }
  });

  // Completed form PDF download endpoint - proxies S3 to avoid CORS issues
  app.get('/api/completed-forms/:id/download', async (req, res) => {
    const id = parseInt(req.params.id, 10);

    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid form ID' });
    }

    try {
      const db = await import('../db');
      const result = await db.getOrCreatePdfDownloadUrl(id);
      if (!result) {
        return res.status(404).json({ error: 'Completed form not found' });
      }

      const { url, filename } = result;

      // Fetch the PDF from S3
      const pdfResponse = await fetch(url);
      if (!pdfResponse.ok) {
        console.error('[Completed Form Download] S3 fetch failed:', pdfResponse.status, pdfResponse.statusText);
        return res.status(500).json({ error: 'Failed to fetch PDF from storage' });
      }

      const pdfBuffer = await pdfResponse.arrayBuffer();

      // Send the PDF with proper headers
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', pdfBuffer.byteLength);
      res.send(Buffer.from(pdfBuffer));
    } catch (error: any) {
      console.error('[Completed Form Download] Error:', error);
      res.status(500).json({ error: error.message || 'Failed to download PDF' });
    }
  });

  // GoTo OAuth callback
  app.get('/api/goto/callback', async (req, res) => {
    const { code, error } = req.query;

    if (error) {
      console.error('[GoTo OAuth] Authorization error:', error);
      return res.redirect('/settings?goto_error=' + encodeURIComponent(String(error)));
    }
    
    if (!code || typeof code !== 'string') {
      return res.redirect('/settings?goto_error=no_code');
    }
    
    try {
      // Build the redirect URI from the request
      const protocol = req.headers['x-forwarded-proto'] || req.protocol;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      const redirectUri = `${protocol}://${host}/api/goto/callback`;
      
      console.log('[GoTo OAuth] Exchanging code for token...');
      const tokenData = await exchangeCodeForToken(code, redirectUri);
      await saveGoToToken(tokenData);
      
      console.log('[GoTo OAuth] Successfully connected!');
      res.redirect('/settings?goto_success=true');
    } catch (err: any) {
      console.error('[GoTo OAuth] Token exchange failed:', err.message);
      res.redirect('/settings?goto_error=' + encodeURIComponent(err.message));
    }
  });
  // Beacon endpoint for saving form responses on page close (sendBeacon uses text/plain)
  app.post('/api/form-sessions/beacon-save', express.text({ type: '*/*' }), async (req, res) => {
    try {
      // Parse the JSON from sendBeacon (comes as text/plain)
      const data = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const { token, responses } = data;

      if (!token || !responses || !Array.isArray(responses)) {
        return res.status(400).json({ error: 'Invalid payload' });
      }

      const db = await import('../db');

      // Verify the session exists and is valid
      const session = await db.getPatientFormSessionByToken(token);
      if (!session) {
        return res.status(404).json({ error: 'Session not found' });
      }

      // Check if session has expired (48 hours after appointment, or fallback to expiresAt)
      if (await db.isFormSessionExpired(session)) {
        return res.status(410).json({ error: 'Session expired' });
      }

      // Save each pending response
      let savedCount = 0;
      for (const response of responses) {
        if (response.documentId && response.fieldId) {
          await db.autoSaveFormResponse(
            session.id,
            response.documentId,
            response.fieldId,
            response.fieldValue || null,
            response.signatureData || null
          );
          savedCount++;
        }
      }

      console.log(`[Beacon Save] Saved ${savedCount} responses for session ${session.id}`);
      res.status(200).json({ success: true, saved: savedCount });
    } catch (error: any) {
      console.error('[Beacon Save] Error:', error);
      res.status(500).json({ error: error.message || 'Failed to save responses' });
    }
  });

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);

    // Initialize scheduled jobs (only in persistent server, not Vercel)
    initializeScheduledJobs().catch(err =>
      console.error('[Jobs] Failed to initialize scheduled jobs:', err)
    );
  });
}

startServer().catch(console.error);
