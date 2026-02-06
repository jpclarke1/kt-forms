import { useState, useEffect, useMemo } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useLocationFilter, parseLocationId } from "@/hooks/useLocationFilter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  FileText,
  Clock,
  Flag,
  CheckCircle2,
  MoreHorizontal,
  Eye,
  RefreshCw,
  AlertTriangle,
  MapPin,
  Filter,
  X,
  Download,
  User
} from "lucide-react";
import { formatDateOnlyLA, formatDateTimeLA, getRelativeTimeLA } from "@shared/dateUtils";
import { toast } from "sonner";

import { FormProgressTooltip } from "@/components/FormProgressTooltip";
import { TablePagination } from "@/components/TablePagination";

// Helper function to format visit type from snake_case to Title Case
function formatVisitType(visitType: string): string {
  return visitType
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { label: string; className: string }> = {
    sent: { label: "Sent", className: "bg-gray-100 text-gray-800" },
    viewed: { label: "Viewed", className: "bg-blue-100 text-blue-800" },
    completed: { label: "Completed", className: "bg-green-100 text-green-800" },
    flagged: { label: "Flagged", className: "bg-red-100 text-red-800" },
  };

  const { label, className } = config[status] || { label: status, className: "" };

  return (
    <Badge variant="outline" className={className}>
      {label}
    </Badge>
  );
}

