import { useState } from "react";
import { useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
// DashboardLayout is provided by App.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  MapPin, 
  Calendar,
  Clock,
  User,
  FileText,
  CheckCircle,
  Circle,
  AlertCircle,
  ChevronLeft,
  Search,
  Filter,
  Send
} from "lucide-react";
import { useLocation } from "wouter";
import { formatDateOnlyLA, formatTimeOnlyLA, formatDateTimeLA, getTodayLA, formatDateLongLA } from "@shared/dateUtils";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export default function LocationSchedule() {
  const [, params] = useRoute("/location-schedule/:id");
  const [, navigate] = useLocation();
  const locationId = params?.id ? parseInt(params.id) : null;
  
  const [dateFilter, setDateFilter] = useState<string>(getTodayLA());
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Fetch location details
  const { data: location, isLoading: locationLoading } = trpc.locations.getById.useQuery(
    { id: locationId! },
    { enabled: !!locationId }
  );

  // Fetch appointments for this location
  const { data: appointments, isLoading: appointmentsLoading } = trpc.appointments.listByLocation.useQuery(
    { locationId: locationId!, date: dateFilter },
    { enabled: !!locationId }
  );

  // Fetch form sessions for patients
  const { data: formSessions } = trpc.patientFormSessions.listByLocation.useQuery(
    { locationId: locationId! },
    { enabled: !!locationId }
  );

  const isLoading = locationLoading || appointmentsLoading;

  // Filter appointments
  const filteredAppointments = appointments?.filter((apt: any) => {
    const matchesSearch = searchQuery === "" || 
      apt.patient?.firstName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      apt.patient?.lastName?.toLowerCase().includes(searchQuery.toLowerCase());
    
    if (statusFilter === "all") return matchesSearch;
    
    // Get form status for this appointment
    const session = formSessions?.find((s: any) => s.patientId === apt.patientId);
    const formStatus = session?.status || "not_started";
    
    return matchesSearch && formStatus === statusFilter;
  }) || [];

  // Get form status for a patient
  const getFormStatus = (patientId: number) => {
    const session = formSessions?.find((s: any) => s.patientId === patientId);
    if (!session) return { status: "not_started", label: "Not Started", color: "secondary" };
    
    switch (session.status) {
      case "completed":
        return { status: "completed", label: "Completed", color: "default" };
      case "in_progress":
        return { status: "in_progress", label: "In Progress", color: "outline" };
      case "pending":
        return { status: "pending", label: "Pending", color: "outline" };
      default:
        return { status: "not_started", label: "Not Started", color: "secondary" };
    }
  };

  // Get document completion breakdown
  const getDocumentBreakdown = (patientId: number) => {
    // This would need to be populated from actual document/response data
    // For now, return empty array - actual implementation would query form responses
    return [];
  };

  if (!locationId) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle>Location Not Found</CardTitle>
            <CardDescription>Please select a location from the dashboard</CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Button onClick={() => navigate("/")}>
              <ChevronLeft className="mr-2 h-4 w-4" />
              Back to Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
                <MapPin className="h-7 w-7 text-primary" />
                {locationLoading ? <Skeleton className="h-8 w-48" /> : location?.name}
              </h1>
              <p className="text-muted-foreground">
                {locationLoading ? (
                  <Skeleton className="h-4 w-64 mt-1" />
                ) : (
                  `${location?.address}, ${location?.city}, ${location?.state} ${location?.zipCode}`
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-wrap gap-4 items-end">
              <div className="space-y-2">
                <label className="text-sm font-medium">Date</label>
                <Input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="w-[180px]"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Form Status</label>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="in_progress">In Progress</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="not_started">Not Started</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 flex-1 min-w-[200px]">
                <label className="text-sm font-medium">Search Patient</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Appointments</CardTitle>
              <Calendar className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{appointments?.length || 0}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Forms Completed</CardTitle>
              <CheckCircle className="h-4 w-4 text-green-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">
                {appointments?.filter((a: any) => getFormStatus(a.patientId).status === "completed").length || 0}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">In Progress</CardTitle>
              <Clock className="h-4 w-4 text-amber-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-600">
                {appointments?.filter((a: any) => getFormStatus(a.patientId).status === "in_progress").length || 0}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Not Started</CardTitle>
              <AlertCircle className="h-4 w-4 text-red-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">
                {appointments?.filter((a: any) => getFormStatus(a.patientId).status === "not_started").length || 0}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Patient Schedule */}
        <Card>
          <CardHeader>
            <CardTitle>Patient Schedule</CardTitle>
            <CardDescription>
              Patients scheduled for {formatDateLongLA(dateFilter)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-4">
                {[1, 2, 3, 4, 5].map(i => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : filteredAppointments.length === 0 ? (
              <div className="text-center py-8">
                <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">No appointments found for this date</p>
              </div>
            ) : (
              <Accordion type="multiple" className="w-full">
                {filteredAppointments.map((appointment: any) => {
                  const formStatus = getFormStatus(appointment.patientId);
                  const documents = getDocumentBreakdown(appointment.patientId);
                  
                  return (
                    <AccordionItem key={appointment.id} value={appointment.id.toString()}>
                      <AccordionTrigger className="hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4">
                          <div className="flex items-center gap-4">
                            <div className="flex items-center gap-2">
                              <User className="h-4 w-4 text-muted-foreground" />
                              <span className="font-medium">
                                {appointment.patient?.firstName} {appointment.patient?.lastName}
                              </span>
                            </div>
                            <Badge variant="outline">
                              {appointment.visitType?.replace("_", " ") || "Visit"}
                            </Badge>
                            <span className="text-sm text-muted-foreground">
                              {formatTimeOnlyLA(appointment.appointmentDate)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant={formStatus.color as any}>
                              {formStatus.status === "completed" && <CheckCircle className="h-3 w-3 mr-1" />}
                              {formStatus.status === "in_progress" && <Clock className="h-3 w-3 mr-1" />}
                              {formStatus.status === "not_started" && <Circle className="h-3 w-3 mr-1" />}
                              {formStatus.label}
                            </Badge>
                          </div>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent>
                        <div className="pl-6 pt-2 space-y-4">
                          {/* Document Breakdown */}
                          <div>
                            <h4 className="text-sm font-medium mb-2">Document Status</h4>
                            {documents.length === 0 ? (
                              <p className="text-sm text-muted-foreground">No forms sent yet</p>
                            ) : (
                              <div className="space-y-2">
                                {documents.map((doc: any, idx: number) => (
                                  <div key={idx} className="flex items-center gap-2 text-sm">
                                    {doc.completed ? (
                                      <CheckCircle className="h-4 w-4 text-green-500" />
                                    ) : (
                                      <Circle className="h-4 w-4 text-muted-foreground" />
                                    )}
                                    <span>{doc.documentName || `Document ${idx + 1}`}</span>
                                    {doc.completed && (
                                      <span className="text-xs text-muted-foreground">
                                        Completed {doc.completedAt ? formatDateTimeLA(doc.completedAt) : ""}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          
                          {/* Actions */}
                          <div className="flex gap-2">
                            {formStatus.status === "not_started" && (
                              <Button 
                                size="sm" 
                                onClick={() => navigate(`/send-form-link?patientId=${appointment.patientId}`)}
                              >
                                <Send className="h-4 w-4 mr-2" />
                                Send Forms
                              </Button>
                            )}
                            <Button 
                              variant="outline" 
                              size="sm"
                              onClick={() => navigate(`/patients/${appointment.patientId}`)}
                            >
                              <User className="h-4 w-4 mr-2" />
                              View Patient
                            </Button>
                          </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  );
                })}
              </Accordion>
            )}
          </CardContent>
        </Card>
    </div>
  );
}
