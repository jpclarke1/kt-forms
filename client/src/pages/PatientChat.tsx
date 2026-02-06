import { useState, useEffect, useRef, useMemo } from "react";
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
// DashboardLayout is provided by App.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { toast } from "sonner";
import { formatDateOnlyLA, formatDateLongLA, diffInDaysLA, getDateSeparatorLabelLA, getDateKeyLA } from "@shared/dateUtils"; // LA timezone utilities
import {
  Send,
  Phone,
  Mail,
  Calendar,
  FileText,
  Settings,
  ArrowLeft,
  User,
  MessageSquare,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FolderOpen,
  Link as LinkIcon,
  Copy,
  Check,
  Plus,
  Users,
  Edit,
  Trash2,
  RefreshCw,
  Wifi,
  WifiOff,
  Search,
  X,
  Filter,
  MapPin,
  AlertTriangle,
  Languages,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DateOfBirthPicker } from "@/components/DateOfBirthPicker";
import { AppointmentFormsManager } from "@/components/AppointmentFormsManager";
import { formatPhoneNumber } from "@shared/formatPhone";
import { formatDateDisplay, formatDateLong, formatDateForInput, formatAge, validateDateOfBirth } from "@shared/dateUtils";

interface Message {
  id: string;
  type: "sent" | "received" | "system";
  content: string;
  timestamp: Date;
  status?: "sent" | "delivered" | "read" | "failed";
  senderName?: string; // For outgoing messages, shows who sent it
  authorPhoneNumber?: string;
}

// Relationship display names
const RELATIONSHIP_LABELS: Record<string, string> = {
  self: "Self",
  mother: "Mother",
  father: "Father",
  guardian: "Guardian",
  grandparent: "Grandparent",
  sibling: "Sibling",
  other: "Other",
};

