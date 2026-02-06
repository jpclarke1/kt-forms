import { useState, useEffect, useMemo, useRef } from "react";
import React from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";
import { formatDateOnlyLA, formatDateLongLA, formatDateTimeLA, diffInDaysLA, isTodayLA, isTomorrowLA, parseDateLA } from "@shared/dateUtils";
import {
  Calendar,
  Clock,
  MapPin,
  FileText,
  Send,
  Copy,
  Check,
  Plus,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Loader2,
  AlertTriangle,
  Languages,
  History,
  RefreshCw,
  Link as LinkIcon,
  FolderPlus,
  Trash2,
  File,
  X,
  Search,
  Star,
  Pencil,
  CheckCircle2,
  CircleDashed,
  CircleDot,
  ScrollText,
  User,
  Edit,
  ArrowUpDown,
  Filter,
  SortAsc,
  SortDesc,
  FileCheck,
  FileClock,
  Download,
  ExternalLink,
  Eye,
  Mail,
} from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";

interface PatientContact {
  id: number;
  name: string;
  relationship: string;
  phone?: string;
  email?: string;
  isPrimary: boolean;
}

interface AppointmentFormsManagerProps {
  patientId: number;
  patientLanguage?: string;
  patientDateOfBirth?: string;
  patientDefaultLocationId?: number;
  patientContacts?: PatientContact[];
  onSendSms?: (message: string, contactId?: number) => Promise<void>;
  onSendEmail?: (formLink: string, contactEmail: string, appointmentInfo?: { date?: string; time?: string; appointmentId?: number; sessionId?: number; contactId?: number }) => Promise<void>;
  smsEnabled?: boolean;
}