export default function Forms() {
  const { user, loading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<string>("pending");
  const [locationFilter, setLocationFilter] = useLocationFilter();
  const [selectedForm, setSelectedForm] = useState<any | null>(null);
  const [viewDetailsOpen, setViewDetailsOpen] = useState(false);
  const [pendingPage, setPendingPage] = useState(1);
  const [pendingPageSize, setPendingPageSize] = useState(25);
  const [flaggedPage, setFlaggedPage] = useState(1);
  const [flaggedPageSize, setFlaggedPageSize] = useState(25);
  const [completedPage, setCompletedPage] = useState(1);
  const [completedPageSize, setCompletedPageSize] = useState(25);

  const utils = trpc.useUtils();

  // Parse location filter
  const locationId = parseLocationId(locationFilter);

  const { data: locations } = trpc.locations.list.useQuery(undefined, {
    enabled: !!user,
  });

  // Server-side paginated queries - only load active tab + counts for badges
  const { data: pendingData, isLoading: pendingLoading } = trpc.forms.pending.useQuery(
    { page: pendingPage, pageSize: pendingPageSize, locationId },
    { enabled: !!user }
  );

  const { data: flaggedData, isLoading: flaggedLoading } = trpc.forms.flagged.useQuery(
    { page: flaggedPage, pageSize: flaggedPageSize, locationId },
    { enabled: !!user }
  );

  const { data: completedData, isLoading: completedLoading } = trpc.forms.recentlyCompleted.useQuery(
    { page: completedPage, pageSize: completedPageSize, locationId },
    { enabled: !!user }
  );

  // Get the forms for the current view
  const pendingForms = pendingData?.data || [];
  const flaggedForms = flaggedData?.data || [];
  const completedForms = completedData?.data || [];
  const pendingTotal = pendingData?.total || 0;
  const flaggedTotal = flaggedData?.total || 0;
  const completedTotal = completedData?.total || 0;

  // Collect session IDs for the current page to batch fetch document progress
  const currentSessionIds = useMemo(() => {
    const ids: number[] = [];
    if (activeTab === "pending") {
      ids.push(...pendingForms.map((f: any) => f.id));
    } else if (activeTab === "flagged") {
      ids.push(...flaggedForms.map((f: any) => f.id));
    } else if (activeTab === "completed") {
      ids.push(...completedForms.map((f: any) => f.id));
    }
    return ids;
  }, [activeTab, pendingForms, flaggedForms, completedForms]);

  // Batch fetch document progress for visible forms only
  const { data: sessionDocumentsMap } = trpc.forms.getSessionDocumentsBatch.useQuery(
    { sessionIds: currentSessionIds },
    { enabled: currentSessionIds.length > 0 }
  );

  const toggleFlag = trpc.forms.toggleFlag.useMutation({
    onSuccess: () => {
      toast.success("Form flag updated");
      utils.forms.pending.invalidate();
      utils.forms.flagged.invalidate();
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const handleToggleFlag = (formId: number, currentlyFlagged: boolean) => {
    toggleFlag.mutate({
      id: formId,
      flagged: !currentlyFlagged,
      reason: !currentlyFlagged ? "Manually flagged by staff" : undefined,
    });
  };

  // Reset to page 1 when location filter changes
  useEffect(() => {
    setPendingPage(1);
    setFlaggedPage(1);
    setCompletedPage(1);
  }, [locationFilter]);

  const clearFilters = () => {
    setLocationFilter("all");
    setPendingPage(1);
    setFlaggedPage(1);
    setCompletedPage(1);
  };

  const hasActiveFilters = locationFilter !== "all";

  if (authLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle>Access Required</CardTitle>
            <CardDescription>Please sign in to view forms</CardDescription>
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

  const FormsTable = ({
    forms,
    loading,
    emptyMessage,
    showFlagAction = true,
    sessionDocumentsMap: docsMap
  }: {
    forms: any[] | undefined;
    loading: boolean;
    emptyMessage: string;
    showFlagAction?: boolean;
    sessionDocumentsMap?: Record<number, any>;
  }) => {
    if (loading) {
      return (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      );
    }

    if (!forms || forms.length === 0) {
      return (
        <div className="text-center py-12 text-muted-foreground">
          <FileText className="h-12 w-12 mx-auto mb-3" />
          <p>{emptyMessage}</p>
          {hasActiveFilters && (
            <p className="text-sm mt-1">Try adjusting your filters</p>
          )}
        </div>
      );
    }

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Patient</TableHead>
            <TableHead>Visit Type</TableHead>
            <TableHead>Location</TableHead>
            <TableHead>Appointment</TableHead>
            <TableHead>Sent</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Progress</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {forms.map((form) => (
            <TableRow key={form.id}>
              <TableCell className="font-medium">
                <Link href={`/patient-chat/${form.patient.id}`} className="hover:underline">
                  {form.patient.firstName} {form.patient.lastName}
                </Link>
              </TableCell>
              <TableCell>
                {form.appointment?.visitType ? (
                  <Badge variant="outline">{formatVisitType(form.appointment.visitType)}</Badge>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell>
                {form.appointment?.location?.name || (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell>
                {form.appointment?.appointmentDate ? (
                  formatDateTimeLA(form.appointment.appointmentDate)
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {form.sentAt ? (
                  getRelativeTimeLA(form.sentAt)
                ) : form.createdAt ? (
                  getRelativeTimeLA(form.createdAt)
                ) : (
                  <span>—</span>
                )}
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <StatusBadge status={form.status} />
                  {form.flagged && (
                    <Flag className="h-4 w-4 text-red-500" />
                  )}
                </div>
              </TableCell>
              <TableCell>
                {docsMap?.[form.id] ? (
                  <FormProgressTooltip
                    documents={docsMap[form.id].documents}
                    completed={docsMap[form.id].completed}
                    total={docsMap[form.id].total}
                  />
                ) : (
                  <Badge className="bg-gray-100 text-gray-700 font-medium">—</Badge>
                )}
              </TableCell>
              <TableCell className="text-right">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => {
                      setSelectedForm(form);
                      setViewDetailsOpen(true);
                    }}>
                      <Eye className="mr-2 h-4 w-4" />
                      View Details
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href={`/patient-chat/${form.patient.id}`}>
                        <User className="mr-2 h-4 w-4" />
                        View Patient Chart
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => {
                      const statusMessage = form.status === 'completed' ? 'Form completed' : form.status === 'in_progress' ? 'Form in progress' : form.status === 'viewed' ? 'Form viewed' : 'Form sent';
                      toast.info(`Status: ${statusMessage}`);
                    }}>
                      <RefreshCw className="mr-2 h-4 w-4" />
                      Check Status
                    </DropdownMenuItem>
                    {showFlagAction && (
                      <DropdownMenuItem onClick={() => handleToggleFlag(form.id, form.flagged)}>
                        <Flag className="mr-2 h-4 w-4" />
                        {form.flagged ? "Remove Flag" : "Flag Form"}
                      </DropdownMenuItem>
                    )}
                    {form.status === "completed" && form.accessToken && (
                      <DropdownMenuItem onClick={() => window.open(`/api/forms/${form.accessToken}/download`, '_blank')}>
                        <Download className="mr-2 h-4 w-4" />
                        Download PDF
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-primary/10">
              <FileText className="h-5 w-5 text-primary" />
            </div>
            Forms Management
          </h1>
          <p className="text-muted-foreground mt-1">Track and manage patient form submissions</p>
        </div>
      </div>

      {/* Filters */}
      <Card className={hasActiveFilters ? "border-primary/30 bg-primary/[0.02]" : ""}>
        <CardContent className="py-4">
          <div className="flex items-center gap-4">
            {/* Location Filter */}
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <MapPin className="h-4 w-4" />
                <span>Location</span>
              </div>
              <Select value={locationFilter} onValueChange={setLocationFilter}>
                <SelectTrigger className={`w-[200px] ${hasActiveFilters ? "border-primary/50 bg-primary/5" : ""}`}>
                  <SelectValue placeholder="All Locations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Locations</SelectItem>
                  {locations?.map((loc: any) => (
                    <SelectItem key={loc.id} value={loc.id.toString()}>
                      {loc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Active Filter Indicator & Clear */}
            {hasActiveFilters && (
              <div className="flex items-center gap-2 pl-2 border-l">
                <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20">
                  <Filter className="h-3 w-3 mr-1.5" />
                  Filtered
                </Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearFilters}
                  className="h-7 px-2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card
          className="cursor-pointer transition-all hover:shadow-md hover:border-blue-200 group"
          onClick={() => setActiveTab("pending")}
        >
          <CardContent className="py-5">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-gradient-to-br from-blue-100 to-blue-50 group-hover:from-blue-200 group-hover:to-blue-100 transition-colors">
                <Clock className="h-6 w-6 text-blue-600" />
              </div>
              <div>
                <p className="text-3xl font-bold text-blue-600">{pendingTotal}</p>
                <p className="text-sm text-muted-foreground font-medium">Pending Forms</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card
          className="cursor-pointer transition-all hover:shadow-md hover:border-red-200 group"
          onClick={() => setActiveTab("flagged")}
        >
          <CardContent className="py-5">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-gradient-to-br from-red-100 to-red-50 group-hover:from-red-200 group-hover:to-red-100 transition-colors">
                <Flag className="h-6 w-6 text-red-600" />
              </div>
              <div>
                <p className="text-3xl font-bold text-red-600">{flaggedTotal}</p>
                <p className="text-sm text-muted-foreground font-medium">Flagged Forms</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card
          className="cursor-pointer transition-all hover:shadow-md hover:border-green-200 group"
          onClick={() => setActiveTab("completed")}
        >
          <CardContent className="py-5">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-gradient-to-br from-green-100 to-green-50 group-hover:from-green-200 group-hover:to-green-100 transition-colors">
                <CheckCircle2 className="h-6 w-6 text-green-600" />
              </div>
              <div>
                <p className="text-3xl font-bold text-green-600">{completedTotal}</p>
                <p className="text-sm text-muted-foreground font-medium">Recently Completed</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="pending" value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="h-11 p-1">
          <TabsTrigger value="pending" className="flex items-center gap-2 data-[state=active]:text-blue-700">
            <Clock className="h-4 w-4" />
            Pending
            {pendingTotal > 0 && (
              <Badge className="ml-1 bg-blue-100 text-blue-700 hover:bg-blue-100">
                {pendingTotal}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="flagged" className="flex items-center gap-2 data-[state=active]:text-red-700">
            <Flag className="h-4 w-4" />
            Flagged
            {flaggedTotal > 0 && (
              <Badge className="ml-1 bg-red-100 text-red-700 hover:bg-red-100">
                {flaggedTotal}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="completed" className="flex items-center gap-2 data-[state=active]:text-green-700">
            <CheckCircle2 className="h-4 w-4" />
            Completed
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pending">
          <Card>
            <CardHeader>
              <CardTitle>Pending Forms</CardTitle>
              <CardDescription>
                Forms that have been sent but not yet completed
              </CardDescription>
            </CardHeader>
            <CardContent>
              <>
              <FormsTable
                forms={pendingForms}
                loading={pendingLoading}
                emptyMessage="No pending forms"
                sessionDocumentsMap={sessionDocumentsMap}
              />
              {pendingTotal > 0 && (
                <TablePagination
                  currentPage={pendingPage}
                  pageSize={pendingPageSize}
                  totalItems={pendingTotal}
                  onPageChange={setPendingPage}
                  onPageSizeChange={(size) => {
                    setPendingPageSize(size);
                    setPendingPage(1);
                  }}
                />
              )}
              </>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="flagged">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-red-500" />
                Flagged Forms
              </CardTitle>
              <CardDescription>
                Forms that require immediate attention
              </CardDescription>
            </CardHeader>
            <CardContent>
              <>
              <FormsTable
                forms={flaggedForms}
                loading={flaggedLoading}
                emptyMessage="No flagged forms"
                sessionDocumentsMap={sessionDocumentsMap}
              />
              {flaggedTotal > 0 && (
                <TablePagination
                  currentPage={flaggedPage}
                  pageSize={flaggedPageSize}
                  totalItems={flaggedTotal}
                  onPageChange={setFlaggedPage}
                  onPageSizeChange={(size) => {
                    setFlaggedPageSize(size);
                    setFlaggedPage(1);
                  }}
                />
              )}
              </>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="completed">
          <Card>
            <CardHeader>
              <CardTitle>Recently Completed</CardTitle>
              <CardDescription>
                Forms completed in the last 30 days
              </CardDescription>
            </CardHeader>
            <CardContent>
              <>
              <FormsTable
                forms={completedForms}
                loading={completedLoading}
                emptyMessage="No completed forms"
                showFlagAction={false}
                sessionDocumentsMap={sessionDocumentsMap}
              />
              {completedTotal > 0 && (
                <TablePagination
                  currentPage={completedPage}
                  pageSize={completedPageSize}
                  totalItems={completedTotal}
                  onPageChange={setCompletedPage}
                  onPageSizeChange={(size) => {
                    setCompletedPageSize(size);
                    setCompletedPage(1);
                  }}
                />
              )}
              </>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>


      {/* View Details Modal */}
      <Dialog open={viewDetailsOpen} onOpenChange={setViewDetailsOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Form Details</DialogTitle>
            <DialogDescription>
              Complete information about this form submission
            </DialogDescription>
          </DialogHeader>
          
          {selectedForm && (
            <div className="space-y-6">
              {/* Patient Information */}
              <div>
                <h3 className="font-semibold mb-3">Patient Information</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Name</p>
                    <p className="font-medium">{selectedForm.patient?.firstName} {selectedForm.patient?.lastName}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Date of Birth</p>
                    <p className="font-medium">{selectedForm.patient?.dateOfBirth ? formatDateOnlyLA(selectedForm.patient.dateOfBirth) : 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Phone</p>
                    <p className="font-medium">{selectedForm.patient?.phoneNumber || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Email</p>
                    <p className="font-medium">{selectedForm.patient?.email || 'N/A'}</p>
                  </div>
                </div>
              </div>

              {/* Appointment Information */}
              {selectedForm.appointment && (
                <div>
                  <h3 className="font-semibold mb-3">Appointment Information</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground">Date</p>
                      <p className="font-medium">{formatDateOnlyLA(selectedForm.appointment.appointmentDate)}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Visit Type</p>
                      <p className="font-medium">{selectedForm.appointment.visitType ? formatVisitType(selectedForm.appointment.visitType) : 'N/A'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Location</p>
                      <p className="font-medium">{selectedForm.appointment.locationName || 'N/A'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Provider</p>
                      <p className="font-medium">{selectedForm.appointment.providerName || 'N/A'}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Form Status */}
              <div>
                <h3 className="font-semibold mb-3">Form Status</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Status</p>
                    <div className="mt-1">
                      <StatusBadge status={selectedForm.status} />
                    </div>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Document Group</p>
                    <p className="font-medium">{selectedForm.documentGroupName || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Sent</p>
                    <p className="font-medium">{formatDateTimeLA(selectedForm.sentAt)}</p>
                  </div>
                  {selectedForm.completedAt && (
                    <div>
                      <p className="text-sm text-muted-foreground">Completed</p>
                      <p className="font-medium">{formatDateTimeLA(selectedForm.completedAt)}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Flagged Status */}
              {selectedForm.flagged && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-sm font-medium text-red-800">
                    <Flag className="h-4 w-4 inline mr-2" />
                    Flagged: {selectedForm.flagReason || 'No reason provided'}
                  </p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>


    </div>
  );
}