export default function PatientChat() {
  const params = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const patientId = parseInt(params.id || "0");
  
  const [messageInput, setMessageInput] = useState("");
  const [selectedTab, setSelectedTab] = useState("chat");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [generatedLink, setGeneratedLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editPatientId, setEditPatientId] = useState("");
  const [editFirstName, setEditFirstName] = useState("");
  const [editLastName, setEditLastName] = useState("");
  const [editDob, setEditDob] = useState("");
  const [editLanguage, setEditLanguage] = useState<"en" | "es">("en");
  const [editDefaultLocationId, setEditDefaultLocationId] = useState<number | null>(null);
  const [dobValidation, setDobValidation] = useState<{ valid: boolean; error?: string }>({ valid: true });
  const [dobAge, setDobAge] = useState<number>(0);
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newContactEmail, setNewContactEmail] = useState("");
  const [newContactRelationship, setNewContactRelationship] = useState<"self" | "mother" | "father" | "guardian" | "grandparent" | "sibling" | "other">("self");
  const [newContactIsPrimary, setNewContactIsPrimary] = useState(false);
  const [editingContactId, setEditingContactId] = useState<number | null>(null);
  const [editContactPhone, setEditContactPhone] = useState("");
  const [editContactEmail, setEditContactEmail] = useState("");
  const [editContactRelationship, setEditContactRelationship] = useState<"self" | "mother" | "father" | "guardian" | "grandparent" | "sibling" | "other">("self");
  const [editContactIsPrimary, setEditContactIsPrimary] = useState(false);
  const [selectedContactId, setSelectedContactId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [dateFilter, setDateFilter] = useState<{ start: string; end: string } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  // New state for visit type and consent handling
  const [selectedVisitTypeId, setSelectedVisitTypeId] = useState<string>("");
  const [includeConsents, setIncludeConsents] = useState(true);

  // Fetch patient data
  const { data: patient, isLoading: patientLoading } = trpc.patients.getById.useQuery(
    { id: patientId },
    { enabled: !!patientId }
  );

  // Patient contacts are included in getById response
  const contacts = patient?.contacts;
  const phoneContacts = useMemo(() => 
    contacts?.filter((c: any) => c.phone) || [], 
    [contacts]
  );

  // Set initial selected contact when contacts load
  useEffect(() => {
    if (phoneContacts.length > 0 && !selectedContactId) {
      // Select primary contact first, or first contact with phone
      const primaryContact = phoneContacts.find((c: any) => c.isPrimary);
      setSelectedContactId(primaryContact?.id || phoneContacts[0]?.id);
    }
  }, [phoneContacts, selectedContactId]);

  // Get selected contact
  const selectedContact = useMemo(() => 
    phoneContacts.find((c: any) => c.id === selectedContactId),
    [phoneContacts, selectedContactId]
  );

  // Fetch GoTo connection status
  const { data: connectionStatus } = trpc.testSms.connectionStatus.useQuery();

  // Fetch messages for patient using local database (faster) with GoTo sync
  const {
    data: patientMessagesData,
    isLoading: messagesLoading,
    refetch: refetchMessages,
    isRefetching: isRefetchingMessages,
  } = trpc.messaging.getPatientMessages.useQuery(
    {
      patientId,
      maxMessages: 200,
      forceRefresh: false, // Use local DB for polling; manual refresh syncs from GoTo
    },
    {
      enabled: !!patientId,
      refetchInterval: 30000, // Poll local DB every 30 seconds (lightweight)
      refetchIntervalInBackground: false, // Stop polling when tab is hidden
      staleTime: 15000,
    }
  );
  
  // Get messages for selected contact from patient messages data
  const messagesData = useMemo(() => {
    if (!patientMessagesData?.contacts || !selectedContactId) return null;
    const contactData = patientMessagesData.contacts.find(
      (c: any) => c.contactId === selectedContactId
    );
    return contactData ? { messages: contactData.messages, connected: patientMessagesData.connected } : null;
  }, [patientMessagesData, selectedContactId]);

  // Fetch patient appointments
  const { data: appointments } = trpc.appointments.byPatient.useQuery(
    { patientId },
    { enabled: !!patientId }
  );

  // Fetch patient form sessions (includes completed forms)
  const { data: patientFormSessions } = trpc.patientFormSessions.byPatient.useQuery(
    { patientId },
    { enabled: !!patientId }
  );

  // Fetch document groups for sending forms
  const { data: documentGroups } = trpc.documentGroups.active.useQuery();

  // Fetch locations for default location selector
  const { data: locations } = trpc.locations.list.useQuery();

  // Fetch visit types for form packet selection
  const { data: visitTypes } = trpc.visitTypes.active.useQuery();

  // Fetch form packets to auto-select document group based on visit type
  const { data: formPackets } = trpc.formPackets.list.useQuery();

  // Check if patient has expired consents (over 365 days)
  const { data: patientConsents } = trpc.consents.byPatient.useQuery(
    { patientId },
    { enabled: !!patientId }
  );

  // Create form session mutation
  const createSessionMutation = trpc.patientFormSessions.create.useMutation({
    onSuccess: (data) => {
      const baseUrl = window.location.origin;
      const fullLink = `${baseUrl}${data.formLink}`;
      setGeneratedLink(fullLink);
      toast.success("Form link generated!");
    },
    onError: (error) => {
      toast.error(`Failed to generate link: ${error.message}`);
    },
  });

  // Manual sync from GoTo API (used by refresh button and after sending messages)
  const utils = trpc.useUtils();
  const [isSyncing, setIsSyncing] = useState(false);
  const syncFromGoTo = async () => {
    setIsSyncing(true);
    try {
      const freshData = await utils.messaging.getPatientMessages.fetch({
        patientId,
        maxMessages: 200,
        forceRefresh: true,
      });
      utils.messaging.getPatientMessages.setData(
        { patientId, maxMessages: 200, forceRefresh: false },
        freshData,
      );
    } finally {
      setIsSyncing(false);
    }
  };

  // Patient update mutation
  const updatePatientMutation = trpc.patients.update.useMutation({
    onSuccess: () => {
      toast.success("Patient information updated!");
      setIsEditing(false);
      utils.patients.getById.invalidate({ id: patientId });
    },
    onError: (error) => {
      toast.error(`Failed to update patient: ${error.message}`);
    },
  });

  // Send message mutation
  const sendMessageMutation = trpc.messaging.sendMessage.useMutation({
    onSuccess: () => {
      toast.success("Message sent!");
      syncFromGoTo(); // Sync from GoTo to pick up the sent message
    },
    onError: (error) => {
      toast.error(`Failed to send message: ${error.message}`);
    },
  });

  // SMS Opt-out mutation
  const setSmsOptOutMutation = trpc.patients.setSmsOptOut.useMutation({
    onSuccess: (_, variables) => {
      toast.success(variables.optOut ? "Patient opted out of SMS" : "Patient opted back in to SMS");
      utils.patients.getById.invalidate({ id: patientId });
    },
    onError: (error) => {
      toast.error(`Failed to update SMS preferences: ${error.message}`);
    },
  });

  // Record interaction mutation for Recent Communications
  const recordInteraction = trpc.dashboard.recordInteraction.useMutation();

  // Send form link email mutation
  const sendFormLinkEmailMutation = trpc.messaging.sendFormLinkEmail.useMutation();

  // Record that user opened this patient's chat (for Recent Communications)
  useEffect(() => {
    if (patientId) {
      recordInteraction.mutate({
        patientId,
        interactionType: 'chat_opened',
      });
    }
  }, [patientId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Initialize edit values when patient data loads
  useEffect(() => {
    if (patient) {
      setEditPatientId(patient.patientId || "");
      setEditFirstName(patient.firstName);
      setEditLastName(patient.lastName);
      setEditDob(patient.dateOfBirth ? formatDateForInput(patient.dateOfBirth) : '');
      setEditLanguage(patient.preferredLanguage as "en" | "es" || "en");
      setEditDefaultLocationId(patient.defaultLocationId || null);
    }
  }, [patient]);

  const handleSavePatient = () => {
    updatePatientMutation.mutate({
      id: patientId,
      patientId: editPatientId || null,
      firstName: editFirstName,
      lastName: editLastName,
      dateOfBirth: editDob,
      preferredLanguage: editLanguage,
      defaultLocationId: editDefaultLocationId,
    });
  };

  // Add contact mutation
  const addContactMutation = trpc.patients.addContact.useMutation({
    onSuccess: () => {
      toast.success("Contact added successfully!");
      setShowAddContact(false);
      setNewContactPhone("");
      setNewContactEmail("");
      setNewContactRelationship("self");
      setNewContactIsPrimary(false);
      utils.patients.getById.invalidate({ id: patientId });
    },
    onError: (error) => {
      toast.error(`Failed to add contact: ${error.message}`);
    },
  });

  const handleAddContact = () => {
    if (!newContactPhone && !newContactEmail) {
      toast.error("Please provide at least a phone number or email");
      return;
    }
    
    const contactType = newContactPhone && newContactEmail ? "both" : (newContactPhone ? "phone" : "email");
    
    addContactMutation.mutate({
      patientId,
      contactType,
      phone: newContactPhone || undefined,
      email: newContactEmail || undefined,
      isPrimary: newContactIsPrimary,
      relationship: newContactRelationship,
    });
  };

  // Update contact mutation with optimistic updates
  const updateContactMutation = trpc.patients.updateContact.useMutation({
    onMutate: async (variables) => {
      await utils.patients.getById.cancel({ id: patientId });
      const previousPatient = utils.patients.getById.getData({ id: patientId });

      // Optimistically update the contact in cache
      if (previousPatient) {
        utils.patients.getById.setData({ id: patientId }, {
          ...previousPatient,
          contacts: previousPatient.contacts?.map((c: any) =>
            c.id === variables.contactId
              ? {
                  ...c,
                  phone: variables.phone ?? c.phone,
                  email: variables.email ?? c.email,
                  isPrimary: variables.isPrimary ?? c.isPrimary,
                  relationship: variables.relationship ?? c.relationship,
                }
              : c
          ) || [],
        });
      }

      return { previousPatient };
    },
    onSuccess: () => {
      toast.success("Contact updated successfully!");
      setEditingContactId(null);
    },
    onError: (error: any, _variables, context) => {
      if (context?.previousPatient) {
        utils.patients.getById.setData({ id: patientId }, context.previousPatient);
      }
      toast.error(`Failed to update contact: ${error.message}`);
    },
    onSettled: () => {
      utils.patients.getById.invalidate({ id: patientId });
    },
  });

  // Delete contact mutation with optimistic updates for instant UI response
  const deleteContactMutation = trpc.patients.deleteContact.useMutation({
    onMutate: async ({ contactId }) => {
      // Cancel any outgoing refetches so they don't overwrite our optimistic update
      await utils.patients.getById.cancel({ id: patientId });

      // Snapshot the previous value
      const previousPatient = utils.patients.getById.getData({ id: patientId });

      // Optimistically update the cache by removing the contact
      if (previousPatient) {
        utils.patients.getById.setData({ id: patientId }, {
          ...previousPatient,
          contacts: previousPatient.contacts?.filter((c: any) => c.id !== contactId) || [],
        });
      }

      // Return context with the previous value for rollback
      return { previousPatient };
    },
    onSuccess: () => {
      toast.success("Contact deleted successfully!");
    },
    onError: (error: any, _variables, context) => {
      // Rollback to previous value on error
      if (context?.previousPatient) {
        utils.patients.getById.setData({ id: patientId }, context.previousPatient);
      }
      toast.error(`Failed to delete contact: ${error.message}`);
    },
    onSettled: () => {
      // Always refetch after error or success to ensure cache is in sync
      utils.patients.getById.invalidate({ id: patientId });
    },
  });

  const handleEditContact = (contact: any) => {
    setEditingContactId(contact.id);
    setEditContactPhone(contact.phone || "");
    setEditContactEmail(contact.email || "");
    setEditContactRelationship(contact.relationship || "self");
    setEditContactIsPrimary(contact.isPrimary || false);
  };

  const handleSaveContact = () => {
    if (!editingContactId) return;
    if (!editContactPhone && !editContactEmail) {
      toast.error("Please provide at least a phone number or email");
      return;
    }
    
    const contactType = editContactPhone && editContactEmail ? "both" : (editContactPhone ? "phone" : "email");
    
    updateContactMutation.mutate({
      contactId: editingContactId,
      contactType,
      phone: editContactPhone || undefined,
      email: editContactEmail || undefined,
      isPrimary: editContactIsPrimary,
      relationship: editContactRelationship,
    });
  };

  const handleDeleteContact = (contactId: number) => {
    if (confirm("Are you sure you want to delete this contact?")) {
      deleteContactMutation.mutate({ contactId });
    }
  };

  // Convert local database messages to our Message format
  const messages: Message[] = useMemo(() => {
    if (!messagesData?.messages || messagesData.messages.length === 0) {
      // Show system message if not connected or no messages
      if (!patientMessagesData?.connected) {
        return [{
          id: "system-not-connected",
          type: "system" as const,
          content: "GoTo is not connected. Connect via Settings to sync message history.",
          timestamp: new Date(),
        }];
      }
      return [{
        id: "system-no-messages",
        type: "system" as const,
        content: "No messages yet. Send a message to start the conversation.",
        timestamp: new Date(),
      }];
    }

    // Sort messages by timestamp (oldest first for display)
    const sortedMessages = [...messagesData.messages].sort(
      (a: any, b: any) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );

    return sortedMessages.map((msg: any) => {
      const isOutgoing = msg.direction === "outbound";
      
      return {
        id: msg.id,
        type: isOutgoing ? "sent" as const : "received" as const,
        content: msg.content || "[No content]",
        timestamp: new Date(msg.timestamp),
        status: msg.status || "delivered" as const,
        senderName: msg.senderName || undefined, // Already populated from local DB
      };
    });
  }, [messagesData, patientMessagesData]);

  // Filter messages based on search query and date filter
  const filteredMessages = useMemo(() => {
    let filtered = messages;
    
    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(msg => 
        msg.content.toLowerCase().includes(query) ||
        (msg.senderName && msg.senderName.toLowerCase().includes(query))
      );
    }
    
    // Apply date filter
    if (dateFilter) {
      const startDate = dateFilter.start ? new Date(dateFilter.start) : null;
      const endDate = dateFilter.end ? new Date(dateFilter.end + 'T23:59:59') : null;
      
      filtered = filtered.filter(msg => {
        const msgDate = new Date(msg.timestamp);
        if (startDate && msgDate < startDate) return false;
        if (endDate && msgDate > endDate) return false;
        return true;
      });
    }
    
    return filtered;
  }, [messages, searchQuery, dateFilter]);

  // Scroll to bottom when messages change (only when not searching)
  useEffect(() => {
    if (!searchQuery && !dateFilter) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, searchQuery, dateFilter]);

  const handleSendMessage = async () => {
    if (!messageInput.trim() || !selectedContact?.phone) return;
    
    setSendingMessage(true);
    
    try {
      await sendMessageMutation.mutateAsync({
        contactPhoneNumber: selectedContact.phone,
        message: messageInput.trim(),
        patientId, // Include for local storage
        contactId: selectedContact.id, // Include for local storage
      });
      setMessageInput("");
    } finally {
      setSendingMessage(false);
    }
  };

  // Calculate if consents are expired
  const consentExpiredInfo = (() => {
    if (!patientConsents || patientConsents.length === 0) {
      return { expired: true, message: "No consent forms on file", lastDate: null };
    }
    
    // Find the most recent consent
    const sortedConsents = [...patientConsents].sort(
      (a, b) => new Date(b.signedAt || b.createdAt).getTime() - new Date(a.signedAt || a.createdAt).getTime()
    );
    const mostRecent = sortedConsents[0];
    const consentDate = new Date(mostRecent.signedAt || mostRecent.createdAt);
    const daysSinceConsent = diffInDaysLA(consentDate, new Date());
    
    if (daysSinceConsent > 365) {
      return {
        expired: true,
        message: `Consent forms submitted on ${formatDateLongLA(consentDate)} (over a year ago)`,
        lastDate: consentDate,
        daysSince: daysSinceConsent
      };
    }
    
    return {
      expired: false,
      message: `Consents valid until ${formatDateLongLA(new Date(consentDate.getTime() + 365 * 24 * 60 * 60 * 1000))}`,
      lastDate: consentDate,
      daysSince: daysSinceConsent
    };
  })();

  // Get selected document group for language check
  const selectedGroup = documentGroups?.find((g: any) => g.id === parseInt(selectedGroupId));

  // Check for language mismatch between patient and document group
  const languageMismatch = (() => {
    if (!patient || !selectedGroup) return null;
    const patientLang = patient.preferredLanguage || 'en';
    const groupLang = selectedGroup.language || 'en';
    if (patientLang !== groupLang) {
      return {
        patientLang,
        groupLang,
        message: patientLang === 'es' 
          ? `Patient's preferred language is Spanish, but the selected form packet is in English.`
          : `Patient's preferred language is English, but the selected form packet is in Spanish.`
      };
    }
    return null;
  })();

  // Auto-select document group when visit type changes
  useEffect(() => {
    if (selectedVisitTypeId && formPackets) {
      const defaultPacket = formPackets.find(
        (p: any) => p.visitTypeId === parseInt(selectedVisitTypeId) && p.isDefault && p.isActive
      );
      if (defaultPacket) {
        setSelectedGroupId(defaultPacket.documentGroupId.toString());
      } else {
        // Clear the document group if the new visit type has no default packet
        setSelectedGroupId("");
      }
    }
  }, [selectedVisitTypeId, formPackets]);

  const handleGenerateFormLink = () => {
    if (!selectedGroupId) {
      toast.error("Please select a document group");
      return;
    }

    createSessionMutation.mutate({
      patientId,
      documentGroupId: parseInt(selectedGroupId),
      expiresInDays: 7,
    });
  };

  const handleCopyLink = async () => {
    if (!generatedLink) return;
    try {
      await navigator.clipboard.writeText(generatedLink);
      setCopied(true);
      toast.success("Link copied!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy link");
    }
  };

  // Get clinic settings for message templates
  const { data: clinicSettings } = trpc.clinicSettings.get.useQuery();

  const handleSendFormLink = async () => {
    if (!generatedLink || !selectedContact?.phone) return;
    
    setSendingMessage(true);
    
    try {
      // Build the message using the template from settings
      const patientLang = patient?.preferredLanguage || 'en';
      let messageTemplate = patientLang === 'es' 
        ? clinicSettings?.formsMessageTemplateEs 
        : clinicSettings?.formsMessageTemplateEn;
      
      // Fallback to default if no template
      if (!messageTemplate) {
        messageTemplate = patientLang === 'es'
          ? `Hola [patient_name], por favor complete sus formularios médicos. Haga clic aquí: [form_link]\n\n¿Preguntas? Llámenos al [clinic_phone].`
          : `Hi [patient_name], please complete your medical forms. Click here: [form_link]\n\nQuestions? Call us at [clinic_phone].`;
      }
      
      // Replace placeholders
      const message = messageTemplate
        .replace(/\[patient_name\]/g, patient ? `${patient.firstName} ${patient.lastName}` : '')
        .replace(/\[patient_first_name\]/g, patient?.firstName || '')
        .replace(/\[form_link\]/g, generatedLink)
        .replace(/\[clinic_name\]/g, clinicSettings?.clinicName || 'Our clinic')
        .replace(/\[clinic_phone\]/g, clinicSettings?.clinicPhoneNumber || '');
      
      await sendMessageMutation.mutateAsync({
        contactPhoneNumber: selectedContact.phone,
        message,
        patientId, // Include for local storage
        contactId: selectedContact.id, // Include for local storage
      });
      toast.success("Form link sent!");
      setGeneratedLink("");
      setSelectedGroupId("");
    } finally {
      setSendingMessage(false);
    }
  };

  const primaryPhone = contacts?.find((c: any) => c.isPrimary && c.phone)?.phone || 
                       contacts?.find((c: any) => c.phone)?.phone;
  const primaryEmail = contacts?.find((c: any) => c.isPrimary && c.email)?.email || 
                       contacts?.find((c: any) => c.email)?.email;

  if (patientLoading) {
    return (
      <div className="flex items-center justify-center h-[80vh]">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="flex flex-col items-center justify-center h-[80vh] gap-4">
        <AlertCircle className="h-12 w-12 text-muted-foreground" />
        <p className="text-muted-foreground">Patient not found</p>
        <Button onClick={() => setLocation("/patients")}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Patients
        </Button>
      </div>
    );
  }

  const patientInitials = `${patient.firstName[0]}${patient.lastName[0]}`.toUpperCase();
  const patientAge = formatAge(patient.dateOfBirth);

  return (
    <div className="flex flex-col w-full gap-0 overflow-hidden" style={{ height: 'calc(100vh - 56px)' }}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b bg-background flex-shrink-0">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => setLocation("/patients")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <Avatar className="h-12 w-12">
              <AvatarFallback className="bg-primary text-primary-foreground text-lg">
                {patientInitials}
              </AvatarFallback>
            </Avatar>
            <div>
              <h1 className="text-xl font-semibold">
                {patient.firstName} {patient.lastName}
              </h1>
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                {patient.patientId && (
                  <>
                    <span className="font-medium">#{patient.patientId}</span>
                    <span>•</span>
                  </>
                )}
                <span className="flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  DOB: {formatDateDisplay(patient.dateOfBirth)}
                </span>
                <span>•</span>
                <span>{patientAge}</span>
                {primaryPhone && (
                  <>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Phone className="h-3 w-3" />
                      {formatPhoneNumber(primaryPhone)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Connection Status Badge */}
            <Badge 
              variant={connectionStatus?.connected ? "default" : "secondary"}
              className={connectionStatus?.connected ? "bg-green-100 text-green-800" : ""}
            >
              {connectionStatus?.connected ? (
                <><Wifi className="h-3 w-3 mr-1" /> GoTo Connected</>
              ) : (
                <><WifiOff className="h-3 w-3 mr-1" /> GoTo Disconnected</>
              )}
            </Badge>
            <Badge variant={patient.preferredLanguage === "es" ? "secondary" : "outline"}>
              {patient.preferredLanguage === "es" ? "Spanish" : "English"}
            </Badge>
            <Sheet open={settingsOpen} onOpenChange={(open) => {
              setSettingsOpen(open);
              if (!open) setIsEditing(false);
            }}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon">
                  <Settings className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent className="w-[400px] sm:w-[450px]">
                <SheetHeader>
                  <SheetTitle>Patient Settings</SheetTitle>
                  <SheetDescription>
                    {isEditing ? "Edit patient information" : "View and manage patient details"}
                  </SheetDescription>
                </SheetHeader>
                <ScrollArea className="h-[calc(100vh-120px)] mt-4 pr-4">
                  <div className="space-y-6">
                    {/* Patient Information Section */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <Label className="text-base font-semibold">Patient Information</Label>
                        {!isEditing ? (
                          <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
                            Edit
                          </Button>
                        ) : (
                          <div className="flex gap-2">
                            <Button variant="outline" size="sm" onClick={() => {
                              setIsEditing(false);
                              if (patient) {
                                setEditPatientId(patient.patientId || "");
                                setEditFirstName(patient.firstName);
                                setEditLastName(patient.lastName);
                                setEditDob(patient.dateOfBirth ? formatDateForInput(patient.dateOfBirth) : '');
                                setEditLanguage(patient.preferredLanguage as "en" | "es" || "en");
                              }
                            }}>
                              Cancel
                            </Button>
                            <Button size="sm" onClick={handleSavePatient} disabled={updatePatientMutation.isPending}>
                              {updatePatientMutation.isPending ? (
                                <><Loader2 className="h-3 w-3 mr-1 animate-spin" /> Saving...</>
                              ) : "Save"}
                            </Button>
                          </div>
                        )}
                      </div>
                      
                      {isEditing ? (
                        <div className="space-y-3 p-4 rounded-lg border">
                          <div className="space-y-2">
                            <Label htmlFor="patientId">Patient ID (MRN)</Label>
                            <Input
                              id="patientId"
                              value={editPatientId}
                              onChange={(e) => setEditPatientId(e.target.value)}
                              placeholder="Optional - e.g., MRN12345"
                              maxLength={50}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="firstName">First Name</Label>
                            <Input
                              id="firstName"
                              value={editFirstName}
                              onChange={(e) => setEditFirstName(e.target.value)}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="lastName">Last Name</Label>
                            <Input
                              id="lastName"
                              value={editLastName}
                              onChange={(e) => setEditLastName(e.target.value)}
                            />
                          </div>
                          <DateOfBirthPicker
                            value={editDob}
                            onChange={setEditDob}
                            onValidationChange={setDobValidation}
                            onAgeChange={setDobAge}
                          />
                          <div className="space-y-2">
                            <Label>Preferred Language</Label>
                            <Select value={editLanguage} onValueChange={(v) => setEditLanguage(v as "en" | "es")}>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="en">English</SelectItem>
                                <SelectItem value="es">Spanish</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label>Default Location</Label>
                            <Select 
                              value={editDefaultLocationId?.toString() || "none"} 
                              onValueChange={(v) => setEditDefaultLocationId(v === "none" ? null : parseInt(v))}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select default location" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">No default location</SelectItem>
                                {locations?.map((loc) => (
                                  <SelectItem key={loc.id} value={loc.id.toString()}>
                                    {loc.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">Patient's primary/home location</p>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3 p-4 rounded-lg border">
                          {patient.patientId && (
                            <div className="flex items-center gap-3">
                              <FileText className="h-4 w-4 text-muted-foreground" />
                              <div>
                                <p className="text-sm font-medium">{patient.patientId}</p>
                                <p className="text-xs text-muted-foreground">Patient ID (MRN)</p>
                              </div>
                            </div>
                          )}
                          <div className="flex items-center gap-3">
                            <User className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <p className="text-sm font-medium">{patient.firstName} {patient.lastName}</p>
                              <p className="text-xs text-muted-foreground">Full Name</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <Calendar className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <p className="text-sm font-medium">
                                {patient.dateOfBirth ? formatDateLong(patient.dateOfBirth) : "Not set"}
                              </p>
                              <p className="text-xs text-muted-foreground">Date of Birth</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <MessageSquare className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <p className="text-sm font-medium">
                                {patient.preferredLanguage === "es" ? "Spanish" : "English"}
                              </p>
                              <p className="text-xs text-muted-foreground">Preferred Language</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <MapPin className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <p className="text-sm font-medium">
                                {patient.defaultLocation?.name || "Not set"}
                              </p>
                              <p className="text-xs text-muted-foreground">Default Location</p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <Separator />

                    {/* SMS Preferences Section */}
                    <div className="space-y-3">
                      <Label className="text-base font-semibold">SMS Preferences</Label>
                      <div className="p-4 rounded-lg border space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <MessageSquare className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <p className="text-sm font-medium">SMS Messaging</p>
                              <p className="text-xs text-muted-foreground">
                                {patient.smsOptOut ? (
                                  <span className="text-destructive">Opted out{patient.smsOptOutMethod === 'patient_request' ? ' by patient' : ' by staff'}</span>
                                ) : (
                                  <span className="text-green-600">Enabled</span>
                                )}
                              </p>
                            </div>
                          </div>
                          {patient.smsOptOut ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                if (patient.smsOptOutMethod === 'patient_request') {
                                  if (confirm('Warning: This patient opted out themselves by texting STOP. Are you sure you want to opt them back in? They may have legal grounds to complain if they receive unwanted messages.')) {
                                    setSmsOptOutMutation.mutate({ patientId, optOut: false });
                                  }
                                } else {
                                  setSmsOptOutMutation.mutate({ patientId, optOut: false });
                                }
                              }}
                              disabled={setSmsOptOutMutation.isPending}
                            >
                              {setSmsOptOutMutation.isPending ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                'Opt In'
                              )}
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                if (confirm('Are you sure you want to opt this patient out of SMS messaging?')) {
                                  setSmsOptOutMutation.mutate({ patientId, optOut: true });
                                }
                              }}
                              disabled={setSmsOptOutMutation.isPending}
                            >
                              {setSmsOptOutMutation.isPending ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                'Opt Out'
                              )}
                            </Button>
                          )}
                        </div>
                        {patient.smsOptOut && patient.smsOptOutAt && (
                          <p className="text-xs text-muted-foreground">
                            Opted out on {new Date(patient.smsOptOutAt).toLocaleDateString()}
                          </p>
                        )}
                        {patient.smsOptOut && patient.smsOptOutMethod === 'patient_request' && (
                          <Alert variant="destructive" className="py-2">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertDescription className="text-xs">
                              Patient opted out by texting STOP. Re-enabling may violate consent regulations.
                            </AlertDescription>
                          </Alert>
                        )}
                      </div>
                    </div>

                    <Separator />

                    {/* Contact Information Section */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <Label className="text-base font-semibold">Contact Information</Label>
                        <Button variant="outline" size="sm" onClick={() => setShowAddContact(!showAddContact)}>
                          <Plus className="h-3 w-3 mr-1" />
                          Add
                        </Button>
                      </div>
                      
                      {/* Add Contact Form */}
                      {showAddContact && (
                        <div className="p-4 rounded-lg border bg-muted/30 space-y-3">
                          <div className="space-y-2">
                            <Label htmlFor="newPhone">Phone Number</Label>
                            <Input
                              id="newPhone"
                              placeholder="(555) 123-4567"
                              value={newContactPhone}
                              onChange={(e) => setNewContactPhone(e.target.value)}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="newEmail">Email</Label>
                            <Input
                              id="newEmail"
                              type="email"
                              placeholder="email@example.com"
                              value={newContactEmail}
                              onChange={(e) => setNewContactEmail(e.target.value)}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Relationship to Patient</Label>
                            <Select value={newContactRelationship} onValueChange={(v) => setNewContactRelationship(v as any)}>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="self">Self</SelectItem>
                                <SelectItem value="mother">Mother</SelectItem>
                                <SelectItem value="father">Father</SelectItem>
                                <SelectItem value="guardian">Guardian</SelectItem>
                                <SelectItem value="grandparent">Grandparent</SelectItem>
                                <SelectItem value="sibling">Sibling</SelectItem>
                                <SelectItem value="other">Other</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex items-center gap-2">
                            <Checkbox
                              id="isPrimary"
                              checked={newContactIsPrimary}
                              onCheckedChange={(checked) => setNewContactIsPrimary(checked as boolean)}
                            />
                            <Label htmlFor="isPrimary" className="text-sm cursor-pointer">Set as primary contact</Label>
                          </div>
                          <div className="flex gap-2 pt-2">
                            <Button variant="outline" size="sm" onClick={() => setShowAddContact(false)}>
                              Cancel
                            </Button>
                            <Button size="sm" onClick={handleAddContact} disabled={addContactMutation.isPending}>
                              {addContactMutation.isPending ? (
                                <><Loader2 className="h-3 w-3 mr-1 animate-spin" /> Adding...</>
                              ) : "Add Contact"}
                            </Button>
                          </div>
                        </div>
                      )}
                      
                      {contacts && contacts.length > 0 ? (
                        contacts.map((contact: any, idx: number) => (
                          <div key={contact.id || idx} className="p-3 rounded-lg border space-y-2">
                            {editingContactId === contact.id ? (
                              // Edit mode
                              <div className="space-y-3">
                                <div className="space-y-2">
                                  <Label htmlFor={`editPhone-${contact.id}`}>Phone Number</Label>
                                  <Input
                                    id={`editPhone-${contact.id}`}
                                    placeholder="(555) 123-4567"
                                    value={editContactPhone}
                                    onChange={(e) => setEditContactPhone(e.target.value)}
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label htmlFor={`editEmail-${contact.id}`}>Email</Label>
                                  <Input
                                    id={`editEmail-${contact.id}`}
                                    type="email"
                                    placeholder="email@example.com"
                                    value={editContactEmail}
                                    onChange={(e) => setEditContactEmail(e.target.value)}
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label>Relationship to Patient</Label>
                                  <Select value={editContactRelationship} onValueChange={(v) => setEditContactRelationship(v as any)}>
                                    <SelectTrigger>
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="self">Self</SelectItem>
                                      <SelectItem value="mother">Mother</SelectItem>
                                      <SelectItem value="father">Father</SelectItem>
                                      <SelectItem value="guardian">Guardian</SelectItem>
                                      <SelectItem value="grandparent">Grandparent</SelectItem>
                                      <SelectItem value="sibling">Sibling</SelectItem>
                                      <SelectItem value="other">Other</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Checkbox
                                    id={`editPrimary-${contact.id}`}
                                    checked={editContactIsPrimary}
                                    onCheckedChange={(checked) => setEditContactIsPrimary(checked as boolean)}
                                  />
                                  <Label htmlFor={`editPrimary-${contact.id}`} className="text-sm cursor-pointer">Set as primary contact</Label>
                                </div>
                                <div className="flex gap-2 pt-2">
                                  <Button variant="outline" size="sm" onClick={() => setEditingContactId(null)}>
                                    Cancel
                                  </Button>
                                  <Button size="sm" onClick={handleSaveContact} disabled={updateContactMutation.isPending}>
                                    {updateContactMutation.isPending ? (
                                      <><Loader2 className="h-3 w-3 mr-1 animate-spin" /> Saving...</>
                                    ) : "Save"}
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              // Display mode
                              <>
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <Badge variant="outline" className="text-xs capitalize">
                                      <Users className="h-3 w-3 mr-1" />
                                      {contact.relationship || 'self'}
                                    </Badge>
                                    {contact.isPrimary && (
                                      <Badge variant="secondary" className="text-xs">Primary</Badge>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => handleEditContact(contact)}>
                                      <Edit className="h-3 w-3" />
                                    </Button>
                                    <Button 
                                      variant="ghost" 
                                      size="sm" 
                                      className="h-7 w-7 p-0 text-destructive hover:text-destructive" 
                                      onClick={() => handleDeleteContact(contact.id)}
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </Button>
                                  </div>
                                </div>
{contact.phone && (
                                   <div className="flex items-center gap-2 text-sm">
                                     <Phone className="h-3 w-3 text-muted-foreground" />
                                     <span>{formatPhoneNumber(contact.phone)}</span>
                                   </div>
                                 )}
                                {contact.email && (
                                  <div className="flex items-center gap-2 text-sm">
                                    <Mail className="h-3 w-3 text-muted-foreground" />
                                    <span>{contact.email}</span>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-4 text-muted-foreground text-sm">
                          No contacts on file
                        </div>
                      )}
                    </div>
                  </div>
                </ScrollArea>
              </SheetContent>
            </Sheet>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <Tabs value={selectedTab} onValueChange={setSelectedTab} className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="px-4 pt-2 border-b bg-background flex-shrink-0">
              <TabsList>
                <TabsTrigger value="chat" className="gap-2">
                  <MessageSquare className="h-4 w-4" />
                  Messages
                </TabsTrigger>
                <TabsTrigger value="forms" className="gap-2">
                  <FileText className="h-4 w-4" />
                  Forms
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="chat" className="flex-1 flex flex-col m-0 min-h-0 overflow-hidden data-[state=inactive]:hidden">
              {/* Contact Tabs - only show if multiple phone contacts */}
              {phoneContacts.length > 1 && (
                <div className="px-4 py-2 border-b bg-muted/30 flex-shrink-0">
                  <div className="flex items-center gap-2 overflow-x-auto">
                    {phoneContacts.map((contact: any) => (
                      <Button
                        key={contact.id}
                        variant={selectedContactId === contact.id ? "default" : "outline"}
                        size="sm"
                        onClick={() => setSelectedContactId(contact.id)}
                        className="flex items-center gap-2 whitespace-nowrap"
                      >
                        <Phone className="h-3 w-3" />
                        <span>{RELATIONSHIP_LABELS[contact.relationship] || "Contact"}</span>
                        {contact.isPrimary && (
                          <Badge variant="secondary" className="text-xs h-4 px-1">Primary</Badge>
                        )}
                      </Button>
                    ))}
                  </div>
                  {selectedContact && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Messaging: {formatPhoneNumber(selectedContact.phone)}
                    </p>
                  )}
                </div>
              )}

              {/* Messages Header with Search and Refresh */}
              <div className="px-4 py-2 border-b flex-shrink-0 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-sm text-muted-foreground">
                    {selectedContact ? (
                      <>Conversation with {RELATIONSHIP_LABELS[selectedContact.relationship] || "Contact"} {formatPhoneNumber(selectedContact.phone)}</>
                    ) : (
                      "Select a contact to view messages"
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant={searchOpen ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => {
                        setSearchOpen(!searchOpen);
                        if (searchOpen) {
                          setSearchQuery("");
                          setDateFilter(null);
                        }
                      }}
                    >
                      <Search className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => syncFromGoTo()}
                      disabled={isSyncing || isRefetchingMessages || !connectionStatus?.connected}
                    >
                      <RefreshCw className={`h-4 w-4 ${isSyncing || isRefetchingMessages ? 'animate-spin' : ''}`} />
                    </Button>
                  </div>
                </div>
                
                {/* Search and Filter Bar */}
                {searchOpen && (
                  <div className="flex flex-col gap-2 pt-2 border-t">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Search messages..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="pl-8 h-8"
                        />
                        {searchQuery && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="absolute right-1 top-1/2 -translate-y-1/2 h-6 w-6 p-0"
                            onClick={() => setSearchQuery("")}
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-muted-foreground">Date range:</span>
                      <Input
                        type="date"
                        value={dateFilter?.start || ""}
                        onChange={(e) => setDateFilter(prev => ({ start: e.target.value, end: prev?.end || "" }))}
                        className="h-7 w-32 text-xs"
                      />
                      <span className="text-muted-foreground">to</span>
                      <Input
                        type="date"
                        value={dateFilter?.end || ""}
                        onChange={(e) => setDateFilter(prev => ({ start: prev?.start || "", end: e.target.value }))}
                        className="h-7 w-32 text-xs"
                      />
                      {(dateFilter?.start || dateFilter?.end) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => setDateFilter(null)}
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                    {(searchQuery || dateFilter?.start || dateFilter?.end) && (
                      <div className="text-xs text-muted-foreground">
                        Showing {filteredMessages.filter(m => m.type !== 'system').length} of {messages.filter(m => m.type !== 'system').length} messages
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Messages */}
              <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
                <div className="p-4">
                {messagesLoading ? (
                  <div className="flex items-center justify-center h-full">
                    <Loader2 className="h-6 w-6 animate-spin" />
                    <span className="ml-2 text-muted-foreground">Loading messages...</span>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredMessages.map((message, index) => {
                      // Check if we need to show a date separator
                      const currentDateKey = getDateKeyLA(message.timestamp);
                      const prevMessage = index > 0 ? filteredMessages[index - 1] : null;
                      const prevDateKey = prevMessage ? getDateKeyLA(prevMessage.timestamp) : null;
                      const showDateSeparator = currentDateKey !== prevDateKey;
                      
                      return (
                        <div key={message.id}>
                          {/* Apple-style date separator */}
                          {showDateSeparator && (
                            <div className="flex justify-center my-4">
                              <span className="text-xs text-muted-foreground bg-muted/50 px-3 py-1 rounded-full">
                                {getDateSeparatorLabelLA(message.timestamp)}
                              </span>
                            </div>
                          )}
                          <div
                            className={`flex ${
                              message.type === "sent" ? "justify-end" : 
                              message.type === "system" ? "justify-center" : "justify-start"
                            }`}
                          >
                            {message.type === "system" ? (
                              <div className="bg-muted px-4 py-2 rounded-lg text-sm text-muted-foreground max-w-md text-center">
                                {message.content}
                              </div>
                            ) : (
                              <div
                                className={`max-w-[70%] min-w-0 rounded-lg px-4 py-2 ${
                                  message.type === "sent"
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-muted"
                                }`}
                              >
                                <p className="text-sm whitespace-pre-wrap break-words overflow-hidden" style={{ overflowWrap: 'anywhere' }}>{message.content}</p>
                                <div className="flex items-center justify-between gap-2 mt-1">
                                  {/* Sender name for outgoing messages */}
                                  {message.type === "sent" && message.senderName && (
                                    <span className="text-xs opacity-70">
                                      Sent by {message.senderName}
                                    </span>
                                  )}
                                  <div className="flex items-center gap-1 ml-auto">
                                    <span className="text-xs opacity-70">
                                      {new Date(message.timestamp).toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit', hour12: true })}
                                    </span>
                                    {message.type === "sent" && (
                                      <span className="text-xs opacity-70 flex items-center gap-0.5" title={message.status ? `Status: ${message.status}` : 'Sent'}>
                                        {message.status === "read" ? (
                                          <><CheckCircle2 className="h-3 w-3 text-blue-400" /><CheckCircle2 className="h-3 w-3 text-blue-400 -ml-1.5" /></>
                                        ) : message.status === "delivered" ? (
                                          <><CheckCircle2 className="h-3 w-3" /><CheckCircle2 className="h-3 w-3 -ml-1.5" /></>
                                        ) : message.status === "failed" ? (
                                          <AlertCircle className="h-3 w-3 text-red-400" />
                                        ) : (
                                          <CheckCircle2 className="h-3 w-3" />
                                        )}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>
                )}
                </div>
              </div>

              {/* Message Input */}
              <div className="p-4 border-t bg-background flex-shrink-0">
                {(() => {
                  if (!connectionStatus?.connected) {
                    return (
                      <div className="flex items-center justify-center gap-2 py-3 px-4 bg-muted/50 rounded-lg border border-dashed">
                        <WifiOff className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">GoTo not connected - go to Settings to connect</span>
                      </div>
                    );
                  }
                  if (!selectedContact) {
                    return (
                      <div className="flex items-center justify-center gap-2 py-3 px-4 bg-muted/50 rounded-lg border border-dashed">
                        <Phone className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">No phone number on file - add a contact to send messages</span>
                      </div>
                    );
                  }
                  // Check if patient has opted out of SMS
                  if (patient?.smsOptOut) {
                    return (
                      <div className="space-y-2">
                        <div className="flex items-center justify-center gap-2 py-3 px-4 bg-destructive/10 rounded-lg border border-destructive/30">
                          <AlertTriangle className="h-4 w-4 text-destructive" />
                          <span className="text-sm text-destructive font-medium">Patient has opted out of SMS messages</span>
                        </div>
                        <div className="flex gap-2 opacity-50">
                          <Textarea
                            placeholder="Messaging disabled - patient opted out"
                            disabled
                            className="min-h-[44px] max-h-32 resize-none bg-muted cursor-not-allowed"
                            rows={1}
                          />
                          <Button 
                            disabled
                            size="icon"
                            className="h-11 w-11"
                          >
                            <Send className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div className="flex gap-2">
                      <Textarea
                        placeholder={`Message ${RELATIONSHIP_LABELS[selectedContact.relationship] || "contact"}...`}
                        value={messageInput}
                        onChange={(e) => setMessageInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            handleSendMessage();
                          }
                        }}
                        className="min-h-[44px] max-h-32 resize-none"
                        rows={1}
                      />
                      <Button 
                        onClick={handleSendMessage} 
                        disabled={!messageInput.trim() || sendingMessage}
                        size="icon"
                        className="h-11 w-11"
                      >
                        {sendingMessage ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  );
                })()}
              </div>
            </TabsContent>

            <TabsContent value="forms" className="flex-1 m-0 p-4 min-h-0 overflow-auto data-[state=inactive]:hidden">
              <AppointmentFormsManager
                patientId={patientId}
                patientLanguage={patient?.preferredLanguage || 'en'}
                patientDateOfBirth={patient?.dateOfBirth}
                patientDefaultLocationId={patient?.defaultLocationId ?? undefined}
                patientContacts={(contacts || []).map((c: any) => {
                  // Derive name from relationship (capitalize first letter)
                  const relationship = c.relationship || 'self';
                  const name = relationship.charAt(0).toUpperCase() + relationship.slice(1);
                  return {
                    id: c.id,
                    name,
                    relationship,
                    phone: c.phone,
                    email: c.email,
                    isPrimary: c.isPrimary,
                  };
                })}
                smsEnabled={connectionStatus?.connected || false}
                onSendSms={async (message, contactId) => {
                  // Find the contact to send to - either specified contactId or the currently selected contact
                  const targetContact = contactId
                    ? contacts?.find((c: any) => c.id === contactId)
                    : selectedContact;

                  if (targetContact && targetContact.phone) {
                    await sendMessageMutation.mutateAsync({
                      contactPhoneNumber: targetContact.phone,
                      message,
                      patientId,
                      contactId: targetContact.id,
                    });
                  } else {
                    throw new Error('No phone number available for selected contact');
                  }
                }}
                onSendEmail={async (formLink, contactEmail, appointmentInfo) => {
                  await sendFormLinkEmailMutation.mutateAsync({
                    toEmail: contactEmail,
                    formLink,
                    patientName: patient ? `${patient.firstName} ${patient.lastName}` : '',
                    patientFirstName: patient?.firstName,
                    language: (patient?.preferredLanguage as 'en' | 'es') || 'en',
                    appointmentDate: appointmentInfo?.date,
                    appointmentTime: appointmentInfo?.time,
                    patientId,
                    appointmentId: appointmentInfo?.appointmentId,
                    sessionId: appointmentInfo?.sessionId,
                    contactId: appointmentInfo?.contactId,
                  });
                }}
              />
            </TabsContent>
          </Tabs>
        </div>
    </div>
  );
}
