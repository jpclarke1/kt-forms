import "dotenv/config";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import express, { Request, Response, NextFunction } from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { parse as parseCookie } from "cookie";

// Static imports - these will be bundled by esbuild
import { appRouter } from "../server/routers";
import { createContext } from "../server/_core/context";
import { exchangeCodeForToken, saveGoToToken } from "../server/integrations/gotoOAuth";
import * as db from "../server/db";
// pdf-lib is lazy loaded to reduce cold start time (~200KB savings)
// import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

console.log("[API] Module loading started...");

const app = express();

// Cookie parsing middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    req.cookies = parseCookie(cookieHeader);
  } else {
    req.cookies = {};
  }
  next();
});

// Configure body parser
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Health check endpoint
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    env: {
      hasDbUrl: !!process.env.DATABASE_URL,
      nodeEnv: process.env.NODE_ENV,
    }
  });
});

// tRPC API handler
app.use("/api/trpc", createExpressMiddleware({
  router: appRouter,
  createContext: createContext,
  onError: ({ error, path }) => {
    console.error(`[tRPC Error] ${path}:`, error);
  },
}));

// GoTo OAuth callback
app.get('/api/goto/callback', async (req: Request, res: Response) => {
  const { code, error } = req.query;

  if (error) {
    return res.redirect('/settings?goto_error=' + encodeURIComponent(String(error)));
  }

  if (!code || typeof code !== 'string') {
    return res.redirect('/settings?goto_error=no_code');
  }

  try {
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const redirectUri = `${protocol}://${host}/api/goto/callback`;

    const tokenData = await exchangeCodeForToken(code, redirectUri);
    await saveGoToToken(tokenData);
    res.redirect('/settings?goto_success=true');
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[GoTo OAuth] Error:', err);
    res.redirect('/settings?goto_error=' + encodeURIComponent(message));
  }
});

// PDF download endpoint - uses pre-generated PDFs for consistent field alignment
// This matches the approach in server/_core/index.ts to ensure production and dev behave identically
app.get('/api/forms/:token/download', async (req: Request, res: Response) => {
  const { token } = req.params;

  try {
    const { storageGet } = await import("../server/storage");
    const { ensureSessionPdfsGenerated } = await import("../server/services/pdfGenerationService");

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

    // Lazy load pdf-lib only when merging is needed
    const { PDFDocument } = await import("pdf-lib");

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
    const finalPdfBytes = await mergedPdf.save();

    // Set response headers
    const filename = `${patientName}_forms_${new Date().toISOString().split('T')[0]}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', finalPdfBytes.length);

    res.send(Buffer.from(finalPdfBytes));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to generate PDF';
    console.error('[PDF Download] Error:', error);
    res.status(500).json({ error: message });
  }
});

// Completed form PDF download endpoint - proxies S3 to avoid CORS issues
app.get('/api/completed-forms/:id/download', async (req: Request, res: Response) => {
  const id = parseInt(req.params.id, 10);

  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid form ID' });
  }

  try {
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
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to download PDF';
    console.error('[Completed Form Download] Error:', error);
    res.status(500).json({ error: message });
  }
});

// 404 handler for unmatched routes
app.use((req: Request, res: Response) => {
  console.log("[API] 404 - Route not found:", req.method, req.url);
  res.status(404).json({
    error: {
      message: `Route not found: ${req.method} ${req.url}`,
      code: "NOT_FOUND",
    },
  });
});

// Global error handler
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  console.error('[API Error]', err);
  const statusCode = (err as any).statusCode || (err as any).status || 500;
  res.status(statusCode).json({
    error: {
      message: err.message || 'An unexpected error occurred',
      code: (err as any).code || 'INTERNAL_SERVER_ERROR',
    },
  });
});

console.log("[API] Express app configured");

// Vercel handler
export default async function handler(req: VercelRequest, res: VercelResponse) {
  console.log("[API] Request received:", req.method, req.url);

  return new Promise<void>((resolve) => {
    app(req as unknown as Request, res as unknown as Response, () => {
      resolve();
    });
  });
}
