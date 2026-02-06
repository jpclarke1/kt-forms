import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useParams } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import {
  FileText,
  ChevronLeft,
  ChevronRight,
  Check,
  AlertCircle,
  Loader2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Info,
  X,
  PenTool,
  Save,
  Clock,
  CheckCircle2,
  XCircle,
  Download,
  RefreshCw,
  Upload,
  Trash2,
  File,
  Image as ImageIcon
} from "lucide-react";
import SignatureAdoptionModal from "@/components/SignatureAdoptionModal";
import * as pdfjsLib from 'pdfjs-dist';
import { t, type Language } from "@shared/translations";
import { formatTimeWithTzLA } from "@shared/dateUtils";
import { TransformWrapper, TransformComponent, useControls } from 'react-zoom-pan-pinch';

// Set the worker source for PDF.js
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

interface FormResponse {
  documentId: number;
  fieldId: number;
  fieldValue?: string;
  signatureData?: string;
}

interface UploadedFile {
  id?: number; // Server-assigned ID after upload
  fieldId: number;
  documentId: number;
  file?: File; // Local file before upload
  fileName: string;
  fileSize: number;
  mimeType: string;
  s3Key?: string;
  s3Url?: string;
  isUploading?: boolean;
  uploadProgress?: number;
  error?: string;
}

interface ScoringRange {
  min: number;
  max: number;
  label: string;
}

interface ScoringConfig {
  scoringGroupName: string;
  scoringEnabled: boolean;
  scoringMethod: 'sum' | 'average' | 'max' | 'min' | 'count';
  scoreOutputFieldName: string | null;
  interpretationOutputFieldName: string | null;
  scoringRanges: ScoringRange[];
}

// Score calculation helpers
function calculateGroupScore(
  config: ScoringConfig,
  groupFields: Array<{ id: number; fieldType: string; scoreValue?: number | null }>,
  responses: Map<string, FormResponse>,
  documentId: number,
  getResponseKey: (docId: number, fieldId: number) => string
): number | null {
  const scores: number[] = [];

  for (const field of groupFields) {
    const response = responses.get(getResponseKey(documentId, field.id));

    if (field.fieldType === 'number' && response?.fieldValue) {
      // Number field: use entered value as score
      const val = parseFloat(response.fieldValue);
      if (!isNaN(val)) scores.push(val);
    } else if ((field.fieldType === 'radio' || field.fieldType === 'checkbox') &&
               response?.fieldValue === 'true' && field.scoreValue != null) {
      // Radio/checkbox: use field's scoreValue when selected
      scores.push(field.scoreValue);
    }
  }

  if (scores.length === 0) return null;

  switch (config.scoringMethod) {
    case 'sum': return scores.reduce((a, b) => a + b, 0);
    case 'average': return scores.reduce((a, b) => a + b, 0) / scores.length;
    case 'max': return Math.max(...scores);
    case 'min': return Math.min(...scores);
    case 'count': return scores.length;
    default: return null;
  }
}

function getScoreInterpretation(score: number, ranges: ScoringRange[]): string {
  // Inclusive start, exclusive end
  const range = ranges.find(r => score >= r.min && score < r.max);
  return range?.label || '';
}

// Base scale for PDF rendering - MUST match FormFieldMapper.tsx
const BASE_SCALE = 1.5;
// Gap between pages
const PAGE_GAP = 20;

