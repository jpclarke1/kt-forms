import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, FileText, Mail, MessageSquare, Calendar, User } from "lucide-react";
import { toast } from "sonner";
import { formatDateDisplay, formatDateForInput, formatAge, formatDateDisplayLA } from "@shared/dateUtils";

interface SendFormsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SendFormsModal({ open, onOpenChange }: SendFormsModalProps) {
  const [step, setStep] = useState<"patient" | "details" | "preview">("patient");
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedContactId, setSelectedContactId] = useState<number | null>(null);
  
  // Form state
  const [formData, setFormData] = useState({
    mrn: "",
    firstName: "",
    lastName: "",
    dateOfBirth: "",
    gender: "" as "" | "male" | "female",
    appointmentDate: "",
    appointmentTime: "",
    visitCode: "",
    locationId: undefined as number | undefined,
    language: "en" as "en" | "es",
    email: "",
    phone: "",
    sendViaEmail: true,
    sendViaSms: true,
  });

  const utils = trpc.useUtils();

  // Search patients
  const { data: searchResults, isLoading: searchLoading } = trpc.patients.search.useQuery(
    { query: searchQuery },
    { enabled: searchQuery.length >= 2 }
  );

  // Get visit codes
  const { data: visitCodes } = trpc.visitCodes.all.useQuery();

  // Get locations
  const { data: locations } = trpc.locations.list.useQuery();

  // Get selected patient's contacts for SMS sending
  const { data: selectedPatient } = trpc.patients.getById.useQuery(
    { id: selectedPatientId! },
    { enabled: !!selectedPatientId }
  );
  const patientContacts = selectedPatient?.contacts || [];
  const phoneContacts = patientContacts.filter((c: any) => c.phone);

  // Auto-populate email and phone from patient's primary contact when patient data loads
  useEffect(() => {
    if (selectedPatient?.contacts && selectedPatient.contacts.length > 0) {
      const primaryContact = selectedPatient.contacts.find((c: any) => c.isPrimary) || selectedPatient.contacts[0];
      setFormData(prev => ({
        ...prev,
        email: prev.email || primaryContact.email || '',
        phone: prev.phone || primaryContact.phone || '',
      }));
      // Auto-select the primary contact (default for sending forms)
      if (!selectedContactId) {
        setSelectedContactId(primaryContact.id);
      }
    }
  }, [selectedPatient]);

  // Preview forms
  const { data: formsPreview, isLoading: previewLoading } = trpc.forms.preview.useQuery(
    {
      visitCode: formData.visitCode,
      patientId: selectedPatientId || 0,
      language: formData.language,
    },
    { enabled: !!formData.visitCode && !!selectedPatientId && step === "preview" }
  );

  // Create patient mutation
  const createPatient = trpc.patients.create.useMutation({
    onSuccess: (patient) => {
      setSelectedPatientId(patient.id);
      toast.success("Patient created successfully");
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  // Create appointment mutation
  const createAppointment = trpc.appointments.create.useMutation();

  // Send forms mutation
  const sendForms = trpc.forms.send.useMutation({
    onSuccess: (result) => {
      if (result.success) {
        toast.success("Forms sent successfully!");
        utils.forms.pending.invalidate();
        utils.dashboard.stats.invalidate();
        onOpenChange(false);
        resetForm();
      } else {
        toast.error(result.error || "Failed to send forms");
      }
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const resetForm = () => {
    setStep("patient");
    setSelectedPatientId(null);
    setSearchQuery("");
    setSelectedContactId(null);
    setFormData({
      mrn: "",
      firstName: "",
      lastName: "",
      dateOfBirth: "",
      gender: "",
      appointmentDate: "",
      appointmentTime: "",
      visitCode: "",
      locationId: undefined,
      language: "en",
      email: "",
      phone: "",
      sendViaEmail: true,
      sendViaSms: true,
    });
  };

  const handleSelectPatient = (patient: any) => {
    setSelectedPatientId(patient.id);
    setFormData(prev => ({
      ...prev,
      firstName: patient.firstName,
      lastName: patient.lastName,
      dateOfBirth: formatDateForInput(patient.dateOfBirth),
      gender: patient.gender || "",
      language: patient.preferredLanguage || "en",
    }));
    setStep("details");
  };

  const handleCreateNewPatient = () => {
    setSelectedPatientId(null);
    setStep("details");
  };

  const handleDetailsSubmit = async () => {
    // Validate
    if (!formData.firstName || !formData.lastName || !formData.dateOfBirth) {
      toast.error("Please fill in patient information");
      return;
    }
    if (!selectedPatientId && !formData.mrn) {
      toast.error("MRN is required for new patients");
      return;
    }
    if (!selectedPatientId && !formData.gender) {
      toast.error("Please select a gender for new patients");
      return;
    }
    if (!formData.appointmentDate || !formData.visitCode || !formData.locationId) {
      toast.error("Please fill in appointment details (date, visit type, and location)");
      return;
    }
    if (!formData.email && !formData.phone) {
      toast.error("Please provide at least one contact method");
      return;
    }
    if (formData.sendViaSms && !formData.email) {
      toast.error("Email is required when sending via SMS (forms are sent to both)");
      return;
    }

    // Create patient if new - set default location from first appointment
    if (!selectedPatientId) {
      try {
        const patient = await createPatient.mutateAsync({
          patientId: formData.mrn,
          firstName: formData.firstName,
          lastName: formData.lastName,
          dateOfBirth: formData.dateOfBirth,
          gender: formData.gender as "male" | "female",
          preferredLanguage: formData.language,
          email: formData.email || undefined,
          phone: formData.phone || undefined,
          defaultLocationId: formData.locationId || undefined,
        });
        setSelectedPatientId(patient.id);
      } catch {
        return;
      }
    }

    setStep("preview");
  };

  const handleSendForms = async () => {
    if (!selectedPatientId) return;

    // Create appointment
    const appointmentDateTime = formData.appointmentTime
      ? `${formData.appointmentDate}T${formData.appointmentTime}`
      : `${formData.appointmentDate}T09:00`;

    try {
      const appointment = await createAppointment.mutateAsync({
        patientId: selectedPatientId,
        appointmentDate: appointmentDateTime,
        visitCode: formData.visitCode,
        locationId: formData.locationId!, // Already validated above
      });

      // Determine send method - always send email alongside SMS
      let sendVia: "email" | "sms" | "both" = "email";
      if (formData.sendViaSms) {
        // When SMS is selected, always send email too
        sendVia = "both";
      } else if (formData.sendViaEmail) {
        sendVia = "email";
      }

      // Send forms - use selected contact if SMS is enabled and contact was selected
      const contactIdToUse = sendVia === 'both' && selectedContactId ? selectedContactId : undefined;
      await sendForms.mutateAsync({
        patientId: selectedPatientId,
        appointmentId: appointment.id,
        language: formData.language,
        sendVia,
        contactId: contactIdToUse,
      });
    } catch (error: any) {
      toast.error(error.message || "Failed to send forms");
    }
  };

  // formatAge is imported from dateUtils

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Send Forms</DialogTitle>
          <DialogDescription>
            {step === "patient" && "Search for an existing patient or create a new one"}
            {step === "details" && "Enter appointment details and contact information"}
            {step === "preview" && "Review and confirm the forms to be sent"}
          </DialogDescription>
        </DialogHeader>

        {/* Step 1: Patient Selection */}
        {step === "patient" && (
          <div className="space-y-4">
            <div>
              <Label>Search Patient (by name or date of birth)</Label>
              <Input
                placeholder="Search by name or DOB (e.g., Emma or 08/24/2001)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoFocus
              />
              <p className="text-xs text-muted-foreground mt-1">
                Type at least 2 characters to search
              </p>
            </div>

            {searchLoading && (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            )}

            {searchResults && searchResults.length > 0 && (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {searchResults.map((patient) => (
                  <Card
                    key={patient.id}
                    className="cursor-pointer hover:bg-accent transition-colors"
                    onClick={() => handleSelectPatient(patient)}
                  >
                    <CardContent className="p-3 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <User className="h-8 w-8 p-1.5 rounded-full bg-blue-100 text-blue-600" />
                        <div>
                          <p className="font-medium">
                            {patient.firstName} {patient.lastName}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            DOB: {formatDateDisplay(patient.dateOfBirth)}
                          </p>
                        </div>
                      </div>
                      <Badge variant="outline">
                        {formatAge(patient.dateOfBirth)}
                      </Badge>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {searchQuery.length >= 2 && searchResults?.length === 0 && (
              <p className="text-center text-muted-foreground py-4">
                No patients found
              </p>
            )}

            <Button
              variant="outline"
              className="w-full"
              onClick={handleCreateNewPatient}
            >
              + Create New Patient
            </Button>
          </div>
        )}

        {/* Step 2: Details */}
        {step === "details" && (
          <div className="space-y-6">
            {/* Patient Info */}
            <div className="space-y-4">
              <h3 className="font-semibold flex items-center gap-2">
                <User className="h-4 w-4" />
                Patient Information
              </h3>
              {/* MRN field - only show for new patients */}
              {!selectedPatientId && (
                <div>
                  <Label>MRN (Patient ID) *</Label>
                  <Input
                    value={formData.mrn}
                    onChange={(e) => setFormData(prev => ({ ...prev, mrn: e.target.value }))}
                    placeholder="e.g., MRN12345"
                    maxLength={50}
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>First Name</Label>
                  <Input
                    value={formData.firstName}
                    onChange={(e) => setFormData(prev => ({ ...prev, firstName: e.target.value }))}
                    disabled={!!selectedPatientId}
                  />
                </div>
                <div>
                  <Label>Last Name</Label>
                  <Input
                    value={formData.lastName}
                    onChange={(e) => setFormData(prev => ({ ...prev, lastName: e.target.value }))}
                    disabled={!!selectedPatientId}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Date of Birth</Label>
                  <Input
                    type="date"
                    value={formData.dateOfBirth}
                    onChange={(e) => setFormData(prev => ({ ...prev, dateOfBirth: e.target.value }))}
                    disabled={!!selectedPatientId}
                  />
                  {formData.dateOfBirth && (
                    <p className="text-sm text-muted-foreground mt-1">
                      Age: {formatAge(formData.dateOfBirth)}
                    </p>
                  )}
                </div>
                <div>
                  <Label>Gender {!selectedPatientId && "*"}</Label>
                  <RadioGroup
                    value={formData.gender}
                    onValueChange={(value: "male" | "female") => setFormData(prev => ({ ...prev, gender: value }))}
                    className="flex gap-4 mt-2"
                    disabled={!!selectedPatientId}
                  >
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="male" id="send-gender-male" disabled={!!selectedPatientId} />
                      <Label htmlFor="send-gender-male" className="font-normal cursor-pointer">Male</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="female" id="send-gender-female" disabled={!!selectedPatientId} />
                      <Label htmlFor="send-gender-female" className="font-normal cursor-pointer">Female</Label>
                    </div>
                  </RadioGroup>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Preferred Language</Label>
                  <Select
                    value={formData.language}
                    onValueChange={(value: "en" | "es") => setFormData(prev => ({ ...prev, language: value }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="en">English</SelectItem>
                      <SelectItem value="es">Spanish</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* Appointment Info */}
            <div className="space-y-4">
              <h3 className="font-semibold flex items-center gap-2">
                <Calendar className="h-4 w-4" />
                Appointment Details
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Appointment Date</Label>
                  <Input
                    type="date"
                    value={formData.appointmentDate}
                    onChange={(e) => setFormData(prev => ({ ...prev, appointmentDate: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>Appointment Time</Label>
                  <Input
                    type="time"
                    value={formData.appointmentTime}
                    onChange={(e) => setFormData(prev => ({ ...prev, appointmentTime: e.target.value }))}
                  />
                </div>
              </div>
              <div>
                <Label>Visit Type</Label>
                <Select
                  value={formData.visitCode}
                  onValueChange={(value) => setFormData(prev => ({ ...prev, visitCode: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select visit type..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {visitCodes?.map((vt: any) => (
                      <SelectItem key={vt.code} value={vt.code}>
                        <div className="flex items-center gap-2">
                          <span>{vt.name}</span>
                          <Badge 
                            variant={vt.category === 'well_visit' ? 'default' : vt.category === 'sick_visit' ? 'destructive' : 'outline'} 
                            className={`text-xs ${vt.category === 'follow_up' ? 'bg-amber-500 text-white' : vt.category === 'shot_visit' ? 'bg-green-500 text-white' : vt.category === 'telehealth' ? 'bg-purple-500 text-white' : ''}`}
                          >
                            {vt.category === 'well_visit' ? 'Well' : 
                             vt.category === 'sick_visit' ? 'Sick' : 
                             vt.category === 'follow_up' ? 'F/U' :
                             vt.category === 'shot_visit' ? 'Shot' :
                             vt.category === 'telehealth' ? 'Tele' :
                             vt.category === 'other' ? 'Other' : 'No Forms'}
                          </Badge>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Location *</Label>
                <Select
                  value={formData.locationId?.toString() || ""}
                  onValueChange={(value) => setFormData(prev => ({ ...prev, locationId: value ? parseInt(value, 10) : undefined }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select location..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {locations?.map((location) => (
                      <SelectItem key={location.id} value={location.id.toString()}>
                        {location.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Contact Info */}
            <div className="space-y-4">
              <h3 className="font-semibold">Contact Information</h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                    placeholder="patient@email.com"
                  />
                </div>
                <div>
                  <Label>Phone</Label>
                  <Input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                    placeholder="(555) 123-4567"
                  />
                </div>
              </div>
              <div className="flex gap-6">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="sendEmail"
                    checked={formData.sendViaEmail}
                    onCheckedChange={(checked) => 
                      setFormData(prev => ({ ...prev, sendViaEmail: checked as boolean }))
                    }
                  />
                  <Label htmlFor="sendEmail" className="flex items-center gap-1 cursor-pointer">
                    <Mail className="h-4 w-4" />
                    Send via Email
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="sendSms"
                    checked={formData.sendViaSms}
                    onCheckedChange={(checked) =>
                      setFormData(prev => ({ ...prev, sendViaSms: checked as boolean }))
                    }
                  />
                  <Label htmlFor="sendSms" className="flex items-center gap-1 cursor-pointer">
                    <MessageSquare className="h-4 w-4" />
                    Send via SMS
                    <span className="text-xs text-muted-foreground">(+ email)</span>
                  </Label>
                </div>
              </div>
              {/* Contact/Guardian selector - always show when patient has contacts */}
              {selectedPatientId && patientContacts.length > 0 && (
                <div className="mt-4">
                  <Label>Send To (Guardian/Contact)</Label>
                  <Select
                    value={selectedContactId?.toString() || (patientContacts.find((c: any) => c.isPrimary)?.id || patientContacts[0]?.id)?.toString() || ''}
                    onValueChange={(value) => {
                      const contactId = parseInt(value);
                      setSelectedContactId(contactId);
                      // Update email and phone fields based on selected contact
                      const contact = patientContacts.find((c: any) => c.id === contactId);
                      if (contact) {
                        setFormData(prev => ({
                          ...prev,
                          email: contact.email || prev.email,
                          phone: contact.phone || prev.phone,
                        }));
                      }
                    }}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Select contact" />
                    </SelectTrigger>
                    <SelectContent>
                      {patientContacts.map((contact: any) => (
                        <SelectItem key={contact.id} value={contact.id.toString()}>
                          {contact.name} ({contact.relationship}){contact.isPrimary ? ' - Primary' : ''}
                          {contact.phone ? ` - ${contact.phone}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 3: Preview */}
        {step === "preview" && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Patient</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="font-medium">{formData.firstName} {formData.lastName}</p>
                <p className="text-sm text-muted-foreground">
                  DOB: {formatDateDisplay(formData.dateOfBirth)}
                  ({formatAge(formData.dateOfBirth)})
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Appointment</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label className="text-sm text-muted-foreground">Visit Type</Label>
                  <Select
                    value={formData.visitCode}
                    onValueChange={(value) => setFormData(prev => ({ ...prev, visitCode: value }))}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Select visit type..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {visitCodes?.map((vt: any) => (
                        <SelectItem key={vt.code} value={vt.code}>
                          <div className="flex items-center gap-2">
                            <span>{vt.name}</span>
                            <Badge
                              variant={vt.category === 'well_visit' ? 'default' : vt.category === 'sick_visit' ? 'destructive' : 'outline'}
                              className={`text-xs ${vt.category === 'follow_up' ? 'bg-amber-500 text-white' : vt.category === 'shot_visit' ? 'bg-green-500 text-white' : vt.category === 'telehealth' ? 'bg-purple-500 text-white' : ''}`}
                            >
                              {vt.category === 'well_visit' ? 'Well' :
                               vt.category === 'sick_visit' ? 'Sick' :
                               vt.category === 'follow_up' ? 'F/U' :
                               vt.category === 'shot_visit' ? 'Shot' :
                               vt.category === 'telehealth' ? 'Tele' :
                               vt.category === 'other' ? 'Other' : 'No Forms'}
                            </Badge>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-sm text-muted-foreground">
                  {formatDateDisplayLA(formData.appointmentDate)}
                  {formData.appointmentTime && ` at ${formData.appointmentTime}`}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <FileText className="h-5 w-5" />
                  Forms to Send
                </CardTitle>
              </CardHeader>
              <CardContent>
                {previewLoading ? (
                  <div className="flex items-center justify-center py-4">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : formsPreview ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={formsPreview.packetType === "none" ? "secondary" : formsPreview.packetType === "consents_only" ? "outline" : "default"}>
                        {formsPreview.packetType === "standard" && "Forms Packet"}
                        {formsPreview.packetType === "consents_only" && "Consents Only"}
                        {formsPreview.packetType === "none" && "No Forms Required"}
                      </Badge>
                      {formsPreview.visitCategory === "sick_visit" && (
                        <Badge variant="secondary">Sick Visit</Badge>
                      )}
                      <Badge variant="outline">{formData.language === "en" ? "English" : "Spanish"}</Badge>
                    </div>
                    
                    {/* Consent status message for sick visits */}
                    {formsPreview.consentStatus && (
                      <div className={`p-3 rounded-md text-sm ${
                        formsPreview.consentStatus.isValid 
                          ? "bg-green-50 text-green-800 border border-green-200" 
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}>
                        {formsPreview.consentStatus.message}
                      </div>
                    )}
                    
                    {formsPreview.packetType !== "none" && formsPreview.documents && formsPreview.documents.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-sm font-medium">
                          {formsPreview.documents.length} form(s) will be sent:
                        </p>
                        <ul className="text-sm text-muted-foreground list-disc list-inside">
                          {formsPreview.documents.map((doc: any, i: number) => (
                            <li key={i}>{doc.name}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="flex gap-2 pt-2 flex-wrap">
                      {/* Show email badge when email-only OR when SMS is selected (since SMS always includes email) */}
                      {(formData.sendViaEmail || formData.sendViaSms) && formData.email && (
                        <Badge variant="outline" className="flex items-center gap-1">
                          <Mail className="h-3 w-3" />
                          {formData.email}
                        </Badge>
                      )}
                      {formData.sendViaSms && formData.phone && (
                        <Badge variant="outline" className="flex items-center gap-1">
                          <MessageSquare className="h-3 w-3" />
                          {formData.phone}
                        </Badge>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-muted-foreground">Unable to preview forms</p>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        <DialogFooter className="gap-2">
          {step !== "patient" && (
            <Button
              variant="outline"
              onClick={() => setStep(step === "preview" ? "details" : "patient")}
            >
              Back
            </Button>
          )}
          {step === "details" && (
            <Button onClick={handleDetailsSubmit} disabled={createPatient.isPending}>
              {createPatient.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Preview Forms
            </Button>
          )}
          {step === "preview" && (
            <Button
              onClick={handleSendForms}
              disabled={sendForms.isPending || formsPreview?.packetType === "none"}
            >
              {sendForms.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send Forms
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
