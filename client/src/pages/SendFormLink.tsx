import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";
import {
  Send,
  Link as LinkIcon,
  Copy,
  Check,
  User,
  Calendar,
  FolderOpen,
  MessageSquare,
  Mail,
  Loader2,
  Search,
  X,
  Languages,
  CalendarPlus,
  Info
} from "lucide-react";
import { useLocation } from "wouter";
// date-fns removed - using LA timezone utilities
import { formatDateDisplay, formatAge, formatDateOnlyLA, formatDateLongLA } from "@shared/dateUtils";

export default function SendFormLink() {
  const [, setLocation] = useLocation();
  const [selectedPatientId, setSelectedPatientId] = useState<string>("");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string>("");
  const [expiresInDays, setExpiresInDays] = useState<number>(7);
  const [generatedLink, setGeneratedLink] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [customMessage, setCustomMessage] = useState("");
  const [selectedContactId, setSelectedContactId] = useState<number | null>(null);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [isSendingSms, setIsSendingSms] = useState(false);
  const [generatedSessionId, setGeneratedSessionId] = useState<number | null>(null); // Track session ID for sendLink
  
  // Patient search state
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearchResults, setShowSearchResults] = useState(false);

  // Search patients
  const { data: searchResults, isLoading: searchLoading } = trpc.patients.search.useQuery(
    { query: searchQuery },
    { enabled: searchQuery.length >= 2 }
  );

  const { data: documentGroups } = trpc.documentGroups.active.useQuery();

  // Get selected patient details
  const { data: selectedPatient } = trpc.patients.getById.useQuery(
    { id: parseInt(selectedPatientId) },
    { enabled: !!selectedPatientId }
  );
  
  // Get patient contacts for sending
  const patientContacts = selectedPatient?.contacts || [];
  const phoneContacts = patientContacts.filter((c: any) => c.phone);
  const emailContacts = patientContacts.filter((c: any) => c.email);

  // Get upcoming appointments for selected patient
  const { data: upcomingAppointments } = trpc.appointmentsEnhanced.getUpcoming.useQuery(
    { patientId: parseInt(selectedPatientId) },
    { enabled: !!selectedPatientId }
  );

  const createSessionMutation = trpc.patientFormSessions.create.useMutation({
    onSuccess: (data) => {
      const baseUrl = window.location.origin;
      const fullLink = `${baseUrl}${data.formLink}`;
      setGeneratedLink(fullLink);
      setGeneratedSessionId(data.id); // Store session ID for sendLink (session ID is 'id' from the spread session object)
      toast.success("Document link generated successfully!");
    },
    onError: (error) => {
      toast.error(`Failed to generate link: ${error.message}`);
    },
  });

  // Add document group to existing appointment
  const addToAppointmentMutation = trpc.appointmentsEnhanced.addDocumentGroup.useMutation({
    onSuccess: (data) => {
      const baseUrl = window.location.origin;
      const fullLink = `${baseUrl}/forms/${data.accessToken}`;
      setGeneratedLink(fullLink);
      setGeneratedSessionId(data.sessionId); // Store session ID for sendLink
      toast.success("Documents added to appointment! Patient can access them via their existing link.");
    },
    onError: (error) => {
      toast.error(`Failed to add documents: ${error.message}`);
    },
  });

  // Send link mutation
  const sendLinkMutation = trpc.patientFormSessions.sendLink.useMutation({
    onSuccess: (data) => {
      const results: string[] = [];
      if (data.emailSent) results.push("Email");
      if (data.smsSent) results.push("SMS");
      if (results.length > 0) {
        toast.success(`Link sent via ${results.join(" and ")}!`);
      }
      if (data.emailError) {
        toast.error(`Email failed: ${data.emailError}`);
      }
      if (data.smsError) {
        toast.error(`SMS failed: ${data.smsError}`);
      }
    },
    onError: (error) => {
      toast.error(`Failed to send link: ${error.message}`);
    },
  });

  const handleSelectPatient = (patient: any) => {
    setSelectedPatientId(patient.id.toString());
    setSearchQuery(`${patient.firstName} ${patient.lastName}`);
    setShowSearchResults(false);
    setSelectedAppointmentId(""); // Reset appointment when patient changes
    setGeneratedLink(""); // Reset link
    setSelectedContactId(null); // Reset contact selection
  };

  const handleClearPatient = () => {
    setSelectedPatientId("");
    setSearchQuery("");
    setGeneratedLink("");
    setSelectedAppointmentId("");
    setSelectedContactId(null);
    setGeneratedSessionId(null);
  };

  const handleGenerateLink = () => {
    if (!selectedPatientId || !selectedGroupId) {
      toast.error("Please select a patient and document group");
      return;
    }

    // If an appointment is selected, add documents to that appointment
    if (selectedAppointmentId && selectedAppointmentId !== "none") {
      const appointment = upcomingAppointments?.find((a: any) => a.appointment.id === parseInt(selectedAppointmentId));
      if (appointment?.formSession) {
        // Add to existing session
        addToAppointmentMutation.mutate({
          sessionId: appointment.formSession.id,
          documentGroupId: parseInt(selectedGroupId),
        });
      } else {
        toast.error("Selected appointment doesn't have an active form session");
      }
    } else {
      // Create standalone document link (not tied to appointment)
      createSessionMutation.mutate({
        patientId: parseInt(selectedPatientId),
        documentGroupId: parseInt(selectedGroupId),
        expiresInDays,
      });
    }
  };

  const handleCopyLink = async () => {
    if (!generatedLink) return;
    
    try {
      await navigator.clipboard.writeText(generatedLink);
      setCopied(true);
      toast.success("Link copied to clipboard!");
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      toast.error("Failed to copy link");
    }
  };

  const handleSendEmail = async () => {
    if (!generatedLink || !selectedPatientId) return;

    // Find contact with email
    const contact = selectedContactId
      ? patientContacts.find((c: any) => c.id === selectedContactId)
      : emailContacts.find((c: any) => c.isPrimary) || emailContacts[0];

    if (!contact?.email) {
      toast.error("No email address available for this patient");
      return;
    }

    setIsSendingEmail(true);
    try {
      await sendLinkMutation.mutateAsync({
        patientId: parseInt(selectedPatientId),
        formLink: generatedLink,
        sendVia: 'email',
        contactId: contact.id,
        sessionId: generatedSessionId ?? undefined, // Include sessionId so sendLink can retrieve appointment/location data
      });
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleSendSMS = async () => {
    if (!generatedLink || !selectedPatientId) return;

    // Find contact with phone
    const contact = selectedContactId
      ? patientContacts.find((c: any) => c.id === selectedContactId)
      : phoneContacts.find((c: any) => c.isPrimary) || phoneContacts[0];

    if (!contact?.phone) {
      toast.error("No phone number available for this patient");
      return;
    }

    setIsSendingSms(true);
    try {
      await sendLinkMutation.mutateAsync({
        patientId: parseInt(selectedPatientId),
        formLink: generatedLink,
        sendVia: 'sms',
        contactId: contact.id,
        sessionId: generatedSessionId ?? undefined, // Include sessionId so sendLink can retrieve appointment/location data
      });
    } finally {
      setIsSendingSms(false);
    }
  };

  const selectedGroup = documentGroups?.find((g: any) => g.id === parseInt(selectedGroupId));
  const selectedAppointment = upcomingAppointments?.find((a: any) => a.appointment.id === parseInt(selectedAppointmentId));

  // Check for language mismatch between patient and document group
  const languageMismatch = (() => {
    if (!selectedPatient || !selectedGroup) return null;
    const patientLang = selectedPatient.preferredLanguage || 'en';
    const groupLang = selectedGroup.language || 'en';
    if (patientLang !== groupLang) {
      return {
        patientLang,
        groupLang,
        message: patientLang === 'es' 
          ? `Patient's preferred language is Spanish, but the selected document is in English.`
          : `Patient's preferred language is English, but the selected document is in Spanish.`
      };
    }
    return null;
  })();

  const isPending = createSessionMutation.isPending || addToAppointmentMutation.isPending;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Send Documents</h1>
        <p className="text-muted-foreground">
          Send additional documents to patients outside of appointments
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Form Selection */}
        <Card>
          <CardHeader>
            <CardTitle>Select Documents</CardTitle>
            <CardDescription>
              Choose the patient and documents to send
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Patient Search */}
            <div className="space-y-2">
              <Label>Patient</Label>
              <div className="relative">
                {selectedPatientId ? (
                  <div className="flex items-center gap-2 p-3 border rounded-md bg-muted/50">
                    <User className="h-5 w-5 text-muted-foreground" />
                    <div className="flex-1">
                      <p className="font-medium">
                        {selectedPatient?.firstName} {selectedPatient?.lastName}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        DOB: {selectedPatient?.dateOfBirth ? formatDateDisplay(selectedPatient.dateOfBirth) : 'N/A'}
                        {selectedPatient?.dateOfBirth && (
                          <span className="ml-2">({formatAge(selectedPatient.dateOfBirth)})</span>
                        )}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={handleClearPatient}
                      className="h-8 w-8"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Search by name or DOB (e.g., Emma or 08/24/2001)..."
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setShowSearchResults(true);
                        }}
                        onFocus={() => setShowSearchResults(true)}
                        className="pl-10"
                      />
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Type at least 2 characters to search
                    </p>
                    
                    {/* Search Results Dropdown */}
                    {showSearchResults && searchQuery.length >= 2 && (
                      <div className="absolute z-50 w-full mt-1 bg-background border rounded-md shadow-lg max-h-60 overflow-y-auto">
                        {searchLoading ? (
                          <div className="flex items-center justify-center py-4">
                            <Loader2 className="h-5 w-5 animate-spin" />
                          </div>
                        ) : searchResults && searchResults.length > 0 ? (
                          <div className="py-1">
                            {searchResults.map((patient) => (
                              <button
                                key={patient.id}
                                className="w-full px-4 py-3 text-left hover:bg-accent transition-colors flex items-center gap-3"
                                onClick={() => handleSelectPatient(patient)}
                              >
                                <User className="h-8 w-8 p-1.5 rounded-full bg-blue-100 text-blue-600 flex-shrink-0" />
                                <div className="flex-1 min-w-0">
                                  <p className="font-medium truncate">
                                    {patient.firstName} {patient.lastName}
                                  </p>
                                  <p className="text-sm text-muted-foreground">
                                    DOB: {formatDateDisplay(patient.dateOfBirth)}
                                  </p>
                                </div>
                                <Badge variant="outline" className="flex-shrink-0">
                                  {formatAge(patient.dateOfBirth)}
                                </Badge>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="py-4 text-center text-muted-foreground">
                            No patients found
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Document Group Selection */}
            <div className="space-y-2">
              <Label>Document Group</Label>
              <Select value={selectedGroupId} onValueChange={setSelectedGroupId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select document group" />
                </SelectTrigger>
                <SelectContent>
                  {documentGroups?.filter((g: any) => !g.isConsent).map((group: any) => (
                    <SelectItem key={group.id} value={group.id.toString()}>
                      <div className="flex items-center gap-2">
                        <FolderOpen className="h-4 w-4" />
                        {group.name}
                        <Badge variant="outline" className="ml-2 text-xs">
                          {group.language === 'en' ? 'EN' : 'ES'}
                        </Badge>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Language Mismatch Warning */}
            {languageMismatch && (
              <Alert className="border-blue-500 bg-blue-50">
                <Languages className="h-4 w-4 text-blue-600" />
                <div className="ml-2">
                  <AlertTitle className="text-blue-800 font-semibold">Language Mismatch</AlertTitle>
                  <AlertDescription className="text-blue-700 mt-1">
                    {languageMismatch.message}
                  </AlertDescription>
                </div>
              </Alert>
            )}

            {/* Optional: Add to Existing Appointment */}
            {selectedPatientId && upcomingAppointments && upcomingAppointments.length > 0 && (
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <CalendarPlus className="h-4 w-4" />
                  Add to Existing Appointment (Optional)
                </Label>
                <Select value={selectedAppointmentId} onValueChange={setSelectedAppointmentId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Create standalone link (no appointment)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">
                      <div className="flex items-center gap-2">
                        <LinkIcon className="h-4 w-4" />
                        Create standalone link (no appointment)
                      </div>
                    </SelectItem>
                    {upcomingAppointments.map((apt: any) => (
                      <SelectItem key={apt.appointment.id} value={apt.appointment.id.toString()}>
                        <div className="flex items-center gap-2">
                          <Calendar className="h-4 w-4" />
                          {formatDateOnlyLA(apt.appointment.appointmentDate)}
                          {apt.appointment.appointmentTime && ` at ${apt.appointment.appointmentTime}`}
                          {apt.visitType && (
                            <Badge variant="outline" className="text-xs">{apt.visitType.name}</Badge>
                          )}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  If you select an appointment, the documents will be added to the patient's existing form link
                </p>
              </div>
            )}

            {/* Info about appointment selection */}
            {selectedAppointmentId && selectedAppointmentId !== "none" && selectedAppointment && (
              <Alert className="border-green-500 bg-green-50">
                <Info className="h-4 w-4 text-green-600" />
                <div className="ml-2">
                  <AlertTitle className="text-green-800 font-semibold">Adding to Appointment</AlertTitle>
                  <AlertDescription className="text-green-700 mt-1">
                    Documents will be added to the {formatDateLongLA(selectedAppointment.appointment.appointmentDate)} appointment. 
                    The patient can access them via their existing form link.
                  </AlertDescription>
                </div>
              </Alert>
            )}

            {/* Expiration - only show for standalone links */}
            {(!selectedAppointmentId || selectedAppointmentId === "none") && (
              <div className="space-y-2">
                <Label>Link Expires In</Label>
                <Select 
                  value={expiresInDays.toString()} 
                  onValueChange={(v) => setExpiresInDays(parseInt(v))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 day</SelectItem>
                    <SelectItem value="3">3 days</SelectItem>
                    <SelectItem value="7">7 days</SelectItem>
                    <SelectItem value="14">14 days</SelectItem>
                    <SelectItem value="30">30 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <Button 
              onClick={handleGenerateLink} 
              className="w-full"
              disabled={!selectedPatientId || !selectedGroupId || isPending}
            >
              {isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {selectedAppointmentId && selectedAppointmentId !== "none" ? "Adding..." : "Generating..."}
                </>
              ) : (
                <>
                  <LinkIcon className="mr-2 h-4 w-4" />
                  {selectedAppointmentId && selectedAppointmentId !== "none" 
                    ? "Add to Appointment" 
                    : "Generate Document Link"}
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Generated Link */}
        <Card>
          <CardHeader>
            <CardTitle>Generated Link</CardTitle>
            <CardDescription>
              Copy or send the document link to the patient
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {generatedLink ? (
              <>
                {/* Link Display */}
                <div className="space-y-2">
                  <Label>Document Link</Label>
                  <div className="flex gap-2">
                    <Input 
                      value={generatedLink} 
                      readOnly 
                      className="font-mono text-sm"
                    />
                    <Button 
                      variant="outline" 
                      size="icon"
                      onClick={handleCopyLink}
                    >
                      {copied ? (
                        <Check className="h-4 w-4 text-green-500" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>

                {/* Summary */}
                {selectedPatient && selectedGroup && (
                  <div className="rounded-lg border p-4 space-y-2">
                    <h4 className="font-medium">Summary</h4>
                    <div className="text-sm space-y-1">
                      <p>
                        <span className="text-muted-foreground">Patient:</span>{" "}
                        {selectedPatient.firstName} {selectedPatient.lastName}
                      </p>
                      <p>
                        <span className="text-muted-foreground">Documents:</span>{" "}
                        {selectedGroup.name}
                      </p>
                      {selectedAppointmentId && selectedAppointmentId !== "none" && selectedAppointment && (
                        <p className="text-green-600 font-medium">
                          <Calendar className="inline h-4 w-4 mr-1" />
                          Added to {formatDateOnlyLA(selectedAppointment.appointment.appointmentDate)} appointment
                        </p>
                      )}
                      {(!selectedAppointmentId || selectedAppointmentId === "none") && (
                        <p>
                          <span className="text-muted-foreground">Expires:</span>{" "}
                          {expiresInDays} days
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Send Options */}
                <div className="space-y-2">
                  <Label>Send to Patient</Label>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      className="flex-1"
                      onClick={handleCopyLink}
                    >
                      {copied ? (
                        <Check className="mr-2 h-4 w-4 text-green-500" />
                      ) : (
                        <Copy className="mr-2 h-4 w-4" />
                      )}
                      Copy Link
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1"
                      onClick={handleSendEmail}
                      disabled={isSendingEmail || emailContacts.length === 0}
                    >
                      {isSendingEmail ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Mail className="mr-2 h-4 w-4" />
                      )}
                      Send Email
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1"
                      onClick={handleSendSMS}
                      disabled={isSendingSms || phoneContacts.length === 0}
                    >
                      {isSendingSms ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <MessageSquare className="mr-2 h-4 w-4" />
                      )}
                      Send SMS
                    </Button>
                  </div>
                  {emailContacts.length === 0 && phoneContacts.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      No email or phone contacts available for this patient
                    </p>
                  )}
                </div>

                {/* Contact selector - show if patient has multiple contacts */}
                {(emailContacts.length > 1 || phoneContacts.length > 1) && (
                  <div className="space-y-2">
                    <Label>Select Contact</Label>
                    <Select
                      value={selectedContactId?.toString() || ''}
                      onValueChange={(value) => setSelectedContactId(parseInt(value))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Use primary contact" />
                      </SelectTrigger>
                      <SelectContent>
                        {patientContacts.map((contact: any) => (
                          <SelectItem key={contact.id} value={contact.id.toString()}>
                            <div className="flex flex-col">
                              <span>{contact.name} ({contact.relationship})</span>
                              <span className="text-xs text-muted-foreground">
                                {contact.email && <span className="mr-2">📧 {contact.email}</span>}
                                {contact.phone && <span>📱 {contact.phone}</span>}
                              </span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-8">
                <LinkIcon className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">
                  Select a patient and document group, then generate a link
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Instructions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">How It Works</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-4">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold shrink-0">
                1
              </div>
              <div>
                <p className="font-medium">Search Patient</p>
                <p className="text-sm text-muted-foreground">
                  Search by name or date of birth
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold shrink-0">
                2
              </div>
              <div>
                <p className="font-medium">Choose Documents</p>
                <p className="text-sm text-muted-foreground">
                  Select the document group to send
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold shrink-0">
                3
              </div>
              <div>
                <p className="font-medium">Link to Appointment</p>
                <p className="text-sm text-muted-foreground">
                  Optionally add to an existing appointment
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold shrink-0">
                4
              </div>
              <div>
                <p className="font-medium">Send to Patient</p>
                <p className="text-sm text-muted-foreground">
                  Copy link, send via email, or SMS
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