// Completed forms download component
function CompletedFormsDownload({ token, language }: { token: string; language: Language }) {
  const [isDownloading, setIsDownloading] = useState(false);

  const { data, isLoading, error, refetch } = trpc.patientFormSessions.getCompletedFormDownloads.useQuery(
    { token },
    {
      enabled: !!token,
      refetchInterval: (query) => {
        // Keep polling if forms aren't ready yet
        if (query.state.data && !query.state.data.ready) {
          return 3000; // Poll every 3 seconds
        }
        return false; // Stop polling when ready
      },
      refetchIntervalInBackground: false, // Stop polling when tab is hidden
    }
  );

  const handleDownload = async (url: string, filename: string) => {
    try {
      // Fetch the file
      const response = await fetch(url);
      const blob = await response.blob();

      // Create download link
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      console.error('Download failed:', err);
      toast.error('Failed to download file');
    }
  };

  const handleDownloadAll = async () => {
    if (!data?.documents || data.documents.length === 0) return;

    setIsDownloading(true);
    try {
      for (const doc of data.documents) {
        await handleDownload(doc.downloadUrl, `${doc.documentName}.pdf`);
        // Small delay between downloads to prevent browser blocking
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      toast.success(language === 'es' ? 'Todos los formularios descargados' : 'All forms downloaded');
    } catch (err) {
      console.error('Download all failed:', err);
    } finally {
      setIsDownloading(false);
    }
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-green-50 to-white">
        <Card className="max-w-md w-full mx-4">
          <CardContent className="pt-6 text-center">
            <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto mb-4" />
            <h2 className="text-xl font-semibold mb-2">{t('formsProcessing', language)}</h2>
            <p className="text-muted-foreground">{t('formsProcessingDescription', language)}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-green-50 to-white">
        <Card className="max-w-md w-full mx-4">
          <CardContent className="pt-6 text-center">
            <div className="h-16 w-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <Check className="h-8 w-8 text-green-600" />
            </div>
            <h2 className="text-xl font-semibold mb-2">{t('formsSubmittedSuccess', language)}</h2>
            <p className="text-muted-foreground mb-4">{t('thankYouMessage', language)}</p>
            <p className="text-sm text-muted-foreground">{t('closeWindow', language)}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Forms still processing
  if (!data?.ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-green-50 to-white">
        <Card className="max-w-md w-full mx-4">
          <CardContent className="pt-6 text-center">
            <div className="h-16 w-16 rounded-full bg-blue-100 flex items-center justify-center mx-auto mb-4">
              <Loader2 className="h-8 w-8 text-blue-600 animate-spin" />
            </div>
            <h2 className="text-xl font-semibold mb-2">{t('formsProcessing', language)}</h2>
            <p className="text-muted-foreground mb-4">{t('formsProcessingDescription', language)}</p>
            <Button variant="outline" onClick={() => refetch()}>
              <RefreshCw className="h-4 w-4 mr-2" />
              {t('tryAgain', language)}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Forms ready for download
  return (
    <div className="min-h-screen bg-gradient-to-b from-green-50 to-white py-8">
      <div className="container max-w-2xl mx-auto px-4">
        {/* Success header */}
        <Card className="mb-6">
          <CardContent className="pt-6 text-center">
            <div className="h-16 w-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <Check className="h-8 w-8 text-green-600" />
            </div>
            <h2 className="text-2xl font-semibold mb-2">{t('formsSubmittedSuccess', language)}</h2>
            <p className="text-muted-foreground">{t('thankYouMessage', language)}</p>
          </CardContent>
        </Card>

        {/* Download section */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center">
                <Download className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <h3 className="font-semibold">{t('downloadYourForms', language)}</h3>
                <p className="text-sm text-muted-foreground">{t('formsReadyForDownload', language)}</p>
              </div>
            </div>

            <p className="text-sm text-muted-foreground mb-4">
              {t('downloadFormsDescription', language)}
            </p>

            {data.documents.length > 0 ? (
              <>
                {/* Download all button */}
                {data.documents.length > 1 && (
                  <Button
                    onClick={handleDownloadAll}
                    disabled={isDownloading}
                    className="w-full mb-4"
                  >
                    {isDownloading ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        {t('downloadingForms', language)}
                      </>
                    ) : (
                      <>
                        <Download className="h-4 w-4 mr-2" />
                        {t('downloadAll', language)} ({data.documents.length})
                      </>
                    )}
                  </Button>
                )}

                {/* Individual document list */}
                <div className="space-y-2">
                  {data.documents.map((doc) => (
                    <div
                      key={doc.documentId}
                      className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileText className="h-5 w-5 text-gray-500 flex-shrink-0" />
                        <span className="text-sm font-medium truncate">{doc.documentName}</span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDownload(doc.downloadUrl, `${doc.documentName}.pdf`)}
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-4">
                {t('noFormsAvailable', language)}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Close window note */}
        <p className="text-center text-sm text-muted-foreground mt-6">
          {t('closeWindow', language)}
        </p>
      </div>
    </div>
  );
}

export default function PatientFormFill() {
  const { token } = useParams<{ token: string }>();
  
  // Kiosk mode detection from URL params
  const urlParams = new URLSearchParams(window.location.search);
  const isKioskMode = urlParams.get('kiosk') === 'true';
  const kioskCheckInId = urlParams.get('checkInId');
  const kioskSessionToken = urlParams.get('sessionToken');
  const [currentDocIndex, setCurrentDocIndex] = useState(0);
  const [responses, setResponses] = useState<Map<string, FormResponse>>(new Map());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [zoom, setZoom] = useState(1); // Controlled by react-zoom-pan-pinch library
  const [isMobile, setIsMobile] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [activeSignatureField, setActiveSignatureField] = useState<number | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [lastPoint, setLastPoint] = useState<{ x: number; y: number } | null>(null);
  
  // PDF.js state
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageDimensions, setPageDimensions] = useState<Array<{ width: number; height: number }>>([]);
  const [renderedPages, setRenderedPages] = useState<Set<number>>(new Set());
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [showDisclosure, setShowDisclosure] = useState(true); // Show pre-fill disclosure notice
  const [pageInitials, setPageInitials] = useState<Map<string, string>>(new Map()); // Track page initials for pre-filled docs
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [signatureModalType, setSignatureModalType] = useState<'signature' | 'initials'>('signature');
  const [pendingSignatureField, setPendingSignatureField] = useState<{ documentId: number; fieldId: number } | null>(null);
  const [adoptedSignature, setAdoptedSignature] = useState<string | null>(null);
  const [adoptedInitials, setAdoptedInitials] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  
  // Upfront signature adoption flow (DocuSign-style)
  const [showAdoptionScreen, setShowAdoptionScreen] = useState(true);
  const [adoptionStep, setAdoptionStep] = useState<'welcome' | 'signature' | 'initials' | 'ready'>('welcome');
  
  // Track validation errors for highlighting
  const [invalidFields, setInvalidFields] = useState<Set<number>>(new Set());
  const fieldRefsRef = useRef<Map<number, HTMLDivElement>>(new Map());

  // File upload state
  const [uploadedFiles, setUploadedFiles] = useState<Map<string, UploadedFile[]>>(new Map()); // key: "docId-fieldId"
  const fileInputRefs = useRef<Map<number, HTMLInputElement>>(new Map());
  
  // Auto-save state
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const autoSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingSavesRef = useRef<Map<string, FormResponse>>(new Map());
  
  const signatureCanvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pageRefsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const canvasRefsRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const renderingRef = useRef<Map<number, boolean>>(new Map());
  
  // Cache for loaded PDFs to prevent re-loading when navigating back
  const pdfCacheRef = useRef<Map<number, { pdfDoc: pdfjsLib.PDFDocumentProxy; dims: Array<{ width: number; height: number }> }>>(new Map());
  
  // Transform wrapper ref for programmatic control
  const transformWrapperRef = useRef<any>(null);

  const { data: sessionData, isLoading, error } = trpc.patientFormSessions.getByToken.useQuery(
    { token: token || '' },
    { enabled: !!token }
  );

  // Disable browser zoom on this page to prevent interference with our custom zoom
  useEffect(() => {
    // Store original viewport content
    const viewport = document.querySelector('meta[name="viewport"]');
    const originalContent = viewport?.getAttribute('content') || '';
    
    // Set viewport to disable user scaling
    if (viewport) {
      viewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
    }
    
    // Prevent pinch-zoom at document level
    const preventZoom = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };
    document.addEventListener('touchmove', preventZoom, { passive: false });
    
    return () => {
      // Restore original viewport on unmount
      if (viewport && originalContent) {
        viewport.setAttribute('content', originalContent);
      }
      document.removeEventListener('touchmove', preventZoom);
    };
  }, []);

  // Get language from session data (patient's preferred language or document group language)
  const language: Language = (sessionData?.language as Language) || 'en';

  // Collect output field names that should be read-only (auto-calculated by scoring)
  const outputFieldNames = useMemo(() => {
    const fieldMap = new Map<number, Set<string>>();
    if (!sessionData?.scoringConfigs) return fieldMap;

    const scoringConfigs = sessionData.scoringConfigs as Record<number, ScoringConfig[]>;
    for (const [docIdStr, configs] of Object.entries(scoringConfigs)) {
      const docId = parseInt(docIdStr);
      const fieldNames = new Set<string>();
      for (const config of configs) {
        if (config.scoringEnabled) {
          if (config.scoreOutputFieldName) fieldNames.add(config.scoreOutputFieldName);
          if (config.interpretationOutputFieldName) fieldNames.add(config.interpretationOutputFieldName);
        }
      }
      if (fieldNames.size > 0) {
        fieldMap.set(docId, fieldNames);
      }
    }
    return fieldMap;
  }, [sessionData?.scoringConfigs]);

  const updateStatusMutation = trpc.patientFormSessions.updateStatus.useMutation();
  const bulkSaveMutation = trpc.patientFormSessions.bulkSaveResponses.useMutation();
  const autoSaveMutation = trpc.patientFormSessions.autoSave.useMutation({
    onSuccess: (data) => {
      setSaveStatus('saved');
      setLastSavedAt(new Date(data.savedAt));
      // Clear saved status after 3 seconds
      setTimeout(() => setSaveStatus('idle'), 3000);
    },
    onError: () => {
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 5000);
    },
  });
  
  // Save adoption mutation
  const saveAdoptionMutation = trpc.patientFormSessions.saveAdoption.useMutation();

  // Save page initial mutation (for pre-filled document review confirmation)
  const savePageInitialMutation = trpc.patientFormSessions.savePageInitial.useMutation();

  // File upload mutation
  const uploadFileMutation = trpc.patientFormSessions.uploadFile.useMutation();

  // Upload a patient file to S3
  const uploadPatientFile = async (uploadFile: UploadedFile, uploadKey: string) => {
    if (!uploadFile.file || !token) return;

    try {
      // Convert file to base64
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          // Remove data URL prefix (e.g., "data:application/pdf;base64,")
          const base64 = result.split(',')[1];
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(uploadFile.file!);
      });

      // Call upload API
      const result = await uploadFileMutation.mutateAsync({
        token,
        documentId: uploadFile.documentId,
        fieldId: uploadFile.fieldId,
        fileName: uploadFile.fileName,
        mimeType: uploadFile.mimeType,
        fileSize: uploadFile.fileSize,
        fileData: base64Data,
      });

      // Update state with server response
      setUploadedFiles(prev => {
        const current = prev.get(uploadKey) || [];
        const newMap = new Map(prev);
        newMap.set(uploadKey, current.map(f =>
          f.fileName === uploadFile.fileName && f.fieldId === uploadFile.fieldId
            ? { ...f, id: result.id, s3Key: result.s3Key, s3Url: result.s3Url, isUploading: false }
            : f
        ));
        return newMap;
      });

      toast.success(`${uploadFile.fileName} uploaded`);
    } catch (err: any) {
      console.error('File upload failed:', err);

      // Update state with error
      setUploadedFiles(prev => {
        const current = prev.get(uploadKey) || [];
        const newMap = new Map(prev);
        newMap.set(uploadKey, current.map(f =>
          f.fileName === uploadFile.fileName && f.fieldId === uploadFile.fieldId
            ? { ...f, isUploading: false, error: err.message || 'Upload failed' }
            : f
        ));
        return newMap;
      });

      toast.error(`Failed to upload ${uploadFile.fileName}`);
    }
  };

  // Flush pending saves on page close/navigation to prevent data loss
  useEffect(() => {
    const flushPendingSaves = () => {
      // Clear any pending debounce timeout
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
        autoSaveTimeoutRef.current = null;
      }

      // If there are pending saves, send them via beacon (works even during page unload)
      if (pendingSavesRef.current.size > 0 && token) {
        const pendingArray = Array.from(pendingSavesRef.current.values());
        const payload = JSON.stringify({
          token,
          responses: pendingArray.map(p => ({
            documentId: p.documentId,
            fieldId: p.fieldId,
            fieldValue: p.fieldValue || null,
            signatureData: p.signatureData || null,
          })),
        });

        // Use sendBeacon with JSON Blob for reliable delivery during page unload
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon('/api/form-sessions/beacon-save', blob);
        pendingSavesRef.current.clear();
      }
    };

    // Handle page visibility change (tab switch, minimize)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSaves();
      }
    };

    // Handle page unload (close tab, navigate away)
    const handleBeforeUnload = () => {
      flushPendingSaves();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, [token]);

  // Re-render PDF canvases when page becomes visible again (fixes canvas context loss)
  // This handles the case where browser extensions or overlays cause canvas contexts to be evicted
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && pdfDoc) {
        // Clear rendered pages to trigger re-render of all canvases
        // This recovers from canvas context loss that can occur when:
        // - Browser extensions open overlays (e.g., Claude for Chrome)
        // - Tab is backgrounded for a long time
        // - System is under memory pressure
        setRenderedPages(new Set());
        renderingRef.current.clear();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [pdfDoc]);

  // Mark session as in progress when loaded
  useEffect(() => {
    if (sessionData && sessionData.session.status === 'pending') {
      updateStatusMutation.mutate({
        token: token || '',
        status: 'in_progress',
        ipAddress: '',
        userAgent: navigator.userAgent,
      });
    }
  }, [sessionData]);

  // Load adopted signature/initials from session and skip adoption screen if already adopted
  useEffect(() => {
    if (sessionData) {
      // Load adopted signature/initials from database
      if (sessionData.adoptedSignature) {
        setAdoptedSignature(sessionData.adoptedSignature);
      }
      if (sessionData.adoptedInitials) {
        setAdoptedInitials(sessionData.adoptedInitials);
      }
      // Load saved page initials from database
      if (sessionData.pageInitials) {
        const loadedInitials = new Map<string, string>();
        for (const [key, value] of Object.entries(sessionData.pageInitials)) {
          loadedInitials.set(key, value as string);
        }
        setPageInitials(loadedInitials);
      }
      // Determine what's needed for this session
      const needsSignature = sessionData.documents?.some((doc: any) => 
        doc.fields?.some((f: any) => f.fieldType === 'signature')
      );
      const needsInitials = sessionData.documents?.some((doc: any) => 
        doc.fields?.some((f: any) => f.fieldType === 'initials')
      ) || sessionData.hasPrefilledFields;
      
      // Skip adoption screen if all required items are already adopted
      const signatureOk = !needsSignature || sessionData.adoptedSignature;
      const initialsOk = !needsInitials || sessionData.adoptedInitials;
      
      if (signatureOk && initialsOk) {
        setShowAdoptionScreen(false);
        setAdoptionStep('ready');
      }
    }
  }, [sessionData]);

  // Note: Page initials are NOT auto-filled - user must tap each field to apply adopted initials

  // Mobile detection and auto-zoom calculation
  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      setContainerWidth(window.innerWidth);
    };
    
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Calculate initial zoom and position for the document
  // Note: pageDimensions are already scaled by BASE_SCALE (1.5), so a standard 612pt letter page becomes ~918px
  const initialZoomSetRef = useRef(false);
  const [initialScale, setInitialScale] = useState(1);
  const [initialPositionX, setInitialPositionX] = useState(0);
  
  // Calculate fit-to-width zoom when dimensions are available
  useEffect(() => {
    if (pageDimensions.length > 0 && containerWidth > 0) {
      const firstPageWidth = pageDimensions[0]?.width || 612 * BASE_SCALE;
      // On mobile, use full width for fit-to-width calculation (no padding)
      // This ensures the PDF fills the screen width
      const fitZoom = containerWidth / firstPageWidth;
      
      // Use fit-to-width zoom, clamped between reasonable bounds
      const clampedZoom = Math.max(0.3, Math.min(1.5, fitZoom));
      
      // Calculate horizontal centering position
      // When fitZoom is used, scaledContentWidth should equal containerWidth, so offset is 0
      const scaledContentWidth = firstPageWidth * clampedZoom;
      const horizontalOffset = Math.max(0, (containerWidth - scaledContentWidth) / 2);
      
      setInitialScale(clampedZoom);
      setInitialPositionX(horizontalOffset);
      
      // If transform wrapper already exists, apply the transform
      if (!initialZoomSetRef.current && transformWrapperRef.current) {
        initialZoomSetRef.current = true;
        // Use a small delay to ensure the component is ready
        setTimeout(() => {
          transformWrapperRef.current?.setTransform(horizontalOffset, 0, clampedZoom, 0);
        }, 100);
      }
    }
  }, [pageDimensions, containerWidth]);
  
  // Reset the initial zoom flag when document changes
  useEffect(() => {
    initialZoomSetRef.current = false;
  }, [currentDocIndex]);

  // Helper to get demographic value from patient data
  const getDemographicValue = useCallback((demographicType: string, patient: any): string => {
    if (!patient) return '';
    switch (demographicType) {
      case 'patient_full_name':
        const parts = [patient.firstName, patient.lastName].filter(Boolean);
        return parts.join(' ');
      case 'patient_first_name':
        return patient.firstName || '';
      case 'patient_last_name':
        return patient.lastName || '';
      case 'patient_dob':
        return patient.dateOfBirth || '';
      case 'patient_gender':
        return patient.gender || '';
      default:
        return '';
    }
  }, []);

  // Load existing responses and pre-fill demographics/defaults
  useEffect(() => {
    if (!sessionData) return;
    
    const existingResponses = new Map<string, FormResponse>();
    
    // First, load any existing saved responses
    if (sessionData.responses) {
      sessionData.responses.forEach(r => {
        const key = `${r.documentId}-${r.fieldId}`;
        existingResponses.set(key, {
          documentId: r.documentId,
          fieldId: r.fieldId,
          fieldValue: r.fieldValue || undefined,
          signatureData: r.signatureData || undefined,
        });
      });
    }
    
    // Then, pre-fill fields that don't have existing responses
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
    
    sessionData.documents.forEach(doc => {
      doc.fields.forEach((field: any) => {
        const key = `${doc.id}-${field.id}`;
        
        // Skip if already has a response
        if (existingResponses.has(key)) return;
        
        let prefillValue = '';
        
        // Pre-fill from demographics
        if (field.demographicType && field.demographicType !== 'none' && sessionData.patient) {
          // Special handling for gender radio buttons and checkboxes
          if (field.demographicType === 'patient_gender' && (field.fieldType === 'radio' || field.fieldType === 'checkbox')) {
            const patientGender = sessionData.patient.gender;
            // Check if this radio/checkbox's defaultValue matches the patient's gender
            // defaultValue should be 'male' or 'female' to match the patient's gender
            if (patientGender && field.defaultValue && field.defaultValue.toLowerCase() === patientGender.toLowerCase()) {
              prefillValue = 'true';
            }
          } else {
            prefillValue = getDemographicValue(field.demographicType, sessionData.patient);
          }
        }
        
        // Pre-fill date fields with signing date (but not if it's a birthdate field)
        if (field.fieldType === 'date' && field.defaultToSigningDate && field.demographicType !== 'patient_dob') {
          prefillValue = today;
        }
        
        // Pre-fill checkbox/radio with default checked state (only if not already set by demographics)
        if ((field.fieldType === 'checkbox' || field.fieldType === 'radio') && field.defaultChecked && !prefillValue) {
          prefillValue = 'true';
        }
        
        // Only set if we have a value to pre-fill
        if (prefillValue) {
          existingResponses.set(key, {
            documentId: doc.id,
            fieldId: field.id,
            fieldValue: prefillValue,
          });
        }
      });
    });
    
    setResponses(existingResponses);
  }, [sessionData, getDemographicValue]);

  const currentDocument = sessionData?.documents[currentDocIndex];
  const totalDocuments = sessionData?.documents.length || 0;
  const progress = totalDocuments > 0 ? ((currentDocIndex + 1) / totalDocuments) * 100 : 0;
  const totalPages = pageDimensions.length || 1;

  // Fetch PDF data through proxy to avoid CORS issues
  const { data: pdfData, isLoading: isPdfDataLoading } = trpc.patientFormSessions.getPdfDataByToken.useQuery(
    { token: token || '', documentId: currentDocument?.id || 0 },
    { enabled: !!token && !!currentDocument?.id && currentDocument?.fileType === 'pdf' }
  );

  // Load PDF when document changes
  useEffect(() => {
    if (!pdfData || currentDocument?.fileType !== 'pdf') {
      if (!isPdfDataLoading && currentDocument?.fileType === 'pdf') {
        // Still loading
      } else {
        setPdfDoc(null);
        setPageDimensions([]);
        setRenderedPages(new Set());
        setPdfError(null);
      }
      return;
    }

    const docId = currentDocument?.id;
    if (!docId) return;

    // Check if we have this PDF cached
    const cached = pdfCacheRef.current.get(docId);
    if (cached) {
      // Use cached PDF - just need to re-render pages
      setPdfDoc(cached.pdfDoc);
      setPageDimensions(cached.dims);
      setRenderedPages(new Set()); // Clear rendered pages to trigger re-render
      setIsLoadingPdf(false);
      setPdfError(null);
      setCurrentPage(1);
      return;
    }

    setIsLoadingPdf(true);
    setPdfError(null);
    setRenderedPages(new Set());
    setCurrentPage(1);

    const loadPdf = async () => {
      try {
        // Convert base64 to Uint8Array
        const binaryString = atob(pdfData.data);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }

        const loadingTask = pdfjsLib.getDocument({
          data: bytes,
          cMapUrl: `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/cmaps/`,
          cMapPacked: true,
        });
        
        const pdf = await loadingTask.promise;
        
        // Get dimensions for all pages
        const dims: Array<{ width: number; height: number }> = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: BASE_SCALE });
          dims.push({ width: viewport.width, height: viewport.height });
        }
        
        // Cache the loaded PDF
        pdfCacheRef.current.set(docId, { pdfDoc: pdf, dims });
        
        setPdfDoc(pdf);
        setPageDimensions(dims);
        setIsLoadingPdf(false);
      } catch (err: any) {
        console.error('Failed to load PDF:', err);
        setPdfError('Failed to load PDF document');
        setIsLoadingPdf(false);
      }
    };

    loadPdf();
  }, [pdfData, currentDocument?.id]);

  // Render PDF pages when document changes (NOT on zoom - we use CSS transform for zoom)
  useEffect(() => {
    if (!pdfDoc || pageDimensions.length === 0) return;

    const renderPage = async (pageNum: number) => {
      if (renderingRef.current.get(pageNum)) return;
      if (renderedPages.has(pageNum)) return;
      
      const canvas = canvasRefsRef.current.get(pageNum);
      if (!canvas) {
        // Canvas not ready yet, retry after a short delay
        setTimeout(() => {
          renderingRef.current.set(pageNum, false);
          renderPage(pageNum);
        }, 50);
        return;
      }

      renderingRef.current.set(pageNum, true);

      try {
        const page = await pdfDoc.getPage(pageNum);
        // Render at fixed high resolution (BASE_SCALE * devicePixelRatio)
        // Zoom is handled via CSS transform on the container
        const renderScale = BASE_SCALE * window.devicePixelRatio;
        const viewport = page.getViewport({ scale: renderScale });
        
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        // Set display size to match BASE_SCALE (without devicePixelRatio)
        canvas.style.width = `${pageDimensions[pageNum - 1].width}px`;
        canvas.style.height = `${pageDimensions[pageNum - 1].height}px`;
        
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;

        setRenderedPages(prev => new Set(Array.from(prev).concat([pageNum])));
      } catch (err) {
        console.error(`Failed to render page ${pageNum}:`, err);
      } finally {
        renderingRef.current.set(pageNum, false);
      }
    };

    // Clear rendering state for new document
    renderingRef.current.clear();
    
    // Small delay to ensure canvas refs are set up after React renders
    const timeoutId = setTimeout(() => {
      for (let i = 1; i <= pageDimensions.length; i++) {
        renderPage(i);
      }
    }, 50);
    
    return () => clearTimeout(timeoutId);
  }, [pdfDoc, pageDimensions]); // Removed zoom dependency - zoom is handled via CSS transform

  // Throttled scroll handler to reduce lag
  const scrollThrottleRef = useRef<number | null>(null);
  
  const handleScroll = useCallback(() => {
    // Throttle scroll updates to 60fps max
    if (scrollThrottleRef.current) return;
    
    scrollThrottleRef.current = requestAnimationFrame(() => {
      scrollThrottleRef.current = null;
      
      if (!scrollContainerRef.current || pageDimensions.length === 0) return;
      
      const container = scrollContainerRef.current;
      const scrollTop = container.scrollTop;
      const containerHeight = container.clientHeight;
      const viewportCenter = scrollTop + containerHeight / 2;
      
      let accumulatedHeight = 0;
      for (let i = 0; i < pageDimensions.length; i++) {
        const pageHeight = pageDimensions[i].height * zoom + PAGE_GAP * zoom;
        if (viewportCenter < accumulatedHeight + pageHeight) {
          setCurrentPage(i + 1);
          break;
        }
        accumulatedHeight += pageHeight;
      }
    });
  }, [pageDimensions, zoom]);

  // Scroll to page - uses TransformWrapper's setTransform for proper zoom-aware navigation
  const scrollToPage = useCallback((pageNum: number) => {
    if (!transformWrapperRef.current || pageDimensions.length === 0) return;
    
    // Calculate the Y position of the target page
    // Each page has height + gap between pages
    let targetY = 0;
    const doc = sessionData?.documents[currentDocIndex];
    for (let i = 0; i < pageNum - 1; i++) {
      const pageHeight = pageDimensions[i]?.height || 792 * BASE_SCALE;
      // Add page height plus gap (PAGE_GAP = 24) plus any extra height for prefilled fields banner
      targetY += pageHeight + PAGE_GAP;
      // Add extra height for prefilled fields banner if applicable (only for pages with prefilled fields)
      if (doc?.hasPrefilledFields && !doc?.isConsent) {
        // Check if THIS page (i+1 since pages are 1-indexed) has prefilled fields
        const thisPageNum = i + 1;
        const pageHasPrefilled = doc.fields?.some((f: any) =>
          f.pageNumber === thisPageNum &&
          (f.demographicType !== 'none' || f.defaultChecked || f.defaultToSigningDate)
        );
        if (pageHasPrefilled) {
          targetY += 60; // 50px banner + 10px margin
        }
      }
    }
    
    // Get current transform state
    const state = transformWrapperRef.current.instance.transformState;
    const currentScale = state.scale;
    
    // Calculate horizontal centering
    const firstPageWidth = pageDimensions[0]?.width || 612 * BASE_SCALE;
    const scaledContentWidth = firstPageWidth * currentScale;
    const horizontalOffset = Math.max(0, (containerWidth - scaledContentWidth) / 2);
    
    // Set transform to show the target page at the top
    // Y position needs to be negative (moving content up) and scaled
    const scaledY = -targetY * currentScale;
    
    transformWrapperRef.current.setTransform(horizontalOffset, scaledY, currentScale, 300);
  }, [pageDimensions, containerWidth, sessionData, currentDocIndex]);

  // Zoom handlers now managed by react-zoom-pan-pinch library
  // Ref to hold the latest snapback function
  const snapbackFnRef = useRef<((ref: any) => void) | null>(null);
  
  // Zoom and position state handler - tracks zoom level and current page
  // Snapback only happens in onPanningStop/onPinchingStop after user interaction
  const handleZoomChange = useCallback((_ref: any, state: { scale: number; positionX: number; positionY: number }) => {
    if (state?.scale) {
      setZoom(state.scale);
    }
    
    // Update current page based on Y position
    if (pageDimensions.length > 0 && state?.positionY !== undefined) {
      const scale = state.scale || 1;
      // positionY is negative when scrolled down (content moved up)
      const scrolledY = -state.positionY / scale;
      
      // Find which page is at the top of the viewport
      let accumulatedHeight = 0;
      const doc = sessionData?.documents[currentDocIndex];
      for (let i = 0; i < pageDimensions.length; i++) {
        const pageHeight = pageDimensions[i].height + PAGE_GAP;
        // Add extra height for prefilled fields banner if applicable (only for pages with prefilled fields)
        let extraHeight = 0;
        if (doc?.hasPrefilledFields && !doc?.isConsent) {
          const thisPageNum = i + 1;
          const pageHasPrefilled = doc.fields?.some((f: any) =>
            f.pageNumber === thisPageNum &&
            (f.demographicType !== 'none' || f.defaultChecked || f.defaultToSigningDate)
          );
          if (pageHasPrefilled) {
            extraHeight = 60;
          }
        }
        const totalPageHeight = pageHeight + extraHeight;
        
        if (scrolledY < accumulatedHeight + totalPageHeight * 0.5) {
          if (i + 1 !== currentPage) {
            setCurrentPage(i + 1);
          }
          break;
        }
        accumulatedHeight += totalPageHeight;
        
        // If we've scrolled past all pages, show the last page
        if (i === pageDimensions.length - 1) {
          if (pageDimensions.length !== currentPage) {
            setCurrentPage(pageDimensions.length);
          }
        }
      }
    }
  }, [pageDimensions, sessionData, currentDocIndex, currentPage]);

  // Custom snapback logic - ONLY horizontal centering
  // Vertical panning is completely free with no restrictions
  const handlePanningStop = useCallback((ref: any, _event: any) => {
    if (!transformWrapperRef.current || !scrollContainerRef.current || pageDimensions.length === 0) return;
    
    // Get current state from the ref
    const state = ref.state;
    const scale = state.scale;
    const posX = state.positionX;
    const posY = state.positionY;
    
    // Calculate document width at current scale
    const maxDocWidth = Math.max(...pageDimensions.map(d => d.width));
    const scaledDocWidth = maxDocWidth * scale;
    
    // Get viewport width
    const viewportWidth = scrollContainerRef.current.clientWidth;
    
    let newX = posX;
    let needsSnap = false;
    
    // HORIZONTAL CENTERING ONLY
    if (scaledDocWidth <= viewportWidth) {
      // Document is narrower than viewport - center it horizontally
      const centerX = (viewportWidth - scaledDocWidth) / 2;
      // Only snap if document is significantly off-center or completely off-screen
      const docLeftEdge = posX;
      const docRightEdge = posX + scaledDocWidth;
      const isOffScreen = docRightEdge < 0 || docLeftEdge > viewportWidth;
      
      if (isOffScreen || Math.abs(posX - centerX) > scaledDocWidth * 0.3) {
        newX = centerX;
        needsSnap = true;
      }
    } else {
      // Document is wider than viewport
      // Allow scrolling but keep at least 20% of document visible
      const minVisible = Math.min(scaledDocWidth * 0.2, 100);
      
      // Right bound: document's left edge can't go past (viewport - minVisible)
      const maxX = viewportWidth - minVisible;
      // Left bound: document's right edge can't go past minVisible
      const minX = minVisible - scaledDocWidth;
      
      if (posX > maxX) {
        newX = maxX;
        needsSnap = true;
      } else if (posX < minX) {
        newX = minX;
        needsSnap = true;
      }
    }
    
    // NO VERTICAL SNAPBACK - user has complete freedom to pan vertically
    
    // Animate to new position if needed (only X changes, Y stays the same)
    if (needsSnap && transformWrapperRef.current) {
      transformWrapperRef.current.setTransform(newX, posY, scale, 200, 'easeOut');
    }
  }, [pageDimensions]);
  
  // Update the snapback function ref whenever handlePanningStop changes
  useEffect(() => {
    snapbackFnRef.current = (ref: any) => handlePanningStop(ref, null);
  }, [handlePanningStop]);

  const getResponseKey = (documentId: number, fieldId: number) => `${documentId}-${fieldId}`;

  // Auto-save function with debouncing
  const triggerAutoSave = useCallback((documentId: number, fieldId: number, fieldValue: string | null, signatureData: string | null) => {
    if (!token) return;
    
    // Clear existing timeout
    if (autoSaveTimeoutRef.current) {
      clearTimeout(autoSaveTimeoutRef.current);
    }
    
    // Add to pending saves
    const key = getResponseKey(documentId, fieldId);
    pendingSavesRef.current.set(key, { documentId, fieldId, fieldValue: fieldValue || undefined, signatureData: signatureData || undefined });
    
    // Set saving status
    setSaveStatus('saving');
    
    // Debounce the save - wait 1 second after last change
    autoSaveTimeoutRef.current = setTimeout(() => {
      // Get the latest value from pending saves
      const pending = pendingSavesRef.current.get(key);
      if (pending) {
        autoSaveMutation.mutate({
          token,
          documentId: pending.documentId,
          fieldId: pending.fieldId,
          fieldValue: pending.fieldValue || null,
          signatureData: pending.signatureData || null,
        });
        pendingSavesRef.current.delete(key);
      }
    }, 1000);
  }, [token, autoSaveMutation]);

  const handleFieldChange = (documentId: number, fieldId: number, value: string) => {
    const key = getResponseKey(documentId, fieldId);
    setResponses(prev => {
      const newResponses = new Map(prev);
      newResponses.set(key, {
        documentId,
        fieldId,
        fieldValue: value,
      });
      return newResponses;
    });

    // Trigger auto-save
    triggerAutoSave(documentId, fieldId, value, null);
  };

  // Recalculate scores when responses change
  useEffect(() => {
    if (!sessionData?.documents || !sessionData?.scoringConfigs) return;

    const scoringConfigs = sessionData.scoringConfigs as Record<number, ScoringConfig[]>;
    const updates: Array<{ documentId: number; fieldId: number; value: string }> = [];

    // Process each document that has scoring configs
    for (const doc of sessionData.documents) {
      const docConfigs = scoringConfigs[doc.id];
      if (!docConfigs || docConfigs.length === 0) continue;

      for (const config of docConfigs) {
        if (!config.scoringEnabled) continue;

        // Get fields in this scoring group (may span multiple question groups)
        // Fall back to questionGroupName for backward compatibility
        const groupFields = doc.fields.filter((f: any) =>
          f.scoringGroupName === config.scoringGroupName ||
          (!f.scoringGroupName && f.questionGroupName === config.scoringGroupName)
        );
        if (groupFields.length === 0) continue;

        // Calculate score
        const score = calculateGroupScore(
          config,
          groupFields,
          responses,
          doc.id,
          getResponseKey
        );

        // Update score output field if configured (resolve field name to field ID)
        if (config.scoreOutputFieldName && score !== null) {
          const outputField = doc.fields.find((f: any) => f.fieldName === config.scoreOutputFieldName);
          if (outputField) {
            const currentKey = getResponseKey(doc.id, outputField.id);
            const currentValue = responses.get(currentKey)?.fieldValue;
            const newValue = score.toString();
            if (currentValue !== newValue) {
              updates.push({ documentId: doc.id, fieldId: outputField.id, value: newValue });
            }
          }
        }

        // Update interpretation output field if configured (resolve field name to field ID)
        if (config.interpretationOutputFieldName && score !== null) {
          const outputField = doc.fields.find((f: any) => f.fieldName === config.interpretationOutputFieldName);
          if (outputField) {
            const interpretation = getScoreInterpretation(score, config.scoringRanges || []);
            const currentKey = getResponseKey(doc.id, outputField.id);
            const currentValue = responses.get(currentKey)?.fieldValue;
            if (currentValue !== interpretation) {
              updates.push({ documentId: doc.id, fieldId: outputField.id, value: interpretation });
            }
          }
        }
      }
    }

    // Apply updates if any
    if (updates.length > 0) {
      setResponses(prev => {
        const newResponses = new Map(prev);
        for (const update of updates) {
          const key = getResponseKey(update.documentId, update.fieldId);
          newResponses.set(key, {
            documentId: update.documentId,
            fieldId: update.fieldId,
            fieldValue: update.value,
          });
          // Also trigger auto-save for the calculated fields
          triggerAutoSave(update.documentId, update.fieldId, update.value, null);
        }
        return newResponses;
      });
    }
  }, [responses, sessionData?.documents, sessionData?.scoringConfigs]);

  // Signature drawing handlers
  const startDrawing = useCallback((fieldId: number, e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = signatureCanvasRefs.current.get(fieldId);
    if (!canvas) return;
    
    setActiveSignatureField(fieldId);
    setIsDrawing(true);
    
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    setLastPoint({ x, y });
    
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(x, y);
    }
  }, []);

  const draw = useCallback((fieldId: number, e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || activeSignatureField !== fieldId) return;
    
    const canvas = signatureCanvasRefs.current.get(fieldId);
    if (!canvas || !lastPoint) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#000';
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y);
    
    setLastPoint({ x, y });
  }, [isDrawing, activeSignatureField, lastPoint]);

  const stopDrawing = useCallback((documentId: number, fieldId: number) => {
    if (!isDrawing || activeSignatureField !== fieldId) return;
    
    const canvas = signatureCanvasRefs.current.get(fieldId);
    if (canvas) {
      const signatureData = canvas.toDataURL('image/png');
      const key = getResponseKey(documentId, fieldId);
      setResponses(prev => {
        const newResponses = new Map(prev);
        newResponses.set(key, {
          documentId,
          fieldId,
          signatureData,
        });
        return newResponses;
      });
    }
    
    setIsDrawing(false);
    setActiveSignatureField(null);
    setLastPoint(null);
  }, [isDrawing, activeSignatureField]);

  const clearSignature = (documentId: number, fieldId: number) => {
    const canvas = signatureCanvasRefs.current.get(fieldId);
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    const key = getResponseKey(documentId, fieldId);
    setResponses(prev => {
      const newResponses = new Map(prev);
      newResponses.delete(key);
      return newResponses;
    });
    // Auto-save the cleared signature
    triggerAutoSave(documentId, fieldId, null, null);
  };

  const validateCurrentDocument = () => {
    if (!currentDocument) return true;

    // Check required fields and collect all invalid ones
    const requiredFields = currentDocument.fields.filter(f => f.isRequired);
    const missingFields: number[] = [];  // Field IDs for highlighting (may include all options in a group)
    let missingQuestionCount = 0;  // Count of missing questions (groups count as 1)

    // Track which groups have been validated (for radio/checkbox groups)
    const validatedGroups = new Set<string>();

    // Get output fields for this document (scoring fields that are auto-calculated)
    const docOutputFields = outputFieldNames.get(currentDocument.id);

    for (const field of requiredFields) {
      // Skip output fields - they're auto-calculated and shouldn't require user input
      if (docOutputFields?.has(field.fieldName)) continue;

      const key = getResponseKey(currentDocument.id, field.id);
      const response = responses.get(key);

      // For radio/checkbox fields in a group, check if ANY option in the group is selected
      if ((field.fieldType === 'radio' || field.fieldType === 'checkbox') && field.questionGroupName) {
        // Skip if we already validated this group
        if (validatedGroups.has(field.questionGroupName)) continue;
        validatedGroups.add(field.questionGroupName);

        // Find all fields in this group and check if at least one is selected
        const groupFields = currentDocument.fields.filter(
          f => f.questionGroupName === field.questionGroupName && (f.fieldType === 'radio' || f.fieldType === 'checkbox')
        );
        const hasSelection = groupFields.some(f => {
          const groupKey = getResponseKey(currentDocument.id, f.id);
          const groupResponse = responses.get(groupKey);
          return groupResponse?.fieldValue === 'true';
        });

        if (!hasSelection) {
          // Add all fields in the group as missing (for highlighting all options)
          groupFields.forEach(f => missingFields.push(f.id));
          // But only count as 1 missing question
          missingQuestionCount++;
        }
      } else {
        // For non-group fields, check normally
        if (!response || (!response.fieldValue && !response.signatureData)) {
          missingFields.push(field.id);
          missingQuestionCount++;
        }
      }
    }

    // If there are missing fields, highlight them and scroll to the first one
    if (missingFields.length > 0) {
      // Set all invalid fields to show red highlighting
      setInvalidFields(new Set(missingFields));

      // Show error message with count of missing QUESTIONS (not individual field options)
      toast.error(
        missingQuestionCount === 1
          ? t('requiredFieldMissing', language)
          : t('requiredFieldsMissing', language, { count: missingQuestionCount })
      );
      
      // Find the first invalid field and scroll to it
      const firstInvalidFieldId = missingFields[0];
      const fieldElement = fieldRefsRef.current.get(firstInvalidFieldId);
      if (fieldElement) {
        fieldElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Focus the input if it's a text/date field
        const input = fieldElement.querySelector('input, textarea');
        if (input) {
          setTimeout(() => (input as HTMLElement).focus(), 500);
        }
      }
      
      return false;
    }
    
    // Check page initials for pre-filled documents (skip for consent documents)
    // User must tap each page to apply their adopted initials (no auto-fill)
    // Consent documents do NOT require page initials - only regular form documents do
    // Only require initials if THIS document has pre-filled fields (not just any document in the session)
    // Only require initials on PAGES that actually have prefilled fields (not all pages)
    if (currentDocument.hasPrefilledFields && pageDimensions.length > 0 && !currentDocument.isConsent) {
      // Validate that pages WITH prefilled fields have been initialed by the user
      for (let pageNum = 1; pageNum <= pageDimensions.length; pageNum++) {
        // Only require initials if this page actually has prefilled fields
        if (!pageHasPrefilledFields(pageNum)) continue;

        const initialsKey = `${currentDocument.id}-${pageNum}`;
        const initials = pageInitials.get(initialsKey);

        if (!initials || initials.trim().length === 0) {
          toast.error(t('pleaseInitialPage', language, { page: pageNum }));
          return false;
        }
      }
    }
    
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentDocument()) return;
    
    if (currentDocIndex < totalDocuments - 1) {
      // Reset zoom and position when changing documents
      if (transformWrapperRef.current) {
        transformWrapperRef.current.resetTransform();
      }
      setCurrentDocIndex(currentDocIndex + 1);
      window.scrollTo(0, 0);
    }
  };

  const handlePrevious = () => {
    if (currentDocIndex > 0) {
      // Reset zoom and position when changing documents
      if (transformWrapperRef.current) {
        transformWrapperRef.current.resetTransform();
      }
      setCurrentDocIndex(currentDocIndex - 1);
      window.scrollTo(0, 0);
    }
  };

  const handleSubmit = async () => {
    if (!validateCurrentDocument()) return;
    
    setIsSubmitting(true);
    
    try {
      const responsesArray = Array.from(responses.values());
      
      await bulkSaveMutation.mutateAsync({
        token: token || '',
        responses: responsesArray,
      });
      
      await updateStatusMutation.mutateAsync({
        token: token || '',
        status: 'completed',
      });
      
      setIsCompleted(true);
      toast.success("Forms submitted successfully!");
      
      // If in kiosk mode, notify parent and redirect
      if (isKioskMode && kioskSessionToken && kioskCheckInId) {
        // Post message to parent if in iframe
        window.parent.postMessage({
          type: 'KIOSK_FORMS_COMPLETED',
          checkInId: kioskCheckInId,
          sessionToken: kioskSessionToken,
        }, '*');
      }
    } catch (error: any) {
      toast.error(`Failed to submit forms: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Render field input based on type - overlaid on document
  const renderFieldInput = (field: any, documentId: number) => {
    const key = getResponseKey(documentId, field.id);
    const response = responses.get(key);
    const value = response?.fieldValue || '';
    const isInvalid = invalidFields.has(field.id);

    // Check if this field is a scoring output field (should be read-only)
    const docOutputFields = outputFieldNames.get(documentId);
    const isOutputField = docOutputFields?.has(field.fieldName) || false;

    // Field dimensions at base scale - zoom is handled by CSS transform on parent container
    // Use original field dimensions - the CSS transform handles scaling
    // No special mobile sizing needed since zoom/pan library handles touch interaction
    const minWidth = field.width;
    const minHeight = field.height;
    const minFontSize = field.fontSize || 12;

    const baseStyle: React.CSSProperties = {
      position: 'absolute',
      left: field.positionX,
      top: field.positionY,
      width: minWidth,
      height: minHeight,
      zIndex: 10,
    };

    switch (field.fieldType) {
      case 'text':
      case 'number':
      case 'phone':
      case 'ssn':
        return (
          <div
            key={field.id}
            style={baseStyle}
            className="group"
            ref={(el) => { if (el) fieldRefsRef.current.set(field.id, el); }}
          >
            <input
              type={field.fieldType === 'number' ? 'number' : 'text'}
              value={value}
              disabled={isOutputField}
              readOnly={isOutputField}
              onChange={(e) => {
                handleFieldChange(documentId, field.id, e.target.value);
                if (isInvalid) setInvalidFields(prev => { const next = new Set(prev); next.delete(field.id); return next; });
              }}
              placeholder={field.placeholder || (field.label ? `Enter ${field.label}` : '')}
              className={`w-full h-full px-1 border-2 rounded-sm focus:outline-none focus:ring-2 focus:bg-white ${
                isOutputField
                  ? 'border-green-400 bg-green-50/90 cursor-not-allowed text-green-800 font-medium'
                  : isInvalid
                    ? 'border-red-500 bg-red-50/90 focus:ring-red-500 focus:border-red-500 animate-pulse'
                    : 'border-blue-400 bg-blue-50/90 focus:ring-blue-500 focus:border-blue-500'
              }`}
              style={{ fontSize: minFontSize }}
            />
          </div>
        );
      
      case 'date':
        return (
          <div 
            key={field.id} 
            style={baseStyle} 
            className="group"
            ref={(el) => { if (el) fieldRefsRef.current.set(field.id, el); }}
          >
            <input
              type="date"
              value={value}
              onChange={(e) => {
                handleFieldChange(documentId, field.id, e.target.value);
                if (isInvalid) setInvalidFields(prev => { const next = new Set(prev); next.delete(field.id); return next; });
              }}
              className={`w-full h-full px-1 border-2 rounded-sm focus:outline-none focus:ring-2 focus:bg-white ${
                isInvalid 
                  ? 'border-red-500 bg-red-50/90 focus:ring-red-500 focus:border-red-500 animate-pulse' 
                  : 'border-purple-400 bg-purple-50/90 focus:ring-purple-500 focus:border-purple-500'
              }`}
              style={{ fontSize: minFontSize }}
            />
          </div>
        );
      
      case 'checkbox':
        // Check if this checkbox is in a single-select group
        const isCheckboxSingleSelect = field.questionGroupName && field.selectionMode === 'single';
        return (
          <div
            key={field.id}
            style={baseStyle}
            className="flex items-center justify-center group"
            ref={(el) => { if (el) fieldRefsRef.current.set(field.id, el); }}
          >
            <input
              type="checkbox"
              checked={value === 'true'}
              onChange={(e) => {
                const newValue = e.target.checked ? 'true' : 'false';
                // For single-select checkbox groups, uncheck others when checking one
                if (isCheckboxSingleSelect && e.target.checked && currentDocument) {
                  const groupFields = currentDocument.fields.filter(
                    f => f.questionGroupName === field.questionGroupName && f.fieldType === 'checkbox'
                  );
                  groupFields.forEach(f => {
                    handleFieldChange(documentId, f.id, f.id === field.id ? 'true' : 'false');
                  });
                } else {
                  handleFieldChange(documentId, field.id, newValue);
                }
              }}
              className="w-4 h-4 border-2 border-green-500 rounded cursor-pointer accent-green-600"
            />
          </div>
        );
      
      case 'radio':
        // Check if this radio button is in a multi-select group
        const isRadioMultiSelect = field.questionGroupName && field.selectionMode === 'multi';
        return (
          <div
            key={field.id}
            style={baseStyle}
            className="flex items-center justify-center"
            ref={(el) => { if (el) fieldRefsRef.current.set(field.id, el); }}
          >
            <input
              type={isRadioMultiSelect ? "checkbox" : "radio"}
              name={isRadioMultiSelect ? undefined : `${documentId}-${field.questionGroupName || field.id}`}
              checked={value === 'true'}
              onChange={(e) => {
                // For multi-select radio groups, behave like checkboxes (toggle individually)
                if (isRadioMultiSelect) {
                  handleFieldChange(documentId, field.id, e.target.checked ? 'true' : 'false');
                } else {
                  // For single-select radio buttons in a group, uncheck others
                  if (field.questionGroupName && currentDocument) {
                    const groupFields = currentDocument.fields.filter(
                      f => f.questionGroupName === field.questionGroupName && f.fieldType === 'radio'
                    );
                    groupFields.forEach(f => {
                      handleFieldChange(documentId, f.id, f.id === field.id ? 'true' : 'false');
                    });
                  } else {
                    handleFieldChange(documentId, field.id, 'true');
                  }
                }
              }}
              className={`w-4 h-4 border-2 cursor-pointer ${isRadioMultiSelect ? 'border-orange-500 rounded accent-orange-600' : 'border-orange-500 accent-orange-600'}`}
            />
          </div>
        );
      
      case 'signature':
      case 'initials':
        const signatureData = response?.signatureData;
        const isSignatureField = field.fieldType === 'signature';
        const adoptedData = isSignatureField ? adoptedSignature : adoptedInitials;
        
        // Handler to open adoption modal
        const handleSignatureClick = () => {
          setPendingSignatureField({ documentId, fieldId: field.id });
          setSignatureModalType(field.fieldType as 'signature' | 'initials');
          setSignatureModalOpen(true);
        };
        
        // Handler to apply adopted signature
        const handleApplyAdopted = () => {
          if (adoptedData) {
            setResponses(prev => {
              const newResponses = new Map(prev);
              newResponses.set(key, {
                documentId,
                fieldId: field.id,
                signatureData: adoptedData,
              });
              return newResponses;
            });
            // Auto-save signature
            triggerAutoSave(documentId, field.id, null, adoptedData);
          }
        };
        
        return (
          <div 
            key={field.id} 
            style={baseStyle} 
            className="group"
            ref={(el) => { if (el) fieldRefsRef.current.set(field.id, el); }}
          >
            <div className={`relative w-full h-full border-2 bg-white/95 rounded-sm overflow-hidden ${
              isInvalid ? 'border-red-500 animate-pulse ring-2 ring-red-500/50' : 'border-red-400'
            }`}>
              {signatureData ? (
                <div className="relative w-full h-full">
                  <img src={signatureData} alt={isSignatureField ? "Signature" : "Initials"} className="w-full h-full object-contain" />
                  <button
                    onClick={() => clearSignature(documentId, field.id)}
                    className="absolute top-0 right-0 bg-red-500 text-white text-xs px-1 py-0.5 rounded-bl opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    {t('clear', language)}
                  </button>
                </div>
              ) : adoptedData ? (
                // Show option to apply adopted signature or create new
                <div className="flex flex-col items-center justify-center h-full gap-1 p-1">
                  <button
                    onClick={handleApplyAdopted}
                    className="flex items-center gap-1 px-2 py-1 bg-primary text-primary-foreground text-xs rounded hover:bg-primary/90 transition-colors"
                  >
                    <Check className="h-3 w-3" />
                    {isSignatureField ? t('applySignature', language) : t('applyInitials', language)}
                  </button>
                  <button
                    onClick={handleSignatureClick}
                    className="text-xs text-muted-foreground hover:text-foreground underline"
                  >
                    Create new
                  </button>
                </div>
              ) : (
                // No adopted signature yet - show adoption prompt
                <button
                  onClick={handleSignatureClick}
                  className="w-full h-full flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-foreground hover:bg-gray-50 transition-colors"
                >
                  <PenTool className="h-4 w-4" />
                  <span className="text-xs">{isSignatureField ? t('clickToSign', language) : t('clickToInitial', language)}</span>
                </button>
              )}
            </div>
          </div>
        );

      case 'upload':
        const uploadKey = `${documentId}-${field.id}`;
        const fieldUploads = uploadedFiles.get(uploadKey) || [];
        const acceptedTypes: string[] = field.acceptedFileTypes
          ? (typeof field.acceptedFileTypes === 'string'
              ? JSON.parse(field.acceptedFileTypes)
              : field.acceptedFileTypes)
          : ['application/pdf', 'image/jpeg', 'image/png'];
        const maxFileSize = field.maxFileSize || 10485760; // 10MB default
        const maxFiles = field.maxFiles || 5;
        const canAddMore = fieldUploads.length < maxFiles;
        const isUploadRequired = field.isRequired && fieldUploads.length === 0;

        const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
          const files = e.target.files;
          if (!files || files.length === 0) return;

          const newFiles: UploadedFile[] = [];

          for (let i = 0; i < files.length; i++) {
            const file = files[i];

            // Validate file type
            if (!acceptedTypes.includes(file.type)) {
              toast.error(`${file.name}: Invalid file type. Accepted: ${acceptedTypes.map(t => t.split('/')[1]).join(', ')}`);
              continue;
            }

            // Validate file size
            if (file.size > maxFileSize) {
              toast.error(`${file.name}: File too large. Max size: ${Math.round(maxFileSize / 1024 / 1024)}MB`);
              continue;
            }

            // Check max files limit
            if (fieldUploads.length + newFiles.length >= maxFiles) {
              toast.error(`Maximum ${maxFiles} files allowed`);
              break;
            }

            newFiles.push({
              fieldId: field.id,
              documentId,
              file,
              fileName: file.name,
              fileSize: file.size,
              mimeType: file.type,
              isUploading: true,
              uploadProgress: 0,
            });
          }

          if (newFiles.length === 0) return;

          // Add files to state and trigger upload
          setUploadedFiles(prev => {
            const current = prev.get(uploadKey) || [];
            const newMap = new Map(prev);
            newMap.set(uploadKey, [...current, ...newFiles]);
            return newMap;
          });

          // Upload each file
          for (const uploadFile of newFiles) {
            try {
              await uploadPatientFile(uploadFile, uploadKey);
            } catch (err) {
              console.error('Upload failed:', err);
            }
          }

          // Reset input
          e.target.value = '';
        };

        const handleRemoveFile = (fileIndex: number) => {
          setUploadedFiles(prev => {
            const current = prev.get(uploadKey) || [];
            const newMap = new Map(prev);
            newMap.set(uploadKey, current.filter((_, i) => i !== fileIndex));
            return newMap;
          });
          // TODO: Call API to remove file from S3 if already uploaded
        };

        const getFileIcon = (mimeType: string) => {
          if (mimeType.startsWith('image/')) {
            return <ImageIcon className="h-4 w-4 text-blue-500" />;
          }
          return <File className="h-4 w-4 text-red-500" />;
        };

        const formatFileSize = (bytes: number) => {
          if (bytes < 1024) return `${bytes} B`;
          if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
          return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
        };

        return (
          <div
            key={field.id}
            style={{
              ...baseStyle,
              minHeight: Math.max(baseStyle.height as number, 80),
            }}
            ref={(el) => { if (el) fieldRefsRef.current.set(field.id, el); }}
          >
            <div className={`relative w-full h-full border-2 bg-white/95 rounded-sm p-2 overflow-hidden flex flex-col ${
              isUploadRequired && isInvalid ? 'border-red-500 animate-pulse ring-2 ring-red-500/50' : 'border-emerald-500'
            }`}>
              {/* Hidden file input */}
              <input
                ref={(el) => { if (el) fileInputRefs.current.set(field.id, el); }}
                type="file"
                multiple={maxFiles > 1}
                accept={acceptedTypes.join(',')}
                onChange={handleFileSelect}
                className="hidden"
              />

              {/* Upload button or file list */}
              {fieldUploads.length === 0 ? (
                <button
                  onClick={() => fileInputRefs.current.get(field.id)?.click()}
                  className="flex-1 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-foreground hover:bg-emerald-50 transition-colors rounded"
                >
                  <Upload className="h-5 w-5" />
                  <span className="text-xs font-medium">{field.label || t('uploadFiles', language)}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {acceptedTypes.map(t => t.split('/')[1].toUpperCase()).join(', ')} • Max {Math.round(maxFileSize / 1024 / 1024)}MB
                  </span>
                </button>
              ) : (
                <div className="flex-1 flex flex-col gap-1 overflow-y-auto">
                  {/* File list */}
                  {fieldUploads.map((upload, idx) => (
                    <div key={idx} className="flex items-center gap-2 p-1 bg-gray-50 rounded text-xs">
                      {getFileIcon(upload.mimeType)}
                      <span className="flex-1 truncate">{upload.fileName}</span>
                      <span className="text-muted-foreground">{formatFileSize(upload.fileSize)}</span>
                      {upload.isUploading ? (
                        <Loader2 className="h-3 w-3 animate-spin text-emerald-500" />
                      ) : upload.error ? (
                        <XCircle className="h-3 w-3 text-red-500" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                      )}
                      <button
                        onClick={() => handleRemoveFile(idx)}
                        className="p-0.5 hover:bg-red-100 rounded"
                      >
                        <Trash2 className="h-3 w-3 text-red-500" />
                      </button>
                    </div>
                  ))}

                  {/* Add more button */}
                  {canAddMore && (
                    <button
                      onClick={() => fileInputRefs.current.get(field.id)?.click()}
                      className="flex items-center justify-center gap-1 p-1 text-xs text-emerald-600 hover:bg-emerald-50 rounded"
                    >
                      <Upload className="h-3 w-3" />
                      Add more ({fieldUploads.length}/{maxFiles})
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  // Get fields for a specific page
  const getFieldsForPage = (pageNum: number) => {
    if (!currentDocument) return [];
    return currentDocument.fields.filter(f => f.pageNumber === pageNum);
  };

  // Check if a specific page has prefilled fields (demographic auto-fill, default checked, or signing date)
  const pageHasPrefilledFields = (pageNum: number) => {
    if (!currentDocument) return false;
    const pageFields = currentDocument.fields.filter(f => f.pageNumber === pageNum);
    return pageFields.some(field =>
      field.demographicType !== 'none' ||
      field.defaultChecked ||
      field.defaultToSigningDate
    );
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-200">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
          <p className="mt-4 text-muted-foreground">{t('loadingForms', language)}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-200">
        <Card className="max-w-md w-full mx-4">
          <CardContent className="pt-6 text-center">
            <AlertCircle className="h-12 w-12 mx-auto text-destructive mb-4" />
            <h2 className="text-xl font-semibold mb-2">{t('unableToLoadForms', language)}</h2>
            <p className="text-muted-foreground">
              {error.message === 'Form session has expired' 
                ? t('formLinkExpired', language)
                : t('formLinkInvalid', language)}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isCompleted) {
    return <CompletedFormsDownload token={token || ''} language={language} />;
  }

  if (!currentDocument) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-200">
        <Card className="max-w-md w-full mx-4">
          <CardContent className="pt-6 text-center">
            <AlertCircle className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h2 className="text-xl font-semibold mb-2">{t('noFormsFound', language)}</h2>
            <p className="text-muted-foreground">
              {t('noFormsToComplete', language)}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Check if any document has signature or initials fields
  const hasSignatureFields = sessionData?.documents.some(doc => 
    doc.fields.some((f: any) => f.fieldType === 'signature')
  );
  const hasInitialsFields = sessionData?.documents.some(doc => 
    doc.fields.some((f: any) => f.fieldType === 'initials')
  );
  
  // Also need adoption for prefilled documents (to capture initials for page review)
  const hasPrefilledFields = sessionData?.hasPrefilledFields || false;
  
  // Need adoption if there are signature/initials fields OR if there are prefilled fields requiring page initials
  const needsAdoption = hasSignatureFields || hasInitialsFields || hasPrefilledFields;

  // Show upfront adoption screen (DocuSign-style)
  if (showAdoptionScreen && needsAdoption) {
    // Calculate patient age to determine if they're an adult (18+)
    const patientDob = sessionData?.patient?.dateOfBirth ? new Date(sessionData.patient.dateOfBirth) : null;
    const today = new Date();
    const patientAge = patientDob ? Math.floor((today.getTime() - patientDob.getTime()) / (365.25 * 24 * 60 * 60 * 1000)) : 0;
    const isAdult = patientAge >= 18;
    
    // Only pre-fill name for adults (18+), leave blank for minors (parent/guardian will sign)
    const patientName = (isAdult && sessionData?.patient) 
      ? `${sessionData.patient.firstName} ${sessionData.patient.lastName}` 
      : '';
    const patientInitials = (isAdult && sessionData?.patient) 
      ? `${sessionData.patient.firstName?.charAt(0) || ''}${sessionData.patient.lastName?.charAt(0) || ''}`.toUpperCase()
      : '';

    return (
      <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white flex flex-col">
        {/* Header */}
        <div className="bg-white border-b shadow-sm">
          <div className="container max-w-2xl py-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                <PenTool className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h1 className="text-lg font-semibold">{sessionData?.group.name}</h1>
                <p className="text-sm text-muted-foreground">
                  {language === 'es' ? 'Preparación de firma' : 'Signature Setup'}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 flex items-center justify-center p-4">
          <Card className="max-w-lg w-full">
            <CardContent className="pt-6">
              {adoptionStep === 'welcome' && (
                <div className="text-center space-y-6">
                  <div className="h-20 w-20 rounded-full bg-blue-100 flex items-center justify-center mx-auto">
                    <FileText className="h-10 w-10 text-blue-600" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-semibold mb-2">
                      {language === 'es' ? '¡Bienvenido!' : 'Welcome!'}
                    </h2>
                    <p className="text-muted-foreground">
                      {language === 'es' 
                        ? `Hola ${patientName}, antes de comenzar a completar sus formularios, necesitamos configurar su firma electrónica.`
                        : `Hi ${patientName}, before you begin filling out your forms, we need to set up your electronic signature.`}
                    </p>
                  </div>
                  {/* Pre-fill disclosure notice - shown before forms */}
                  {hasPrefilledFields && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-left mb-4">
                      <div className="flex items-start gap-3">
                        <Info className="h-5 w-5 text-blue-600 flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm text-blue-800 font-medium">
                            {t('prefilledNoticeTitle', language)}
                          </p>
                          <p className="text-xs text-blue-700 mt-1">
                            {t('prefilledNoticeDescription', language)}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="bg-gray-50 rounded-lg p-4 text-left">
                    <h3 className="font-medium mb-2">
                      {language === 'es' ? 'Lo que necesitará:' : 'What you\'ll need:'}
                    </h3>
                    <ul className="space-y-2 text-sm text-muted-foreground">
                      {hasSignatureFields && (
                        <li className="flex items-center gap-2">
                          <Check className="h-4 w-4 text-green-500" />
                          {language === 'es' ? 'Su firma electrónica' : 'Your electronic signature'}
                        </li>
                      )}
                      {(hasInitialsFields || hasPrefilledFields) && (
                        <li className="flex items-center gap-2">
                          <Check className="h-4 w-4 text-green-500" />
                          {language === 'es' ? 'Sus iniciales (para confirmar revisión de datos)' : 'Your initials (to confirm data review)'}
                        </li>
                      )}
                    </ul>
                  </div>
                  <Button 
                    size="lg" 
                    className="w-full"
                    onClick={() => setAdoptionStep(hasSignatureFields ? 'signature' : 'initials')}
                  >
                    {language === 'es' ? 'Comenzar' : 'Get Started'}
                    <ChevronRight className="h-4 w-4 ml-2" />
                  </Button>
                </div>
              )}

              {adoptionStep === 'signature' && (
                <div className="space-y-6">
                  <div className="text-center">
                    <div className="inline-flex items-center gap-2 bg-blue-100 text-blue-700 px-3 py-1 rounded-full text-sm mb-4">
                      {language === 'es' ? 'Paso 1 de' : 'Step 1 of'} {(hasInitialsFields || hasPrefilledFields) ? '2' : '1'}
                    </div>
                    <h2 className="text-xl font-semibold mb-2">
                      {language === 'es' ? 'Crear su firma' : 'Create Your Signature'}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {language === 'es' 
                        ? 'Esta firma se usará en todos los campos de firma de sus formularios.'
                        : 'This signature will be used for all signature fields in your forms.'}
                    </p>
                  </div>
                  
                  <SignatureAdoptionModal
                    isOpen={true}
                    onClose={() => {}}
                    onAdopt={(signatureData) => {
                      setAdoptedSignature(signatureData);
                      if (hasInitialsFields || hasPrefilledFields) {
                        setAdoptionStep('initials');
                      } else {
                        setAdoptionStep('ready');
                      }
                    }}
                    type="signature"
                    patientName={patientName}
                    language={language}
                    embedded={true}
                  />
                </div>
              )}

              {adoptionStep === 'initials' && (
                <div className="space-y-6">
                  <div className="text-center">
                    <div className="inline-flex items-center gap-2 bg-blue-100 text-blue-700 px-3 py-1 rounded-full text-sm mb-4">
                      {language === 'es' ? 'Paso' : 'Step'} {hasSignatureFields ? '2 of 2' : '1 of 1'}
                    </div>
                    <h2 className="text-xl font-semibold mb-2">
                      {language === 'es' ? 'Crear sus iniciales' : 'Create Your Initials'}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {language === 'es' 
                        ? (hasPrefilledFields 
                            ? 'Estas iniciales se usarán para confirmar que ha revisado la información prellenada en cada página.'
                            : 'Estas iniciales se usarán en todos los campos de iniciales de sus formularios.')
                        : (hasPrefilledFields
                            ? 'These initials will be used to confirm you have reviewed the pre-filled information on each page.'
                            : 'These initials will be used for all initials fields in your forms.')}
                    </p>
                  </div>
                  
                  <SignatureAdoptionModal
                    isOpen={true}
                    onClose={() => {}}
                    onAdopt={(initialsData) => {
                      setAdoptedInitials(initialsData);
                      setAdoptionStep('ready');
                    }}
                    type="initials"
                    patientName={patientName}
                    language={language}
                    embedded={true}
                  />
                </div>
              )}

              {adoptionStep === 'ready' && (
                <div className="text-center space-y-6">
                  <div className="h-20 w-20 rounded-full bg-green-100 flex items-center justify-center mx-auto">
                    <Check className="h-10 w-10 text-green-600" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-semibold mb-2">
                      {language === 'es' ? '¡Todo listo!' : 'You\'re All Set!'}
                    </h2>
                    <p className="text-muted-foreground">
                      {language === 'es' 
                        ? 'Su firma electrónica ha sido configurada. Ahora puede comenzar a completar sus formularios.'
                        : 'Your electronic signature has been set up. You can now begin filling out your forms.'}
                    </p>
                  </div>
                  
                  {/* Preview adopted signature/initials */}
                  <div className="bg-gray-50 rounded-lg p-4 space-y-3">
                    {adoptedSignature && (
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">
                          {language === 'es' ? 'Su firma:' : 'Your signature:'}
                        </span>
                        <img src={adoptedSignature} alt="Signature" className="h-10 max-w-[150px] object-contain" />
                      </div>
                    )}
                    {adoptedInitials && (
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">
                          {language === 'es' ? 'Sus iniciales:' : 'Your initials:'}
                        </span>
                        <img src={adoptedInitials} alt="Initials" className="h-8 max-w-[80px] object-contain" />
                      </div>
                    )}
                  </div>
                  
                  <Button 
                    size="lg" 
                    className="w-full"
                    onClick={() => {
                      // Save adoption to database before proceeding
                      saveAdoptionMutation.mutate({
                        token: token || '',
                        adoptedSignature: adoptedSignature || undefined,
                        adoptedInitials: adoptedInitials || undefined,
                      });
                      
                      // Note: Page initials are NOT auto-filled - user must tap each page to apply their initials
                      
                      setShowAdoptionScreen(false);
                    }}
                  >
                    {language === 'es' ? 'Comenzar formularios' : 'Start Filling Forms'}
                    <ChevronRight className="h-4 w-4 ml-2" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Footer */}
        <div className="bg-white border-t py-4">
          <div className="container max-w-2xl text-center text-xs text-muted-foreground">
            {language === 'es' 
              ? 'Al continuar, acepta que su firma electrónica es legalmente vinculante.'
              : 'By continuing, you agree that your electronic signature is legally binding.'}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-300 flex flex-col">
      {/* Header - Mobile optimized */}
      <div className="bg-white border-b shadow-sm sticky top-0 z-50">
        <div className="container max-w-6xl py-2 md:py-3 px-2 md:px-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <h1 className="text-base md:text-lg font-semibold truncate">{sessionData?.group.name}</h1>
                <p className="text-xs md:text-sm text-muted-foreground truncate">
                  {isMobile 
                    ? `${currentDocIndex + 1}/${totalDocuments}: ${currentDocument.name.slice(0, 20)}${currentDocument.name.length > 20 ? '...' : ''}`
                    : t('documentOf', language, { current: currentDocIndex + 1, total: totalDocuments, name: currentDocument.name })}
                </p>
              </div>
              {/* Mobile save status - compact */}
              <div className="md:hidden flex items-center gap-2">
                {saveStatus === 'saving' && <Loader2 className="h-4 w-4 animate-spin text-blue-500" />}
                {saveStatus === 'saved' && <CheckCircle2 className="h-4 w-4 text-green-500" />}
                {saveStatus === 'error' && <XCircle className="h-4 w-4 text-red-500" />}
                <span className="text-xs font-medium">{Math.round(progress)}%</span>
              </div>
            </div>
            {/* Desktop save status and progress */}
            <div className="hidden md:flex items-center gap-4">
              <div className="flex items-center gap-1.5 text-sm">
                {saveStatus === 'saving' && (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                    <span className="text-blue-600">{t('saving', language)}</span>
                  </>
                )}
                {saveStatus === 'saved' && (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                    <span className="text-green-600">{t('saved', language)}</span>
                  </>
                )}
                {saveStatus === 'error' && (
                  <>
                    <XCircle className="h-4 w-4 text-red-500" />
                    <span className="text-red-600">{t('saveFailed', language)}</span>
                  </>
                )}
                {saveStatus === 'idle' && lastSavedAt && (
                  <>
                    <Clock className="h-4 w-4 text-muted-foreground" />
                    <span className="text-muted-foreground">{t('lastSaved', language, { time: formatTimeWithTzLA(lastSavedAt) })}</span>
                  </>
                )}
              </div>
              <Progress value={progress} className="w-32 h-2" />
              <span className="text-sm text-muted-foreground">{Math.round(progress)}%</span>
            </div>
            {/* Mobile progress bar - full width */}
            <Progress value={progress} className="md:hidden w-full h-1.5" />
          </div>
        </div>
      </div>

      {/* Pre-fill Disclosure Notice - Now shown in welcome screen before forms */}

      {/* Document Navigation - Mobile optimized */}
      <div className="bg-white border-b">
        <div className="container max-w-6xl py-1.5 md:py-2 px-2 md:px-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
            {/* Document tabs - scrollable on mobile */}
            <div className="flex gap-1.5 md:gap-2 overflow-x-auto pb-1 -mx-2 px-2 md:mx-0 md:px-0">
              {sessionData?.documents.map((doc, idx) => (
                <Button
                  key={doc.id}
                  variant={idx === currentDocIndex ? "default" : "outline"}
                  size="sm"
                  className="flex-shrink-0 h-8 md:h-9 px-2 md:px-3"
                  onClick={() => setCurrentDocIndex(idx)}
                >
                  <FileText className="h-3 w-3 mr-1" />
                  {idx + 1}
                </Button>
              ))}
            </div>
            
            {/* Page and Zoom controls - compact on mobile */}
            <div className="flex items-center justify-between md:justify-end gap-2 md:gap-4">
              {/* Page navigation */}
              {totalPages > 1 && (
                <div className="flex items-center gap-0.5 md:gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0"
                    onClick={() => scrollToPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="text-xs min-w-[50px] md:min-w-[60px] text-center">
                    {isMobile ? `${currentPage}/${totalPages}` : t('pageOf', language, { current: currentPage, total: totalPages })}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0"
                    onClick={() => scrollToPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage === totalPages}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
              
              {/* Zoom controls */}
              <div className="flex items-center gap-0.5 md:gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  onClick={() => {
                    // Use zoomOut to maintain relative position
                    transformWrapperRef.current?.zoomOut(0.1, 200);
                  }}
                >
                  <ZoomOut className="h-4 w-4" />
                </Button>
                <span className="text-xs w-8 md:w-10 text-center">{Math.round(zoom * 100)}%</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  onClick={() => {
                    // Use zoomIn to maintain relative position
                    transformWrapperRef.current?.zoomIn(0.1, 200);
                  }}
                >
                  <ZoomIn className="h-4 w-4" />
                </Button>
                {/* Center button for mobile */}
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => {
                    if (pageDimensions.length > 0) {
                      const firstPageWidth = pageDimensions[0]?.width || 612;
                      // Use full container width for fit-to-width (no padding)
                      const fitZoom = Math.max(0.3, Math.min(1.5, containerWidth / firstPageWidth));
                      // Calculate horizontal centering position
                      const scaledContentWidth = firstPageWidth * fitZoom;
                      const horizontalOffset = Math.max(0, (containerWidth - scaledContentWidth) / 2);
                      // Use setTransform to fit width and position at top (Y=0)
                      transformWrapperRef.current?.setTransform(horizontalOffset, 0, fitZoom, 200);
                    }
                  }}
                  title={language === 'es' ? 'Centrar' : 'Center'}
                >
                  {isMobile ? (language === 'es' ? 'Centrar' : 'Center') : <RotateCcw className="h-3 w-3" />}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Document Viewer with Overlaid Fields - Mobile optimized */}
      <div 
        className="flex-1 overflow-hidden p-1 md:p-4" 
        ref={scrollContainerRef}
      >
        {isLoadingPdf ? (
          <div className="flex items-center justify-center h-64">
            <div className="text-center">
              <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary mb-2" />
              <p className="text-sm text-muted-foreground">Loading document...</p>
            </div>
          </div>
        ) : pdfError ? (
          <div className="flex items-center justify-center h-64">
            <div className="text-center text-destructive">
              <AlertCircle className="h-8 w-8 mx-auto mb-2" />
              <p>{pdfError}</p>
            </div>
          </div>
        ) : (
          // PDF pages with react-zoom-pan-pinch for proper mobile zoom/pan
          <TransformWrapper
            key={`${currentDocIndex}-${initialScale}-${initialPositionX}`}
            ref={transformWrapperRef}
            initialScale={initialScale}
            initialPositionX={initialPositionX}
            initialPositionY={0}
            minScale={0.3}
            maxScale={2}
            centerOnInit={false}
            limitToBounds={false}
            centerZoomedOut={false}
            alignmentAnimation={{ sizeX: 0, sizeY: 0 }}
            panning={{ velocityDisabled: false, excluded: ['input', 'textarea', 'select', 'button', 'label'] }}
            pinch={{ disabled: false }}
            wheel={{ disabled: false, step: 0.1 }}
            onTransformed={handleZoomChange}
            onPanningStop={handlePanningStop}
            onPinchingStop={handlePanningStop}
            doubleClick={{ disabled: false, mode: 'toggle' }}
          >
            <TransformComponent
              wrapperStyle={{
                width: '100%',
                height: '100%',
              }}
              contentStyle={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: PAGE_GAP,
                padding: '0 8px',
              }}
            >
            {pageDimensions.map((dim, index) => {
              const pageNum = index + 1;
              const pageFields = getFieldsForPage(pageNum);
              // Check if THIS specific page needs the initials banner
              const showInitialsBanner = currentDocument.hasPrefilledFields && !currentDocument.isConsent && pageHasPrefilledFields(pageNum);

              return (
                // Page wrapper - zoom/pan handled by TransformWrapper
                <div
                  key={pageNum}
                  className="relative"
                  style={{
                    width: dim.width,
                    height: dim.height + (showInitialsBanner ? 50 : 0),
                    marginBottom: showInitialsBanner ? 10 : 0,
                  }}
                >
                  {/* Page content container */}
                  <div
                    ref={(el) => {
                      if (el) pageRefsRef.current.set(pageNum, el);
                    }}
                    className="relative bg-white shadow-xl"
                    style={{
                      width: dim.width,
                      height: dim.height,
                    }}
                  >
                  {/* Page number indicator */}
                  <div className="absolute -top-6 left-0 text-xs text-muted-foreground">
                    Page {pageNum}
                  </div>
                  
                  {/* Canvas for PDF rendering - pointer-events:none so clicks pass through to form fields */}
                  <canvas
                    ref={(el) => {
                      if (el) canvasRefsRef.current.set(pageNum, el);
                    }}
                    className="absolute top-0 left-0 pointer-events-none"
                  />
                  
                  {/* Loading placeholder - pointer-events:none so it doesn't block form field clicks */}
                  {!renderedPages.has(pageNum) && (
                    <div className="absolute inset-0 flex items-center justify-center bg-gray-50 pointer-events-none">
                      <div className="animate-pulse text-sm text-muted-foreground">
                        {t('loadingPage', language, { page: pageNum })}
                      </div>
                    </div>
                  )}
                  
                  {/* Overlaid Form Fields for this page */}
                  {pageFields.map(field => renderFieldInput(field, currentDocument.id))}
                  </div>
                  
                  {/* Page initials requirement for pre-filled documents */}
                  {/* Skip initials requirement for consent documents and pages without pre-filled fields */}
                  {currentDocument.hasPrefilledFields && !currentDocument.isConsent && pageHasPrefilledFields(pageNum) && (
                    <div 
                      className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-3 bg-amber-50 border-2 border-amber-400 rounded-xl px-8 py-4 shadow-xl"
                      style={{ 
                        zIndex: 100,
                        top: dim.height, // Position at bottom edge of page, then -translate-y-1/2 centers it
                        minWidth: '280px',
                      }}
                    >
                      <span className="text-base font-semibold text-amber-800">{t('iHaveReviewedPage', language)} {pageNum}</span>
                      {pageInitials.get(`${currentDocument.id}-${pageNum}`) ? (
                        // Show the applied initials (as image if base64, or text)
                        <div className="flex items-center gap-3">
                          {pageInitials.get(`${currentDocument.id}-${pageNum}`)?.startsWith('data:image') ? (
                            <img 
                              src={pageInitials.get(`${currentDocument.id}-${pageNum}`)} 
                              alt="Initials" 
                              className="h-14 w-auto"
                            />
                          ) : (
                            <span className="font-bold text-xl text-amber-900">
                              {pageInitials.get(`${currentDocument.id}-${pageNum}`)}
                            </span>
                          )}
                          <button
                            onClick={() => {
                              const newInitials = new Map(pageInitials);
                              newInitials.delete(`${currentDocument.id}-${pageNum}`);
                              setPageInitials(newInitials);
                              // Save to database (null to clear)
                              if (token) {
                                savePageInitialMutation.mutate({
                                  token,
                                  documentId: currentDocument.id,
                                  pageNum,
                                  initialData: null,
                                });
                              }
                            }}
                            className="text-amber-600 hover:text-amber-800 text-base ml-2"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        // Show tap-to-initial button
                        <button
                          onClick={() => {
                            const currentAdoptedInitials = adoptedInitials || sessionData?.adoptedInitials;
                            if (currentAdoptedInitials) {
                              const newInitials = new Map(pageInitials);
                              newInitials.set(`${currentDocument.id}-${pageNum}`, currentAdoptedInitials);
                              setPageInitials(newInitials);
                              // Save to database
                              if (token) {
                                savePageInitialMutation.mutate({
                                  token,
                                  documentId: currentDocument.id,
                                  pageNum,
                                  initialData: currentAdoptedInitials,
                                });
                              }
                            } else {
                              toast.error('Please complete the adoption screen first');
                            }
                          }}
                          className="px-8 py-3 text-lg font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-xl transition-colors shadow-lg"
                        >
                          Tap to Initial
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            </TransformComponent>
          </TransformWrapper>
        )}
      </div>

      {/* Footer Navigation - Mobile optimized */}
      <div className="bg-white border-t shadow-lg sticky bottom-0 safe-area-inset-bottom">
        <div className="container max-w-6xl py-3 md:py-4 px-2 md:px-4">
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="outline"
              onClick={handlePrevious}
              disabled={currentDocIndex === 0}
              className="flex-1 md:flex-none h-10 md:h-11"
            >
              <ChevronLeft className="h-4 w-4 md:mr-2" />
              <span className="hidden md:inline">{t('previousDocument', language)}</span>
              <span className="md:hidden">{language === 'es' ? 'Anterior' : 'Back'}</span>
            </Button>
            
            {currentDocIndex === totalDocuments - 1 ? (
              <Button 
                onClick={handleSubmit} 
                disabled={isSubmitting} 
                className="flex-1 md:flex-none h-10 md:h-11 text-sm md:text-base"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 md:mr-2 animate-spin" />
                    <span className="hidden md:inline">{t('submitting', language)}</span>
                    <span className="md:hidden">{language === 'es' ? 'Enviando...' : 'Submitting...'}</span>
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4 md:mr-2" />
                    <span className="hidden md:inline">{t('submitAllForms', language)}</span>
                    <span className="md:hidden">{language === 'es' ? 'Enviar' : 'Submit'}</span>
                  </>
                )}
              </Button>
            ) : (
              <Button 
                onClick={handleNext} 
                className="flex-1 md:flex-none h-10 md:h-11 text-sm md:text-base"
              >
                <span className="hidden md:inline">{t('nextDocument', language)}</span>
                <span className="md:hidden">{language === 'es' ? 'Siguiente' : 'Next'}</span>
                <ChevronRight className="h-4 w-4 md:ml-2" />
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Signature Adoption Modal */}
      <SignatureAdoptionModal
        isOpen={signatureModalOpen}
        onClose={() => {
          setSignatureModalOpen(false);
          setPendingSignatureField(null);
        }}
        onAdopt={(signatureData) => {
          // Store the adopted signature/initials for reuse
          if (signatureModalType === 'signature') {
            setAdoptedSignature(signatureData);
          } else {
            setAdoptedInitials(signatureData);
          }
          
          // Apply to the pending field
          if (pendingSignatureField) {
            const key = getResponseKey(pendingSignatureField.documentId, pendingSignatureField.fieldId);
            setResponses(prev => {
              const newResponses = new Map(prev);
              newResponses.set(key, {
                documentId: pendingSignatureField.documentId,
                fieldId: pendingSignatureField.fieldId,
                signatureData,
              });
              return newResponses;
            });
          }
        }}
        type={signatureModalType}
        patientName={sessionData?.patient ? `${sessionData.patient.firstName} ${sessionData.patient.lastName}` : ''}
        language={language}
      />
    </div>
  );
}
