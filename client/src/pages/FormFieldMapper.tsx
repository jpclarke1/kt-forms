import { useState, useRef, useEffect, useCallback } from "react";
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
// FormFieldMapper is a full-page editor - no DashboardLayout
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { VALIDATION_PRESETS, getPresetOptions, validateField } from "@/../../shared/validation";
import * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  Type,
  CheckSquare,
  Circle,
  PenTool,
  Calendar,
  Edit2,
  Layers,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  FileText,
  Hash,
  Phone,
  CreditCard,
  User,
  Baby,
  Check,
  Copy,
  Group,
  Ungroup,
  ExternalLink,
  Upload
} from "lucide-react";

// Set the worker source - use unpkg CDN which is more reliable
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

type FieldType = 'text' | 'checkbox' | 'radio' | 'signature' | 'date' | 'initials' | 'number' | 'phone' | 'ssn' | 'button' | 'upload';

type DemographicType = 'none' | 'patient_full_name' | 'patient_first_name' | 'patient_last_name' | 'patient_dob' | 'patient_gender';

const VALID_DEMOGRAPHIC_TYPES: DemographicType[] = ['none', 'patient_full_name', 'patient_first_name', 'patient_last_name', 'patient_dob', 'patient_gender'];

// Helper to validate demographicType before sending to server
const getValidDemographicType = (value: any): DemographicType | undefined => {
  if (!value || value === 'none') return undefined;
  if (VALID_DEMOGRAPHIC_TYPES.includes(value)) return value;
  console.warn(`Invalid demographicType value: "${value}", defaulting to undefined`);
  return undefined;
};

type SelectionMode = 'single' | 'multi';

interface Field {
  id?: number;
  fieldType: FieldType;
  fieldName: string;
  label: string;
  placeholder: string;
  questionGroupName: string; // For grouping radio/checkbox options (controls selection mode)
  scoringGroupName?: string; // For grouping questions for score aggregation
  pageNumber: number;
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  fontSize: number;
  isRequired: boolean;
  defaultValue: string;
  sortOrder: number;
  // Autofill options
  defaultToSigningDate: boolean;
  defaultChecked: boolean;
  demographicType: DemographicType;
  // Selection mode for radio/checkbox groups
  selectionMode?: SelectionMode;
  // Validation
  validationPattern?: string;
  // Visual grouping (for moving fields together in editor)
  visualGroupId?: string;
  // Scoring
  scoreValue?: number | null;
  // Button link URL
  linkUrl?: string;
  // Upload field options
  acceptedFileTypes?: string[]; // e.g. ["application/pdf", "image/jpeg", "image/png"]
  maxFileSize?: number; // Max file size in bytes
  maxFiles?: number; // Max number of files allowed
}

type ScoringMethod = 'sum' | 'average' | 'max' | 'min' | 'count';

interface ScoringRange {
  min: number;
  max: number;
  label: string;
}

interface ScoringConfig {
  scoringGroupName: string;
  scoringEnabled: boolean;
  scoringMethod: ScoringMethod;
  scoreOutputFieldName: string | null;
  interpretationOutputFieldName: string | null;
  scoringRanges: ScoringRange[];
}

interface PageDimension {
  width: number;
  height: number;
}

const FIELD_TYPES: { type: FieldType; label: string; icon: React.ReactNode; defaultSize: { width: number; height: number }; category: string }[] = [
  { type: 'text', label: 'Text Field', icon: <Type className="h-4 w-4" />, defaultSize: { width: 200, height: 24 }, category: 'input' },
  { type: 'number', label: 'Number Field', icon: <Hash className="h-4 w-4" />, defaultSize: { width: 120, height: 24 }, category: 'input' },
  { type: 'date', label: 'Date Field', icon: <Calendar className="h-4 w-4" />, defaultSize: { width: 120, height: 24 }, category: 'input' },
  { type: 'phone', label: 'Phone Number', icon: <Phone className="h-4 w-4" />, defaultSize: { width: 140, height: 24 }, category: 'input' },
  { type: 'ssn', label: 'SSN Field', icon: <CreditCard className="h-4 w-4" />, defaultSize: { width: 120, height: 24 }, category: 'input' },
  { type: 'checkbox', label: 'Checkbox', icon: <CheckSquare className="h-4 w-4" />, defaultSize: { width: 10, height: 10 }, category: 'selection' },
  { type: 'radio', label: 'Radio Button', icon: <Circle className="h-4 w-4" />, defaultSize: { width: 10, height: 10 }, category: 'selection' },
  { type: 'signature', label: 'Signature', icon: <PenTool className="h-4 w-4" />, defaultSize: { width: 200, height: 50 }, category: 'signature' },
  { type: 'initials', label: 'Initials', icon: <Edit2 className="h-4 w-4" />, defaultSize: { width: 60, height: 30 }, category: 'signature' },
  { type: 'button', label: 'Link Button', icon: <ExternalLink className="h-4 w-4" />, defaultSize: { width: 150, height: 32 }, category: 'action' },
  { type: 'upload', label: 'File Upload', icon: <Upload className="h-4 w-4" />, defaultSize: { width: 200, height: 40 }, category: 'action' },
];

const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24];

// Base scale for PDF rendering (higher = better quality)
const BASE_SCALE = 1.5;
// Gap between pages
const PAGE_GAP = 24;
const GRID_SIZE = 5;

// Calculate minimum field height based on font size
const getMinHeightForFont = (fontSize: number) => Math.max(fontSize + 6, 16);

