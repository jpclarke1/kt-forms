import { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';

// Set the worker source - use CDN for reliability
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

interface PDFViewerProps {
  url: string;
  zoom: number;
  currentPage: number;
  onPageChange: (page: number) => void;
  onTotalPagesChange: (total: number) => void;
  onPageDimensionsChange?: (dimensions: { width: number; height: number }[]) => void;
  className?: string;
}

interface PageInfo {
  pageNum: number;
  canvas: HTMLCanvasElement | null;
  rendered: boolean;
  width: number;
  height: number;
}

// Base scale for rendering - higher = better quality but more memory
const BASE_SCALE = 1.5;
// Gap between pages in pixels
const PAGE_GAP = 20;

export default function PDFViewer({
  url,
  zoom,
  currentPage,
  onPageChange,
  onTotalPagesChange,
  onPageDimensionsChange,
  className = '',
}: PDFViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pagesContainerRef = useRef<HTMLDivElement>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<PageInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const renderTasksRef = useRef<Map<number, pdfjsLib.RenderTask>>(new Map());
  const isScrollingToPageRef = useRef(false);
  const pageRefsRef = useRef<Map<number, HTMLDivElement>>(new Map());

  // Load PDF document
  useEffect(() => {
    let cancelled = false;

    const loadPdf = async () => {
      try {
        setIsLoading(true);
        setError(null);

        const loadingTask = pdfjsLib.getDocument({
          url,
          cMapUrl: `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/cmaps/`,
          cMapPacked: true,
        });

        const pdf = await loadingTask.promise;
        
        if (cancelled) return;

        setPdfDoc(pdf);
        onTotalPagesChange(pdf.numPages);

        // Get page dimensions for all pages
        const pageInfos: PageInfo[] = [];
        const dimensions: { width: number; height: number }[] = [];
        
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: BASE_SCALE });
          pageInfos.push({
            pageNum: i,
            canvas: null,
            rendered: false,
            width: viewport.width,
            height: viewport.height,
          });
          dimensions.push({ width: viewport.width, height: viewport.height });
        }

        if (cancelled) return;

        setPages(pageInfos);
        onPageDimensionsChange?.(dimensions);
        setIsLoading(false);
      } catch (err) {
        if (cancelled) return;
        console.error('Error loading PDF:', err);
        setError('Failed to load PDF document');
        setIsLoading(false);
      }
    };

    loadPdf();

    return () => {
      cancelled = true;
      // Cancel any pending render tasks
      renderTasksRef.current.forEach((task) => task.cancel());
      renderTasksRef.current.clear();
    };
  }, [url, onTotalPagesChange, onPageDimensionsChange]);

  // Render a specific page
  const renderPage = useCallback(async (pageNum: number, canvas: HTMLCanvasElement) => {
    if (!pdfDoc) return;

    // Cancel any existing render task for this page
    const existingTask = renderTasksRef.current.get(pageNum);
    if (existingTask) {
      existingTask.cancel();
    }

    try {
      const page = await pdfDoc.getPage(pageNum);
      const scale = BASE_SCALE * zoom * window.devicePixelRatio;
      const viewport = page.getViewport({ scale });

      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = `${viewport.width / window.devicePixelRatio}px`;
      canvas.style.height = `${viewport.height / window.devicePixelRatio}px`;

      const context = canvas.getContext('2d');
      if (!context) return;

      const renderTask = page.render({
        canvasContext: context,
        viewport,
        canvas,
      });

      renderTasksRef.current.set(pageNum, renderTask);

      await renderTask.promise;
      renderTasksRef.current.delete(pageNum);

      setPages((prev) =>
        prev.map((p) =>
          p.pageNum === pageNum ? { ...p, rendered: true, canvas } : p
        )
      );
    } catch (err: any) {
      if (err?.name !== 'RenderingCancelledException') {
        console.error(`Error rendering page ${pageNum}:`, err);
      }
    }
  }, [pdfDoc, zoom]);

  // Re-render visible pages when zoom changes
  useEffect(() => {
    if (!pdfDoc || pages.length === 0) return;

    // Mark all pages as not rendered when zoom changes
    setPages((prev) => prev.map((p) => ({ ...p, rendered: false })));

    // Re-render visible pages
    const container = containerRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    
    pages.forEach((pageInfo) => {
      const pageEl = pageRefsRef.current.get(pageInfo.pageNum);
      if (!pageEl) return;

      const pageRect = pageEl.getBoundingClientRect();
      const isVisible = 
        pageRect.bottom > containerRect.top &&
        pageRect.top < containerRect.bottom;

      if (isVisible) {
        const canvas = pageEl.querySelector('canvas');
        if (canvas) {
          renderPage(pageInfo.pageNum, canvas);
        }
      }
    });
  }, [zoom, pdfDoc, renderPage]);

  // Re-render canvases when page becomes visible again (fixes canvas context loss)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && pdfDoc && pages.length > 0) {
        // Mark all pages as not rendered to trigger re-render
        setPages((prev) => prev.map((p) => ({ ...p, rendered: false })));

        // Re-render visible pages
        const container = containerRef.current;
        if (!container) return;

        const containerRect = container.getBoundingClientRect();

        pages.forEach((pageInfo) => {
          const pageEl = pageRefsRef.current.get(pageInfo.pageNum);
          if (!pageEl) return;

          const pageRect = pageEl.getBoundingClientRect();
          const isVisible =
            pageRect.bottom > containerRect.top &&
            pageRect.top < containerRect.bottom;

          if (isVisible) {
            const canvas = pageEl.querySelector('canvas');
            if (canvas) {
              renderPage(pageInfo.pageNum, canvas);
            }
          }
        });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [pdfDoc, pages, renderPage]);

  // Handle scroll to detect current page and render visible pages
  const handleScroll = useCallback(() => {
    if (isScrollingToPageRef.current) return;

    const container = containerRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const containerCenter = containerRect.top + containerRect.height / 2;

    let closestPage = 1;
    let closestDistance = Infinity;

    pages.forEach((pageInfo) => {
      const pageEl = pageRefsRef.current.get(pageInfo.pageNum);
      if (!pageEl) return;

      const pageRect = pageEl.getBoundingClientRect();
      const pageCenter = pageRect.top + pageRect.height / 2;
      const distance = Math.abs(pageCenter - containerCenter);

      if (distance < closestDistance) {
        closestDistance = distance;
        closestPage = pageInfo.pageNum;
      }

      // Check if page is visible and needs rendering
      const isVisible = 
        pageRect.bottom > containerRect.top - 500 &&
        pageRect.top < containerRect.bottom + 500;

      if (isVisible && !pageInfo.rendered) {
        const canvas = pageEl.querySelector('canvas');
        if (canvas) {
          renderPage(pageInfo.pageNum, canvas);
        }
      }
    });

    if (closestPage !== currentPage) {
      onPageChange(closestPage);
    }
  }, [pages, currentPage, onPageChange, renderPage]);

  // Scroll to page when currentPage changes externally
  useEffect(() => {
    const pageEl = pageRefsRef.current.get(currentPage);
    if (!pageEl || !containerRef.current) return;

    // Check if this page is already mostly visible
    const containerRect = containerRef.current.getBoundingClientRect();
    const pageRect = pageEl.getBoundingClientRect();
    
    const isVisible = 
      pageRect.top >= containerRect.top - 50 &&
      pageRect.top <= containerRect.top + 100;

    if (!isVisible) {
      isScrollingToPageRef.current = true;
      pageEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      
      // Reset the flag after scrolling completes
      setTimeout(() => {
        isScrollingToPageRef.current = false;
      }, 500);
    }
  }, [currentPage]);

  // Initial render of first few pages
  useEffect(() => {
    if (!pdfDoc || pages.length === 0) return;

    // Render first 3 pages initially
    const initialPages = pages.slice(0, 3);
    initialPages.forEach((pageInfo) => {
      const pageEl = pageRefsRef.current.get(pageInfo.pageNum);
      if (pageEl) {
        const canvas = pageEl.querySelector('canvas');
        if (canvas && !pageInfo.rendered) {
          renderPage(pageInfo.pageNum, canvas);
        }
      }
    });
  }, [pdfDoc, pages.length, renderPage]);

  if (isLoading) {
    return (
      <div className={`flex items-center justify-center h-full ${className}`}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div>
          <p className="text-sm text-muted-foreground">Loading PDF...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`flex items-center justify-center h-full ${className}`}>
        <div className="text-center text-destructive">
          <p>{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`overflow-auto ${className}`}
      onScroll={handleScroll}
    >
      <div
        ref={pagesContainerRef}
        className="flex flex-col items-center py-4"
        style={{ gap: PAGE_GAP }}
      >
        {pages.map((pageInfo) => (
          <div
            key={pageInfo.pageNum}
            ref={(el) => {
              if (el) {
                pageRefsRef.current.set(pageInfo.pageNum, el);
              } else {
                pageRefsRef.current.delete(pageInfo.pageNum);
              }
            }}
            className="relative bg-white shadow-lg"
            style={{
              width: pageInfo.width * zoom,
              height: pageInfo.height * zoom,
            }}
          >
            <canvas
              className="absolute top-0 left-0"
              style={{
                width: '100%',
                height: '100%',
              }}
            />
            {!pageInfo.rendered && (
              <div className="absolute inset-0 flex items-center justify-center bg-gray-50">
                <div className="animate-pulse text-sm text-muted-foreground">
                  Page {pageInfo.pageNum}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
