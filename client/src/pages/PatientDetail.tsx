import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  User,
  ArrowLeft,
  Mail,
  Phone,
  Calendar,
  FileText,
  Shield,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Pencil,
  Loader2,
  Download,
  FileStack,
  Eye,
  ExternalLink,
  Package
} from "lucide-react";
import { Link, useParams } from "wouter";
// date-fns removed - using LA timezone utilities
import { SendFormsModal } from "@/components/SendFormsModal";
import { useState } from "react";
import { formatDateLong, formatAge, formatDateOnlyLA, formatDateTimeLA, formatDateLongLA, formatDateTimeShortLA, getRelativeTimeLA } from "@shared/dateUtils";
import { toast } from "sonner";

// formatAge imported from dateUtils

export default function PatientDetail() {
  const { id } = useParams<{ id: string }>();
  const patientId = parseInt(id || "0");
  const { user, loading: authLoading } = useAuth();
  const [sendFormsOpen, setSendFormsOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [downloadingAppointmentId, setDownloadingAppointmentId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    firstName: '',
    lastName: '',
    dateOfBirth: '',
    gender: '' as 'male' | 'female' | '',
    preferredLanguage: '' as 'en' | 'es' | '',
  });

  const { data: patient, isLoading } = trpc.patients.getById.useQuery(
    { id: patientId },
    { enabled: !!user && patientId > 0 }
  );

  const { data: consentSummary } = trpc.consents.summary.useQuery(
    { patientId },
    { enabled: !!user && patientId > 0 }
  );

  // Query for unmapped documents (blank forms)
  const { data: unmappedDocs, isLoading: unmappedLoading } = trpc.documents.listUnmapped.useQuery();

  const utils = trpc.useUtils();
  const updatePatient = trpc.patients.update.useMutation({
    onSuccess: () => {
      utils.patients.getById.invalidate({ id: patientId });
      setEditDialogOpen(false);
    },
  });

  const handleEditClick = () => {
    if (patient) {
      setEditForm({
        firstName: patient.firstName,
        lastName: patient.lastName,
        dateOfBirth: patient.dateOfBirth,
        gender: patient.gender as 'male' | 'female',
        preferredLanguage: patient.preferredLanguage as 'en' | 'es',
      });
      setEditDialogOpen(true);
    }
  };

  const handleSaveEdit = () => {
    updatePatient.mutate({
      id: patientId,
      firstName: editForm.firstName,
      lastName: editForm.lastName,
      dateOfBirth: editForm.dateOfBirth,
      gender: editForm.gender as 'male' | 'female',
      preferredLanguage: editForm.preferredLanguage as 'en' | 'es',
    });
  };

  // Handle blank form view
  const handleViewBlankForm = async (docId: number) => {
    try {
      const result = await utils.documents.getUnmappedDownloadUrls.fetch({ documentIds: [docId] });
      if (result.length > 0) {
        window.open(result[0].url, "_blank");
      }
    } catch (error) {
      toast.error("Failed to open document");
    }
  };

  // Handle blank form download
  const handleDownloadBlankForm = async (docId: number, fileName: string) => {
    try {
      const result = await utils.documents.getUnmappedDownloadUrls.fetch({ documentIds: [docId] });
      if (result.length > 0) {
        const link = document.createElement("a");
        link.href = result[0].url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success("Download started");
      }
    } catch (error) {
      toast.error("Failed to download document");
    }
  };

  // Handle downloading blank form packet for an appointment
  const handleDownloadBlankPacket = async (appointmentId: number, visitTypeId: number | null | undefined, visitCode: string) => {
    if (!visitTypeId && !visitCode) {
      toast.error("No visit type associated with this appointment");
      return;
    }

    setDownloadingAppointmentId(appointmentId);
    try {
      const result = await utils.formPackets.getBlankPacketDownloadUrls.fetch({
        visitTypeId: visitTypeId ?? undefined,
        visitCode: visitCode,
        language: patient?.preferredLanguage as 'en' | 'es' | undefined,
      });

      if (!result.documents || result.documents.length === 0) {
        toast.error("No forms found for this visit type");
        return;
      }

      // Download each document in the packet
      for (const doc of result.documents) {
        if (doc?.url) {
          const link = document.createElement("a");
          link.href = doc.url;
          link.download = doc.fileName || `${doc.name}.pdf`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          // Small delay between downloads to prevent browser blocking
          await new Promise(resolve => setTimeout(resolve, 300));
        }
      }

      toast.success(`Downloaded ${result.documents.length} form(s) from ${result.packetName || 'packet'}`);
    } catch (error) {
      console.error("Failed to download form packet:", error);
      toast.error("Failed to download form packet");
    } finally {
      setDownloadingAppointmentId(null);
    }
  };

  if (authLoading || isLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle>Access Required</CardTitle>
            <CardDescription>Please sign in to view patient details</CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Button asChild>
              <a href="/api/oauth/login">Sign In</a>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="py-12 text-center">
            <User className="h-12 w-12 mx-auto mb-3 text-muted-foreground" />
            <p className="text-lg font-medium">Patient not found</p>
            <Button variant="outline" className="mt-4" asChild>
              <Link href="/patients">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Patients
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const primaryContact = patient.contacts?.find(c => c.isPrimary) || patient.contacts?.[0];

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/patients">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-bold">
              {patient.firstName} {patient.lastName}
            </h1>
            <p className="text-muted-foreground">Patient Details</p>
          </div>
        </div>
        <Button onClick={() => setSendFormsOpen(true)}>
          <FileText className="mr-2 h-4 w-4" />
          Send Forms
        </Button>
      </div>

      {/* Patient Info Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              Patient Information
            </CardTitle>
            <Button variant="outline" size="sm" onClick={handleEditClick}>
              <Pencil className="h-4 w-4 mr-2" />
              Edit
            </Button>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-6">
              <div>
                <p className="text-sm text-muted-foreground">Full Name</p>
                <p className="font-medium">{patient.firstName} {patient.lastName}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Date of Birth</p>
                <p className="font-medium">
                  {formatDateLong(patient.dateOfBirth)}
                  <Badge variant="outline" className="ml-2">
                    {formatAge(patient.dateOfBirth)}
                  </Badge>
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Gender</p>
                <Badge variant="secondary" className="capitalize">
                  {patient.gender}
                </Badge>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Preferred Language</p>
                <Badge variant="secondary">
                  {patient.preferredLanguage === "en" ? "English" : "Spanish"}
                </Badge>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Patient Since</p>
                <p className="font-medium">
                  {formatDateLongLA(patient.createdAt)}
                </p>
              </div>
            </div>

            {/* Contact Info */}
            {primaryContact && (
              <div className="mt-6 pt-6 border-t">
                <h4 className="font-medium mb-3">Contact Information</h4>
                <div className="flex gap-4">
                  {primaryContact.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      <span>{primaryContact.email}</span>
                    </div>
                  )}
                  {primaryContact.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 text-muted-foreground" />
                      <span>{primaryContact.phone}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Consent Status Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              Consent Status
            </CardTitle>
          </CardHeader>
          <CardContent>
            {consentSummary ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  {consentSummary.hasValidConsent ? (
                    <>
                      <CheckCircle2 className="h-5 w-5 text-green-500" />
                      <span className="font-medium text-green-700">Valid Consent</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-5 w-5 text-amber-500" />
                      <span className="font-medium text-amber-700">Consent Required</span>
                    </>
                  )}
                </div>
                <div className="space-y-2">
                  {consentSummary.consents
                    .filter(c => c.signedAt)
                    .map((consent) => (
                      <div key={consent.type} className="flex items-center justify-between text-sm">
                        <span className="capitalize">{consent.type}</span>
                        <Badge variant={consent.isValid ? "default" : "secondary"}>
                          {consent.isValid 
                            ? `${consent.daysRemaining} days left` 
                            : "Expired"}
                        </Badge>
                      </div>
                    ))}
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground">No consent history</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Tabs for Appointments and Forms */}
      <Tabs defaultValue="appointments">
        <TabsList>
          <TabsTrigger value="appointments">
            <Calendar className="h-4 w-4 mr-2" />
            Appointments
          </TabsTrigger>
          <TabsTrigger value="consents">
            <Shield className="h-4 w-4 mr-2" />
            Consent History
          </TabsTrigger>
          <TabsTrigger value="blank-forms">
            <FileStack className="h-4 w-4 mr-2" />
            Blank Forms
            {unmappedDocs && unmappedDocs.length > 0 && (
              <Badge variant="secondary" className="ml-2">
                {unmappedDocs.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="appointments">
          <Card>
            <CardHeader>
              <CardTitle>Appointment History</CardTitle>
              <CardDescription>
                {patient.appointments?.length || 0} appointment(s)
              </CardDescription>
            </CardHeader>
            <CardContent>
              {patient.appointments && patient.appointments.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Visit Type</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-[120px]">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {patient.appointments.map((apt) => (
                      <TableRow key={apt.id}>
                        <TableCell>
                          {formatDateTimeLA(apt.appointmentDate)}
                        </TableCell>
                        <TableCell>{apt.visitCode}</TableCell>
                        <TableCell>
                          <Badge variant={
                            apt.status === "completed" ? "default" :
                            apt.status === "cancelled" ? "destructive" :
                            "secondary"
                          }>
                            {apt.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDownloadBlankPacket(apt.id, apt.visitTypeId, apt.visitCode)}
                            disabled={downloadingAppointmentId === apt.id}
                            title="Download blank form packet"
                          >
                            {downloadingAppointmentId === apt.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Package className="h-4 w-4" />
                            )}
                            <span className="ml-1 hidden sm:inline">Blank Forms</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Calendar className="h-12 w-12 mx-auto mb-3" />
                  <p>No appointments found</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="consents">
          <Card>
            <CardHeader>
              <CardTitle>Consent History</CardTitle>
              <CardDescription>
                {patient.consents?.length || 0} consent record(s)
              </CardDescription>
            </CardHeader>
            <CardContent>
              {patient.consents && patient.consents.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>Signed</TableHead>
                      <TableHead>Expires</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {patient.consents.map((consent) => (
                      <TableRow key={consent.id}>
                        <TableCell className="capitalize">{consent.consentType}</TableCell>
                        <TableCell>
                          {formatDateOnlyLA(consent.signedAt)}
                        </TableCell>
                        <TableCell>
                          {formatDateOnlyLA(consent.expiresAt)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={consent.isValid ? "default" : "secondary"}>
                            {consent.isValid ? "Valid" : "Expired"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Shield className="h-12 w-12 mx-auto mb-3" />
                  <p>No consent history found</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="blank-forms">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Blank Forms</CardTitle>
                  <CardDescription>
                    Download printable forms that haven't been mapped for digital completion yet
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/blank-forms">
                    <ExternalLink className="h-4 w-4 mr-2" />
                    View All
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {unmappedLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : unmappedDocs && unmappedDocs.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Document Name</TableHead>
                      <TableHead>Language</TableHead>
                      <TableHead>Pages</TableHead>
                      <TableHead className="w-[100px]">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {unmappedDocs.map((doc) => (
                      <TableRow key={doc.id}>
                        <TableCell>
                          <div className="font-medium">{doc.name}</div>
                          <div className="text-sm text-muted-foreground">
                            {doc.originalFileName}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {doc.language === "en" ? "English" : "Spanish"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">{doc.pageCount}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleViewBlankForm(doc.id)}
                              title="View document"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDownloadBlankForm(doc.id, doc.originalFileName)}
                              title="Download document"
                            >
                              <Download className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <FileStack className="h-12 w-12 mx-auto mb-3" />
                  <p className="font-medium">All forms are mapped!</p>
                  <p className="text-sm mt-1">
                    There are no unmapped forms available for download.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Send Forms Modal */}
      <SendFormsModal open={sendFormsOpen} onOpenChange={setSendFormsOpen} />

      {/* Edit Patient Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Edit Patient Information</DialogTitle>
            <DialogDescription>
              Update the patient's demographic information.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName">First Name</Label>
                <Input
                  id="firstName"
                  value={editForm.firstName}
                  onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">Last Name</Label>
                <Input
                  id="lastName"
                  value={editForm.lastName}
                  onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="dateOfBirth">Date of Birth</Label>
                <Input
                  id="dateOfBirth"
                  type="date"
                  value={editForm.dateOfBirth}
                  onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="gender">Gender</Label>
                <Select
                  value={editForm.gender}
                  onValueChange={(value) => setEditForm({ ...editForm, gender: value as 'male' | 'female' })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select gender" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">Male</SelectItem>
                    <SelectItem value="female">Female</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="preferredLanguage">Preferred Language</Label>
              <Select
                value={editForm.preferredLanguage}
                onValueChange={(value) => setEditForm({ ...editForm, preferredLanguage: value as 'en' | 'es' })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select language" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="es">Spanish</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveEdit} disabled={updatePatient.isPending}>
              {updatePatient.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