export default function FormFieldMapper() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const documentId = parseInt(id || '0');
  
  const [fields, setFields] = useState<Field[]>([]);
  const [selectedField, setSelectedField] = useState<Field | null>(null);
  const [selectedFieldIndex, setSelectedFieldIndex] = useState<number | null>(null);
  // Multi-select state
  const [selectedFieldIndices, setSelectedFieldIndices] = useState<Set<number>>(new Set());
  const [isMultiSelecting, setIsMultiSelecting] = useState(false);
  const [selectionBox, setSelectionBox] = useState<{ startX: number; startY: number; endX: number; endY: number } | null>(null);
  const [clipboard, setClipboard] = useState<Field[]>([]);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [copyFromDocDialogOpen, setCopyFromDocDialogOpen] = useState(false);
  const [selectedSourceDocId, setSelectedSourceDocId] = useState<number | null>(null);
  const [copyDocSearchQuery, setCopyDocSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [zoom, setZoom] = useState(0.75);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0, fieldX: 0, fieldY: 0 });
  const [resizeStart, setResizeStart] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const [gridSnap, setGridSnap] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  
  // Smart alignment guides state
  const [alignmentGuides, setAlignmentGuides] = useState<{ horizontal: number[]; vertical: number[] }>({ horizontal: [], vertical: [] });
  const SNAP_THRESHOLD = 8; // pixels for alignment snap
  
  // PDF state
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageDimensions, setPageDimensions] = useState<PageDimension[]>([]);
  const [renderedPages, setRenderedPages] = useState<Set<number>>(new Set());
  const [isLoadingPdf, setIsLoadingPdf] = useState(true);
  const [pdfError, setPdfError] = useState<string | null>(null);
  
  // Undo/Redo history
  const [history, setHistory] = useState<Field[][]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [isUndoRedo, setIsUndoRedo] = useState(false);
  const [isDragResizeInProgress, setIsDragResizeInProgress] = useState(false);
  const [fieldsBeforeDrag, setFieldsBeforeDrag] = useState<Field[] | null>(null);
  
  // Selection box state for click-and-drag multi-select
  const [selectionBoxStart, setSelectionBoxStart] = useState<{ x: number; y: number; pageNum: number } | null>(null);
  const [selectionBoxCurrent, setSelectionBoxCurrent] = useState<{ x: number; y: number } | null>(null);
  
  // Validation state
  const [showCustomValidation, setShowCustomValidation] = useState(false);
  const [customValidationPattern, setCustomValidationPattern] = useState('');
  const [validationTestValue, setValidationTestValue] = useState('');
  const [validationTestResult, setValidationTestResult] = useState<{ valid: boolean; error?: string } | null>(null);
  
  // Bulk edit state
  const [showBulkEdit, setShowBulkEdit] = useState(false);
  const [bulkEditFontSize, setBulkEditFontSize] = useState<number | null>(null);
  const [bulkEditRequired, setBulkEditRequired] = useState<boolean | null>(null);
  const [isSelectionActive, setIsSelectionActive] = useState(false);
  const selectionHoldTimerRef = useRef<NodeJS.Timeout | null>(null);
  const mouseDownPosRef = useRef<{ x: number; y: number } | null>(null);
  
  // Pan mode state
  const [isPanMode, setIsPanMode] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null);
  
  // Unsaved changes tracking
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const initialFieldsRef = useRef<string>('');
  
  // Exit confirmation dialog
  const [showExitDialog, setShowExitDialog] = useState(false);
  const [pendingExit, setPendingExit] = useState(false);
  
  // Track last used sizes for each field type
  const [lastUsedSizes, setLastUsedSizes] = useState<Record<string, { width: number; height: number }>>({
    // Initialize with default sizes from FIELD_TYPES
  });

  // Scoring configs state
  const [scoringConfigs, setScoringConfigs] = useState<Map<string, ScoringConfig>>(new Map());

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pageRefsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const canvasRefsRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const renderTasksRef = useRef<Map<number, pdfjsLib.RenderTask>>(new Map());
  const isScrollingToPageRef = useRef(false);

  const utils = trpc.useUtils();
  const { data: document, isLoading } = trpc.documents.getById.useQuery(
    { id: documentId },
    { enabled: documentId > 0 }
  );

  // Fetch all documents for "copy fields from" feature
  const { data: allDocuments } = trpc.documents.list.useQuery();

  // Fetch fields from selected source document for copying
  const { data: sourceDocumentData } = trpc.documents.getById.useQuery(
    { id: selectedSourceDocId! },
    { enabled: selectedSourceDocId !== null }
  );

  const saveMutation = trpc.documentFields.bulkCreate.useMutation({
    onSuccess: () => {
      toast.success("Fields saved successfully");
      utils.documents.getById.invalidate({ id: documentId });
      // Reset unsaved changes tracking
      initialFieldsRef.current = JSON.stringify(fields);
      setHasUnsavedChanges(false);
      // Navigate if pending exit
      if (pendingExit) {
        setPendingExit(false);
        navigate('/documents');
      }
    },
    onError: (error) => {
      toast.error(`Failed to save fields: ${error.message}`);
    },
  });

  const saveAsTemplateMutation = trpc.documents.saveAsTemplate.useMutation({
    onSuccess: () => {
      toast.success("Document saved as template");
      navigate('/documents');
    },
    onError: (error: any) => {
      toast.error(`Failed to save as template: ${error.message}`);
    },
  });

  // Load scoring configs
  const { data: scoringConfigsData } = trpc.scoringConfigs.getByDocument.useQuery(
    { documentId },
    { enabled: documentId > 0 }
  );

  // Populate scoring configs from database
  useEffect(() => {
    if (scoringConfigsData) {
      const configMap = new Map<string, ScoringConfig>();
      for (const config of scoringConfigsData) {
        configMap.set(config.scoringGroupName, {
          scoringGroupName: config.scoringGroupName,
          scoringEnabled: config.scoringEnabled,
          scoringMethod: config.scoringMethod as ScoringMethod,
          scoreOutputFieldName: config.scoreOutputFieldName,
          interpretationOutputFieldName: config.interpretationOutputFieldName,
          scoringRanges: config.scoringRanges ? JSON.parse(config.scoringRanges) : [],
        });
      }
      setScoringConfigs(configMap);
    }
  }, [scoringConfigsData]);

  // Save scoring configs mutation
  const saveScoringConfigsMutation = trpc.scoringConfigs.bulkSave.useMutation({
    onError: (error) => {
      toast.error(`Failed to save scoring configs: ${error.message}`);
    },
  });

  // Load PDF document using proxy to avoid CORS issues
  const { data: pdfData, isLoading: isPdfDataLoading } = trpc.documents.getPdfData.useQuery(
    { id: Number(documentId) },
    { enabled: !!documentId && document?.fileType === 'pdf' }
  );

  useEffect(() => {
    if (!pdfData || document?.fileType !== 'pdf') {
      if (!isPdfDataLoading && document?.fileType === 'pdf') {
        // Only show loading state if we're actually loading
      }
      return;
    }

    let cancelled = false;

    const loadPdf = async () => {
      try {
        setIsLoadingPdf(true);
        setPdfError(null);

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
        
        if (cancelled) return;

        setPdfDoc(pdf);
        setTotalPages(pdf.numPages);

        // Get page dimensions for all pages
        const dimensions: PageDimension[] = [];
        
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: BASE_SCALE });
          dimensions.push({
            width: viewport.width,
            height: viewport.height,
          });
        }

        if (cancelled) return;

        setPageDimensions(dimensions);
        setIsLoadingPdf(false);
      } catch (err) {
        if (cancelled) return;
        console.error('Error loading PDF:', err);
        setPdfError('Failed to load PDF document');
        setIsLoadingPdf(false);
      }
    };

    loadPdf();

    return () => {
      cancelled = true;
      renderTasksRef.current.forEach((task) => task.cancel());
      renderTasksRef.current.clear();
    };
  }, [pdfData, document?.fileType]);

  // Track which pages are currently being rendered
  const renderingPagesRef = useRef<Set<number>>(new Set());

  // Render a specific page
  const renderPage = useCallback(async (pageNum: number) => {
    if (!pdfDoc) return;

    // Skip if already rendering this page
    if (renderingPagesRef.current.has(pageNum)) return;

    const canvas = canvasRefsRef.current.get(pageNum);
    if (!canvas) return;

    // Cancel any existing render task for this page
    const existingTask = renderTasksRef.current.get(pageNum);
    if (existingTask) {
      try {
        existingTask.cancel();
        await existingTask.promise;
      } catch {
        // Ignore cancellation errors
      }
      renderTasksRef.current.delete(pageNum);
    }

    // Mark as rendering
    renderingPagesRef.current.add(pageNum);

    try {
      const page = await pdfDoc.getPage(pageNum);
      const scale = BASE_SCALE * zoom * window.devicePixelRatio;
      const viewport = page.getViewport({ scale });

      // Clear the canvas before rendering
      const context = canvas.getContext('2d');
      if (!context) {
        renderingPagesRef.current.delete(pageNum);
        return;
      }

      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = `${viewport.width / window.devicePixelRatio}px`;
      canvas.style.height = `${viewport.height / window.devicePixelRatio}px`;

      // Clear canvas
      context.clearRect(0, 0, canvas.width, canvas.height);

      const renderTask = page.render({
        canvasContext: context,
        viewport,
        canvas,
      });

      renderTasksRef.current.set(pageNum, renderTask);

      await renderTask.promise;
      renderTasksRef.current.delete(pageNum);

      setRenderedPages((prev) => {
        const newSet = new Set(prev);
        newSet.add(pageNum);
        return newSet;
      });
    } catch (err: any) {
      if (err?.name !== 'RenderingCancelledException') {
        console.error(`Error rendering page ${pageNum}:`, err);
      }
    } finally {
      renderingPagesRef.current.delete(pageNum);
    }
  }, [pdfDoc, zoom]);

  // Re-render all visible pages when zoom changes
  useEffect(() => {
    if (!pdfDoc || pageDimensions.length === 0) return;

    // Clear rendered pages to force re-render
    setRenderedPages(new Set());

    // Render visible pages
    const container = scrollContainerRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const pageEl = pageRefsRef.current.get(pageNum);
      if (!pageEl) continue;

      const pageRect = pageEl.getBoundingClientRect();
      const isVisible = 
        pageRect.bottom > containerRect.top - 200 &&
        pageRect.top < containerRect.bottom + 200;

      if (isVisible) {
        renderPage(pageNum);
      }
    }
  }, [zoom, pdfDoc, totalPages, renderPage, pageDimensions.length]);

  // Handle scroll to detect current page and render visible pages
  const handleScroll = useCallback(() => {
    if (isScrollingToPageRef.current) return;

    const container = scrollContainerRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const containerTop = containerRect.top;

    let closestPage = 1;
    let closestDistance = Infinity;

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const pageEl = pageRefsRef.current.get(pageNum);
      if (!pageEl) continue;

      const pageRect = pageEl.getBoundingClientRect();
      const pageTop = pageRect.top - containerTop;
      const distance = Math.abs(pageTop);

      if (distance < closestDistance) {
        closestDistance = distance;
        closestPage = pageNum;
      }

      // Check if page is visible and needs rendering
      const isVisible = 
        pageRect.bottom > containerRect.top - 200 &&
        pageRect.top < containerRect.bottom + 200;

      if (isVisible && !renderedPages.has(pageNum)) {
        renderPage(pageNum);
      }
    }

    if (closestPage !== currentPage) {
      setCurrentPage(closestPage);
    }
  }, [totalPages, currentPage, renderedPages, renderPage]);

  // Scroll to page when clicking page navigation
  const scrollToPage = useCallback((pageNum: number) => {
    const pageEl = pageRefsRef.current.get(pageNum);
    if (!pageEl || !scrollContainerRef.current) return;

    isScrollingToPageRef.current = true;
    
    // Calculate the scroll position
    const container = scrollContainerRef.current;
    const pageTop = pageEl.offsetTop - container.offsetTop;
    
    container.scrollTo({
      top: pageTop - 16,
      behavior: 'smooth'
    });

    setCurrentPage(pageNum);
    
    // Reset the flag after scrolling completes
    setTimeout(() => {
      isScrollingToPageRef.current = false;
    }, 500);
  }, []);

  // Initial render of first few pages
  useEffect(() => {
    if (!pdfDoc || pageDimensions.length === 0) return;

    // Render first 3 pages initially
    for (let i = 1; i <= Math.min(3, totalPages); i++) {
      if (!renderedPages.has(i)) {
        renderPage(i);
      }
    }
  }, [pdfDoc, pageDimensions.length, totalPages, renderPage, renderedPages]);

  // Load existing fields
  useEffect(() => {
    if (document?.fields) {
      const loadedFields = document.fields.map(f => ({
        id: f.id,
        fieldType: f.fieldType as FieldType,
        fieldName: f.fieldName,
        label: f.label || '',
        placeholder: f.placeholder || '',
        questionGroupName: (f as any).questionGroupName || '',
        scoringGroupName: (f as any).scoringGroupName || undefined,
        pageNumber: f.pageNumber,
        positionX: f.positionX,
        positionY: f.positionY,
        width: f.width,
        height: f.height,
        fontSize: (f as any).fontSize || 12,
        isRequired: f.isRequired,
        defaultValue: f.defaultValue || '',
        sortOrder: f.sortOrder,
        defaultToSigningDate: (f as any).defaultToSigningDate || false,
        defaultChecked: (f as any).defaultChecked || false,
        demographicType: ((f as any).demographicType || 'none') as DemographicType,
        selectionMode: ((f as any).selectionMode || undefined) as SelectionMode | undefined,
        scoreValue: (f as any).scoreValue ?? null,
        linkUrl: (f as any).linkUrl || undefined,
      }));
      setFields(loadedFields);
      // Store initial state for unsaved changes detection
      initialFieldsRef.current = JSON.stringify(loadedFields);
      setHasUnsavedChanges(false);
    }
  }, [document]);

  // Ref to track history without causing re-renders
  const historyRef = useRef<Field[][]>([]);
  const historyIndexRef = useRef(-1);
  
  // Sync refs with state
  useEffect(() => {
    historyRef.current = history;
    historyIndexRef.current = historyIndex;
  }, [history, historyIndex]);
  
  // Save to history when fields change (but not during drag/resize)
  useEffect(() => {
    if (isUndoRedo) {
      setIsUndoRedo(false);
      return;
    }
    if (isDragResizeInProgress) {
      return;
    }
    if (fields.length > 0) {
      const currentHistory = historyRef.current;
      const currentIndex = historyIndexRef.current;
      const newHistory = currentHistory.slice(0, currentIndex + 1);
      newHistory.push([...fields]);
      if (newHistory.length > 50) newHistory.shift();
      setHistory(newHistory);
      setHistoryIndex(newHistory.length - 1);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields, isDragResizeInProgress, isUndoRedo]);
  
  // Detect unsaved changes
  useEffect(() => {
    if (initialFieldsRef.current && fields.length > 0) {
      const currentFieldsJson = JSON.stringify(fields);
      setHasUnsavedChanges(currentFieldsJson !== initialFieldsRef.current);
    }
  }, [fields]);
  
  // Warn before leaving with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
        return e.returnValue;
      }
    };
    
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // Undo function
  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      setIsUndoRedo(true);
      setHistoryIndex(historyIndex - 1);
      setFields(history[historyIndex - 1]);
      setSelectedField(null);
      setSelectedFieldIndex(null);
      toast.info('Undo');
    }
  }, [historyIndex, history]);

  // Redo function
  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      setIsUndoRedo(true);
      setHistoryIndex(historyIndex + 1);
      setFields(history[historyIndex + 1]);
      setSelectedField(null);
      setSelectedFieldIndex(null);
      toast.info('Redo');
    }
  }, [historyIndex, history]);

  // Delete selected field(s)
  const handleDeleteSelected = useCallback(() => {
    if (selectedFieldIndices.size > 0) {
      const newFields = fields.filter((_, i) => !selectedFieldIndices.has(i));
      setFields(newFields);
      setSelectedField(null);
      setSelectedFieldIndex(null);
      setSelectedFieldIndices(new Set());
      toast.success(`${selectedFieldIndices.size} field(s) deleted`);
    } else if (selectedFieldIndex !== null) {
      const newFields = fields.filter((_, i) => i !== selectedFieldIndex);
      setFields(newFields);
      setSelectedField(null);
      setSelectedFieldIndex(null);
      toast.success('Field deleted');
    }
  }, [selectedFieldIndex, selectedFieldIndices, fields]);

  // Copy selected fields to clipboard
  const handleCopy = useCallback(() => {
    const indicesToCopy = selectedFieldIndices.size > 0 
      ? Array.from(selectedFieldIndices) 
      : (selectedFieldIndex !== null ? [selectedFieldIndex] : []);
    
    if (indicesToCopy.length === 0) return;
    
    const fieldsToCopy = indicesToCopy.map(i => ({ ...fields[i] }));
    setClipboard(fieldsToCopy);
    toast.success(`${fieldsToCopy.length} field(s) copied`);
  }, [selectedFieldIndex, selectedFieldIndices, fields]);

  // Paste fields from clipboard
  const handlePaste = useCallback(() => {
    if (clipboard.length === 0) return;
    
    const offset = 20; // Offset pasted fields slightly
    const snapValue = (value: number): number => {
      if (!gridSnap) return value;
      return Math.round(value / GRID_SIZE) * GRID_SIZE;
    };
    const newFields = clipboard.map((field, i) => ({
      ...field,
      id: undefined, // Remove ID so it creates new fields
      fieldName: `field_${Date.now()}_${i}`,
      positionX: snapValue(field.positionX + offset),
      positionY: snapValue(field.positionY + offset),
      sortOrder: fields.length + i,
    }));
    
    setFields([...fields, ...newFields]);
    
    // Select the pasted fields
    const newIndices = new Set<number>();
    for (let i = fields.length; i < fields.length + newFields.length; i++) {
      newIndices.add(i);
    }
    setSelectedFieldIndices(newIndices);
    setSelectedField(null);
    setSelectedFieldIndex(null);
    
    toast.success(`${newFields.length} field(s) pasted`);
  }, [clipboard, fields, gridSnap]);

  // Select all fields on current page
  const handleSelectAll = useCallback(() => {
    const pageFields = fields
      .map((f, i) => ({ field: f, index: i }))
      .filter(({ field }) => field.pageNumber === currentPage);
    
    const indices = new Set(pageFields.map(({ index }) => index));
    setSelectedFieldIndices(indices);
    setSelectedField(null);
    setSelectedFieldIndex(null);
    toast.info(`${indices.size} field(s) selected`);
  }, [fields, currentPage]);

  // Group selected fields together
  const handleGroupFields = useCallback(() => {
    const indicesToGroup = selectedFieldIndices.size > 0 
      ? Array.from(selectedFieldIndices) 
      : (selectedFieldIndex !== null ? [selectedFieldIndex] : []);
    
    if (indicesToGroup.length < 2) {
      toast.error('Select at least 2 fields to group');
      return;
    }
    
    const groupId = `group_${Date.now()}`;
    const newFields = fields.map((field, i) => 
      indicesToGroup.includes(i) ? { ...field, visualGroupId: groupId } : field
    );
    setFields(newFields);
    toast.success(`${indicesToGroup.length} fields grouped`);
  }, [selectedFieldIndex, selectedFieldIndices, fields]);

  // Ungroup selected fields
  const handleUngroupFields = useCallback(() => {
    const indicesToUngroup = selectedFieldIndices.size > 0 
      ? Array.from(selectedFieldIndices) 
      : (selectedFieldIndex !== null ? [selectedFieldIndex] : []);
    
    if (indicesToUngroup.length === 0) return;
    
    // Find all unique group IDs in selection
    const groupIds = new Set<string>();
    indicesToUngroup.forEach(i => {
      const groupId = fields[i]?.visualGroupId;
      if (groupId) groupIds.add(groupId);
    });
    
    if (groupIds.size === 0) {
      toast.info('No grouped fields selected');
      return;
    }
    
    // Remove group ID from all fields in those groups
    const newFields = fields.map(field => 
      field.visualGroupId && groupIds.has(field.visualGroupId) 
        ? { ...field, visualGroupId: undefined } 
        : field
    );
    setFields(newFields);
    toast.success('Fields ungrouped');
  }, [selectedFieldIndex, selectedFieldIndices, fields]);

  // Duplicate selected fields
  const handleDuplicate = useCallback(() => {
    const indicesToDuplicate = selectedFieldIndices.size > 0 
      ? Array.from(selectedFieldIndices) 
      : (selectedFieldIndex !== null ? [selectedFieldIndex] : []);
    
    if (indicesToDuplicate.length === 0) return;
    
    const offset = 20;
    const snapValue = (value: number): number => {
      if (!gridSnap) return value;
      return Math.round(value / GRID_SIZE) * GRID_SIZE;
    };
    
    // Check if duplicating a group - if so, create new group ID
    const groupIds = new Set<string>();
    indicesToDuplicate.forEach(i => {
      const groupId = fields[i]?.visualGroupId;
      if (groupId) groupIds.add(groupId);
    });
    
    // Map old group IDs to new ones
    const groupIdMap = new Map<string, string>();
    groupIds.forEach(oldId => {
      groupIdMap.set(oldId, `group_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`);
    });
    
    const newFields = indicesToDuplicate.map((i, idx) => {
      const field = fields[i];
      const newGroupId = field.visualGroupId ? groupIdMap.get(field.visualGroupId) : undefined;
      return {
        ...field,
        id: undefined,
        fieldName: `field_${Date.now()}_${idx}`,
        positionX: snapValue(field.positionX + offset),
        positionY: snapValue(field.positionY + offset),
        sortOrder: fields.length + idx,
        visualGroupId: newGroupId,
      };
    });
    
    setFields([...fields, ...newFields]);
    
    // Select the duplicated fields
    const newIndices = new Set<number>();
    for (let i = fields.length; i < fields.length + newFields.length; i++) {
      newIndices.add(i);
    }
    setSelectedFieldIndices(newIndices);
    setSelectedField(null);
    setSelectedFieldIndex(null);
    
    toast.success(`${newFields.length} field(s) duplicated`);
  }, [selectedFieldIndex, selectedFieldIndices, fields, gridSnap]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedFieldIndex !== null || selectedFieldIndices.size > 0)) {
        e.preventDefault();
        handleDeleteSelected();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
        e.preventDefault();
        handleCopy();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
        e.preventDefault();
        handlePaste();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
        e.preventDefault();
        handleSelectAll();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
        e.preventDefault();
        handleDuplicate();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'g' && !e.shiftKey) {
        e.preventDefault();
        handleGroupFields();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'g' && e.shiftKey) {
        e.preventDefault();
        handleUngroupFields();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setZoom(z => Math.min(z + 0.25, 4));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        setZoom(z => Math.max(z - 0.25, 0.25));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        setZoom(0.75);
      } else if (selectedFieldIndex !== null && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const nudgeAmount = e.shiftKey ? 10 : 1;
        const field = fields[selectedFieldIndex];
        const pageDim = pageDimensions[field.pageNumber - 1];
        if (!pageDim) return;
        
        let newX = field.positionX;
        let newY = field.positionY;
        
        switch (e.key) {
          case 'ArrowUp': newY -= nudgeAmount; break;
          case 'ArrowDown': newY += nudgeAmount; break;
          case 'ArrowLeft': newX -= nudgeAmount; break;
          case 'ArrowRight': newX += nudgeAmount; break;
        }
        
        newX = Math.max(0, Math.min(pageDim.width - field.width, newX));
        newY = Math.max(0, Math.min(pageDim.height - field.height, newY));
        
        const newFields = [...fields];
        newFields[selectedFieldIndex] = { ...field, positionX: newX, positionY: newY };
        setFields(newFields);
        setSelectedField(newFields[selectedFieldIndex]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, handleDeleteSelected, handleCopy, handlePaste, handleSelectAll, handleDuplicate, handleGroupFields, handleUngroupFields, selectedFieldIndex, selectedFieldIndices, fields, pageDimensions]);

  const snapToGrid = (value: number): number => {
    if (!gridSnap) return value;
    return Math.round(value / GRID_SIZE) * GRID_SIZE;
  };

  const addField = (type: FieldType, questionGroupName?: string) => {
    const fieldConfig = FIELD_TYPES.find(f => f.type === type);
    if (!fieldConfig) return;

    const pageDim = pageDimensions[currentPage - 1];
    if (!pageDim) return;

    // Use last used size if available, otherwise use default
    const lastSize = lastUsedSizes[type];
    const fieldWidth = lastSize?.width || fieldConfig.defaultSize.width;
    const fieldHeight = lastSize?.height || fieldConfig.defaultSize.height;

    // Calculate position in current viewport
    let posX = pageDim.width / 2 - fieldWidth / 2;
    let posY = pageDim.height / 3;

    // Get the scroll container and current page element to find visible area
    const container = scrollContainerRef.current;
    const pageEl = pageRefsRef.current.get(currentPage);

    if (container && pageEl) {
      const containerRect = container.getBoundingClientRect();
      const pageRect = pageEl.getBoundingClientRect();

      // Calculate the visible area of the current page in document coordinates
      const visibleTop = Math.max(0, (containerRect.top - pageRect.top) / zoom);
      const visibleBottom = Math.min(pageDim.height, (containerRect.bottom - pageRect.top) / zoom);
      const visibleLeft = Math.max(0, (containerRect.left - pageRect.left) / zoom);
      const visibleRight = Math.min(pageDim.width, (containerRect.right - pageRect.left) / zoom);

      // Center the field in the visible area
      const visibleCenterX = (visibleLeft + visibleRight) / 2;
      const visibleCenterY = (visibleTop + visibleBottom) / 2;

      // Only use viewport position if the page is actually visible
      if (visibleBottom > visibleTop && visibleRight > visibleLeft) {
        posX = visibleCenterX - fieldWidth / 2;
        posY = visibleCenterY - fieldHeight / 2;

        // Ensure field stays within page bounds
        posX = Math.max(10, Math.min(pageDim.width - fieldWidth - 10, posX));
        posY = Math.max(10, Math.min(pageDim.height - fieldHeight - 10, posY));
      }
    }

    // For buttons, always center horizontally on the page
    if (type === 'button') {
      posX = pageDim.width / 2 - fieldWidth / 2;
    }

    const newField: Field = {
      fieldType: type,
      fieldName: `field_${Date.now()}`,
      label: type === 'button' ? 'Click Here' : '',
      placeholder: '',
      questionGroupName: questionGroupName || '',
      pageNumber: currentPage,
      positionX: snapToGrid(posX),
      positionY: snapToGrid(posY),
      width: fieldWidth,
      height: fieldHeight,
      fontSize: 12,
      isRequired: false,
      defaultValue: '',
      sortOrder: fields.length,
      defaultToSigningDate: false,
      defaultChecked: false,
      demographicType: 'none',
      linkUrl: type === 'button' ? '' : undefined,
    };

    setFields([...fields, newField]);
    setSelectedField(newField);
    setSelectedFieldIndex(fields.length);
    toast.success(`Added ${fieldConfig.label}`);
  };

  const addGroupOption = (field: Field, index: number) => {
    const fieldConfig = FIELD_TYPES.find(f => f.type === field.fieldType);
    if (!fieldConfig) return;

    const questionGroupName = field.questionGroupName || `group_${Date.now()}`;

    // Create a copy of fields to work with
    let updatedFields = [...fields];

    // If the original field doesn't have a question group name, assign one
    if (!field.questionGroupName) {
      updatedFields[index] = { ...field, questionGroupName };
    }

    // Count existing fields in this group
    const groupFields = updatedFields.filter(f => f.questionGroupName === questionGroupName);

    // Use the source field's size (which may have been resized), or lastUsedSizes, or default
    const lastSize = lastUsedSizes[field.fieldType];
    const fieldWidth = field.width || lastSize?.width || fieldConfig.defaultSize.width;
    const fieldHeight = field.height || lastSize?.height || fieldConfig.defaultSize.height;

    // Create the new field positioned to the right of the clicked field
    const newField: Field = {
      fieldType: field.fieldType,
      fieldName: `${questionGroupName}_option_${groupFields.length + 1}`,
      label: `Option ${groupFields.length + 1}`,
      placeholder: '',
      questionGroupName: questionGroupName,
      scoringGroupName: field.scoringGroupName, // Inherit scoring group from original field
      pageNumber: field.pageNumber,
      positionX: snapToGrid(field.positionX + fieldWidth + 30),
      positionY: snapToGrid(field.positionY),
      width: fieldWidth,
      height: fieldHeight,
      fontSize: field.fontSize || 12,
      isRequired: field.isRequired,
      defaultValue: '',
      sortOrder: updatedFields.length,
      defaultToSigningDate: false,
      defaultChecked: false,
      demographicType: field.demographicType || 'none',
    };

    // Add the new field to the array
    updatedFields = [...updatedFields, newField];

    // Update state
    setFields(updatedFields);
    setSelectedField(newField);
    setSelectedFieldIndex(updatedFields.length - 1);
    toast.success(`Added ${field.fieldType} option to group "${questionGroupName}"`);
  };

  // Add a demographic field with pre-configured settings
  const addDemographicField = (demographicType: DemographicType, overrideFieldType?: 'radio' | 'checkbox') => {
    const pageDim = pageDimensions[currentPage - 1];
    if (!pageDim) return;

    // Special handling for gender - creates two radio buttons or checkboxes
    if (demographicType === 'patient_gender') {
      const questionGroupName = `gender_${Date.now()}`;
      const fieldType: FieldType = overrideFieldType || 'radio';
      const isCheckbox = fieldType === 'checkbox';
      // Radio defaults to single-select, checkbox defaults to multi-select
      const selectionMode: SelectionMode = isCheckbox ? 'multi' : 'single';

      // Use last used size for this field type, or default
      const fieldConfig = FIELD_TYPES.find(f => f.type === fieldType);
      const lastSize = lastUsedSizes[fieldType];
      const fieldWidth = lastSize?.width || fieldConfig?.defaultSize.width || 10;
      const fieldHeight = lastSize?.height || fieldConfig?.defaultSize.height || 10;

      let posX = pageDim.width / 2 - 50;
      let posY = pageDim.height / 3;

      const maleField: Field = {
        fieldType,
        fieldName: `${questionGroupName}_male`,
        label: 'Male',
        placeholder: '',
        questionGroupName: questionGroupName,
        pageNumber: currentPage,
        positionX: snapToGrid(posX),
        positionY: snapToGrid(posY),
        width: fieldWidth,
        height: fieldHeight,
        fontSize: 12,
        isRequired: false,
        defaultValue: 'male',
        sortOrder: fields.length,
        defaultToSigningDate: false,
        defaultChecked: false,
        demographicType: 'patient_gender',
        selectionMode,
      };

      const femaleField: Field = {
        fieldType,
        fieldName: `${questionGroupName}_female`,
        label: 'Female',
        placeholder: '',
        questionGroupName: questionGroupName,
        pageNumber: currentPage,
        positionX: snapToGrid(posX + fieldWidth + 50),
        positionY: snapToGrid(posY),
        width: fieldWidth,
        height: fieldHeight,
        fontSize: 12,
        isRequired: false,
        defaultValue: 'female',
        sortOrder: fields.length + 1,
        defaultToSigningDate: false,
        defaultChecked: false,
        demographicType: 'patient_gender',
        selectionMode,
      };

      setFields([...fields, maleField, femaleField]);
      setSelectedField(maleField);
      setSelectedFieldIndex(fields.length);
      toast.success(`Added Gender ${isCheckbox ? 'checkboxes' : 'radio buttons'} (Male/Female)`);
      return;
    }

    // Determine field type and size based on demographic type
    const isDateField = demographicType === 'patient_dob';
    const fieldType: FieldType = isDateField ? 'date' : 'text';
    
    // Set appropriate width based on field type
    let width = 200;
    if (demographicType === 'patient_first_name' || demographicType === 'patient_last_name') width = 150;
    else if (isDateField) width = 120;

    // Generate readable label
    const labelMap: Record<DemographicType, string> = {
      'none': '',
      'patient_full_name': 'Patient Name',
      'patient_first_name': 'First Name',
      'patient_last_name': 'Last Name',
      'patient_dob': 'Date of Birth',
      'patient_gender': 'Gender',
    };

    let posX = pageDim.width / 2 - width / 2;
    let posY = pageDim.height / 3;

    const newField: Field = {
      fieldType,
      fieldName: `${demographicType}_${Date.now()}`,
      label: labelMap[demographicType],
      placeholder: '',
      questionGroupName: '',
      pageNumber: currentPage,
      positionX: snapToGrid(posX),
      positionY: snapToGrid(posY),
      width,
      height: 24,
      fontSize: 12,
      isRequired: false,
      defaultValue: '',
      sortOrder: fields.length,
      defaultToSigningDate: false,
      defaultChecked: false,
      demographicType,
    };

    setFields([...fields, newField]);
    setSelectedField(newField);
    setSelectedFieldIndex(fields.length);
    toast.success(`Added ${labelMap[demographicType]} field`);
  };

  const handleFieldClick = (field: Field, index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    
    // Multi-select with Ctrl/Cmd or Shift
    if (e.ctrlKey || e.metaKey) {
      // Toggle selection of this field
      setSelectedFieldIndices(prev => {
        const newSet = new Set(prev);
        if (newSet.has(index)) {
          newSet.delete(index);
        } else {
          newSet.add(index);
        }
        return newSet;
      });
      setSelectedField(null);
      setSelectedFieldIndex(null);
    } else if (e.shiftKey && selectedFieldIndex !== null) {
      // Range select from last selected to this one
      const start = Math.min(selectedFieldIndex, index);
      const end = Math.max(selectedFieldIndex, index);
      const newSet = new Set<number>();
      for (let i = start; i <= end; i++) {
        newSet.add(i);
      }
      setSelectedFieldIndices(newSet);
      setSelectedField(null);
      setSelectedFieldIndex(null);
    } else {
      // Single select - clear multi-select
      setSelectedFieldIndices(new Set());
      setSelectedField(field);
      setSelectedFieldIndex(index);
    }
  };

  const handleFieldDoubleClick = (field: Field, index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedField(field);
    setSelectedFieldIndex(index);
    setEditDialogOpen(true);
  };

  const handleFieldDragStart = (field: Field, index: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    
    setSelectedField(field);
    setSelectedFieldIndex(index);
    setIsDragging(true);
    setIsDragResizeInProgress(true);
    setFieldsBeforeDrag([...fields]);
    
    setDragStart({
      x: e.clientX,
      y: e.clientY,
      fieldX: field.positionX,
      fieldY: field.positionY,
    });
  };

  const handleResizeStart = (field: Field, index: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragResizeInProgress(true);
    setFieldsBeforeDrag([...fields]);
    
    setSelectedField(field);
    setSelectedFieldIndex(index);
    setIsResizing(true);
    
    setResizeStart({
      x: e.clientX,
      y: e.clientY,
      width: field.width,
      height: field.height,
    });
  };

  // Get interest points for a field (left, center, right for X; top, center, bottom for Y)
  const getInterestPoints = useCallback((field: Field) => {
    return {
      x: [field.positionX, field.positionX + field.width / 2, field.positionX + field.width],
      y: [field.positionY, field.positionY + field.height / 2, field.positionY + field.height]
    };
  }, []);

  // Check alignment with other fields and return snap position and guides
  const checkAlignmentAndSnap = useCallback((draggedField: Field, newX: number, newY: number): { x: number; y: number; guides: { horizontal: number[]; vertical: number[] } } => {
    const guides: { horizontal: number[]; vertical: number[] } = { horizontal: [], vertical: [] };
    let snappedX = newX;
    let snappedY = newY;
    
    // Get other fields on the same page
    const otherFields = fields.filter((f, i) => i !== selectedFieldIndex && f.pageNumber === draggedField.pageNumber);
    
    // Create a temporary field with new position to check alignment
    const tempField = { ...draggedField, positionX: newX, positionY: newY };
    const draggedPoints = getInterestPoints(tempField);
    
    // Track best snaps
    let bestSnapX: { position: number; guide: number } | null = null;
    let bestSnapY: { position: number; guide: number } | null = null;
    let minDistX = SNAP_THRESHOLD;
    let minDistY = SNAP_THRESHOLD;
    
    for (const other of otherFields) {
      const otherPoints = getInterestPoints(other);
      
      // Check X alignment (vertical guides) - left, center, right edges
      for (let di = 0; di < 3; di++) {
        const dx = draggedPoints.x[di];
        for (let oi = 0; oi < 3; oi++) {
          const ox = otherPoints.x[oi];
          const dist = Math.abs(dx - ox);
          if (dist < minDistX) {
            minDistX = dist;
            // Calculate snap position based on which edge is aligning
            // di: 0=left, 1=center, 2=right of dragged field
            let snapPos = ox;
            if (di === 0) snapPos = ox; // align left edge to ox
            else if (di === 1) snapPos = ox - draggedField.width / 2; // align center to ox
            else snapPos = ox - draggedField.width; // align right edge to ox
            bestSnapX = { position: snapPos, guide: ox };
          }
        }
      }
      
      // Check Y alignment (horizontal guides) - top, center, bottom edges
      for (let di = 0; di < 3; di++) {
        const dy = draggedPoints.y[di];
        for (let oi = 0; oi < 3; oi++) {
          const oy = otherPoints.y[oi];
          const dist = Math.abs(dy - oy);
          if (dist < minDistY) {
            minDistY = dist;
            // Calculate snap position based on which edge is aligning
            let snapPos = oy;
            if (di === 0) snapPos = oy; // align top edge to oy
            else if (di === 1) snapPos = oy - draggedField.height / 2; // align center to oy
            else snapPos = oy - draggedField.height; // align bottom edge to oy
            bestSnapY = { position: snapPos, guide: oy };
          }
        }
      }
    }
    
    // Apply snaps if found
    if (bestSnapX) {
      snappedX = bestSnapX.position;
      guides.vertical.push(bestSnapX.guide);
    }
    if (bestSnapY) {
      snappedY = bestSnapY.position;
      guides.horizontal.push(bestSnapY.guide);
    }
    
    return { x: snappedX, y: snappedY, guides };
  }, [fields, selectedFieldIndex, getInterestPoints, SNAP_THRESHOLD]);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (selectedFieldIndex === null) return;
    
    const field = fields[selectedFieldIndex];
    const pageDim = pageDimensions[field.pageNumber - 1];
    if (!pageDim) return;

    if (isDragging) {
      const deltaX = (e.clientX - dragStart.x) / zoom;
      const deltaY = (e.clientY - dragStart.y) / zoom;
      
      let newX = dragStart.fieldX + deltaX;
      let newY = dragStart.fieldY + deltaY;
      
      // Apply grid snap first if enabled
      if (gridSnap) {
        newX = snapToGrid(newX);
        newY = snapToGrid(newY);
      }
      
      // Check alignment with other fields and apply smart snap
      const { x: snappedX, y: snappedY, guides } = checkAlignmentAndSnap(field, newX, newY);
      newX = snappedX;
      newY = snappedY;
      
      // Update alignment guides
      setAlignmentGuides(guides);
      
      // Clamp to page bounds
      newX = Math.max(0, Math.min(newX, pageDim.width - field.width));
      newY = Math.max(0, Math.min(newY, pageDim.height - field.height));
      
      // Calculate actual delta after snapping
      const actualDeltaX = newX - field.positionX;
      const actualDeltaY = newY - field.positionY;
      
      // Move grouped fields together
      const groupId = field.visualGroupId;
      
      setFields(prev => prev.map((f, i) => {
        if (i === selectedFieldIndex) {
          return { ...f, positionX: Math.round(newX), positionY: Math.round(newY) };
        }
        // Move other fields in the same group
        if (groupId && f.visualGroupId === groupId) {
          const groupFieldPageDim = pageDimensions[f.pageNumber - 1];
          if (groupFieldPageDim) {
            const groupNewX = Math.max(0, Math.min(f.positionX + actualDeltaX, groupFieldPageDim.width - f.width));
            const groupNewY = Math.max(0, Math.min(f.positionY + actualDeltaY, groupFieldPageDim.height - f.height));
            return { ...f, positionX: Math.round(groupNewX), positionY: Math.round(groupNewY) };
          }
        }
        return f;
      }));
    } else if (isResizing) {
      const deltaX = (e.clientX - resizeStart.x) / zoom;
      const deltaY = (e.clientY - resizeStart.y) / zoom;
      
      const isSelectionField = field.fieldType === 'checkbox' || field.fieldType === 'radio';
      const minSize = isSelectionField ? 6 : 20;
      const minHeight = isSelectionField ? 6 : getMinHeightForFont(field.fontSize);
      
      let newWidth = resizeStart.width + deltaX;
      let newHeight = resizeStart.height + deltaY;
      
      // Lock aspect ratio (1:1 square) for checkbox and radio button fields
      if (isSelectionField) {
        // Use the larger delta to determine size (allows resizing from any direction)
        const maxDelta = Math.max(deltaX, deltaY);
        const newSize = Math.max(minSize, resizeStart.width + maxDelta);
        newWidth = snapToGrid(newSize);
        newHeight = newWidth; // Keep it square
      } else {
        newWidth = snapToGrid(Math.max(minSize, newWidth));
        newHeight = snapToGrid(Math.max(minHeight, newHeight));
      }
      
      setFields(prev => prev.map((f, i) => 
        i === selectedFieldIndex 
          ? { ...f, width: Math.round(newWidth), height: Math.round(newHeight) }
          : f
      ));
      
      // Clear alignment guides during resize
      setAlignmentGuides({ horizontal: [], vertical: [] });
    }
  }, [isDragging, isResizing, selectedFieldIndex, dragStart, resizeStart, zoom, fields, pageDimensions, gridSnap, checkAlignmentAndSnap]);

  const handleMouseUp = useCallback(() => {
    if (selectedFieldIndex !== null && (isDragging || isResizing)) {
      const field = fields[selectedFieldIndex];
      setSelectedField(field);
      
      // Save last used size for this field type after resize
      if (isResizing && field) {
        setLastUsedSizes(prev => ({
          ...prev,
          [field.fieldType]: { width: field.width, height: field.height }
        }));
      }
    }
    setIsDragging(false);
    setIsResizing(false);
    setIsDragResizeInProgress(false);
    setFieldsBeforeDrag(null);
    // Clear alignment guides when drag/resize ends
    setAlignmentGuides({ horizontal: [], vertical: [] });
  }, [selectedFieldIndex, isDragging, isResizing, fields]);

  useEffect(() => {
    if (isDragging || isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      window.document.body.style.cursor = isDragging ? 'grabbing' : 'se-resize';
      window.document.body.style.userSelect = 'none';
      
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
        window.document.body.style.cursor = '';
        window.document.body.style.userSelect = '';
      };
    }
  }, [isDragging, isResizing, handleMouseMove, handleMouseUp]);

  useEffect(() => {
    if (selectedFieldIndex !== null && fields[selectedFieldIndex]) {
      setSelectedField(fields[selectedFieldIndex]);
    }
  }, [fields, selectedFieldIndex]);

  const handleUpdateField = (updates: Partial<Field>, applyToGroup: boolean = false) => {
    if (selectedFieldIndex === null) return;
    
    const currentField = fields[selectedFieldIndex];
    
    if (updates.fontSize !== undefined) {
      const minHeight = getMinHeightForFont(updates.fontSize);
      if (currentField.height < minHeight) {
        updates.height = minHeight;
      }
    }
    
    // Update lastUsedSizes when width or height is changed
    if (updates.width !== undefined || updates.height !== undefined) {
      const newWidth = updates.width ?? currentField.width;
      const newHeight = updates.height ?? currentField.height;
      setLastUsedSizes(prev => ({
        ...prev,
        [currentField.fieldType]: { width: newWidth, height: newHeight }
      }));
    }
    
    // For radio/checkbox fields, apply certain properties to all group members
    const isGroupField = (currentField.fieldType === 'radio' || currentField.fieldType === 'checkbox') && currentField.questionGroupName;
    const groupWideProperties = ['isRequired', 'demographicType'];
    const shouldApplyToGroup = isGroupField && groupWideProperties.some(prop => prop in updates);

    if (shouldApplyToGroup || applyToGroup) {
      // Apply to all fields in the group
      setFields(prev => prev.map((f, i) => {
        if (f.questionGroupName === currentField.questionGroupName) {
          // Apply group-wide properties to all members
          const groupUpdates: Partial<Field> = {};
          groupWideProperties.forEach(prop => {
            if (prop in updates) {
              (groupUpdates as any)[prop] = (updates as any)[prop];
            }
          });
          // For the selected field, apply all updates
          if (i === selectedFieldIndex) {
            return { ...f, ...updates };
          }
          // For other group members, only apply group-wide properties
          return { ...f, ...groupUpdates };
        }
        return f;
      }));
    } else {
      // Apply only to selected field
      setFields(prev => prev.map((f, i) =>
        i === selectedFieldIndex ? { ...f, ...updates } : f
      ));
    }
  };

  const handleDeleteField = () => {
    if (selectedFieldIndex === null) return;
    setFields(prev => prev.filter((_, i) => i !== selectedFieldIndex));
    setSelectedField(null);
    setSelectedFieldIndex(null);
    setEditDialogOpen(false);
  };

  const handleSaveFields = () => {
    // Save fields
    saveMutation.mutate({
      documentId,
      fields: fields.map(f => ({
        fieldType: f.fieldType,
        fieldName: f.fieldName,
        label: f.label || undefined,
        placeholder: f.placeholder || undefined,
        questionGroupName: f.questionGroupName || undefined,
        scoringGroupName: f.scoringGroupName || undefined,
        pageNumber: f.pageNumber,
        positionX: f.positionX,
        positionY: f.positionY,
        width: f.width,
        height: f.height,
        fontSize: f.fontSize,
        isRequired: f.isRequired,
        defaultValue: f.defaultValue || undefined,
        sortOrder: f.sortOrder,
        defaultToSigningDate: f.defaultToSigningDate,
        defaultChecked: f.defaultChecked,
        demographicType: getValidDemographicType(f.demographicType),
        selectionMode: f.selectionMode,
        scoreValue: f.scoreValue ?? null,
        linkUrl: f.linkUrl || undefined,
        // Upload field options
        acceptedFileTypes: f.acceptedFileTypes ? JSON.stringify(f.acceptedFileTypes) : undefined,
        maxFileSize: f.maxFileSize,
        maxFiles: f.maxFiles,
      })),
    });

    // Save scoring configs - always call mutation to ensure stale configs are cleaned up
    // The server will delete any configs not in the list
    const configsToSave = Array.from(scoringConfigs.values())
      .filter(c => c.scoringEnabled)
      .map(c => ({
        scoringGroupName: c.scoringGroupName,
        scoringEnabled: c.scoringEnabled,
        scoringMethod: c.scoringMethod,
        scoreOutputFieldName: c.scoreOutputFieldName,
        interpretationOutputFieldName: c.interpretationOutputFieldName,
        scoringRanges: JSON.stringify(c.scoringRanges),
      }));

    // Always sync scoring configs when saving to prevent stale data
    saveScoringConfigsMutation.mutate({
      documentId,
      configs: configsToSave,
    });
  };

  const handleSaveAsTemplate = () => {
    saveMutation.mutate({
      documentId,
      fields: fields.map(f => ({
        fieldType: f.fieldType,
        fieldName: f.fieldName,
        label: f.label || undefined,
        placeholder: f.placeholder || undefined,
        questionGroupName: f.questionGroupName || undefined,
        scoringGroupName: f.scoringGroupName || undefined,
        pageNumber: f.pageNumber,
        positionX: f.positionX,
        positionY: f.positionY,
        width: f.width,
        height: f.height,
        fontSize: f.fontSize,
        isRequired: f.isRequired,
        defaultValue: f.defaultValue || undefined,
        sortOrder: f.sortOrder,
        defaultToSigningDate: f.defaultToSigningDate,
        defaultChecked: f.defaultChecked,
        demographicType: getValidDemographicType(f.demographicType),
        selectionMode: f.selectionMode,
        scoreValue: f.scoreValue ?? null,
        linkUrl: f.linkUrl || undefined,
        // Upload field options
        acceptedFileTypes: f.acceptedFileTypes ? JSON.stringify(f.acceptedFileTypes) : undefined,
        maxFileSize: f.maxFileSize,
        maxFiles: f.maxFiles,
      })),
    }, {
      onSuccess: () => {
        saveAsTemplateMutation.mutate({ id: documentId });
      },
    });
  };

  // Copy fields from another document
  const handleCopyFieldsFromDocument = () => {
    if (!sourceDocumentData?.fields || sourceDocumentData.fields.length === 0) {
      toast.error("Source document has no fields to copy");
      return;
    }

    const copiedFields = sourceDocumentData.fields.map((f, i) => ({
      id: undefined, // Remove ID so it creates new fields
      fieldType: f.fieldType as FieldType,
      fieldName: f.fieldName,
      label: f.label || '',
      placeholder: f.placeholder || '',
      questionGroupName: (f as any).questionGroupName || '',
      scoringGroupName: (f as any).scoringGroupName || undefined,
      pageNumber: f.pageNumber,
      positionX: f.positionX,
      positionY: f.positionY,
      width: f.width,
      height: f.height,
      fontSize: (f as any).fontSize || 12,
      isRequired: f.isRequired,
      defaultValue: f.defaultValue || '',
      sortOrder: i,
      defaultToSigningDate: (f as any).defaultToSigningDate || false,
      defaultChecked: (f as any).defaultChecked || false,
      demographicType: ((f as any).demographicType || 'none') as DemographicType,
      selectionMode: ((f as any).selectionMode || undefined) as SelectionMode | undefined,
      scoreValue: (f as any).scoreValue ?? null,
    }));

    setFields(copiedFields);
    setCopyFromDocDialogOpen(false);
    setSelectedSourceDocId(null);
    toast.success(`Copied ${copiedFields.length} field(s) from "${sourceDocumentData.name}"`);
  };

  const getFieldColor = (type: FieldType) => {
    switch (type) {
      case 'text': return 'border-blue-500 bg-blue-100/90';
      case 'number': return 'border-cyan-500 bg-cyan-100/90';
      case 'date': return 'border-purple-500 bg-purple-100/90';
      case 'phone': return 'border-teal-500 bg-teal-100/90';
      case 'ssn': return 'border-amber-500 bg-amber-100/90';
      case 'checkbox': return 'border-green-500 bg-green-100/90';
      case 'radio': return 'border-orange-500 bg-orange-100/90';
      case 'signature': return 'border-red-500 bg-red-100/90';
      case 'initials': return 'border-pink-500 bg-pink-100/90';
      case 'button': return 'border-indigo-500 bg-indigo-100/90';
      case 'upload': return 'border-emerald-500 bg-emerald-100/90';
      default: return 'border-gray-500 bg-gray-100/90';
    }
  };

  const renderGrid = (pageNum: number) => {
    if (!showGrid) return null;
    
    const pageDim = pageDimensions[pageNum - 1];
    if (!pageDim) return null;

    const lines = [];
    for (let x = 0; x <= pageDim.width; x += GRID_SIZE) {
      lines.push(
        <line 
          key={`v-${x}`} 
          x1={x} y1={0} x2={x} y2={pageDim.height} 
          stroke="#ddd" 
          strokeWidth={x % 50 === 0 ? 0.5 : 0.25} 
        />
      );
    }
    for (let y = 0; y <= pageDim.height; y += GRID_SIZE) {
      lines.push(
        <line 
          key={`h-${y}`} 
          x1={0} y1={y} x2={pageDim.width} y2={y} 
          stroke="#ddd" 
          strokeWidth={y % 50 === 0 ? 0.5 : 0.25} 
        />
      );
    }
    
    return (
      <svg 
        className="absolute inset-0 pointer-events-none" 
        style={{ width: '100%', height: '100%' }}
        viewBox={`0 0 ${pageDim.width} ${pageDim.height}`}
        preserveAspectRatio="none"
      >
        {lines}
      </svg>
    );
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-muted-foreground">Loading document...</div>
      </div>
    );
  }

  if (!document) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-muted-foreground">Document not found</div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-white">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2 border-b bg-white shrink-0">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => {
              if (hasUnsavedChanges) {
                setShowExitDialog(true);
              } else {
                navigate('/documents');
              }
            }}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="text-base font-semibold">{document.name}</h1>
              <p className="text-xs text-muted-foreground">
                {fields.length} field{fields.length !== 1 ? 's' : ''}
                
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {hasUnsavedChanges && (
              <span className="text-xs text-amber-600 font-medium flex items-center gap-1">
                <span className="w-2 h-2 bg-amber-500 rounded-full animate-pulse"></span>
                Unsaved changes
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCopyFromDocDialogOpen(true)}
            >
              <Copy className="h-4 w-4 mr-1" />
              Copy Fields From...
            </Button>
            <Button
              variant={hasUnsavedChanges ? "default" : "outline"}
              size="sm"
              onClick={handleSaveFields}
              disabled={saveMutation.isPending}
              className={hasUnsavedChanges ? 'bg-amber-600 hover:bg-amber-700' : ''}
            >
              <Save className="h-4 w-4 mr-1" />
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>

          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Sidebar - Field Types */}
          <div className="w-48 border-r bg-gray-50 p-2 overflow-y-auto shrink-0">
            <div className="space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-muted-foreground mb-1.5 px-1">Input Fields</h3>
                <div className="space-y-0.5">
                  {FIELD_TYPES.filter(f => f.category === 'input').map((field) => (
                    <Button
                      key={field.type}
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start h-7 text-xs"
                      onClick={() => addField(field.type)}
                    >
                      {field.icon}
                      <span className="ml-2">{field.label}</span>
                    </Button>
                  ))}
                </div>
              </div>
              
              <div>
                <h3 className="text-xs font-semibold text-muted-foreground mb-1.5 px-1">Selection</h3>
                <div className="space-y-0.5">
                  {FIELD_TYPES.filter(f => f.category === 'selection').map((field) => (
                    <Button
                      key={field.type}
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start h-7 text-xs"
                      onClick={() => addField(field.type)}
                    >
                      {field.icon}
                      <span className="ml-2">{field.label}</span>
                    </Button>
                  ))}
                </div>
              </div>
              
              <div>
                <h3 className="text-xs font-semibold text-muted-foreground mb-1.5 px-1">Signature</h3>
                <div className="space-y-0.5">
                  {FIELD_TYPES.filter(f => f.category === 'signature').map((field) => (
                    <Button
                      key={field.type}
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start h-7 text-xs"
                      onClick={() => addField(field.type)}
                    >
                      {field.icon}
                      <span className="ml-2">{field.label}</span>
                    </Button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-muted-foreground mb-1.5 px-1">Actions</h3>
                <div className="space-y-0.5">
                  {FIELD_TYPES.filter(f => f.category === 'action').map((field) => (
                    <Button
                      key={field.type}
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start h-7 text-xs"
                      onClick={() => addField(field.type)}
                    >
                      {field.icon}
                      <span className="ml-2">{field.label}</span>
                    </Button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-muted-foreground mb-1.5 px-1">Demographics</h3>
                <div className="space-y-0.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start h-7 text-xs"
                    onClick={() => addDemographicField('patient_full_name')}
                  >
                    <User className="h-4 w-4" />
                    <span className="ml-2">Patient Name</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start h-7 text-xs"
                    onClick={() => addDemographicField('patient_first_name')}
                  >
                    <User className="h-4 w-4" />
                    <span className="ml-2">First Name</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start h-7 text-xs"
                    onClick={() => addDemographicField('patient_last_name')}
                  >
                    <User className="h-4 w-4" />
                    <span className="ml-2">Last Name</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start h-7 text-xs"
                    onClick={() => addDemographicField('patient_dob')}
                  >
                    <Baby className="h-4 w-4" />
                    <span className="ml-2">Date of Birth</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start h-7 text-xs"
                    onClick={() => addDemographicField('patient_gender')}
                  >
                    <Circle className="h-4 w-4" />
                    <span className="ml-2">Gender (Radio)</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start h-7 text-xs"
                    onClick={() => addDemographicField('patient_gender', 'checkbox')}
                  >
                    <CheckSquare className="h-4 w-4" />
                    <span className="ml-2">Gender (Checkbox)</span>
                  </Button>
                </div>
              </div>

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <Label className="text-xs">Snap to Grid</Label>
                  <Switch
                    checked={gridSnap}
                    onCheckedChange={setGridSnap}
                    className="scale-75"
                  />
                </div>
                <div className="flex items-center justify-between px-1">
                  <Label className="text-xs">Show Grid</Label>
                  <Switch
                    checked={showGrid}
                    onCheckedChange={setShowGrid}
                    className="scale-75"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Document Viewer */}
          <div className="flex-1 flex flex-col bg-gray-200 overflow-hidden">
            {/* Toolbar */}
            <div className="flex items-center justify-between px-3 py-1.5 bg-white border-b shrink-0">
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  onClick={() => scrollToPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage === 1}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="text-xs min-w-[80px] text-center">
                  Page {currentPage}/{totalPages}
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
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  onClick={() => setZoom(Math.max(0.25, zoom - 0.25))}
                >
                  <ZoomOut className="h-4 w-4" />
                </Button>
                <span className="text-xs w-12 text-center">{Math.round(zoom * 100)}%</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  onClick={() => setZoom(Math.min(4, zoom + 0.25))}
                >
                  <ZoomIn className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  onClick={() => setZoom(0.75)}
                  title="Reset zoom"
                >
                  <RotateCcw className="h-3 w-3" />
                </Button>
              </div>
              
              {/* Pan mode toggle */}
              <div className="flex items-center gap-1 border-l pl-2">
                <div className="flex bg-muted rounded-md p-0.5">
                  <Button
                    variant={!isPanMode ? "default" : "ghost"}
                    size="sm"
                    className={`h-6 px-2 text-xs ${!isPanMode ? 'bg-primary text-primary-foreground' : ''}`}
                    onClick={() => setIsPanMode(false)}
                    title="Select mode - click and drag to select fields"
                  >
                    <svg className="h-3 w-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" />
                    </svg>
                    Select
                  </Button>
                  <Button
                    variant={isPanMode ? "default" : "ghost"}
                    size="sm"
                    className={`h-6 px-2 text-xs ${isPanMode ? 'bg-primary text-primary-foreground' : ''}`}
                    onClick={() => setIsPanMode(true)}
                    title="Pan mode - drag to move around the form"
                  >
                    <svg className="h-3 w-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 11.5V14m0-2.5v-6a1.5 1.5 0 113 0m-3 6a1.5 1.5 0 00-3 0v2a7.5 7.5 0 0015 0v-5a1.5 1.5 0 00-3 0m-6-3V11m0-5.5v-1a1.5 1.5 0 013 0v1m0 0V11m0-5.5a1.5 1.5 0 013 0v3m0 0V11" />
                    </svg>
                    Pan
                  </Button>
                </div>
              </div>
              
              {/* Selection actions */}
              <div className="flex items-center gap-1 border-l pl-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={handleDuplicate}
                  disabled={selectedFieldIndex === null && selectedFieldIndices.size === 0}
                  title="Duplicate (Ctrl+D)"
                >
                  <Copy className="h-3 w-3 mr-1" />
                  Duplicate
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={handleGroupFields}
                  disabled={selectedFieldIndices.size < 2}
                  title="Group (Ctrl+G)"
                >
                  <Group className="h-3 w-3 mr-1" />
                  Group
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={handleUngroupFields}
                  disabled={selectedFieldIndex === null && selectedFieldIndices.size === 0}
                  title="Ungroup (Ctrl+Shift+G)"
                >
                  <Ungroup className="h-3 w-3 mr-1" />
                  Ungroup
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setShowBulkEdit(true)}
                  disabled={selectedFieldIndices.size < 2}
                  title="Bulk Edit (Ctrl+B)"
                >
                  <Edit2 className="h-3 w-3 mr-1" />
                  Bulk Edit
                </Button>
              </div>
            </div>

            {/* Document Viewer - Scrollable container with all pages */}
            <div 
              ref={scrollContainerRef} 
              className="flex-1 p-4"
              onScroll={handleScroll}
              style={{
                overflow: 'auto',
                cursor: isPanMode ? 'grab' : 'default',
              }}
            >
              {isLoadingPdf ? (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div>
                    <p className="text-sm text-muted-foreground">Loading PDF...</p>
                  </div>
                </div>
              ) : pdfError ? (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center text-destructive">
                    <p>{pdfError}</p>
                  </div>
                </div>
              ) : (
                // PDF pages
                <div className="flex flex-col items-center" style={{ gap: PAGE_GAP }}>
                  {pageDimensions.map((dim, index) => {
                    const pageNum = index + 1;
                    return (
                      <div
                        key={pageNum}
                        ref={(el) => {
                          if (el) {
                            pageRefsRef.current.set(pageNum, el);
                          } else {
                            pageRefsRef.current.delete(pageNum);
                          }
                        }}
                        className="relative bg-white shadow-lg"
                        style={{
                          width: dim.width * zoom,
                          height: dim.height * zoom,
                        }}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          // Only start selection if clicking on empty space (not on a field)
                          if ((e.target as HTMLElement).closest('[data-field-id]')) return;
                          
                          const rect = e.currentTarget.getBoundingClientRect();
                          const x = (e.clientX - rect.left) / zoom;
                          const y = (e.clientY - rect.top) / zoom;
                          mouseDownPosRef.current = { x, y };
                          
                          if (isPanMode) {
                            panStartRef.current = {
                              x: e.clientX,
                              y: e.clientY,
                              scrollLeft: scrollContainerRef.current?.scrollLeft || 0,
                              scrollTop: scrollContainerRef.current?.scrollTop || 0,
                            };
                            setIsPanning(true);
                          } else {
                            // Start selection immediately on mousedown
                            setSelectionBoxStart({ x, y, pageNum });
                            setIsSelectionActive(true);
                          }
                        }}
                        onMouseMove={(e) => {
                          if (isPanning && panStartRef.current && scrollContainerRef.current) {
                            const dx = e.clientX - panStartRef.current.x;
                            const dy = e.clientY - panStartRef.current.y;
                            scrollContainerRef.current.scrollLeft = panStartRef.current.scrollLeft - dx;
                            scrollContainerRef.current.scrollTop = panStartRef.current.scrollTop - dy;
                            return;
                          }
                          
                          if (!isSelectionActive || !selectionBoxStart || selectionBoxStart.pageNum !== pageNum) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const x = (e.clientX - rect.left) / zoom;
                          const y = (e.clientY - rect.top) / zoom;
                          setSelectionBoxCurrent({ x, y });
                          
                          // Live selection - select fields as the box is drawn
                          const minX = Math.min(selectionBoxStart.x, x);
                          const maxX = Math.max(selectionBoxStart.x, x);
                          const minY = Math.min(selectionBoxStart.y, y);
                          const maxY = Math.max(selectionBoxStart.y, y);
                          const selected = new Set<number>();
                          fields.forEach((field, idx) => {
                            if (field.pageNumber === pageNum && 
                                field.positionX < maxX && field.positionX + field.width > minX &&
                                field.positionY < maxY && field.positionY + field.height > minY) {
                              selected.add(idx);
                            }
                          });
                          setSelectedFieldIndices(selected);
                        }}
                        onMouseUp={(e) => {
                          if (selectionHoldTimerRef.current) {
                            clearTimeout(selectionHoldTimerRef.current);
                            selectionHoldTimerRef.current = null;
                          }
                          setIsPanning(false);
                          panStartRef.current = null;
                          
                          // Check if this was a simple click (no drag) to clear selection
                          const wasDragging = selectionBoxCurrent !== null;
                          
                          // Clear selection box visual but keep selected fields
                          setSelectionBoxStart(null);
                          setSelectionBoxCurrent(null);
                          setIsSelectionActive(false);
                          
                          // Only clear selection on simple click (no drag), not after dragging selection box
                          if (!wasDragging && !(e.target as HTMLElement).closest('[data-field-id]')) {
                            setSelectedField(null);
                            setSelectedFieldIndex(null);
                            setSelectedFieldIndices(new Set());
                          }
                        }}
                        onMouseLeave={() => {
                          if (selectionHoldTimerRef.current) {
                            clearTimeout(selectionHoldTimerRef.current);
                            selectionHoldTimerRef.current = null;
                          }
                          setIsPanning(false);
                          panStartRef.current = null;
                          // Keep selection on mouse leave, just clear the box visual
                          if (isSelectionActive) {
                            setSelectionBoxStart(null);
                            setSelectionBoxCurrent(null);
                            setIsSelectionActive(false);
                          }
                        }}
                      >
                        {/* Page number indicator */}
                        <div className="absolute -top-6 left-0 text-xs text-muted-foreground">
                          Page {pageNum}
                        </div>
                        
                        {/* Canvas for PDF rendering */}
                        <canvas
                          ref={(el) => {
                            if (el) {
                              canvasRefsRef.current.set(pageNum, el);
                            } else {
                              canvasRefsRef.current.delete(pageNum);
                            }
                          }}
                          className="absolute top-0 left-0"
                          style={{
                            width: '100%',
                            height: '100%',
                          }}
                        />
                        
                        {/* Loading placeholder */}
                        {!renderedPages.has(pageNum) && (
                          <div className="absolute inset-0 flex items-center justify-center bg-gray-50">
                            <div className="animate-pulse text-sm text-muted-foreground">
                              Loading page {pageNum}...
                            </div>
                          </div>
                        )}

                        {/* Grid Overlay */}
                        {renderGrid(pageNum)}
                        
                        {/* Selection Box Visual */}
                        {selectionBoxStart && selectionBoxCurrent && selectionBoxStart.pageNum === pageNum && (
                          <div
                            className="absolute border-2 border-blue-500 bg-blue-100/20 pointer-events-none"
                            style={{
                              left: Math.min(selectionBoxStart.x, selectionBoxCurrent.x) * zoom,
                              top: Math.min(selectionBoxStart.y, selectionBoxCurrent.y) * zoom,
                              width: Math.abs(selectionBoxCurrent.x - selectionBoxStart.x) * zoom,
                              height: Math.abs(selectionBoxCurrent.y - selectionBoxStart.y) * zoom,
                            }}
                          />
                        )}

                        {/* Alignment Guides for this page */}
                        {isDragging && selectedField?.pageNumber === pageNum && (
                          <>
                            {alignmentGuides.vertical.map((x, i) => (
                              <div
                                key={`v-${i}`}
                                className="absolute pointer-events-none z-50"
                                style={{
                                  left: x * zoom,
                                  top: 0,
                                  width: 1,
                                  height: '100%',
                                  backgroundColor: '#ff00ff',
                                  boxShadow: '0 0 4px #ff00ff',
                                }}
                              />
                            ))}
                            {alignmentGuides.horizontal.map((y, i) => (
                              <div
                                key={`h-${i}`}
                                className="absolute pointer-events-none z-50"
                                style={{
                                  left: 0,
                                  top: y * zoom,
                                  width: '100%',
                                  height: 1,
                                  backgroundColor: '#ff00ff',
                                  boxShadow: '0 0 4px #ff00ff',
                                }}
                              />
                            ))}
                          </>
                        )}

                        {/* Fields Overlay for this page */}
                        {fields.map((field, idx) => {
                          if (field.pageNumber !== pageNum) return null;
                          const isSelected = selectedFieldIndex === idx;
                          const isMultiSelected = selectedFieldIndices.has(idx);
                          const isRadioOrCheckbox = field.fieldType === 'radio' || field.fieldType === 'checkbox';
                          const isGrouped = !!field.visualGroupId;
                          
                          return (
                            <div
                              key={idx}
                              className={`absolute border-2 select-none ${getFieldColor(field.fieldType)} ${
                                isSelected ? 'ring-2 ring-primary ring-offset-1 shadow-lg z-10' : 
                                isMultiSelected ? 'ring-2 ring-blue-500 ring-offset-1 shadow-lg z-10 bg-blue-100/30' : 'hover:shadow-md'
                              } ${isDragging && isSelected ? 'cursor-grabbing' : 'cursor-grab'} ${isGrouped ? 'border-dashed' : ''}`}
                              style={{
                                left: field.positionX * zoom,
                                top: field.positionY * zoom,
                                width: field.width * zoom,
                                height: field.height * zoom,
                              }}
                              onClick={(e) => handleFieldClick(field, idx, e)}
                              onDoubleClick={(e) => handleFieldDoubleClick(field, idx, e)}
                              onMouseDown={(e) => handleFieldDragStart(field, idx, e)}
                            >
                              {/* Field Label */}
                              <div 
                                className="absolute -top-4 left-0 text-[9px] bg-white px-0.5 rounded shadow-sm whitespace-nowrap border leading-tight flex items-center gap-0.5"
                                style={{ transform: `scale(${1/zoom})`, transformOrigin: 'bottom left' }}
                              >
                                {isGrouped && <Group className="h-2 w-2 text-purple-500" />}
                                {field.label || field.fieldName}
                                {field.isRequired && <span className="text-red-500 ml-0.5 text-sm font-bold">*</span>}
                              </div>
                              
                              {/* Field Type Icon or Checked State */}
                              <div className="absolute inset-0 flex items-center justify-center">
                                {field.fieldType === 'button' ? (
                                  // Render button fields as actual buttons
                                  <div className="w-full h-full bg-blue-600 rounded flex items-center justify-center text-white text-xs font-medium px-2 overflow-hidden">
                                    <ExternalLink className="h-3 w-3 mr-1 shrink-0" />
                                    <span className="truncate">{field.label || 'Button'}</span>
                                  </div>
                                ) : isRadioOrCheckbox && field.defaultChecked ? (
                                  // Show checked state for default checked fields
                                  field.fieldType === 'checkbox' ? (
                                    <div className="w-3/4 h-3/4 bg-green-500 rounded-sm flex items-center justify-center">
                                      <Check className="w-full h-full text-white" />
                                    </div>
                                  ) : (
                                    <div className="w-3/4 h-3/4 bg-orange-500 rounded-full flex items-center justify-center">
                                      <div className="w-1/2 h-1/2 bg-white rounded-full" />
                                    </div>
                                  )
                                ) : (
                                  <div className="opacity-40">
                                    {FIELD_TYPES.find(f => f.type === field.fieldType)?.icon}
                                  </div>
                                )}
                              </div>
                              
                              {/* Resize handle */}
                              {isSelected && (
                                <div
                                  className="absolute -right-1 -bottom-1 w-3 h-3 bg-primary rounded-sm cursor-se-resize"
                                  style={{ transform: `scale(${1/zoom})`, transformOrigin: 'center' }}
                                  onMouseDown={(e) => handleResizeStart(field, idx, e)}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar - Field Properties */}
          <div className="w-56 border-l bg-white p-3 overflow-y-auto shrink-0">
            {selectedField && selectedFieldIndex !== null ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-sm">Properties</h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                    onClick={handleDeleteField}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2 p-1.5 bg-muted rounded text-xs">
                    {FIELD_TYPES.find(f => f.type === selectedField.fieldType)?.icon}
                    <span>{FIELD_TYPES.find(f => f.type === selectedField.fieldType)?.label}</span>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Field Name</Label>
                    <Input
                      value={selectedField.fieldName}
                      onChange={(e) => handleUpdateField({ fieldName: e.target.value })}
                      className="h-7 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">{selectedField.fieldType === 'button' ? 'Button Text' : 'Label'}</Label>
                    <Input
                      value={selectedField.label}
                      onChange={(e) => handleUpdateField({ label: e.target.value })}
                      className="h-7 text-xs"
                      placeholder={selectedField.fieldType === 'button' ? 'e.g., Download Form' : ''}
                    />
                  </div>

                  {selectedField.fieldType === 'button' && (
                    <div className="space-y-1">
                      <Label className="text-xs">Link URL</Label>
                      <Input
                        value={selectedField.linkUrl || ''}
                        onChange={(e) => handleUpdateField({ linkUrl: e.target.value })}
                        className="h-7 text-xs"
                        placeholder="https://example.com/file.pdf"
                      />
                      {selectedField.linkUrl && (
                        <a
                          href={selectedField.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Test link
                        </a>
                      )}
                    </div>
                  )}

                  {selectedField.fieldType === 'upload' && (
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <Label className="text-xs">Accepted File Types</Label>
                        <Select
                          value={(selectedField.acceptedFileTypes || ['application/pdf', 'image/jpeg', 'image/png']).join(',')}
                          onValueChange={(v) => handleUpdateField({ acceptedFileTypes: v.split(',') })}
                        >
                          <SelectTrigger className="h-7 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="application/pdf,image/jpeg,image/png" className="text-xs">
                              PDF & Images (Default)
                            </SelectItem>
                            <SelectItem value="application/pdf" className="text-xs">
                              PDF Only
                            </SelectItem>
                            <SelectItem value="image/jpeg,image/png" className="text-xs">
                              Images Only (JPG, PNG)
                            </SelectItem>
                            <SelectItem value="application/pdf,image/jpeg,image/png,image/gif,image/webp" className="text-xs">
                              PDF & All Images
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-[10px] text-muted-foreground">
                          Files allowed for patient upload
                        </p>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs">Max File Size</Label>
                        <Select
                          value={String(selectedField.maxFileSize || 10485760)}
                          onValueChange={(v) => handleUpdateField({ maxFileSize: parseInt(v) })}
                        >
                          <SelectTrigger className="h-7 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="5242880" className="text-xs">5 MB</SelectItem>
                            <SelectItem value="10485760" className="text-xs">10 MB (Default)</SelectItem>
                            <SelectItem value="20971520" className="text-xs">20 MB</SelectItem>
                            <SelectItem value="52428800" className="text-xs">50 MB</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs">Max Files</Label>
                        <Select
                          value={String(selectedField.maxFiles || 5)}
                          onValueChange={(v) => handleUpdateField({ maxFiles: parseInt(v) })}
                        >
                          <SelectTrigger className="h-7 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1" className="text-xs">1 file</SelectItem>
                            <SelectItem value="3" className="text-xs">3 files</SelectItem>
                            <SelectItem value="5" className="text-xs">5 files (Default)</SelectItem>
                            <SelectItem value="10" className="text-xs">10 files</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-[10px] text-muted-foreground">
                          Uploaded files will be appended to the end of the PDF
                        </p>
                      </div>
                    </div>
                  )}

                  {['text', 'number', 'date', 'phone', 'ssn'].includes(selectedField.fieldType) && (
                    <div className="space-y-1">
                      <Label className="text-xs">Font Size</Label>
                      <Select
                        value={String(selectedField.fontSize)}
                        onValueChange={(v) => handleUpdateField({ fontSize: parseInt(v) })}
                      >
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {FONT_SIZES.map((size) => (
                            <SelectItem key={size} value={String(size)} className="text-xs">
                              {size}pt
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {['text', 'number', 'date', 'phone', 'ssn'].includes(selectedField.fieldType) && (
                    <div className="space-y-1">
                      <Label className="text-xs">Placeholder</Label>
                      <Input
                        value={selectedField.placeholder}
                        onChange={(e) => handleUpdateField({ placeholder: e.target.value })}
                        className="h-7 text-xs"
                      />
                    </div>
                  )}

                  {(selectedField.fieldType === 'checkbox' || selectedField.fieldType === 'radio') && (
                    <div className="space-y-2">
                      <div className="space-y-1">
                        <Label className="text-xs">Question Group</Label>
                        <Input
                          value={selectedField.questionGroupName || ''}
                          onChange={(e) => {
                            const newGroupName = e.target.value;
                            // Update all fields in the current group to have the new group name
                            if (selectedField.questionGroupName) {
                              const updatedFields = fields.map(f =>
                                f.questionGroupName === selectedField.questionGroupName
                                  ? { ...f, questionGroupName: newGroupName }
                                  : f
                              );
                              setFields(updatedFields);
                            } else {
                              handleUpdateField({ questionGroupName: newGroupName });
                            }
                          }}
                          className="h-7 text-xs"
                          placeholder="e.g., q1"
                        />
                      </div>

                      {/* Show all members of this group */}
                      {selectedField.questionGroupName && (() => {
                        const groupMembers = fields.filter(f => f.questionGroupName === selectedField.questionGroupName);
                        if (groupMembers.length > 1) {
                          return (
                            <div className="space-y-1">
                              <Label className="text-xs">Group Members ({groupMembers.length})</Label>
                              <div className="space-y-1 max-h-32 overflow-y-auto">
                                {groupMembers.map((member, idx) => (
                                  <div 
                                    key={idx}
                                    className={`flex items-center justify-between p-1.5 rounded text-xs cursor-pointer transition-colors ${
                                      member === selectedField 
                                        ? 'bg-primary/20 border border-primary' 
                                        : 'bg-muted hover:bg-muted/80'
                                    }`}
                                    onClick={() => {
                                      const fieldIndex = fields.indexOf(member);
                                      setSelectedField(member);
                                      setSelectedFieldIndex(fieldIndex);
                                    }}
                                  >
                                    <span className="truncate flex-1">
                                      {member.label || member.fieldName || `Option ${idx + 1}`}
                                    </span>
                                    {member === selectedField && (
                                      <span className="text-[10px] text-primary ml-1">●</span>
                                    )}
                                  </div>
                                ))}
                              </div>
                              <p className="text-[10px] text-muted-foreground">
                                Click to select • Changes apply to all
                              </p>
                              
                              {/* Selection Mode Toggle - only for groups with 2+ fields */}
                              <div className="mt-3 pt-3 border-t space-y-2">
                                <Label className="text-xs font-medium">Selection Mode</Label>
                                <div className="flex gap-2">
                                  <Button
                                    variant={selectedField.selectionMode === 'single' || (!selectedField.selectionMode && selectedField.fieldType === 'radio') ? 'default' : 'outline'}
                                    size="sm"
                                    className="flex-1 h-7 text-xs"
                                    onClick={() => {
                                      // Update all fields in the group to single select
                                      const updatedFields = fields.map(f =>
                                        f.questionGroupName === selectedField.questionGroupName
                                          ? { ...f, selectionMode: 'single' as SelectionMode }
                                          : f
                                      );
                                      setFields(updatedFields);
                                      setSelectedField({ ...selectedField, selectionMode: 'single' });
                                      toast.success('Group set to single-select (one choice only)');
                                    }}
                                  >
                                    Single Select
                                  </Button>
                                  <Button
                                    variant={selectedField.selectionMode === 'multi' || (!selectedField.selectionMode && selectedField.fieldType === 'checkbox') ? 'default' : 'outline'}
                                    size="sm"
                                    className="flex-1 h-7 text-xs"
                                    onClick={() => {
                                      // Update all fields in the group to multi select
                                      const updatedFields = fields.map(f =>
                                        f.questionGroupName === selectedField.questionGroupName
                                          ? { ...f, selectionMode: 'multi' as SelectionMode }
                                          : f
                                      );
                                      setFields(updatedFields);
                                      setSelectedField({ ...selectedField, selectionMode: 'multi' });
                                      toast.success('Group set to multi-select (multiple choices allowed)');
                                    }}
                                  >
                                    Multi Select
                                  </Button>
                                </div>
                                <p className="text-[10px] text-muted-foreground">
                                  {selectedField.selectionMode === 'multi' || (!selectedField.selectionMode && selectedField.fieldType === 'checkbox')
                                    ? 'Patients can select multiple options'
                                    : 'Patients can only select one option'}
                                </p>
                              </div>

                              {/* Scoring Group */}
                              <div className="mt-3 pt-3 border-t space-y-2">
                                <div className="space-y-1">
                                  <Label className="text-xs">Scoring Group</Label>
                                  <Input
                                    value={selectedField.scoringGroupName || ''}
                                    onChange={(e) => {
                                      const newScoringGroup = e.target.value || undefined;
                                      // Update all fields in the current question group to have the same scoring group
                                      const updatedFields = fields.map(f =>
                                        f.questionGroupName === selectedField.questionGroupName
                                          ? { ...f, scoringGroupName: newScoringGroup }
                                          : f
                                      );
                                      setFields(updatedFields);
                                      setSelectedField({ ...selectedField, scoringGroupName: newScoringGroup });
                                      setHasUnsavedChanges(true);
                                    }}
                                    className="h-7 text-xs"
                                    placeholder="e.g., assessment1"
                                  />
                                  <p className="text-[10px] text-muted-foreground">
                                    Group multiple questions together for score aggregation
                                  </p>
                                </div>
                              </div>

                              {/* Scoring Configuration - only show if scoring group is set */}
                              {selectedField.scoringGroupName && (() => {
                                const scoringGroupName = selectedField.scoringGroupName;
                                const config = scoringConfigs.get(scoringGroupName) || {
                                  scoringGroupName,
                                  scoringEnabled: false,
                                  scoringMethod: 'sum' as ScoringMethod,
                                  scoreOutputFieldName: null,
                                  interpretationOutputFieldName: null,
                                  scoringRanges: [],
                                };

                                const updateScoringConfig = (updates: Partial<ScoringConfig>) => {
                                  const newConfigs = new Map(scoringConfigs);
                                  newConfigs.set(scoringGroupName, { ...config, ...updates });
                                  setScoringConfigs(newConfigs);
                                  setHasUnsavedChanges(true);
                                };

                                // Get text/number fields for output selection
                                const outputFields = fields.filter(f =>
                                  ['text', 'number'].includes(f.fieldType) && f.scoringGroupName !== scoringGroupName
                                );

                                // Get all fields in this scoring group (may span multiple question groups)
                                const scoringGroupFields = fields.filter(f => f.scoringGroupName === scoringGroupName);
                                const questionGroupsInScoring = Array.from(new Set(scoringGroupFields.map(f => f.questionGroupName).filter(Boolean)));

                                // Check for unscorable fields in scoring group
                                const unscorableTypes = ['signature', 'initials', 'date', 'phone', 'ssn', 'text'];
                                const hasUnscorableFields = scoringGroupFields.some(f =>
                                  unscorableTypes.includes(f.fieldType) && f.fieldType !== 'number'
                                );

                                return (
                                  <div className="mt-3 pt-3 border-t space-y-2">
                                    <div className="flex items-center justify-between">
                                      <Label className="text-xs font-medium">Enable Scoring</Label>
                                      <Switch
                                        checked={config.scoringEnabled}
                                        onCheckedChange={(checked) => updateScoringConfig({ scoringEnabled: checked })}
                                        className="scale-75"
                                      />
                                    </div>

                                    {/* Show question groups in this scoring group */}
                                    {questionGroupsInScoring.length > 1 && (
                                      <div className="text-[10px] text-muted-foreground bg-muted p-2 rounded">
                                        Questions in this scoring group: {questionGroupsInScoring.join(', ')}
                                      </div>
                                    )}

                                    {hasUnscorableFields && config.scoringEnabled && (
                                      <p className="text-[10px] text-amber-600 bg-amber-50 p-2 rounded">
                                        Note: Only radio, checkbox, and number fields contribute to scoring.
                                      </p>
                                    )}

                                    {config.scoringEnabled && (
                                      <>
                                        <div className="space-y-1">
                                          <Label className="text-xs">Aggregation Method</Label>
                                          <Select
                                            value={config.scoringMethod}
                                            onValueChange={(v) => updateScoringConfig({ scoringMethod: v as ScoringMethod })}
                                          >
                                            <SelectTrigger className="h-7 text-xs">
                                              <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="sum">Sum</SelectItem>
                                              <SelectItem value="average">Average</SelectItem>
                                              <SelectItem value="max">Maximum</SelectItem>
                                              <SelectItem value="min">Minimum</SelectItem>
                                              <SelectItem value="count">Count Selected</SelectItem>
                                            </SelectContent>
                                          </Select>
                                        </div>

                                        {/* Score values for each option in the scoring group */}
                                        <div className="space-y-1">
                                          <Label className="text-xs">Option Score Values</Label>
                                          <div className="space-y-1 max-h-48 overflow-y-auto">
                                            {scoringGroupFields.map((member, idx) => (
                                              <div key={idx} className="flex items-center gap-2">
                                                <span className="text-xs truncate flex-1">
                                                  {member.label || member.fieldName || `Option ${idx + 1}`}
                                                </span>
                                                <Input
                                                  type="number"
                                                  value={member.scoreValue ?? ''}
                                                  onChange={(e) => {
                                                    const val = e.target.value === '' ? null : parseInt(e.target.value);
                                                    const fieldIndex = fields.indexOf(member);
                                                    const updatedFields = [...fields];
                                                    updatedFields[fieldIndex] = { ...member, scoreValue: val };
                                                    setFields(updatedFields);
                                                    if (member === selectedField) {
                                                      setSelectedField({ ...selectedField, scoreValue: val });
                                                    }
                                                    setHasUnsavedChanges(true);
                                                  }}
                                                  className="h-6 w-16 text-xs"
                                                  placeholder="0"
                                                />
                                              </div>
                                            ))}
                                          </div>
                                        </div>

                                        {/* Output field selectors */}
                                        <div className="space-y-1">
                                          <Label className="text-xs">Score Output Field</Label>
                                          <Select
                                            value={config.scoreOutputFieldName || 'none'}
                                            onValueChange={(v) => updateScoringConfig({
                                              scoreOutputFieldName: v === 'none' ? null : v
                                            })}
                                          >
                                            <SelectTrigger className="h-7 text-xs">
                                              <SelectValue placeholder="Select field..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="none">None</SelectItem>
                                              {outputFields.map(f => (
                                                <SelectItem key={f.fieldName} value={f.fieldName}>
                                                  {f.label || f.fieldName}
                                                </SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        </div>

                                        <div className="space-y-1">
                                          <Label className="text-xs">Interpretation Output Field</Label>
                                          <Select
                                            value={config.interpretationOutputFieldName || 'none'}
                                            onValueChange={(v) => updateScoringConfig({
                                              interpretationOutputFieldName: v === 'none' ? null : v
                                            })}
                                          >
                                            <SelectTrigger className="h-7 text-xs">
                                              <SelectValue placeholder="Select field..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="none">None</SelectItem>
                                              {outputFields.filter(f => f.fieldType === 'text').map(f => (
                                                <SelectItem key={f.fieldName} value={f.fieldName}>
                                                  {f.label || f.fieldName}
                                                </SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        </div>

                                        {/* Score Ranges */}
                                        <div className="space-y-1">
                                          <div className="flex items-center justify-between">
                                            <Label className="text-xs">Score Ranges</Label>
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              className="h-5 text-[10px] px-1"
                                              onClick={() => {
                                                const newRanges = [...config.scoringRanges, { min: 0, max: 10, label: '' }];
                                                updateScoringConfig({ scoringRanges: newRanges });
                                              }}
                                            >
                                              <Plus className="h-3 w-3 mr-0.5" />
                                              Add
                                            </Button>
                                          </div>
                                          {config.scoringRanges.length > 0 ? (
                                            <div className="space-y-1">
                                              {config.scoringRanges.map((range, rangeIdx) => (
                                                <div key={rangeIdx} className="flex items-center gap-1">
                                                  <Input
                                                    type="number"
                                                    value={range.min}
                                                    onChange={(e) => {
                                                      const newRanges = [...config.scoringRanges];
                                                      newRanges[rangeIdx] = { ...range, min: parseInt(e.target.value) || 0 };
                                                      updateScoringConfig({ scoringRanges: newRanges });
                                                    }}
                                                    className="h-6 w-12 text-xs"
                                                    placeholder="Min"
                                                  />
                                                  <span className="text-xs">-</span>
                                                  <Input
                                                    type="number"
                                                    value={range.max}
                                                    onChange={(e) => {
                                                      const newRanges = [...config.scoringRanges];
                                                      newRanges[rangeIdx] = { ...range, max: parseInt(e.target.value) || 0 };
                                                      updateScoringConfig({ scoringRanges: newRanges });
                                                    }}
                                                    className="h-6 w-12 text-xs"
                                                    placeholder="Max"
                                                  />
                                                  <Input
                                                    value={range.label}
                                                    onChange={(e) => {
                                                      const newRanges = [...config.scoringRanges];
                                                      newRanges[rangeIdx] = { ...range, label: e.target.value };
                                                      updateScoringConfig({ scoringRanges: newRanges });
                                                    }}
                                                    className="h-6 flex-1 text-xs"
                                                    placeholder="Label"
                                                  />
                                                  <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-5 w-5 p-0"
                                                    onClick={() => {
                                                      const newRanges = config.scoringRanges.filter((_, i) => i !== rangeIdx);
                                                      updateScoringConfig({ scoringRanges: newRanges });
                                                    }}
                                                  >
                                                    <Trash2 className="h-3 w-3" />
                                                  </Button>
                                                </div>
                                              ))}
                                            </div>
                                          ) : (
                                            <p className="text-[10px] text-muted-foreground">
                                              No ranges defined. Score will display without interpretation.
                                            </p>
                                          )}
                                          <p className="text-[10px] text-muted-foreground">
                                            Ranges: min (inclusive) to max (exclusive)
                                          </p>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          );
                        }
                        return null;
                      })()}
                      
                      {/* Add Option Button */}
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full h-7 text-xs mt-2"
                        onClick={() => {
                          if (selectedFieldIndex !== null) {
                            addGroupOption(selectedField, selectedFieldIndex);
                          }
                        }}
                      >
                        <Plus className="h-3 w-3 mr-1" />
                        Add Option to Group
                      </Button>
                      <p className="text-[10px] text-muted-foreground">
                        Or click + on field to add options
                      </p>
                    </div>
                  )}

                  {selectedField.fieldType !== 'button' && (
                    <div className="flex items-center justify-between">
                      <Label className="text-xs">Required</Label>
                      <Switch
                        checked={selectedField.isRequired}
                        onCheckedChange={(checked) => handleUpdateField({ isRequired: checked })}
                        className="scale-75"
                      />
                    </div>
                  )}

                  {/* Autofill Options */}
                  {selectedField.fieldType === 'date' && (
                    <div className="flex items-center justify-between">
                      <Label className="text-xs">Default to Signing Date</Label>
                      <Switch
                        checked={selectedField.defaultToSigningDate}
                        onCheckedChange={(checked) => {
                          // Prevent enabling signing date if birthdate is set
                          if (checked && selectedField.demographicType === 'patient_dob') {
                            toast.error('Cannot use signing date when birthdate autofill is enabled');
                            return;
                          }
                          handleUpdateField({ defaultToSigningDate: checked });
                        }}
                        className="scale-75"
                        disabled={selectedField.demographicType === 'patient_dob'}
                      />
                    </div>
                  )}

                  {(selectedField.fieldType === 'checkbox' || selectedField.fieldType === 'radio') && (
                    <div className="flex items-center justify-between">
                      <Label className="text-xs">Default Checked</Label>
                      <Switch
                        checked={selectedField.defaultChecked}
                        onCheckedChange={(checked) => handleUpdateField({ defaultChecked: checked })}
                        className="scale-75"
                      />
                    </div>
                  )}

                  {['text', 'date'].includes(selectedField.fieldType) && (
                    <div className="space-y-1">
                      <Label className="text-xs">Auto-fill from Demographics</Label>
                      <Select
                        value={selectedField.demographicType}
                        onValueChange={(v) => {
                          const newType = v as DemographicType;
                          // If setting to birthdate, disable signing date autofill
                          if (newType === 'patient_dob' && selectedField.defaultToSigningDate) {
                            handleUpdateField({ demographicType: newType, defaultToSigningDate: false });
                            toast.info('Disabled signing date autofill (conflicts with birthdate)');
                          } else {
                            handleUpdateField({ demographicType: newType });
                          }
                        }}
                      >
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue placeholder="None" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none" className="text-xs">None</SelectItem>
                          {selectedField.fieldType === 'text' && (
                            <>
                              <SelectItem value="patient_full_name" className="text-xs">Patient Full Name</SelectItem>
                              <SelectItem value="patient_first_name" className="text-xs">Patient First Name</SelectItem>
                              <SelectItem value="patient_last_name" className="text-xs">Patient Last Name</SelectItem>
                            </>
                          )}
                          {selectedField.fieldType === 'date' && (
                            <SelectItem value="patient_dob" className="text-xs">Patient Date of Birth</SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                      {selectedField.fieldType === 'date' && selectedField.demographicType === 'patient_dob' && (
                        <p className="text-[10px] text-amber-600">Signing date autofill disabled when using birthdate</p>
                      )}
                    </div>
                  )}

                  <Separator />

                  {/* Page selector for moving fields between pages */}
                  {totalPages > 1 && (
                    <div className="space-y-1">
                      <Label className="text-xs">Page</Label>
                      <Select
                        value={String(selectedField.pageNumber)}
                        onValueChange={(v) => {
                          const newPage = parseInt(v);
                          if (newPage !== selectedField.pageNumber) {
                            // Move field to new page, reset position to top-left area
                            handleUpdateField({
                              pageNumber: newPage,
                              positionX: 50,
                              positionY: 50
                            });
                            // Scroll to the new page
                            scrollToPage(newPage);
                          }
                        }}
                      >
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Array.from({ length: totalPages }, (_, i) => (
                            <SelectItem key={i + 1} value={String(i + 1)} className="text-xs">
                              Page {i + 1}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px]">X</Label>
                      <Input
                        type="number"
                        value={selectedField.positionX}
                        onChange={(e) => handleUpdateField({ positionX: parseInt(e.target.value) || 0 })}
                        className="h-6 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Y</Label>
                      <Input
                        type="number"
                        value={selectedField.positionY}
                        onChange={(e) => handleUpdateField({ positionY: parseInt(e.target.value) || 0 })}
                        className="h-6 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">W</Label>
                      <Input
                        type="number"
                        value={selectedField.width}
                        onChange={(e) => handleUpdateField({ width: parseInt(e.target.value) || 50 })}
                        className="h-6 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">H</Label>
                      <Input
                        type="number"
                        value={selectedField.height}
                        onChange={(e) => {
                          const minHeight = getMinHeightForFont(selectedField.fontSize);
                          const newHeight = Math.max(minHeight, parseInt(e.target.value) || minHeight);
                          handleUpdateField({ height: newHeight });
                        }}
                        className="h-6 text-xs"
                        min={getMinHeightForFont(selectedField.fontSize)}
                      />
                    </div>
                  </div>

                  {selectedField.fieldType === 'text' && (
                    <div className="space-y-1">
                      <Label className="text-xs">Default Value</Label>
                      <Input
                        value={selectedField.defaultValue}
                        onChange={(e) => handleUpdateField({ defaultValue: e.target.value })}
                        className="h-7 text-xs"
                      />
                    </div>
                  )}

                  {['text', 'number', 'phone', 'ssn'].includes(selectedField.fieldType) && (
                    <div className="space-y-1">
                      <Label className="text-xs">Validation Pattern</Label>
                      <Select
                        value={selectedField.validationPattern || 'none'}
                        onValueChange={(v) => {
                          if (v === 'none') {
                            handleUpdateField({ validationPattern: undefined });
                          } else if (v === 'custom') {
                            // Will open custom dialog
                            setShowCustomValidation(true);
                          } else {
                            const preset = VALIDATION_PRESETS[v as keyof typeof VALIDATION_PRESETS];
                            if (preset) {
                              handleUpdateField({ validationPattern: preset.pattern });
                            }
                          }
                        }}
                      >
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none" className="text-xs">None</SelectItem>
                          {getPresetOptions().map(opt => (
                            <SelectItem key={opt.value} value={opt.value} className="text-xs">
                              {opt.label}
                            </SelectItem>
                          ))}
                          <SelectItem value="custom" className="text-xs">Custom Pattern</SelectItem>
                        </SelectContent>
                      </Select>
                      {selectedField.validationPattern && (
                        <div className="text-xs text-muted-foreground p-1 bg-muted rounded">
                          <div className="font-mono text-xs break-all">{selectedField.validationPattern}</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
                <Layers className="h-10 w-10 mb-3 opacity-50" />
                <p className="text-sm font-medium">Select a field</p>
                <p className="text-xs mt-1">Click a field to edit</p>
              </div>
            )}
          </div>
        </div>
      {/* Edit Field Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Field</DialogTitle>
            <DialogDescription>
              Configure field properties
            </DialogDescription>
          </DialogHeader>
          {selectedField && (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Field Name</Label>
                <Input
                  value={selectedField.fieldName}
                  onChange={(e) => handleUpdateField({ fieldName: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Label</Label>
                <Input
                  value={selectedField.label}
                  onChange={(e) => handleUpdateField({ label: e.target.value })}
                />
              </div>
              {['text', 'number', 'date', 'phone', 'ssn'].includes(selectedField.fieldType) && (
                <div className="space-y-2">
                  <Label>Font Size</Label>
                  <Select
                    value={String(selectedField.fontSize)}
                    onValueChange={(v) => handleUpdateField({ fontSize: parseInt(v) })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FONT_SIZES.map((size) => (
                        <SelectItem key={size} value={String(size)}>
                          {size}pt
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {(selectedField.fieldType === 'checkbox' || selectedField.fieldType === 'radio') && (
                <div className="space-y-2">
                  <Label>Question Group</Label>
                  <Input
                    value={selectedField.questionGroupName}
                    onChange={(e) => handleUpdateField({ questionGroupName: e.target.value })}
                    placeholder="Group related options together"
                  />
                </div>
              )}
              <div className="flex items-center gap-2">
                <Switch
                  checked={selectedField.isRequired}
                  onCheckedChange={(checked) => handleUpdateField({ isRequired: checked })}
                />
                <Label>Required field</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Exit Confirmation Dialog */}
      <Dialog open={showExitDialog} onOpenChange={setShowExitDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Unsaved Changes</DialogTitle>
            <DialogDescription>
              You have unsaved changes. Would you like to save them before leaving?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex gap-2 sm:justify-between">
            <Button
              variant="outline"
              onClick={() => setShowExitDialog(false)}
            >
              Cancel
            </Button>
            <div className="flex gap-2">
              <Button
                variant="destructive"
                onClick={() => {
                  setShowExitDialog(false);
                  navigate('/documents');
                }}
              >
                Discard
              </Button>
              <Button
                onClick={() => {
                  setPendingExit(true);
                  handleSaveFields();
                  setShowExitDialog(false);
                }}
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending ? 'Saving...' : 'Save & Exit'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Edit Dialog */}
      <Dialog open={showBulkEdit} onOpenChange={setShowBulkEdit}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Bulk Edit Fields</DialogTitle>
            <DialogDescription>
              Apply changes to {selectedFieldIndices.size} selected fields
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Font Size</Label>
              <Select
                value={bulkEditFontSize !== null ? String(bulkEditFontSize) : ''}
                onValueChange={(v) => setBulkEditFontSize(v ? parseInt(v) : null)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Keep current" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Keep current</SelectItem>
                  {FONT_SIZES.map(size => (
                    <SelectItem key={size} value={String(size)}>{size}pt</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between">
              <Label>Required</Label>
              <Select
                value={bulkEditRequired !== null ? (bulkEditRequired ? 'true' : 'false') : ''}
                onValueChange={(v) => setBulkEditRequired(v === '' ? null : v === 'true')}
              >
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="Keep current" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Keep current</SelectItem>
                  <SelectItem value="true">Required</SelectItem>
                  <SelectItem value="false">Optional</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowBulkEdit(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const indices = Array.from(selectedFieldIndices);
                const updates: Partial<Field> = {};
                if (bulkEditFontSize !== null) updates.fontSize = bulkEditFontSize;
                if (bulkEditRequired !== null) updates.isRequired = bulkEditRequired;

                setFields(prev => prev.map((f, i) => 
                  indices.includes(i) ? { ...f, ...updates } : f
                ));

                setShowBulkEdit(false);
                setBulkEditFontSize(null);
                setBulkEditRequired(null);
                toast.success(`Updated ${indices.length} fields`);
              }}
              disabled={bulkEditFontSize === null && bulkEditRequired === null}
            >
              Apply Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Custom Validation Pattern Dialog */}
      <Dialog open={showCustomValidation} onOpenChange={setShowCustomValidation}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Custom Validation Pattern</DialogTitle>
            <DialogDescription>
              Enter a regular expression pattern to validate field input
            </DialogDescription>
          </DialogHeader>
          {selectedField && (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Regex Pattern</Label>
                <Input
                  value={customValidationPattern || selectedField.validationPattern || ''}
                  onChange={(e) => setCustomValidationPattern(e.target.value)}
                  placeholder="^[a-zA-Z0-9]+$"
                  className="font-mono text-xs"
                />
                <p className="text-xs text-muted-foreground">
                  Example: ^[0-9]{'{3}'}-[0-9]{'{2}'}-[0-9]{'{4}'}$ for SSN format
                </p>
              </div>

              <div className="space-y-2">
                <Label>Test Pattern</Label>
                <Input
                  value={validationTestValue}
                  onChange={(e) => {
                    setValidationTestValue(e.target.value);
                    if (customValidationPattern) {
                      setValidationTestResult(validateField(e.target.value, customValidationPattern));
                    }
                  }}
                  placeholder="Enter test value"
                />
                {validationTestResult && (
                  <div className={`text-xs p-2 rounded ${validationTestResult.valid ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                    {validationTestResult.valid ? 'Valid' : `Invalid: ${validationTestResult.error || 'Pattern mismatch'}`}
                  </div>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCustomValidation(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (customValidationPattern) {
                  handleUpdateField({ validationPattern: customValidationPattern });
                  setShowCustomValidation(false);
                  setCustomValidationPattern('');
                  setValidationTestValue('');
                  setValidationTestResult(null);
                  toast.success('Validation pattern applied');
                }
              }}
              disabled={!customValidationPattern}
            >
              Apply Pattern
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Copy Fields from Document Dialog */}
      <Dialog open={copyFromDocDialogOpen} onOpenChange={(open) => {
        setCopyFromDocDialogOpen(open);
        if (!open) {
          setSelectedSourceDocId(null);
          setCopyDocSearchQuery('');
        }
      }}>
        <DialogContent className="max-w-lg max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Copy Fields from Another Document</DialogTitle>
            <DialogDescription>
              Select a document to copy its field mappings. Documents with the same page count ({document?.pageCount || 1}) work best.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 flex-1 overflow-hidden flex flex-col">
            <div className="space-y-2 flex-1 overflow-hidden flex flex-col">
              <Label>Select Source Document</Label>
              <Input
                placeholder="Search documents..."
                value={copyDocSearchQuery}
                onChange={(e) => setCopyDocSearchQuery(e.target.value)}
                className="mb-2"
              />
              <div className="border rounded-md overflow-y-auto max-h-[200px]">
                {allDocuments
                  ?.filter(doc =>
                    doc.id !== documentId && // Exclude current document
                    doc.name.toLowerCase().includes(copyDocSearchQuery.toLowerCase())
                  )
                  .map(doc => {
                    const isSelected = selectedSourceDocId === doc.id;
                    const samePageCount = doc.pageCount === (document?.pageCount || 1);
                    return (
                      <div
                        key={doc.id}
                        onClick={() => setSelectedSourceDocId(doc.id)}
                        className={`flex items-center justify-between p-2 cursor-pointer hover:bg-muted/50 border-b last:border-b-0 ${isSelected ? 'bg-primary/10' : ''}`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span className="truncate text-sm">{doc.name}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 ml-2">
                          <Badge variant={samePageCount ? "default" : "outline"} className="text-xs">
                            {doc.pageCount}p
                          </Badge>
                          <Badge variant="outline" className="text-xs">
                            {doc.language === 'es' ? 'ES' : 'EN'}
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                {allDocuments?.filter(doc =>
                  doc.id !== documentId &&
                  doc.name.toLowerCase().includes(copyDocSearchQuery.toLowerCase())
                ).length === 0 && (
                  <p className="text-xs text-muted-foreground p-3 text-center">
                    No documents found.
                  </p>
                )}
              </div>
            </div>

            {selectedSourceDocId && sourceDocumentData && (
              <div className="bg-muted/50 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{sourceDocumentData.name}</span>
                  <Badge variant="secondary">{sourceDocumentData.fields?.length || 0} fields</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {sourceDocumentData.pageCount} page(s) • {sourceDocumentData.language === 'es' ? 'Spanish' : 'English'}
                </p>
                {sourceDocumentData.pageCount !== (document?.pageCount || 1) && (
                  <p className="text-xs text-red-600 font-medium">
                    Warning: Page count mismatch! Source has {sourceDocumentData.pageCount} page(s), current document has {document?.pageCount || 1}.
                  </p>
                )}
                {fields.length > 0 && (
                  <p className="text-xs text-amber-600 font-medium">
                    This will replace all {fields.length} existing field(s) on the current document.
                  </p>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setCopyFromDocDialogOpen(false);
              setSelectedSourceDocId(null);
              setCopyDocSearchQuery('');
            }}>
              Cancel
            </Button>
            <Button
              onClick={handleCopyFieldsFromDocument}
              disabled={!selectedSourceDocId || !sourceDocumentData?.fields?.length}
            >
              Copy Fields
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