export function AppointmentFormsManager({
  patientId,
  patientLanguage = "en",
  patientDateOfBirth,
  patientDefaultLocationId,
  patientContacts = [],
  onSendSms,
  onSendEmail,
  smsEnabled = false,
}: AppointmentFormsManagerProps) {
  const [selectedTab, setSelectedTab] = useState("upcoming");
  const [showNewAppointment, setShowNewAppointment] = useState(false);
  const [expandedAppointments, setExpandedAppointments] = useState<Set<number>>(new Set());
  const [expandedStandalone, setExpandedStandalone] = useState<Set<number>>(new Set());
  
  // New appointment form state
  const [appointmentDate, setAppointmentDate] = useState<Date | undefined>(undefined);
  const [dateInputValue, setDateInputValue] = useState("");
  const [appointmentTime, setAppointmentTime] = useState("");
  const [appointmentPeriod, setAppointmentPeriod] = useState<"AM" | "PM">("AM");
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  const [selectedVisitTypeId, setSelectedVisitTypeId] = useState<string>("");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [includeConsents, setIncludeConsents] = useState(true);
  const [notes, setNotes] = useState("");
  const [visitTypeSearch, setVisitTypeSearch] = useState("");
  const [selectedContactId, setSelectedContactId] = useState<number | null>(null);
  // Ref to store contact ID for auto-send in mutation callback
  const pendingContactIdRef = useRef<number | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);
  const [conflictWarning, setConflictWarning] = useState<{
    conflicts: Array<{
      appointmentId: number;
      patientName: string;
      appointmentTime: string | null;
      visitCode: string;
      conflictType: 'exact' | 'overlap';
    }>;
    acknowledged: boolean;
  } | null>(null);
  
  // Additional forms state
  const [selectedAppointmentForForms, setSelectedAppointmentForForms] = useState<number | null>(null);
  const [selectedSessionIdForForms, setSelectedSessionIdForForms] = useState<number | null>(null);
  const [additionalGroupId, setAdditionalGroupId] = useState<string>("");
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  
  // SMS contact selection state - track selected contact per appointment
  const [smsContactSelection, setSmsContactSelection] = useState<Record<number, number>>({});

  // Email contact selection state - track selected email contact per appointment
  const [emailContactSelection, setEmailContactSelection] = useState<Record<number, number>>({});

  // Blank form packet download state
  const [downloadingBlankFormsId, setDownloadingBlankFormsId] = useState<number | null>(null);

  // Form removal state
  const [showRemoveDialog, setShowRemoveDialog] = useState(false);
  const [removeSessionId, setRemoveSessionId] = useState<number | null>(null);
  const [removeGroupId, setRemoveGroupId] = useState<number | null>(null);
  const [removeGroupName, setRemoveGroupName] = useState<string>("");
  
  // Documents tab state - pagination, filtering, sorting
  const [docPage, setDocPage] = useState(1);
  const [docPageSize] = useState(10);
  const [docSearch, setDocSearch] = useState("");
  const [docSearchInput, setDocSearchInput] = useState("");
  const [docFilterConsentsOnly, setDocFilterConsentsOnly] = useState(false);
  const [docSortBy, setDocSortBy] = useState<'date' | 'name' | 'status'>('date');
  const [docSortOrder, setDocSortOrder] = useState<'asc' | 'desc'>('desc');
  const [docDateRange, setDocDateRange] = useState<'all' | 'last30' | 'last90' | 'thisYear' | 'custom'>('all');
  const [docCustomStartDate, setDocCustomStartDate] = useState<Date | undefined>(undefined);
  const [docCustomEndDate, setDocCustomEndDate] = useState<Date | undefined>(undefined);
  
  // Expanded document rows state
  const [expandedDocRows, setExpandedDocRows] = useState<Set<number>>(new Set());
  const [docCopiedLink, setDocCopiedLink] = useState<number | null>(null);
  const [docSmsContactSelection, setDocSmsContactSelection] = useState<Record<number, number>>({});
  const [docEmailContactSelection, setDocEmailContactSelection] = useState<Record<number, number>>({});
  const [docEmailSending, setDocEmailSending] = useState<Record<number, boolean>>({});
  const [showDocAddFormsDialog, setShowDocAddFormsDialog] = useState(false);
  const [selectedDocSessionId, setSelectedDocSessionId] = useState<number | null>(null);
  const [docAdditionalGroupId, setDocAdditionalGroupId] = useState<string>("");
  
  const utils = trpc.useUtils();
  
  // Queries
  const { data: upcomingAppointments, isLoading: loadingUpcoming } = 
    trpc.appointmentsEnhanced.getUpcoming.useQuery({ patientId });
  
  const { data: pastAppointments, isLoading: loadingPast } = 
    trpc.appointmentsEnhanced.getPast.useQuery({ patientId, days: 90 });
  
  const { data: standaloneDocuments, isLoading: loadingStandalone } = 
    trpc.appointmentsEnhanced.getStandaloneDocuments.useQuery({ patientId });
  
  // Calculate date range for filtering
  const getDateRangeFilter = () => {
    const now = new Date();
    switch (docDateRange) {
      case 'last30':
        return { startDate: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000), endDate: now };
      case 'last90':
        return { startDate: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000), endDate: now };
      case 'thisYear':
        return { startDate: new Date(now.getFullYear(), 0, 1), endDate: now };
      case 'custom':
        return { startDate: docCustomStartDate, endDate: docCustomEndDate };
      default:
        return { startDate: undefined, endDate: undefined };
    }
  };
  const dateRangeFilter = getDateRangeFilter();
  
  // Document history query with pagination, filtering, sorting
  const { data: documentHistory, isLoading: loadingDocHistory } = 
    trpc.appointmentsEnhanced.getDocumentHistory.useQuery({
      patientId,
      limit: docPageSize,
      offset: (docPage - 1) * docPageSize,
      search: docSearch,
      filterConsentsOnly: docFilterConsentsOnly,
      sortBy: docSortBy,
      sortOrder: docSortOrder,
      startDate: dateRangeFilter.startDate?.toISOString(),
      endDate: dateRangeFilter.endDate?.toISOString(),
    });
  
  const { data: locations } = trpc.locations.list.useQuery();
  const { data: visitTypes } = trpc.visitTypes.active.useQuery();
  const { data: documentGroups } = trpc.documentGroups.active.useQuery();
  const { data: formPackets } = trpc.formPackets.list.useQuery();
  
  const { data: patientConsents } = trpc.consents.byPatient.useQuery(
    { patientId },
    { enabled: !!patientId }
  );
  
  // Check if patient has valid consents for the current year (from backend)
  // This is the source of truth for whether new consents should be sent
  const { data: consentValidityData } = trpc.consents.hasValidForYear.useQuery(
    { patientId },
    { enabled: !!patientId }
  );

  // Get session document groups when adding forms to a session (to filter out already-added groups)
  const activeSessionIdForAddForms = selectedSessionIdForForms || selectedDocSessionId;
  const { data: sessionGroupsForAddForms } = trpc.appointmentsEnhanced.getSessionDocumentGroups.useQuery(
    { sessionId: activeSessionIdForAddForms! },
    { enabled: !!activeSessionIdForAddForms }
  );

  // Compute document groups already in the session (for filtering the dropdown)
  const existingGroupIdsInSession = useMemo(() => {
    if (!sessionGroupsForAddForms) return new Set<number>();
    return new Set(sessionGroupsForAddForms.map((g: any) => g.documentGroup.id));
  }, [sessionGroupsForAddForms]);

  // Send form link via email/SMS - defined first so it can be used in createAppointmentMutation
  const sendLinkMutation = trpc.patientFormSessions.sendLink.useMutation({
    onSuccess: (data) => {
      if (data.emailSent && data.smsSent) {
        toast.success('Forms sent via email and SMS!');
      } else if (data.emailSent) {
        toast.success('Form link sent via email!');
      } else if (data.smsSent) {
        toast.success('Form link sent via SMS!');
      }
      if (data.emailError) {
        toast.error(`Email failed: ${data.emailError}`);
      }
      if (data.smsError) {
        toast.error(`SMS failed: ${data.smsError}`);
      }
    },
    onError: (error) => {
      toast.error(`Failed to send forms: ${error.message}`);
    },
  });

  // Mutations
  const createAppointmentMutation = trpc.appointmentsEnhanced.createWithForms.useMutation({
    onSuccess: (data) => {
      // Auto-send forms via email and SMS if a form link was generated
      if (data.formLink && pendingContactIdRef.current) {
        const fullFormLink = `${window.location.origin}${data.formLink}`;
        sendLinkMutation.mutate({
          patientId,
          formLink: fullFormLink,
          sendVia: 'both',
          contactId: pendingContactIdRef.current,
          sessionId: data.session?.id, // Include sessionId so sendLink can retrieve appointment/location data
        });
        toast.success("Appointment created - sending forms...");
      } else if (data.formLink) {
        toast.success("Appointment created with form link!");
      } else {
        toast.success("Appointment created (no forms required)");
      }
      pendingContactIdRef.current = null;
      setShowNewAppointment(false);
      resetNewAppointmentForm();
      utils.appointmentsEnhanced.getUpcoming.invalidate({ patientId });
      utils.consents.hasValidForYear.invalidate({ patientId });
      setExpandedAppointments(prev => { const newSet = new Set(prev); newSet.add(data.appointment.id); return newSet; });
    },
    onError: (error) => toast.error(error.message),
  });
  
  const addDocumentGroupMutation = trpc.appointmentsEnhanced.addDocumentGroup.useMutation({
    onSuccess: () => {
      toast.success("Additional forms added!");
      setSelectedAppointmentForForms(null);
      setSelectedSessionIdForForms(null);
      setAdditionalGroupId("");
      utils.appointmentsEnhanced.getUpcoming.invalidate({ patientId });
      utils.appointmentsEnhanced.getPast.invalidate({ patientId });
      utils.appointmentsEnhanced.getStandaloneDocuments.invalidate({ patientId });
      utils.appointmentsEnhanced.getSessionDocumentGroups.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
  
  const removeDocumentGroupMutation = trpc.appointmentsEnhanced.removeDocumentGroup.useMutation({
    onSuccess: () => {
      toast.success("Forms removed successfully!");
      setShowRemoveDialog(false);
      setRemoveSessionId(null);
      setRemoveGroupId(null);
      setRemoveGroupName("");
      utils.appointmentsEnhanced.getUpcoming.invalidate({ patientId });
      utils.appointmentsEnhanced.getPast.invalidate({ patientId });
      utils.appointmentsEnhanced.getStandaloneDocuments.invalidate({ patientId });
    },
    onError: (error) => toast.error(error.message),
  });
  
  const recordSendMutation = trpc.appointmentsEnhanced.recordSend.useMutation({
    onSuccess: () => {
      utils.appointmentsEnhanced.getUpcoming.invalidate({ patientId });
      utils.appointmentsEnhanced.getPast.invalidate({ patientId });
    },
  });

  const deleteAppointmentMutation = trpc.appointmentsEnhanced.delete.useMutation({
    onSuccess: () => {
      toast.success("Appointment deleted successfully!");
      setDeleteConfirmOpen(false);
      setAppointmentToDelete(null);
      utils.appointmentsEnhanced.getUpcoming.invalidate({ patientId });
      utils.appointmentsEnhanced.getPast.invalidate({ patientId });
    },
    onError: (error) => toast.error(error.message),
  });
  
  const updateAppointmentMutation = trpc.appointmentsEnhanced.update.useMutation({
    onSuccess: () => {
      toast.success("Appointment updated successfully!");
      setEditDialogOpen(false);
      setAppointmentToEdit(null);
      utils.appointmentsEnhanced.getUpcoming.invalidate({ patientId });
      utils.appointmentsEnhanced.getPast.invalidate({ patientId });
    },
    onError: (error) => toast.error(error.message),
  });
  
  // Delete confirmation state
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [appointmentToDelete, setAppointmentToDelete] = useState<{ id: number; date: string; visitType?: string } | null>(null);
  
  // Edit appointment state
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [appointmentToEdit, setAppointmentToEdit] = useState<{
    id: number;
    date: Date;
    time: string;
    period: 'AM' | 'PM';
    locationId: number | null;
    visitTypeId: number | null;
    visitType?: string;
  } | null>(null);
  const [editDateInputValue, setEditDateInputValue] = useState("");
  const [editTimeValue, setEditTimeValue] = useState("");
  const [editPeriod, setEditPeriod] = useState<'AM' | 'PM'>('AM');
  const [editLocationId, setEditLocationId] = useState<string>("");
  const [editVisitTypeId, setEditVisitTypeId] = useState<string>("");
  const [editVisitTypeSearch, setEditVisitTypeSearch] = useState("");
  
  // Computed values
  // Use backend validity check as the source of truth for whether consents are needed
  // This checks for ANY consent documents (completed, in progress, or pending) from the current year
  const consentExpiredInfo = useMemo(() => {
    // If backend says patient has valid consents for the year, don't show as expired
    if (consentValidityData?.hasValidConsent) {
      // Count consent documents on file
      const consentCount = patientConsents?.length || 0;
      return { 
        expired: false, 
        message: `${consentCount} consent forms on file`, 
        lastDate: null,
        hasValidForYear: true 
      };
    }
    
    // Fallback to old logic for display purposes
    if (!patientConsents || patientConsents.length === 0) {
      return { expired: true, message: "No consent forms on file", lastDate: null, hasValidForYear: false };
    }
    const sortedConsents = [...patientConsents].sort(
      (a, b) => new Date(b.signedAt || b.createdAt).getTime() - new Date(a.signedAt || a.createdAt).getTime()
    );
    const mostRecent = sortedConsents[0];
    const consentDate = new Date(mostRecent.signedAt || mostRecent.createdAt);
    const daysSinceConsent = Math.abs(diffInDaysLA(consentDate, new Date()));
    
    if (daysSinceConsent > 365) {
      return { expired: true, message: `Consent expired (${formatDateOnlyLA(consentDate)})`, lastDate: consentDate, hasValidForYear: false };
    }
    return { expired: false, message: `Valid until ${formatDateOnlyLA(new Date(consentDate.getTime() + 365 * 24 * 60 * 60 * 1000))}`, lastDate: consentDate, hasValidForYear: true };
  }, [patientConsents, consentValidityData]);
  
  const consentGroup = useMemo(() => {
    return documentGroups?.find((g: any) => g.isConsent && g.language === patientLanguage) ||
           documentGroups?.find((g: any) => g.isConsent);
  }, [documentGroups, patientLanguage]);
  
  // Auto-select document group when visit type changes
  // Prioritizes: 1) Patient's language match, 2) Default packet, 3) English packet, 4) First available
  useEffect(() => {
    if (selectedVisitTypeId && formPackets && documentGroups) {
      const packetsForVisit = formPackets.filter(
        (p: any) => p.visitTypeId === parseInt(selectedVisitTypeId) && p.isActive
      );

      if (packetsForVisit.length > 0) {
        // Find packet matching patient's language preference
        const matchingLangPacket = packetsForVisit.find((p: any) => {
          const group = documentGroups.find((g: any) => g.id === p.documentGroupId);
          return group?.language === patientLanguage;
        });

        // Fall back to default packet
        const defaultPacket = packetsForVisit.find((p: any) => p.isDefault);

        // Fall back to English packet
        const englishPacket = packetsForVisit.find((p: any) => {
          const group = documentGroups.find((g: any) => g.id === p.documentGroupId);
          return group?.language === 'en';
        });

        // Use first match in priority order
        const selectedPacket = matchingLangPacket || defaultPacket || englishPacket || packetsForVisit[0];
        setSelectedGroupId(selectedPacket.documentGroupId.toString());
      } else {
        // Clear the document group if the new visit type has no packets
        setSelectedGroupId("");
      }
    }
  }, [selectedVisitTypeId, formPackets, documentGroups, patientLanguage]);

  // Auto-select primary contact when patientContacts loads
  useEffect(() => {
    if (patientContacts.length > 0 && !selectedContactId) {
      const primaryContact = patientContacts.find(c => c.isPrimary) || patientContacts[0];
      setSelectedContactId(primaryContact?.id || null);
    }
  }, [patientContacts]);

  const selectedGroup = documentGroups?.find((g: any) => g.id === parseInt(selectedGroupId));
  const languageMismatch = useMemo(() => {
    if (!selectedGroup) return null;
    const groupLang = selectedGroup.language || 'en';
    if (patientLanguage !== groupLang) {
      return { message: patientLanguage === 'es' ? "Patient speaks Spanish, forms are in English." : "Patient speaks English, forms are in Spanish." };
    }
    return null;
  }, [selectedGroup, patientLanguage]);
  
  // Calculate patient age in months and years
  const patientAge = useMemo(() => {
    if (!patientDateOfBirth) return null;
    const dob = new Date(patientDateOfBirth);
    const now = new Date();
    const ageInMonths = (now.getFullYear() - dob.getFullYear()) * 12 + (now.getMonth() - dob.getMonth());
    const ageInYears = Math.floor(ageInMonths / 12);
    return { months: ageInMonths, years: ageInYears };
  }, [patientDateOfBirth]);
  
  // Smart visit type sorting based on patient age
  const sortedVisitTypes = useMemo(() => {
    if (!visitTypes) return [];
    
    // Filter by search
    let filtered = visitTypes.filter((type: any) => 
      type.name.toLowerCase().includes(visitTypeSearch.toLowerCase()) ||
      type.code?.toLowerCase().includes(visitTypeSearch.toLowerCase())
    );
    
    // Parse age from visit type name (e.g., "2 MONTH", "6 MONTH", "5-8 YR")
    const parseAgeFromName = (name: string): { minMonths: number; maxMonths: number } | null => {
      const lowerName = name.toLowerCase();
      // Match patterns like "2 month", "6 month", "12 month", "15 month", "18 month", "24 month"
      const monthMatch = lowerName.match(/(\d+)\s*month/);
      if (monthMatch) {
        const months = parseInt(monthMatch[1]);
        return { minMonths: months - 1, maxMonths: months + 1 };
      }
      // Match patterns like "2 yr", "3 yr", "4 yr", "5-8 yr", "9-11 yr"
      const yearRangeMatch = lowerName.match(/(\d+)-(\d+)\s*yr/);
      if (yearRangeMatch) {
        const minYears = parseInt(yearRangeMatch[1]);
        const maxYears = parseInt(yearRangeMatch[2]);
        return { minMonths: minYears * 12, maxMonths: (maxYears + 1) * 12 };
      }
      const yearMatch = lowerName.match(/(\d+)\s*yr/);
      if (yearMatch) {
        const years = parseInt(yearMatch[1]);
        return { minMonths: years * 12 - 6, maxMonths: years * 12 + 6 };
      }
      // Newborn
      if (lowerName.includes('newborn')) {
        return { minMonths: 0, maxMonths: 1 };
      }
      return null;
    };
    
      // Score each visit type based on relevance to patient age
      const scored = filtered.map((type: any) => {
        let score = 0;
        const ageRange = parseAgeFromName(type.name);
        let isAgeAppropriate = false;
        const lowerName = type.name.toLowerCase();
        
        // Check if visit type is explicitly for adults
        const isAdultVisitType = lowerName.includes('adult');
        // Check if visit type is pediatric-specific sick visits
        // Actual names: "NEW PATIENT SICK VISIT", "SICK ESTABLISHED PATIENT"
        const isPediatricSick = lowerName.includes('new patient sick') || lowerName.includes('sick established');
        
        // For adults (18+ years), prioritize Adult-named visit types
        const isAdult = patientAge && patientAge.years >= 18;
        
        // If patient age is known and visit type has age info, check match
        if (patientAge && ageRange && !isAdult) {
          // Only mark age-appropriate for children/teens
          if (patientAge.months >= ageRange.minMonths && patientAge.months <= ageRange.maxMonths) {
            score = 1000; // Age-appropriate well visit gets highest priority for kids
            isAgeAppropriate = true;
          }
        }
        
        // Category-based scoring - different for adults vs children
        if (isAdult) {
          // For adults: Adult-specific visits get highest priority
          if (isAdultVisitType) {
            score += 500; // Adult Well, Adult Telehealth, etc. at top
            isAgeAppropriate = true;
          } else if (isPediatricSick) {
            score += 20; // Pediatric sick visits lower for adults
          } else if (type.category === 'shot_visit') {
            score += 90;
          } else if (type.category === 'follow_up') {
            score += 80;
          } else if (type.category === 'telehealth') {
            score += 70;
          } else if (type.category === 'sick_visit') {
            score += 60; // Generic sick visits in middle
          } else if (type.category === 'well_visit') {
            score += 30; // Pediatric well visits lower for adults
          } else {
            score += 10;
          }
        } else {
          // For children: Age-appropriate Well Visit (1000) > New Patient Sick/Sick Established (500) > Other Well Visits (100) > Other Sick > Shot > Follow-up > Telehealth > Other
          // Adult-named visits should be at the bottom for children
          if (isAdultVisitType) {
            score += 5; // Adult visits at bottom for children
          } else if (isPediatricSick) {
            score += 500; // New Patient Sick and Sick Established right after age-appropriate well visits (which have 1000)
          } else if (type.category === 'well_visit') {
            score += 100;
          } else if (type.category === 'sick_visit') {
            score += 80;
          } else if (type.category === 'shot_visit') {
            score += 60;
          } else if (type.category === 'follow_up') {
            score += 40;
          } else if (type.category === 'telehealth') {
            score += 20;
          } else {
            score += 10;
          }
        }
        
        return { ...type, score, isAgeAppropriate };
      });
    
    // Sort by score descending, then by name
    return scored.sort((a: any, b: any) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.name.localeCompare(b.name);
    });
  }, [visitTypes, patientAge, visitTypeSearch]);
  
  // Set default location when dialog opens
  useEffect(() => {
    if (showNewAppointment && patientDefaultLocationId && !selectedLocationId) {
      setSelectedLocationId(patientDefaultLocationId.toString());
    }
  }, [showNewAppointment, patientDefaultLocationId, selectedLocationId]);
  
  // Convert 12-hour time to 24-hour format (moved here to be available for conflict check)
  const convertTo24Hour = (time12: string, period: "AM" | "PM"): string => {
    if (!time12 || !time12.includes(':')) return '';
    const parts = time12.split(':');
    const hours = parseInt(parts[0]) || 0;
    const minutes = parseInt(parts[1]) || 0;
    let hours24 = hours;
    if (period === "PM" && hours !== 12) hours24 = hours + 12;
    if (period === "AM" && hours === 12) hours24 = 0;
    return `${hours24.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
  };
  
  // Check for appointment conflicts when date, time, or location changes
  const checkConflictsMutation = trpc.appointmentsEnhanced.checkConflicts.useQuery(
    {
      locationId: parseInt(selectedLocationId) || 0,
      appointmentDate: appointmentDate?.toISOString() || '',
      appointmentTime: appointmentTime ? convertTo24Hour(appointmentTime, appointmentPeriod) : '',
    },
    {
      enabled: !!(appointmentDate && appointmentTime && selectedLocationId && appointmentTime.includes(':')),
      refetchOnWindowFocus: false,
    }
  );
  
  // Update conflict warning when conflicts are found
  useEffect(() => {
    if (checkConflictsMutation.data && checkConflictsMutation.data.length > 0) {
      setConflictWarning({
        conflicts: checkConflictsMutation.data,
        acknowledged: false,
      });
    } else if (checkConflictsMutation.data && checkConflictsMutation.data.length === 0) {
      setConflictWarning(null);
    }
  }, [checkConflictsMutation.data]);
  
  // Handlers
  const resetNewAppointmentForm = () => {
    setAppointmentDate(undefined);
    setDateInputValue("");
    setAppointmentTime("");
    setAppointmentPeriod("AM");
    // Keep the default location if patient has one
    if (patientDefaultLocationId) {
      setSelectedLocationId(patientDefaultLocationId.toString());
    } else {
      setSelectedLocationId("");
    }
    setSelectedVisitTypeId("");
    setSelectedGroupId("");
    setIncludeConsents(true);
    setNotes("");
    setVisitTypeSearch("");
    setDateError(null);
    setTimeError(null);
    setConflictWarning(null);
    // Reset to primary contact or first contact
    const primaryContact = patientContacts.find(c => c.isPrimary) || patientContacts[0];
    setSelectedContactId(primaryContact?.id || null);
  };
  
  const handleCreateAppointment = () => {
    const selectedVisitType = visitTypes?.find((v: any) => v.id === parseInt(selectedVisitTypeId));

    // Validate all required fields
    if (!appointmentDate) {
      toast.error("Please select an appointment date");
      return;
    }

    if (!appointmentTime || !/^\d{1,2}:\d{2}$/.test(appointmentTime)) {
      toast.error("Please enter a valid time (HH:MM format)");
      return;
    }

    if (timeError) {
      toast.error("Please fix the time error before proceeding");
      return;
    }

    if (!selectedLocationId) {
      toast.error("Please select a location");
      return;
    }

    if (!selectedVisitTypeId) {
      toast.error("Please select a visit type");
      return;
    }

    // Document group is optional - appointment can be created without forms

    // Check if there's a conflict warning that hasn't been acknowledged
    if (conflictWarning && conflictWarning.conflicts.length > 0 && !conflictWarning.acknowledged) {
      toast.error("Please acknowledge the scheduling conflict before proceeding");
      return;
    }

    const visitType = selectedVisitType?.category || 'well_visit';
    const time24 = convertTo24Hour(appointmentTime, appointmentPeriod);

    // Validate that selected document group exists in current data
    if (selectedGroupId) {
      const groupExists = documentGroups?.some((g: any) => g.id === parseInt(selectedGroupId));
      if (!groupExists) {
        toast.error("Selected document group no longer exists. Please refresh and try again.");
        return;
      }
    }

    // Validate consent group if including consents
    const shouldIncludeConsents = consentExpiredInfo.expired && includeConsents;
    if (shouldIncludeConsents && consentGroup?.id) {
      const consentExists = documentGroups?.some((g: any) => g.id === consentGroup.id);
      if (!consentExists) {
        toast.error("Consent group no longer exists. Please refresh and try again.");
        return;
      }
    }

    // Store contact ID for auto-send in mutation callback
    pendingContactIdRef.current = selectedContactId;

    createAppointmentMutation.mutate({
      patientId,
      appointmentDate: appointmentDate.toISOString(),
      appointmentTime: time24,
      locationId: parseInt(selectedLocationId),
      visitTypeId: parseInt(selectedVisitTypeId),
      visitCode: selectedVisitType?.name || `APT-${Date.now()}`,
      visitType: visitType as 'well_visit' | 'sick_visit' | 'no_forms',
      documentGroupId: selectedGroupId ? parseInt(selectedGroupId) : undefined,
      notes: notes || undefined,
      includeConsents: shouldIncludeConsents,
      consentGroupId: shouldIncludeConsents ? consentGroup?.id : undefined,
    });
  };
  
  const handleCopyLink = async (link: string, appointmentId?: number, sessionId?: number) => {
    try {
      const fullLink = `${window.location.origin}${link}`;
      await navigator.clipboard.writeText(fullLink);
      setCopiedLink(link);
      toast.success("Link copied!");
      if (appointmentId && sessionId) {
        recordSendMutation.mutate({ appointmentId, sessionId, sentVia: 'manual_copy' });
      }
      setTimeout(() => setCopiedLink(null), 2000);
    } catch { toast.error("Failed to copy"); }
  };
  
  // Get clinic settings for message templates
  const { data: clinicSettings } = trpc.clinicSettings.get.useQuery();
  
  // Get patient data for message personalization
  const { data: patientData } = trpc.patients.getById.useQuery(
    { id: patientId },
    { enabled: !!patientId }
  );
  
  // Helper to build personalized message from template
  const buildFormMessage = (formLink: string, appointmentInfo?: { date?: string; time?: string }) => {
    let template = patientLanguage === 'es'
      ? clinicSettings?.formsMessageTemplateEs
      : clinicSettings?.formsMessageTemplateEn;
    
    // Fallback to default if no template
    if (!template) {
      template = patientLanguage === 'es'
        ? `Hola [patient_name], por favor complete sus formularios médicos. Haga clic aquí: [form_link]\n\n¿Preguntas? Llámenos al [clinic_phone].`
        : `Hi [patient_name], please complete your medical forms. Click here: [form_link]\n\nQuestions? Call us at [clinic_phone].`;
    }
    
    // Replace placeholders
    return template
      .replace(/\[patient_name\]/g, patientData ? `${patientData.firstName} ${patientData.lastName}` : '')
      .replace(/\[patient_first_name\]/g, patientData?.firstName || '')
      .replace(/\[appointment_date\]/g, appointmentInfo?.date || '')
      .replace(/\[appointment_time\]/g, appointmentInfo?.time || '')
      .replace(/\[form_link\]/g, formLink)
      .replace(/\[clinic_name\]/g, clinicSettings?.clinicName || 'Our clinic')
      .replace(/\[clinic_phone\]/g, clinicSettings?.clinicPhoneNumber || '');
  };
  
  // Helper to view completed PDF with fresh presigned URL
  const handleViewCompletedPdf = async (sessionId: number) => {
    try {
      const result = await utils.documents.getCompletedPdfUrl.fetch({ sessionId });
      window.open(result.url, '_blank');
    } catch (error: any) {
      toast.error(`Failed to open PDF: ${error.message}`);
    }
  };

  // Helper to download completed PDF with fresh presigned URL
  const handleDownloadCompletedPdf = async (sessionId: number, documentName: string) => {
    try {
      const result = await utils.documents.getCompletedPdfUrl.fetch({ sessionId });
      const link = document.createElement('a');
      link.href = result.url;
      link.download = `${documentName.replace(/\s+/g, '_')}.pdf`;
      link.click();
    } catch (error: any) {
      toast.error(`Failed to download PDF: ${error.message}`);
    }
  };

  const handleSendViaSms = async (link: string, appointmentId: number, sessionId: number, appointmentInfo?: { date?: string; time?: string }, contactId?: number) => {
    if (!onSendSms) return;
    const fullLink = `${window.location.origin}${link}`;
    const message = buildFormMessage(fullLink, appointmentInfo);
    try {
      await onSendSms(message, contactId);
      recordSendMutation.mutate({ appointmentId, sessionId, sentVia: 'sms' });
      toast.success("Form link sent via SMS!");
    } catch { toast.error("Failed to send SMS"); }
  };
  
  const handleResendLink = async (appointmentId: number, sessionId: number, accessToken: string, appointmentInfo?: { date?: string; time?: string }, contactId?: number) => {
    const link = `/forms/${accessToken}`;
    if (smsEnabled && onSendSms) {
      const fullLink = `${window.location.origin}${link}`;
      const message = buildFormMessage(fullLink, appointmentInfo);
      try {
        await onSendSms(message, contactId);
        recordSendMutation.mutate({ appointmentId, sessionId, sentVia: 'sms' });
        toast.success("Reminder sent!");
      } catch { toast.error("Failed to send reminder"); }
    } else {
      await handleCopyLink(link, appointmentId, sessionId);
    }
  };

  // Handle opening blank form packet documents in new tabs
  // Handle downloading combined blank forms PDF for an appointment's session
  const handleDownloadBlankPacket = async (
    appointmentId: number,
    sessionId: number | null | undefined,
    visitTypeId: number | null | undefined,
    visitCode: string | null | undefined
  ) => {
    setDownloadingBlankFormsId(appointmentId);

    try {
      // If appointment has a session, get combined PDF from that session
      if (sessionId) {
        console.log('[BlankPacket] Using session:', sessionId);
        const result = await utils.patientFormSessions.getBlankFormsForSession.fetch({ sessionId });
        console.log('[BlankPacket] Session result:', { documentCount: result.documentCount, pageCount: result.pageCount });

        if (result.pdf) {
          // Convert base64 to blob and download
          const byteCharacters = atob(result.pdf);
          const byteNumbers = new Array(byteCharacters.length);
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
          }
          const byteArray = new Uint8Array(byteNumbers);
          const blob = new Blob([byteArray], { type: 'application/pdf' });

          // Create download link
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `form-packet-${new Date().toISOString().split('T')[0]}.pdf`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);

          toast.success(`Downloaded ${result.documentCount} form(s), ${result.pageCount} pages`);
          return;
        } else if (result.error) {
          console.error('[BlankPacket] Error:', result.error);
        }
      }

      // Fallback to form packet by visit type if no session
      if (visitTypeId || visitCode) {
        console.log('[BlankPacket] Falling back to visit type:', { visitTypeId, visitCode });
        const result = await utils.formPackets.getCombinedBlankPacketPdf.fetch({
          visitTypeId: visitTypeId ?? undefined,
          visitCode: visitCode ?? undefined,
          language: patientLanguage as 'en' | 'es' | undefined,
        });

        if (result.pdf) {
          // Convert base64 to blob and download
          const byteCharacters = atob(result.pdf);
          const byteNumbers = new Array(byteCharacters.length);
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
          }
          const byteArray = new Uint8Array(byteNumbers);
          const blob = new Blob([byteArray], { type: 'application/pdf' });

          // Create download link
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `form-packet-${visitCode || 'forms'}-${new Date().toISOString().split('T')[0]}.pdf`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);

          toast.success(`Downloaded ${result.documentCount} form(s), ${result.pageCount} pages`);
          return;
        }
      }

      toast.error("No forms found for this appointment");
    } catch (error) {
      console.error("Failed to download forms:", error);
      toast.error("Failed to download forms");
    } finally {
      setDownloadingBlankFormsId(null);
    }
  };

  const handleRemoveDocumentGroup = (sessionId: number, groupId: number, groupName: string) => {
    setRemoveSessionId(sessionId);
    setRemoveGroupId(groupId);
    setRemoveGroupName(groupName);
    setShowRemoveDialog(true);
  };
  
  const confirmRemoveDocumentGroup = () => {
    if (removeSessionId && removeGroupId) {
      removeDocumentGroupMutation.mutate({
        sessionId: removeSessionId,
        documentGroupId: removeGroupId,
      });
    }
  };
  
  const toggleAppointmentExpanded = (id: number) => {
    setExpandedAppointments(prev => {
      const newSet = new Set(prev);
      newSet.has(id) ? newSet.delete(id) : newSet.add(id);
      return newSet;
    });
  };
  
  const toggleStandaloneExpanded = (id: number) => {
    setExpandedStandalone(prev => {
      const newSet = new Set(prev);
      newSet.has(id) ? newSet.delete(id) : newSet.add(id);
      return newSet;
    });
  };
  
  const getAppointmentDateLabel = (date: Date) => {
    if (isTodayLA(date)) return "Today";
    if (isTomorrowLA(date)) return "Tomorrow";
    return formatDateLongLA(date);
  };
  
  const getFormStatusBadge = (session: any) => {
    if (!session) return null;
    if (session.status === 'completed') return <Badge className="bg-green-100 text-green-800">Completed</Badge>;
    if (session.status === 'in_progress') return <Badge variant="secondary">In Progress</Badge>;
    if (session.status === 'expired') return <Badge variant="destructive">Expired</Badge>;
    return <Badge variant="outline">Pending</Badge>;
  };
  
  // Render appointment card
  const renderAppointmentCard = (apt: any, isPast: boolean = false) => {
    const isExpanded = expandedAppointments.has(apt.appointment.id);
    const hasSession = !!apt.formSession;
    const formLink = hasSession ? `/forms/${apt.formSession.accessToken}` : null;
    
    return (
      <Card key={apt.appointment.id} className="overflow-hidden">
        <Collapsible open={isExpanded} onOpenChange={() => toggleAppointmentExpanded(apt.appointment.id)}>
          <CollapsibleTrigger asChild>
            <div className="cursor-pointer hover:bg-muted/50 transition-colors p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                  <div>
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-primary" />
                      <span className="font-medium">{getAppointmentDateLabel(new Date(apt.appointment.appointmentDate))}</span>
                      {apt.appointment.appointmentTime && (
                        <><Clock className="h-4 w-4 text-muted-foreground ml-2" /><span className="text-sm text-muted-foreground">{apt.appointment.appointmentTime}</span></>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-sm text-muted-foreground">
                      {apt.visitType && <Badge variant="outline" className="text-xs">{apt.visitType.name}</Badge>}
                      {apt.location && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{apt.location.name}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {/* Form Status Progress Indicator */}
                  {apt.formSession && (
                    <div className="flex items-center gap-1.5 mr-2">
                      {apt.formSession.status === 'completed' ? (
                        <div className="flex items-center gap-1 text-green-600">
                          <CheckCircle2 className="h-4 w-4" />
                          <span className="text-xs font-medium">Complete</span>
                        </div>
                      ) : apt.formSession.status === 'in_progress' ? (
                        <div className="flex items-center gap-1 text-amber-600">
                          <CircleDot className="h-4 w-4" />
                          <span className="text-xs font-medium">In Progress</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 text-muted-foreground">
                          <CircleDashed className="h-4 w-4" />
                          <span className="text-xs font-medium">Pending</span>
                        </div>
                      )}
                    </div>
                  )}
                  {apt.sendCount > 0 && (
                    <Badge variant="secondary" className="text-xs gap-1">
                      {(apt.smsSendCount ?? 0) > 0 && <><Send className="h-3 w-3" />{apt.smsSendCount}</>}
                      {(apt.emailSendCount ?? 0) > 0 && <><Mail className="h-3 w-3" />{apt.emailSendCount}</>}
                      {!(apt.smsSendCount || apt.emailSendCount) && <><Send className="h-3 w-3" />{apt.sendCount}</>}
                    </Badge>
                  )}
                  {/* Download Blank Form Packet Button */}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-primary"
                    disabled={downloadingBlankFormsId === apt.appointment.id}
                    title="Download blank forms"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadBlankPacket(
                        apt.appointment.id,
                        apt.formSession?.id,
                        apt.visitType?.id,
                        apt.appointment.visitCode
                      );
                    }}
                  >
                    {downloadingBlankFormsId === apt.appointment.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                  </Button>
                  {!isPast && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        // Parse time to get hours and period
                        const timeStr = apt.appointment.appointmentTime || '09:00';
                        const [hours, minutes] = timeStr.split(':').map(Number);
                        const period = hours >= 12 ? 'PM' : 'AM';
                        const displayHours = hours > 12 ? hours - 12 : (hours === 0 ? 12 : hours);
                        const displayTime = `${displayHours.toString().padStart(2, '0')}:${(minutes || 0).toString().padStart(2, '0')}`;
                        
                        setAppointmentToEdit({
                          id: apt.appointment.id,
                          date: new Date(apt.appointment.appointmentDate),
                          time: displayTime,
                          period,
                          locationId: apt.location?.id || null,
                          visitTypeId: apt.visitType?.id || null,
                          visitType: apt.visitType?.name,
                        });
                        setEditDateInputValue(new Date(apt.appointment.appointmentDate).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: '2-digit', day: '2-digit', year: 'numeric' }));
                        setEditTimeValue(displayTime);
                        setEditPeriod(period);
                        setEditLocationId(apt.location?.id?.toString() || '');
                        setEditVisitTypeId(apt.visitType?.id?.toString() || '');
                        setEditVisitTypeSearch('');
                        setEditDialogOpen(true);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAppointmentToDelete({
                        id: apt.appointment.id,
                        date: formatDateOnlyLA(apt.appointment.appointmentDate),
                        visitType: apt.visitType?.name,
                      });
                      setDeleteConfirmOpen(true);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </CollapsibleTrigger>
          
          <CollapsibleContent>
            <CardContent className="pt-0 pb-4">
              <Separator className="mb-4" />
              {hasSession ? (
                <div className="space-y-4">
                  {/* Form Link Section */}
                  <div className="p-3 rounded-lg border bg-muted/30">
                    <div className="flex items-center justify-between mb-2">
                      <Label className="text-sm font-medium">Form Link</Label>
                      {apt.formSession.status === 'completed' && (
                        <Button variant="outline" size="sm" onClick={() => window.open(`/api/forms/${apt.formSession.accessToken}/download`, '_blank')}>
                          <FileText className="h-4 w-4 mr-1" />Download PDF
                        </Button>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Input value={`${window.location.origin}${formLink}`} readOnly className="font-mono text-xs flex-1" />
                      <Button variant="outline" size="icon" onClick={() => handleCopyLink(formLink!, apt.appointment.id, apt.formSession.id)}>
                        {copiedLink === formLink ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                      </Button>
                      {smsEnabled && onSendSms && apt.formSession.status !== 'completed' && (() => {
                        const phoneContacts = patientContacts.filter(c => c.phone);
                        const selectedContactId = smsContactSelection[apt.appointment.id] || phoneContacts.find(c => c.isPrimary)?.id || phoneContacts[0]?.id;
                        const selectedContact = phoneContacts.find(c => c.id === selectedContactId);
                        
                        return (
                          <div className="flex gap-1">
                            {phoneContacts.length > 1 && (
                              <Select
                                value={selectedContactId?.toString() || ''}
                                onValueChange={(value) => setSmsContactSelection(prev => ({ ...prev, [apt.appointment.id]: parseInt(value) }))}
                              >
                                <SelectTrigger className="w-[180px] h-9">
                                  <SelectValue placeholder="Select contact">
                                    {selectedContact ? `${selectedContact.name} (${selectedContact.relationship})` : 'Select contact'}
                                  </SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                  {phoneContacts.map(contact => (
                                    <SelectItem key={contact.id} value={contact.id.toString()}>
                                      <div className="flex flex-col">
                                        <span>{contact.name} ({contact.relationship})</span>
                                        <span className="text-xs text-muted-foreground">{contact.phone}</span>
                                      </div>
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                            <Button variant="outline" onClick={() => handleSendViaSms(
                              formLink!,
                              apt.appointment.id,
                              apt.formSession.id,
                              {
                                date: formatDateLongLA(apt.appointment.appointmentDate),
                                time: apt.appointment.appointmentTime || ''
                              },
                              selectedContactId
                            )}>
                              <Send className="h-4 w-4 mr-1" />Send SMS
                            </Button>
                          </div>
                        );
                      })()}
                      {onSendEmail && apt.formSession.status !== 'completed' && (() => {
                        const emailContacts = patientContacts.filter(c => c.email);
                        const selectedEmailContactId = emailContactSelection[apt.appointment.id] || emailContacts.find(c => c.isPrimary)?.id || emailContacts[0]?.id;
                        const selectedEmailContact = emailContacts.find(c => c.id === selectedEmailContactId);

                        if (emailContacts.length === 0) return null;

                        return (
                          <div className="flex gap-1">
                            {emailContacts.length > 1 && (
                              <Select
                                value={selectedEmailContactId?.toString() || ''}
                                onValueChange={(value) => setEmailContactSelection(prev => ({ ...prev, [apt.appointment.id]: parseInt(value) }))}
                              >
                                <SelectTrigger className="w-[180px] h-9">
                                  <SelectValue placeholder="Select email">
                                    {selectedEmailContact ? `${selectedEmailContact.name} (${selectedEmailContact.relationship})` : 'Select email'}
                                  </SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                  {emailContacts.map(contact => (
                                    <SelectItem key={contact.id} value={contact.id.toString()}>
                                      <div className="flex flex-col">
                                        <span>{contact.name} ({contact.relationship})</span>
                                        <span className="text-xs text-muted-foreground">{contact.email}</span>
                                      </div>
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                            <Button variant="outline" onClick={async () => {
                              if (selectedEmailContact?.email) {
                                try {
                                  await onSendEmail(
                                    formLink!,
                                    selectedEmailContact.email,
                                    {
                                      date: formatDateLongLA(apt.appointment.appointmentDate),
                                      time: apt.appointment.appointmentTime || '',
                                      appointmentId: apt.appointment.id,
                                      sessionId: apt.formSession.id,
                                      contactId: selectedEmailContact.id,
                                    }
                                  );
                                  toast.success('Email sent successfully!');
                                  utils.appointmentsEnhanced.getUpcoming.invalidate({ patientId });
                                } catch (error: any) {
                                  toast.error(`Failed to send email: ${error.message}`);
                                }
                              }
                            }}>
                              <Mail className="h-4 w-4 mr-1" />Send Email
                            </Button>
                          </div>
                        );
                      })()}
                    </div>
                    {apt.formSession.status !== 'completed' && apt.sendCount > 0 && (() => {
                      const phoneContacts = patientContacts.filter(c => c.phone);
                      const selectedContactId = smsContactSelection[apt.appointment.id] || phoneContacts.find(c => c.isPrimary)?.id || phoneContacts[0]?.id;
                      return (
                        <Button variant="ghost" size="sm" className="mt-2 text-xs" onClick={() => handleResendLink(
                          apt.appointment.id, 
                          apt.formSession.id, 
                          apt.formSession.accessToken,
                          { 
                            date: formatDateLongLA(apt.appointment.appointmentDate),
                            time: apt.appointment.appointmentTime || ''
                          },
                          selectedContactId
                        )}>
                          <RefreshCw className="h-3 w-3 mr-1" />Resend Reminder
                        </Button>
                      );
                    })()}
                  </div>

                  {/* Documents in this appointment */}
                  {apt.documents && apt.documents.length > 0 && (
                    <div className="space-y-2">
                      <Label className="text-sm font-medium">Documents</Label>
                      <div className="space-y-1">
                        {apt.documents.map((doc: { name: string; language: string }, idx: number) => (
                          <div key={idx} className="flex items-center gap-2 p-2 rounded border bg-background">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm">{doc.name}</span>
                            <Badge variant="outline" className="text-xs">{doc.language === 'en' ? 'EN' : 'ES'}</Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Add More Forms */}
                  {apt.formSession.status !== 'completed' && !isPast && (
                    <Dialog open={selectedAppointmentForForms === apt.appointment.id} onOpenChange={(open) => { if (!open) { setSelectedAppointmentForForms(null); setSelectedSessionIdForForms(null); setAdditionalGroupId(""); } }}>
                      <DialogTrigger asChild>
                        <Button variant="outline" size="sm" onClick={() => { setSelectedAppointmentForForms(apt.appointment.id); setSelectedSessionIdForForms(apt.formSession.id); }}>
                          <FolderPlus className="h-4 w-4 mr-1" />Add More Forms
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Add Forms to Appointment</DialogTitle>
                          <DialogDescription>Add additional document groups to this appointment.</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                          <div className="space-y-2">
                            <Label>Document Group</Label>
                            <Select value={additionalGroupId} onValueChange={setAdditionalGroupId}>
                              <SelectTrigger><SelectValue placeholder="Select forms to add" /></SelectTrigger>
                              <SelectContent>
                                {documentGroups?.filter((g: any) => !g.isConsent && !existingGroupIdsInSession.has(g.id)).map((group: any) => (
                                  <SelectItem key={group.id} value={group.id.toString()}>{group.name}<Badge variant="outline" className="ml-2 text-xs">{group.language === "en" ? "EN" : "ES"}</Badge></SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <DialogFooter>
                          <Button onClick={() => { if (additionalGroupId && apt.formSession) { addDocumentGroupMutation.mutate({ sessionId: apt.formSession.id, documentGroupId: parseInt(additionalGroupId) }); } }} disabled={!additionalGroupId || addDocumentGroupMutation.isPending}>
                            {addDocumentGroupMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Plus className="h-4 w-4 mr-1" />}Add Forms
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  )}
                  
                  {apt.sendCount > 0 && <div className="text-xs text-muted-foreground"><History className="h-3 w-3 inline mr-1" />Last sent: {apt.lastSentAt ? formatDateTimeLA(apt.lastSentAt) : "Unknown"}</div>}
                  
                  {/* Activity Log - Admin Only */}
                  <AppointmentActivityLog appointmentId={apt.appointment.id} />
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">No forms assigned to this appointment yet.</p>
                  <AssignFormsButton appointmentId={apt.appointment.id} patientId={patientId} patientLanguage={patientLanguage} consentExpiredInfo={consentExpiredInfo} consentGroup={consentGroup} documentGroups={documentGroups} visitTypes={visitTypes} formPackets={formPackets} onSuccess={() => { utils.appointmentsEnhanced.getUpcoming.invalidate({ patientId }); utils.appointmentsEnhanced.getPast.invalidate({ patientId }); }} />
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>
    );
  };
  
  // Render standalone document card
  const renderStandaloneCard = (doc: any) => {
    const isExpanded = expandedStandalone.has(doc.session.id);
    const formLink = `/forms/${doc.session.accessToken}`;
    
    return (
      <Card key={doc.session.id} className="overflow-hidden">
        <Collapsible open={isExpanded} onOpenChange={() => toggleStandaloneExpanded(doc.session.id)}>
          <CollapsibleTrigger asChild>
            <div className="cursor-pointer hover:bg-muted/50 transition-colors p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                  <div>
                    <div className="flex items-center gap-2">
                      <File className="h-4 w-4 text-blue-500" />
                      <span className="font-medium">{doc.documentGroup.name}</span>
                      <Badge variant="outline" className="text-xs">{doc.documentGroup.language === 'en' ? 'EN' : 'ES'}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      Sent {formatDateTimeLA(doc.session.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {getFormStatusBadge(doc.session)}
                  {doc.additionalGroups.length > 0 && (
                    <Badge variant="secondary" className="text-xs">+{doc.additionalGroups.length} more</Badge>
                  )}
                </div>
              </div>
            </div>
          </CollapsibleTrigger>
          
          <CollapsibleContent>
            <CardContent className="pt-0 pb-4">
              <Separator className="mb-4" />
              <div className="space-y-4">
                {/* Form Link */}
                <div className="p-3 rounded-lg border bg-muted/30">
                  <div className="flex items-center justify-between mb-2">
                    <Label className="text-sm font-medium">Document Link</Label>
                    {doc.session.status === 'completed' && (
                      <Button variant="outline" size="sm" onClick={() => window.open(`/api/forms/${doc.session.accessToken}/download`, '_blank')}>
                        <FileText className="h-4 w-4 mr-1" />Download PDF
                      </Button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Input value={`${window.location.origin}${formLink}`} readOnly className="font-mono text-xs flex-1" />
                    <Button variant="outline" size="icon" onClick={() => handleCopyLink(formLink)}>
                      {copiedLink === formLink ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
                
                {/* Additional document groups */}
                {doc.additionalGroups.length > 0 && (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">Additional Documents</Label>
                    <div className="space-y-1">
                      {doc.additionalGroups.map((g: any) => (
                        <div key={g.documentGroup.id} className="flex items-center justify-between p-2 rounded border bg-background">
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm">{g.documentGroup.name}</span>
                            <Badge variant="outline" className="text-xs">{g.documentGroup.language === 'en' ? 'EN' : 'ES'}</Badge>
                          </div>
                          {doc.session.status !== 'completed' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-destructive hover:text-destructive"
                              onClick={() => handleRemoveDocumentGroup(doc.session.id, g.documentGroup.id, g.documentGroup.name)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>
    );
  };
  
  return (
    <div className="space-y-4">
      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Appointment</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this appointment?
              {appointmentToDelete && (
                <span className="block mt-2 font-medium text-foreground">
                  {appointmentToDelete.visitType && `${appointmentToDelete.visitType} - `}{appointmentToDelete.date}
                </span>
              )}
              <span className="block mt-2 text-destructive">This will also delete any associated form sessions and cannot be undone.</span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setDeleteConfirmOpen(false)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => appointmentToDelete && deleteAppointmentMutation.mutate({ appointmentId: appointmentToDelete.id })}
              disabled={deleteAppointmentMutation.isPending}
            >
              {deleteAppointmentMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Trash2 className="h-4 w-4 mr-1" />}
              Delete Appointment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Appointment Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={(open) => {
        setEditDialogOpen(open);
        if (!open) {
          setAppointmentToEdit(null);
          setEditVisitTypeSearch('');
        }
      }}>
        <DialogContent className="!max-w-[600px] w-[90vw]">
          <DialogHeader>
            <DialogTitle>Edit Appointment</DialogTitle>
            <DialogDescription>
              Update appointment details for {appointmentToEdit?.visitType || 'this appointment'}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {/* Date and Time */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Appointment Date *</Label>
                <div className="flex gap-2">
                  <Input
                    type="text"
                    placeholder="MM/DD/YYYY"
                    value={editDateInputValue}
                    onChange={(e) => {
                      const input = e.target.value;
                      let cleaned = input.replace(/[^0-9/]/g, '');
                      // Auto-add slashes
                      if (cleaned.length === 2 && !cleaned.includes('/')) {
                        cleaned = cleaned + '/';
                      } else if (cleaned.length === 5 && cleaned.split('/').length === 2) {
                        cleaned = cleaned + '/';
                      }
                      // Prevent double slashes
                      cleaned = cleaned.replace(/\/\//g, '/');
                      if (cleaned.length <= 10) {
                        setEditDateInputValue(cleaned);
                        if (cleaned.length === 10) {
                          const parsed = parseDateLA(cleaned);
                          if (parsed) {
                            setAppointmentToEdit(prev => prev ? { ...prev, date: parsed } : null);
                          }
                        }
                      }
                    }}
                    className="flex-1"
                  />
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="icon"><Calendar className="h-4 w-4" /></Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarComponent
                        mode="single"
                        selected={appointmentToEdit?.date}
                        onSelect={(date) => {
                          if (date) {
                            setAppointmentToEdit(prev => prev ? { ...prev, date } : null);
                            setEditDateInputValue(date.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: '2-digit', day: '2-digit', year: 'numeric' }));
                          }
                        }}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Appointment Time *</Label>
                <div className="flex gap-2">
                  <Input
                    type="text"
                    placeholder="HH:MM"
                    value={editTimeValue}
                    onChange={(e) => {
                      const input = e.target.value;
                      let cleaned = input.replace(/[^0-9:]/g, '');
                      // Auto-add colon
                      if (cleaned.length === 2 && !cleaned.includes(':')) {
                        cleaned = cleaned + ':';
                      }
                      // Prevent double colons
                      cleaned = cleaned.replace(/::/g, ':');
                      if (cleaned.length <= 5) {
                        setEditTimeValue(cleaned);
                        if (cleaned.length === 5) {
                          setAppointmentToEdit(prev => prev ? { ...prev, time: cleaned } : null);
                        }
                      }
                    }}
                    className="flex-1"
                  />
                  <Select value={editPeriod} onValueChange={(v) => {
                    setEditPeriod(v as 'AM' | 'PM');
                    setAppointmentToEdit(prev => prev ? { ...prev, period: v as 'AM' | 'PM' } : null);
                  }}>
                    <SelectTrigger className="w-20"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="AM">AM</SelectItem>
                      <SelectItem value="PM">PM</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            
            {/* Location */}
            <div className="space-y-2">
              <Label>Location *</Label>
              <Select value={editLocationId} onValueChange={setEditLocationId}>
                <SelectTrigger><SelectValue placeholder="Select location" /></SelectTrigger>
                <SelectContent>
                  {locations?.map((loc: any) => (
                    <SelectItem key={loc.id} value={loc.id.toString()}>{loc.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            {/* Visit Type */}
            <div className="space-y-2">
              <Label>Visit Type *</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search visit types..."
                  value={editVisitTypeSearch}
                  onChange={(e) => setEditVisitTypeSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              <div className="max-h-[200px] overflow-y-auto border rounded-md">
                {visitTypes?.filter((type: any) => 
                  type.name.toLowerCase().includes(editVisitTypeSearch.toLowerCase()) ||
                  type.code?.toLowerCase().includes(editVisitTypeSearch.toLowerCase())
                ).map((type: any) => (
                  <div
                    key={type.id}
                    className={`flex items-center justify-between p-2 cursor-pointer hover:bg-muted/50 ${
                      editVisitTypeId === type.id.toString() ? 'bg-primary/10 border-l-2 border-primary' : ''
                    }`}
                    onClick={() => setEditVisitTypeId(type.id.toString())}
                  >
                    <span className="text-sm">{type.name}</span>
                    <Badge variant="outline" className="text-xs">{type.category}</Badge>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>Cancel</Button>
            <Button
              onClick={() => {
                if (!appointmentToEdit || !editDateInputValue || !editTimeValue || !editLocationId) {
                  toast.error('Please fill in all required fields');
                  return;
                }
                // Convert time to 24-hour format
                const [hours, minutes] = editTimeValue.split(':').map(Number);
                let hour24 = hours;
                if (editPeriod === 'PM' && hours !== 12) hour24 = hours + 12;
                if (editPeriod === 'AM' && hours === 12) hour24 = 0;
                const time24 = `${hour24.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
                
                updateAppointmentMutation.mutate({
                  appointmentId: appointmentToEdit.id,
                  appointmentDate: appointmentToEdit.date.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }),
                  appointmentTime: time24,
                  locationId: parseInt(editLocationId),
                  visitTypeId: editVisitTypeId ? parseInt(editVisitTypeId) : undefined,
                });
              }}
              disabled={updateAppointmentMutation.isPending}
            >
              {updateAppointmentMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Check className="h-4 w-4 mr-1" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold flex items-center gap-2"><Calendar className="h-5 w-5" />Appointments & Forms</h3>
        <Dialog open={showNewAppointment} onOpenChange={(open) => {
          setShowNewAppointment(open);
          if (!open) setVisitTypeSearch("");
        }}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1" />New Appointment</Button></DialogTrigger>
          <DialogContent className="!max-w-[900px] w-[90vw]" style={{ maxWidth: '900px' }}>
            <DialogHeader>
              <DialogTitle>Create New Appointment</DialogTitle>
              <DialogDescription>Schedule an appointment and send forms to the patient.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4 max-h-[70vh] overflow-y-auto">
              {consentExpiredInfo.expired && (
                <Alert className="border-amber-500 bg-amber-50">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <div className="ml-2">
                    <AlertTitle className="text-amber-800 font-semibold text-sm">Consent Forms Required</AlertTitle>
                    <AlertDescription className="text-amber-700 text-sm">{consentExpiredInfo.message}</AlertDescription>
                    <div className="mt-2 flex items-center gap-2">
                      <Checkbox id="includeConsentsNew" checked={includeConsents} onCheckedChange={(checked) => setIncludeConsents(checked as boolean)} />
                      <label htmlFor="includeConsentsNew" className="text-sm text-amber-800 cursor-pointer">Include consent forms</label>
                    </div>
                  </div>
                </Alert>
              )}
              
              {/* Two column layout for date/time and location */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Appointment Date *</Label>
                  <div className="flex gap-2">
                    <Input
                      type="text"
                      placeholder="MM/DD/YYYY"
                      value={dateInputValue}
                      onChange={(e) => {
                        const input = e.target;
                        const cursorPos = input.selectionStart || 0;
                        const oldValue = dateInputValue;
                        let rawValue = e.target.value;
                        
                        // Remove non-numeric and non-slash characters, and collapse multiple slashes
                        let cleaned = rawValue.replace(/[^0-9/]/g, '').replace(/\/+/g, '/');
                        const digitsOnly = cleaned.replace(/\//g, '');
                        
                        // Detect if user is typing (adding) or deleting
                        const isDeleting = cleaned.length < oldValue.length;
                        
                        let value = cleaned;
                        let adjustCursor = 0;
                        
                        // Check if this looks like a pasted value without slashes (8 digits)
                        if (digitsOnly.length === 8 && !cleaned.includes('/')) {
                          // Format pasted value as MM/DD/YYYY
                          value = `${digitsOnly.slice(0, 2)}/${digitsOnly.slice(2, 4)}/${digitsOnly.slice(4, 8)}`;
                        } else if (digitsOnly.length >= 4 && cleaned.includes('/')) {
                          // Reformat based on digits only to ensure proper slash placement
                          const month = digitsOnly.slice(0, 2);
                          const day = digitsOnly.slice(2, 4);
                          const year = digitsOnly.slice(4, 8);
                          if (year) {
                            value = `${month}/${day}/${year}`;
                          } else {
                            value = `${month}/${day}`;
                            if (!isDeleting && digitsOnly.length === 4) {
                              value += '/';
                              adjustCursor = 1;
                            }
                          }
                        } else if (!isDeleting) {
                          // Only auto-format when typing, not when deleting
                          
                          // Handle single digit followed by slash (1/ -> 01/)
                          if (cleaned.length === 2 && cleaned.charAt(1) === '/') {
                            value = '0' + cleaned.charAt(0) + '/';
                            adjustCursor = 1;
                          }
                          // Handle single digit day followed by slash (01/5/ -> 01/05/)
                          else if (cleaned.match(/^\d{2}\/\d\/$/)) {
                            const parts = cleaned.split('/');
                            value = parts[0] + '/0' + parts[1] + '/';
                            adjustCursor = 1;
                          }
                          // Auto-add slash after 2 digits for month
                          else if (digitsOnly.length === 2 && !cleaned.includes('/') && oldValue.length < cleaned.length) {
                            value = digitsOnly + '/';
                            adjustCursor = 1;
                          }
                        }
                        
                        // Limit to 10 characters (MM/DD/YYYY)
                        if (value.length <= 10) {
                          setDateInputValue(value);
                          
                          // Adjust cursor position after auto-formatting
                          if (adjustCursor > 0) {
                            setTimeout(() => {
                              if (input && document.activeElement === input) {
                                const newPos = cursorPos + adjustCursor;
                                input.setSelectionRange(newPos, newPos);
                              }
                            }, 0);
                          }
                        }
                        
                        // Try to parse the date if it looks complete
                        if (value.length === 10) {
                          const parsed = parseDateLA(value);
                          if (parsed) {
                            const currentYear = new Date().getFullYear();
                            const parsedYear = parsed.getFullYear();
                            
                            // Check for year issues
                            if (parsedYear < currentYear) {
                              setAppointmentDate(undefined);
                              setDateError(`Year ${parsedYear} is in the past. Did you mean ${currentYear} or ${currentYear + 1}?`);
                            } else if (parsedYear > currentYear + 5) {
                              setAppointmentDate(undefined);
                              setDateError(`Year ${parsedYear} seems too far in the future. Did you mean ${currentYear} or ${currentYear + 1}?`);
                            } else if (parsed >= new Date(new Date().setHours(0, 0, 0, 0))) {
                              setAppointmentDate(parsed);
                              setDateError(null);
                            } else {
                              setAppointmentDate(undefined);
                              setDateError("Date must be today or in the future");
                            }
                          } else {
                            setAppointmentDate(undefined);
                            setDateError("Invalid date (check month/day values)");
                          }
                        } else if (value === '') {
                          setAppointmentDate(undefined);
                          setDateError(null);
                        } else {
                          setDateError(null);
                        }
                      }}
                      className={`flex-1 ${dateError ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                    />
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="outline" size="icon" className="shrink-0">
                          <Calendar className="h-4 w-4" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <CalendarComponent 
                          mode="single" 
                          selected={appointmentDate} 
                          onSelect={(date) => {
                            setAppointmentDate(date);
                            if (date) {
                              setDateInputValue(date.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: '2-digit', day: '2-digit', year: 'numeric' }));
                            } else {
                              setDateInputValue('');
                            }
                          }} 
                          disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))} 
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                  {dateError && <p className="text-sm text-red-500">{dateError}</p>}
                </div>
                <div className="space-y-2">
                  <Label>Appointment Time *</Label>
                  <div className="flex gap-2">
                    <Input 
                      type="text" 
                      placeholder="HH:MM"
                      value={appointmentTime} 
                      onChange={(e) => {
                        const input = e.target;
                        const cursorPos = input.selectionStart || 0;
                        const oldValue = appointmentTime;
                        let rawValue = e.target.value;
                        
                        // Remove non-numeric and non-colon characters, and collapse multiple colons
                        let cleaned = rawValue.replace(/[^0-9:]/g, '').replace(/:+/g, ':');
                        const digitsOnly = cleaned.replace(/:/g, '');
                        
                        // Detect if user is typing (adding) or deleting
                        const isDeleting = cleaned.length < oldValue.length;
                        
                        let value = cleaned;
                        let adjustCursor = 0;
                        
                        // Check if this looks like a pasted value without colon (3-4 digits)
                        if ((digitsOnly.length === 3 || digitsOnly.length === 4) && !cleaned.includes(':')) {
                          // Format as H:MM or HH:MM
                          if (digitsOnly.length === 3) {
                            value = `${digitsOnly.slice(0, 1)}:${digitsOnly.slice(1, 3)}`;
                          } else {
                            value = `${digitsOnly.slice(0, 2)}:${digitsOnly.slice(2, 4)}`;
                          }
                        } else if (digitsOnly.length >= 3 && cleaned.includes(':')) {
                          // Reformat based on digits only to ensure proper colon placement
                          const hour = digitsOnly.slice(0, 2);
                          const minute = digitsOnly.slice(2, 4);
                          value = `${hour}:${minute}`;
                        } else if (!isDeleting) {
                          // Only auto-format when typing, not when deleting
                          
                          // Handle single digit followed by colon (1: -> 01:)
                          if (cleaned.length === 2 && cleaned.charAt(1) === ':') {
                            value = '0' + cleaned.charAt(0) + ':';
                            adjustCursor = 1;
                          }
                          // Auto-add colon after 2 digits for hour
                          else if (digitsOnly.length === 2 && !cleaned.includes(':') && oldValue.length < cleaned.length) {
                            value = digitsOnly + ':';
                            adjustCursor = 1;
                          }
                        }
                        
                        // Limit to 5 characters (HH:MM)
                        if (value.length <= 5) {
                          setAppointmentTime(value);
                          
                          // Adjust cursor position after auto-formatting
                          if (adjustCursor > 0) {
                            setTimeout(() => {
                              if (input && document.activeElement === input) {
                                const newPos = cursorPos + adjustCursor;
                                input.setSelectionRange(newPos, newPos);
                              }
                            }, 0);
                          }
                        }
                      }}
                      onBlur={(e) => {
                        // Auto-format on blur and convert 24-hour to 12-hour
                        const val = e.target.value.replace(/[^0-9]/g, '');
                        if (val.length >= 3) {
                          const hours = val.slice(0, val.length - 2);
                          const mins = val.slice(-2);
                          let h = parseInt(hours) || 0;
                          const m = Math.min(parseInt(mins) || 0, 59);
                          
                          // Check for 24-hour format (hours > 12)
                          if (h >= 13 && h <= 23) {
                            // Convert to 12-hour and set PM
                            h = h - 12;
                            setAppointmentPeriod("PM");
                            setTimeError(null);
                          } else if (h === 0) {
                            // Midnight - convert to 12 AM
                            h = 12;
                            setAppointmentPeriod("AM");
                            setTimeError(null);
                          } else if (h === 12) {
                            // Noon - keep as 12, but could be AM or PM based on current selection
                            setTimeError(null);
                          } else if (h > 23) {
                            // Invalid hour
                            setTimeError("Invalid hour (must be 0-23 or 1-12)");
                            h = 12;
                          } else if (h >= 1 && h <= 12) {
                            // Valid 12-hour format
                            setTimeError(null);
                          } else {
                            setTimeError("Invalid time");
                          }
                          
                          // Validate minutes
                          if (m > 59) {
                            setTimeError("Invalid minutes (must be 0-59)");
                          }
                          
                          setAppointmentTime(`${h}:${m.toString().padStart(2, '0')}`);
                        } else if (val.length > 0) {
                          setTimeError("Enter time as HH:MM");
                        } else {
                          setTimeError(null);
                        }
                      }}
                      className={`flex-1 ${timeError ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                    />
                    <Select value={appointmentPeriod} onValueChange={(v) => setAppointmentPeriod(v as "AM" | "PM")}>
                      <SelectTrigger className="w-[80px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AM">AM</SelectItem>
                        <SelectItem value="PM">PM</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {timeError && <p className="text-sm text-red-500">{timeError}</p>}
                </div>
              </div>
              
              <div className="space-y-2">
                <Label>Location *</Label>
                <Select value={selectedLocationId} onValueChange={setSelectedLocationId}>
                  <SelectTrigger><SelectValue placeholder="Select location" /></SelectTrigger>
                  <SelectContent>{locations?.map((loc: any) => (<SelectItem key={loc.id} value={loc.id.toString()}>{loc.name}</SelectItem>))}</SelectContent>
                </Select>
                {patientDefaultLocationId && selectedLocationId === patientDefaultLocationId.toString() && (
                  <p className="text-xs text-muted-foreground">Patient's default location</p>
                )}
              </div>
              
              {/* Conflict Warning */}
              {conflictWarning && conflictWarning.conflicts.length > 0 && (
                <Alert className={conflictWarning.acknowledged ? "border-amber-500 bg-amber-50" : "border-red-500 bg-red-50"}>
                  <AlertTriangle className={`h-4 w-4 ${conflictWarning.acknowledged ? 'text-amber-600' : 'text-red-600'}`} />
                  <div className="ml-2 flex-1">
                    <AlertTitle className={`font-semibold text-sm ${conflictWarning.acknowledged ? 'text-amber-800' : 'text-red-800'}`}>
                      Scheduling Conflict Detected
                    </AlertTitle>
                    <AlertDescription className={`text-sm ${conflictWarning.acknowledged ? 'text-amber-700' : 'text-red-700'}`}>
                      <p className="mb-2">The following appointment(s) are scheduled at the same time and location:</p>
                      <ul className="list-disc list-inside space-y-1">
                        {conflictWarning.conflicts.map((c) => (
                          <li key={c.appointmentId}>
                            <strong>{c.patientName}</strong> at {c.appointmentTime ? (
                              (() => {
                                const [h, m] = c.appointmentTime.split(':').map(Number);
                                const period = h >= 12 ? 'PM' : 'AM';
                                const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
                                return `${hour12}:${m.toString().padStart(2, '0')} ${period}`;
                              })()
                            ) : 'unknown time'}
                            {c.conflictType === 'exact' ? ' (exact time)' : ' (overlapping)'}
                          </li>
                        ))}
                      </ul>
                      {!conflictWarning.acknowledged && (
                        <div className="mt-4 pt-3 border-t border-red-200">
                          <Button
                            type="button"
                            variant="outline"
                            className="w-full border-red-400 text-red-700 hover:bg-red-100 hover:text-red-800 font-medium"
                            onClick={() => setConflictWarning({ ...conflictWarning, acknowledged: true })}
                          >
                            <AlertTriangle className="h-4 w-4 mr-2" />
                            Acknowledge Conflict & Continue
                          </Button>
                        </div>
                      )}
                      {conflictWarning.acknowledged && (
                        <p className="mt-2 text-xs text-amber-600">Conflict acknowledged - you may proceed with scheduling.</p>
                      )}
                    </AlertDescription>
                  </div>
                </Alert>
              )}
              {checkConflictsMutation.isLoading && appointmentDate && appointmentTime && selectedLocationId && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Checking for scheduling conflicts...
                </div>
              )}
              
              <div className="space-y-2">
                <Label>Visit Type *</Label>
                <div className="relative px-0.5 pt-0.5">
                  <Search className="absolute left-3.5 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                  <Input 
                    placeholder="Search visit types..." 
                    value={visitTypeSearch}
                    onChange={(e) => setVisitTypeSearch(e.target.value)}
                    className="pl-9 mb-2"
                  />
                </div>
                <div className="border rounded-md max-h-[200px] overflow-y-auto">
                  {sortedVisitTypes.length === 0 ? (
                    <div className="p-3 text-center text-muted-foreground text-sm">No visit types found</div>
                  ) : (
                    <div className="divide-y">
                      {sortedVisitTypes.map((type: any) => (
                        <div 
                          key={type.id} 
                          className={`p-3 flex items-center justify-between cursor-pointer hover:bg-muted/50 ${selectedVisitTypeId === type.id.toString() ? 'bg-primary/10 border-l-2 border-l-primary' : ''}`}
                          onClick={() => setSelectedVisitTypeId(type.id.toString())}
                        >
                          <span>{type.name}</span>
                          <Badge variant="outline" className="text-xs">
                            {type.category === 'well_visit' ? 'Well Visit' :
                             type.category === 'sick_visit' ? 'Sick' :
                             type.category === 'shot_visit' ? 'Shot' :
                             type.category === 'follow_up' ? 'Follow-up' :
                             type.category === 'telehealth' ? 'Telehealth' :
                             type.category}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </div>
              
              <div className="space-y-2">
                <Label>
                  Document Group {(() => {
                    const selectedType = visitTypes?.find((v: any) => v.id === parseInt(selectedVisitTypeId));
                    const isSick = selectedType?.category === 'sick_visit';
                    return isSick ? <span className="text-muted-foreground text-xs">(Optional for sick visits)</span> : '*';
                  })()}
                </Label>
                <Select value={selectedGroupId} onValueChange={setSelectedGroupId}>
                  <SelectTrigger><SelectValue placeholder="Select forms to send" /></SelectTrigger>
                  <SelectContent>{documentGroups?.filter((g: any) => !g.isConsent).map((group: any) => (<SelectItem key={group.id} value={group.id.toString()}>{group.name}<Badge variant="outline" className="ml-2 text-xs">{group.language === "en" ? "EN" : "ES"}</Badge></SelectItem>))}</SelectContent>
                </Select>
              </div>
              {languageMismatch && (<Alert className="border-blue-500 bg-blue-50"><Languages className="h-4 w-4 text-blue-600" /><AlertDescription className="text-blue-700 text-sm ml-2">{languageMismatch.message}</AlertDescription></Alert>)}

              {/* Contact/Guardian selector for auto-send */}
              {patientContacts.length > 0 && (
                <div className="space-y-2">
                  <Label>Send To (Guardian/Contact)</Label>
                  <Select
                    value={selectedContactId?.toString() || ''}
                    onValueChange={(value) => setSelectedContactId(parseInt(value))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select contact" />
                    </SelectTrigger>
                    <SelectContent>
                      {patientContacts.map((contact) => (
                        <SelectItem key={contact.id} value={contact.id.toString()}>
                          {contact.name} ({contact.relationship}){contact.isPrimary ? ' - Primary' : ''}
                          {contact.phone ? ` • ${contact.phone}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Forms will be sent via email and SMS to the selected contact
                  </p>
                </div>
              )}

              <div className="space-y-2"><Label>Notes (Optional)</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any additional notes..." /></div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowNewAppointment(false)}>Cancel</Button>
              {(() => {
                // Determine if forms will be generated
                const hasDocumentGroup = !!selectedGroupId;
                const needsConsents = consentExpiredInfo.expired && includeConsents && !consentExpiredInfo.hasValidForYear;
                const willGenerateLink = hasDocumentGroup || needsConsents;

                // Validate time format (must be HH:MM)
                const isValidTimeFormat = appointmentTime && /^\d{1,2}:\d{2}$/.test(appointmentTime);

                // Document group is optional - allow creating appointments without forms
                const isFormValid =
                  appointmentDate &&
                  isValidTimeFormat &&
                  !timeError &&
                  selectedLocationId &&
                  selectedVisitTypeId &&
                  !createAppointmentMutation.isPending;

                return (
                  <Button
                    onClick={handleCreateAppointment}
                    disabled={!isFormValid}
                  >
                    {createAppointmentMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Plus className="h-4 w-4 mr-1" />}
                    {willGenerateLink ? 'Create & Send Forms' : 'Create Appointment'}
                  </Button>
                );
              })()}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      
      {/* Tabs */}
      <Tabs value={selectedTab} onValueChange={setSelectedTab}>
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="upcoming" className="flex items-center gap-1">
            <Calendar className="h-4 w-4" />Upcoming
            {upcomingAppointments && upcomingAppointments.length > 0 && <Badge variant="secondary" className="ml-1">{upcomingAppointments.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="past" className="flex items-center gap-1">
            <History className="h-4 w-4" />Past
          </TabsTrigger>
          <TabsTrigger value="standalone" className="flex items-center gap-1">
            <File className="h-4 w-4" />Documents
            {standaloneDocuments && standaloneDocuments.length > 0 && <Badge variant="secondary" className="ml-1">{standaloneDocuments.length}</Badge>}
          </TabsTrigger>
        </TabsList>
        
        <TabsContent value="upcoming" className="mt-4">
          {loadingUpcoming ? (
            <div className="flex items-center justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : upcomingAppointments && upcomingAppointments.length > 0 ? (
            <div className="space-y-3">{upcomingAppointments.map((apt: any) => renderAppointmentCard(apt, false))}</div>
          ) : (
            <Card className="py-8">
              <CardContent className="text-center text-muted-foreground">
                <Calendar className="h-12 w-12 mx-auto mb-3 opacity-50" />
                <p>No upcoming appointments</p>
                <p className="text-sm mt-1">Create an appointment to send forms</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>
        
        <TabsContent value="past" className="mt-4">
          {loadingPast ? (
            <div className="flex items-center justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : pastAppointments && pastAppointments.length > 0 ? (
            <div className="space-y-3">{pastAppointments.map((apt: any) => renderAppointmentCard(apt, true))}</div>
          ) : (
            <Card className="py-8">
              <CardContent className="text-center text-muted-foreground">
                <History className="h-12 w-12 mx-auto mb-3 opacity-50" />
                <p>No past appointments in the last 90 days</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>
        
        <TabsContent value="standalone" className="mt-4">
          {/* Search, Filter, Sort Controls */}
          <div className="mb-4 space-y-3">
            {/* Search Bar */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search documents..."
                  value={docSearchInput}
                  onChange={(e) => setDocSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setDocSearch(docSearchInput);
                      setDocPage(1);
                    }
                  }}
                  className="pl-9"
                />
              </div>
              <Button
                variant="outline"
                onClick={() => {
                  setDocSearch(docSearchInput);
                  setDocPage(1);
                }}
              >
                Search
              </Button>
              {docSearch && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setDocSearch('');
                    setDocSearchInput('');
                    setDocPage(1);
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            
            {/* Filter and Sort Row */}
            <div className="flex flex-wrap gap-2 items-center">
              {/* Consent Filter */}
              <div className="flex items-center gap-2">
                <Checkbox
                  id="filterConsents"
                  checked={docFilterConsentsOnly}
                  onCheckedChange={(checked) => {
                    setDocFilterConsentsOnly(checked as boolean);
                    setDocPage(1);
                  }}
                />
                <label htmlFor="filterConsents" className="text-sm cursor-pointer">
                  Consents only
                </label>
              </div>
              
              <Separator orientation="vertical" className="h-6" />
              
              {/* Date Range Filter */}
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Date:</span>
                <Select 
                  value={docDateRange} 
                  onValueChange={(v: 'all' | 'last30' | 'last90' | 'thisYear' | 'custom') => {
                    setDocDateRange(v);
                    setDocPage(1);
                  }}
                >
                  <SelectTrigger className="w-[130px] h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Time</SelectItem>
                    <SelectItem value="last30">Last 30 Days</SelectItem>
                    <SelectItem value="last90">Last 90 Days</SelectItem>
                    <SelectItem value="thisYear">This Year</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              <Separator orientation="vertical" className="h-6" />
              
              {/* Sort By */}
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Sort by:</span>
                <Select value={docSortBy} onValueChange={(v: 'date' | 'name' | 'status') => setDocSortBy(v)}>
                  <SelectTrigger className="w-[120px] h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="date">Date</SelectItem>
                    <SelectItem value="name">Name</SelectItem>
                    <SelectItem value="status">Status</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setDocSortOrder(docSortOrder === 'asc' ? 'desc' : 'asc')}
                >
                  {docSortOrder === 'asc' ? <SortAsc className="h-4 w-4" /> : <SortDesc className="h-4 w-4" />}
                </Button>
              </div>
            </div>
          </div>
          
          {/* Document List */}
          {loadingDocHistory ? (
            <div className="flex items-center justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : documentHistory && documentHistory.documents.length > 0 ? (
            <div className="space-y-2">
              {/* Results count */}
              <p className="text-sm text-muted-foreground mb-2">
                Showing {((docPage - 1) * docPageSize) + 1}-{Math.min(docPage * docPageSize, documentHistory.total)} of {documentHistory.total} documents
              </p>
              
              {/* Document Table with Expandable Rows */}
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="w-8 p-3"></th>
                      <th className="text-left p-3 text-sm font-medium">Document</th>
                      <th className="text-left p-3 text-sm font-medium">Status</th>
                      <th className="text-left p-3 text-sm font-medium">Signed Date</th>
                      <th className="text-left p-3 text-sm font-medium">Appointment</th>
                      <th className="text-left p-3 text-sm font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {documentHistory.documents.map((doc) => {
                      const isExpanded = expandedDocRows.has(doc.id);
                      const fullFormLink = doc.formLink ? `${window.location.origin}${doc.formLink}` : null;
                      
                      return (
                        <React.Fragment key={doc.id}>
                          <tr 
                            className={`border-t hover:bg-muted/30 cursor-pointer ${isExpanded ? 'bg-muted/20' : ''}`}
                            onClick={() => {
                              setExpandedDocRows(prev => {
                                const newSet = new Set(prev);
                                if (newSet.has(doc.id)) {
                                  newSet.delete(doc.id);
                                } else {
                                  newSet.add(doc.id);
                                }
                                return newSet;
                              });
                            }}
                          >
                            <td className="p-3 w-8">
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4 text-muted-foreground" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-muted-foreground" />
                              )}
                            </td>
                            <td className="p-3">
                              <div className="flex items-center gap-2">
                                {doc.isConsent ? (
                                  <ScrollText className="h-4 w-4 text-amber-500" />
                                ) : (
                                  <FileText className="h-4 w-4 text-blue-500" />
                                )}
                                <span className="text-sm font-medium">{doc.documentName}</span>
                                {doc.isConsent && (
                                  <Badge variant="outline" className="text-xs bg-amber-50 text-amber-700 border-amber-200">
                                    Consent
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="p-3">
                              {doc.status === 'completed' ? (
                                <Badge className="bg-green-100 text-green-700 hover:bg-green-100">
                                  <CheckCircle2 className="h-3 w-3 mr-1" />
                                  Completed
                                </Badge>
                              ) : doc.status === 'in_progress' ? (
                                <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100">
                                  <CircleDot className="h-3 w-3 mr-1" />
                                  In Progress
                                </Badge>
                              ) : doc.status === 'expired' ? (
                                <Badge className="bg-red-100 text-red-700 hover:bg-red-100">
                                  <AlertTriangle className="h-3 w-3 mr-1" />
                                  Expired
                                </Badge>
                              ) : (
                                <Badge variant="secondary">
                                  <CircleDashed className="h-3 w-3 mr-1" />
                                  Pending
                                </Badge>
                              )}
                            </td>
                            <td className="p-3 text-sm text-muted-foreground">
                              {doc.signedAt ? formatDateOnlyLA(new Date(doc.signedAt)) : '-'}
                            </td>
                            <td className="p-3 text-sm">
                              {doc.appointmentId && doc.appointmentDate ? (
                                <div className="flex items-center gap-1">
                                  <Calendar className="h-3 w-3 text-muted-foreground" />
                                  <span>{formatDateOnlyLA(new Date(doc.appointmentDate))}</span>
                                  {doc.appointmentType && (
                                    <Badge variant="outline" className="text-xs ml-1">
                                      {doc.appointmentType.replace('_', ' ')}
                                    </Badge>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-foreground italic">No appointment</span>
                              )}
                            </td>
                            <td className="p-3" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center gap-1">
                                {doc.status === 'completed' && doc.sessionId ? (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-8 px-2"
                                      onClick={() => handleViewCompletedPdf(doc.sessionId)}
                                      title="View PDF"
                                    >
                                      <Eye className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-8 px-2"
                                      onClick={() => handleDownloadCompletedPdf(doc.sessionId, doc.documentName)}
                                      title="Download PDF"
                                    >
                                      <Download className="h-4 w-4" />
                                    </Button>
                                  </>
                                ) : doc.status === 'in_progress' || doc.status === 'pending' ? (
                                  <span className="text-xs text-muted-foreground italic">Awaiting completion</span>
                                ) : (
                                  <span className="text-xs text-muted-foreground">-</span>
                                )}
                              </div>
                            </td>
                          </tr>
                          
                          {/* Expanded Row Content */}
                          {isExpanded && (
                            <tr className="border-t bg-muted/10">
                              <td colSpan={6} className="p-4">
                                <div className="space-y-4">
                                  {/* Form Link Section */}
                                  {fullFormLink && doc.status !== 'completed' && (
                                    <div className="space-y-2">
                                      <Label className="text-sm font-medium flex items-center gap-1">
                                        <LinkIcon className="h-4 w-4" />
                                        Form Link
                                      </Label>
                                      <div className="flex items-center gap-2">
                                        <Input
                                          value={fullFormLink}
                                          readOnly
                                          className="flex-1 text-sm font-mono bg-background"
                                        />
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          onClick={() => {
                                            navigator.clipboard.writeText(fullFormLink);
                                            setDocCopiedLink(doc.id);
                                            setTimeout(() => setDocCopiedLink(null), 2000);
                                            toast.success('Link copied to clipboard');
                                          }}
                                        >
                                          {docCopiedLink === doc.id ? (
                                            <Check className="h-4 w-4 mr-1" />
                                          ) : (
                                            <Copy className="h-4 w-4 mr-1" />
                                          )}
                                          {docCopiedLink === doc.id ? 'Copied' : 'Copy'}
                                        </Button>
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          onClick={() => window.open(fullFormLink, '_blank')}
                                        >
                                          <ExternalLink className="h-4 w-4 mr-1" />
                                          Open
                                        </Button>
                                      </div>
                                    </div>
                                  )}
                                  
                                  {/* Email Send Section - Only show for non-completed documents */}
                                  {fullFormLink && doc.status !== 'completed' && (
                                    <div className="space-y-2">
                                      <Label className="text-sm font-medium flex items-center gap-1">
                                        <Mail className="h-4 w-4" />
                                        Send Link via Email
                                      </Label>
                                      <div className="flex items-center gap-2">
                                        {patientContacts && patientContacts.filter(c => c.email).length > 0 ? (
                                          <>
                                            <Select
                                              value={docEmailContactSelection[doc.sessionId]?.toString() || ''}
                                              onValueChange={(value) => {
                                                setDocEmailContactSelection(prev => ({
                                                  ...prev,
                                                  [doc.sessionId]: parseInt(value)
                                                }));
                                              }}
                                            >
                                              <SelectTrigger className="w-[200px]">
                                                <SelectValue placeholder="Select contact..." />
                                              </SelectTrigger>
                                              <SelectContent>
                                                {patientContacts.filter(c => c.email).map((contact) => (
                                                  <SelectItem key={contact.id} value={contact.id.toString()}>
                                                    {contact.name} ({contact.relationship})
                                                    {contact.isPrimary && ' ★'}
                                                  </SelectItem>
                                                ))}
                                              </SelectContent>
                                            </Select>
                                            <Button
                                              variant="default"
                                              size="sm"
                                              disabled={!docEmailContactSelection[doc.sessionId] || docEmailSending[doc.sessionId]}
                                              onClick={async () => {
                                                const contactId = docEmailContactSelection[doc.sessionId];
                                                if (contactId) {
                                                  setDocEmailSending(prev => ({ ...prev, [doc.sessionId]: true }));
                                                  try {
                                                    await sendLinkMutation.mutateAsync({
                                                      patientId,
                                                      formLink: fullFormLink,
                                                      sendVia: 'email',
                                                      contactId,
                                                      sessionId: doc.sessionId, // Include sessionId so sendLink can retrieve appointment/location data
                                                    });
                                                  } finally {
                                                    setDocEmailSending(prev => ({ ...prev, [doc.sessionId]: false }));
                                                  }
                                                }
                                              }}
                                            >
                                              {docEmailSending[doc.sessionId] ? (
                                                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                                              ) : (
                                                <Mail className="h-4 w-4 mr-1" />
                                              )}
                                              Send Email
                                            </Button>
                                          </>
                                        ) : (
                                          <p className="text-sm text-muted-foreground italic">No contacts with email addresses available</p>
                                        )}
                                      </div>
                                    </div>
                                  )}

                                  {/* SMS Send Section - Only show for non-completed documents */}
                                  {smsEnabled && onSendSms && fullFormLink && doc.status !== 'completed' && (
                                    <div className="space-y-2">
                                      <Label className="text-sm font-medium flex items-center gap-1">
                                        <Send className="h-4 w-4" />
                                        Send Link via SMS
                                      </Label>
                                      <div className="flex items-center gap-2">
                                        {patientContacts && patientContacts.length > 0 ? (
                                          (() => {
                                            const phoneContacts = patientContacts.filter(c => c.phone);
                                            const defaultContactId = docSmsContactSelection[doc.sessionId] || phoneContacts.find(c => c.isPrimary)?.id || phoneContacts[0]?.id;
                                            return phoneContacts.length > 0 ? (
                                          <>
                                            <Select
                                              value={defaultContactId?.toString() || ''}
                                              onValueChange={(value) => {
                                                setDocSmsContactSelection(prev => ({
                                                  ...prev,
                                                  [doc.sessionId]: parseInt(value)
                                                }));
                                              }}
                                            >
                                              <SelectTrigger className="w-[200px]">
                                                <SelectValue placeholder="Select contact..." />
                                              </SelectTrigger>
                                              <SelectContent>
                                                {phoneContacts.map((contact) => (
                                                  <SelectItem key={contact.id} value={contact.id.toString()}>
                                                    {contact.name} ({contact.relationship})
                                                    {contact.isPrimary && ' ★'}
                                                  </SelectItem>
                                                ))}
                                              </SelectContent>
                                            </Select>
                                            <Button
                                              variant="default"
                                              size="sm"
                                              disabled={!defaultContactId}
                                              onClick={async () => {
                                                const contactId = defaultContactId;
                                                if (contactId && onSendSms) {
                                                  const message = `Please complete your forms using this link: ${fullFormLink}`;
                                                  await onSendSms(message, contactId);
                                                  toast.success('Form link sent via SMS');
                                                }
                                              }}
                                            >
                                              <Send className="h-4 w-4 mr-1" />
                                              Send SMS
                                            </Button>
                                          </>
                                            ) : (
                                              <p className="text-sm text-muted-foreground italic">No contacts with phone numbers available</p>
                                            );
                                          })()
                                        ) : (
                                          <p className="text-sm text-muted-foreground italic">No contacts available</p>
                                        )}
                                      </div>
                                    </div>
                                  )}

                                  {/* Edit Packet Section - Only show for non-completed documents */}
                                  {doc.status !== 'completed' && (
                                    <div className="space-y-2">
                                      <Label className="text-sm font-medium flex items-center gap-1">
                                        <Edit className="h-4 w-4" />
                                        Edit Forms in Packet
                                      </Label>
                                      <div className="flex items-center gap-2">
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          onClick={() => {
                                            setSelectedDocSessionId(doc.sessionId);
                                            setShowDocAddFormsDialog(true);
                                          }}
                                        >
                                          <FolderPlus className="h-4 w-4 mr-1" />
                                          Add Forms to Packet
                                        </Button>
                                      </div>
                                      
                                    </div>
                                  )}
                                  
                                  {/* Completed document info */}
                                  {doc.status === 'completed' && (
                                    <div className="text-sm text-muted-foreground">
                                      <p>This document was completed on {doc.signedAt ? formatDateLongLA(new Date(doc.signedAt)) : 'unknown date'}.</p>
                                      {doc.pdfUrl && (
                                        <p className="mt-1">Use the View or Download buttons above to access the signed PDF.</p>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              
              {/* Pagination */}
              {documentHistory.total > docPageSize && (
                <div className="flex items-center justify-between pt-4">
                  <p className="text-sm text-muted-foreground">
                    Page {docPage} of {Math.ceil(documentHistory.total / docPageSize)}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDocPage(p => Math.max(1, p - 1))}
                      disabled={docPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4 mr-1" />
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDocPage(p => Math.min(Math.ceil(documentHistory.total / docPageSize), p + 1))}
                      disabled={docPage >= Math.ceil(documentHistory.total / docPageSize)}
                    >
                      Next
                      <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Card className="py-8">
              <CardContent className="text-center text-muted-foreground">
                <File className="h-12 w-12 mx-auto mb-3 opacity-50" />
                <p>No documents found</p>
                {(docSearch || docFilterConsentsOnly) && (
                  <p className="text-sm mt-1">Try adjusting your filters or search terms</p>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
      
      {/* Add Forms to Document Session Dialog */}
      <Dialog open={showDocAddFormsDialog} onOpenChange={setShowDocAddFormsDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Forms to Document Packet</DialogTitle>
            <DialogDescription>
              Select additional forms to add to this document packet.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Select Document Group</Label>
              <Select value={docAdditionalGroupId} onValueChange={setDocAdditionalGroupId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select forms to add..." />
                </SelectTrigger>
                <SelectContent>
                  {documentGroups?.filter(g => g.language === patientLanguage && !existingGroupIdsInSession.has(g.id)).map((group) => (
                    <SelectItem key={group.id} value={group.id.toString()}>
                      {group.name}
                      {group.isConsent && (
                        <Badge variant="outline" className="ml-2 text-xs">Consent</Badge>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowDocAddFormsDialog(false);
              setDocAdditionalGroupId("");
            }}>
              Cancel
            </Button>
            <Button 
              onClick={async () => {
                if (selectedDocSessionId && docAdditionalGroupId) {
                  try {
                    await addDocumentGroupMutation.mutateAsync({
                      sessionId: selectedDocSessionId,
                      documentGroupId: parseInt(docAdditionalGroupId),
                    });
                    toast.success('Forms added to packet');
                    setShowDocAddFormsDialog(false);
                    setDocAdditionalGroupId("");
                    setSelectedDocSessionId(null);
                    utils.appointmentsEnhanced.getDocumentHistory.invalidate();
                  } catch (error: any) {
                    toast.error(error.message || 'Failed to add forms');
                  }
                }
              }}
              disabled={!docAdditionalGroupId || addDocumentGroupMutation.isPending}
            >
              {addDocumentGroupMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              ) : (
                <FolderPlus className="h-4 w-4 mr-1" />
              )}
              Add Forms
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      {/* Remove Document Group Confirmation Dialog */}
      <Dialog open={showRemoveDialog} onOpenChange={setShowRemoveDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Forms</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove "{removeGroupName}" from this form session? The patient will no longer see these forms.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRemoveDialog(false)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmRemoveDocumentGroup} disabled={removeDocumentGroupMutation.isPending}>
              {removeDocumentGroupMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Trash2 className="h-4 w-4 mr-1" />}
              Remove Forms
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// AssignFormsButton component for appointments without forms
function AssignFormsButton({ 
  appointmentId, 
  patientId, 
  patientLanguage, 
  consentExpiredInfo, 
  consentGroup, 
  documentGroups, 
  visitTypes, 
  formPackets, 
  onSuccess 
}: { 
  appointmentId: number; 
  patientId: number; 
  patientLanguage: string; 
  consentExpiredInfo: any; 
  consentGroup: any; 
  documentGroups: any; 
  visitTypes: any; 
  formPackets: any; 
  onSuccess: () => void; 
}) {
  const [open, setOpen] = useState(false);
  const [selectedVisitTypeId, setSelectedVisitTypeId] = useState<string>("");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [includeConsents, setIncludeConsents] = useState(true);
  
  const getOrCreateSessionMutation = trpc.appointmentsEnhanced.getOrCreateFormSession.useMutation({
    onSuccess: () => { toast.success("Forms assigned!"); setOpen(false); onSuccess(); },
    onError: (error) => toast.error(error.message),
  });
  
  // Auto-select document group when visit type changes
  // Prioritizes: 1) Patient's language match, 2) Default packet, 3) English packet, 4) First available
  useEffect(() => {
    if (selectedVisitTypeId && formPackets && documentGroups) {
      const packetsForVisit = formPackets.filter(
        (p: any) => p.visitTypeId === parseInt(selectedVisitTypeId) && p.isActive
      );

      if (packetsForVisit.length > 0) {
        // Find packet matching patient's language preference
        const matchingLangPacket = packetsForVisit.find((p: any) => {
          const group = documentGroups.find((g: any) => g.id === p.documentGroupId);
          return group?.language === patientLanguage;
        });

        // Fall back to default packet
        const defaultPacket = packetsForVisit.find((p: any) => p.isDefault);

        // Fall back to English packet
        const englishPacket = packetsForVisit.find((p: any) => {
          const group = documentGroups.find((g: any) => g.id === p.documentGroupId);
          return group?.language === 'en';
        });

        // Use first match in priority order
        const selectedPacket = matchingLangPacket || defaultPacket || englishPacket || packetsForVisit[0];
        setSelectedGroupId(selectedPacket.documentGroupId.toString());
      } else {
        // Clear the document group if the new visit type has no packets
        setSelectedGroupId("");
      }
    }
  }, [selectedVisitTypeId, formPackets, documentGroups, patientLanguage]);

  const selectedGroup = documentGroups?.find((g: any) => g.id === parseInt(selectedGroupId));
  const languageMismatch = selectedGroup && patientLanguage !== (selectedGroup.language || 'en');
  
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline"><Plus className="h-4 w-4 mr-1" />Assign Forms</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Assign Forms to Appointment</DialogTitle><DialogDescription>Select which forms to send for this appointment.</DialogDescription></DialogHeader>
        <div className="space-y-4 py-4">
          {consentExpiredInfo.expired && (
            <Alert className="border-amber-500 bg-amber-50">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <div className="ml-2">
                <AlertTitle className="text-amber-800 font-semibold text-sm">Consent Forms Required</AlertTitle>
                <div className="mt-2 flex items-center gap-2">
                  <Checkbox id={`includeConsentsAssign${appointmentId}`} checked={includeConsents} onCheckedChange={(checked) => setIncludeConsents(checked as boolean)} />
                  <label htmlFor={`includeConsentsAssign${appointmentId}`} className="text-sm text-amber-800 cursor-pointer">Include consent forms</label>
                </div>
              </div>
            </Alert>
          )}
          <div className="space-y-2">
            <Label>Visit Type</Label>
            <Select value={selectedVisitTypeId} onValueChange={setSelectedVisitTypeId}>
              <SelectTrigger><SelectValue placeholder="Select visit type" /></SelectTrigger>
              <SelectContent>{visitTypes?.map((type: any) => (<SelectItem key={type.id} value={type.id.toString()}>{type.name}</SelectItem>))}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Document Group {!(consentExpiredInfo.expired && includeConsents) && '*'}</Label>
            <Select value={selectedGroupId} onValueChange={setSelectedGroupId}>
              <SelectTrigger><SelectValue placeholder="Select forms to send" /></SelectTrigger>
              <SelectContent>{documentGroups?.filter((g: any) => !g.isConsent).map((group: any) => (<SelectItem key={group.id} value={group.id.toString()}>{group.name}<Badge variant="outline" className="ml-2 text-xs">{group.language === "en" ? "EN" : "ES"}</Badge></SelectItem>))}</SelectContent>
            </Select>
          </div>
          {languageMismatch && (<Alert className="border-blue-500 bg-blue-50"><Languages className="h-4 w-4 text-blue-600" /><AlertDescription className="text-blue-700 text-sm ml-2">Language mismatch: Patient speaks {patientLanguage === 'es' ? 'Spanish' : 'English'}, forms are in {selectedGroup?.language === 'es' ? 'Spanish' : 'English'}.</AlertDescription></Alert>)}
        </div>
        <DialogFooter>
          <Button onClick={() => { const consentsOnly = consentExpiredInfo.expired && includeConsents && !selectedGroupId; if (selectedGroupId || (consentsOnly && consentGroup?.id)) { getOrCreateSessionMutation.mutate({ appointmentId, documentGroupId: selectedGroupId ? parseInt(selectedGroupId) : consentGroup!.id, includeConsents: consentsOnly, consentGroupId: consentsOnly ? consentGroup?.id : undefined }); } }} disabled={(!selectedGroupId && !(consentExpiredInfo.expired && includeConsents && consentGroup?.id)) || getOrCreateSessionMutation.isPending}>
            {getOrCreateSessionMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <LinkIcon className="h-4 w-4 mr-1" />}Generate Form Link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


// AppointmentActivityLog component - shows activity logs for an appointment (admin only)
function AppointmentActivityLog({ appointmentId }: { appointmentId: number }) {
  const { isAdmin } = usePermissions();
  const [isExpanded, setIsExpanded] = useState(false);
  
  const { data: logs, isLoading } = trpc.auditLogs.byAppointment.useQuery(
    { appointmentId, limit: 20 },
    { enabled: isAdmin && isExpanded }
  );
  
  if (!isAdmin) return null;
  
  const ACTION_ICONS: Record<string, React.ReactNode> = {
    create: <User className="h-3 w-3 text-green-500" />,
    update: <Edit className="h-3 w-3 text-blue-500" />,
    delete: <Trash2 className="h-3 w-3 text-red-500" />,
    send: <Send className="h-3 w-3 text-purple-500" />,
    complete: <CheckCircle2 className="h-3 w-3 text-emerald-500" />,
    status_change: <AlertTriangle className="h-3 w-3 text-orange-500" />,
  };
  
  const ACTION_LABELS: Record<string, string> = {
    create: 'Created',
    update: 'Updated',
    delete: 'Deleted',
    send: 'Forms Sent',
    complete: 'Completed',
    status_change: 'Status Changed',
  };
  
  const formatChanges = (changesJson: string | null): string => {
    if (!changesJson) return '';
    try {
      const changes = JSON.parse(changesJson);
      return Object.entries(changes)
        .map(([field, value]: [string, any]) => {
          if (value.old !== undefined && value.new !== undefined) {
            return `${field}: ${value.old} → ${value.new}`;
          }
          if (value.new !== undefined) {
            return `${field}: ${value.new}`;
          }
          return '';
        })
        .filter(Boolean)
        .join(', ');
    } catch {
      return '';
    }
  };
  
  return (
    <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="text-xs text-muted-foreground hover:text-foreground">
          <ScrollText className="h-3 w-3 mr-1" />
          Activity Log
          {isExpanded ? <ChevronDown className="h-3 w-3 ml-1" /> : <ChevronRight className="h-3 w-3 ml-1" />}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-2 p-3 rounded-lg border bg-muted/20 space-y-2">
          {isLoading ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : logs && logs.length > 0 ? (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {logs.map((log) => (
                <div key={log.id} className="flex items-start gap-2 text-xs border-b pb-2 last:border-b-0">
                  <div className="flex-shrink-0 mt-0.5">
                    {ACTION_ICONS[log.action] || <History className="h-3 w-3" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="font-medium">{ACTION_LABELS[log.action] || log.action}</span>
                      {log.userName && (
                        <span className="text-muted-foreground">by {log.userName}</span>
                      )}
                      {!log.userName && log.action === 'complete' && (
                        <span className="text-muted-foreground italic">by Patient</span>
                      )}
                    </div>
                    {log.changes && (
                      <p className="text-muted-foreground truncate">{formatChanges(log.changes)}</p>
                    )}
                    <p className="text-muted-foreground">
                      {new Date(log.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground text-center py-2">No activity recorded yet</p>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
