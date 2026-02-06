import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Download,
  Search,
  FileText,
  Calendar,
  User,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  Loader2,
  Upload,
  CheckCircle2,
  Archive,
  Undo2,
  Files,
  MapPin,
} from "lucide-react";
import { TablePagination } from "@/components/TablePagination";
import { useState } from "react";
import { formatDateDisplayLA, formatDateTimeShortLA } from "@shared/dateUtils";
import { useLocationFilter, parseLocationId } from "@/hooks/useLocationFilter";

export default function CompletedForms() {
  const [activeTab, setActiveTab] = useState<"pending" | "uploaded">("pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sortBy, setSortBy] = useState<"date" | "patient">("date");
  const [locationFilter, setLocationFilter] = useLocationFilter();
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({
    start: "",
    end: "",
  });

  const utils = trpc.useUtils();
  const offset = (currentPage - 1) * pageSize;

  // Query for locations
  const { data: locations } = trpc.locations.list.useQuery();

  // Query for sessions grouped by appointment
  const { data, isLoading, refetch } = trpc.completedForms.listBySession.useQuery({
    limit: pageSize,
    offset,
    search: searchQuery,
    startDate: dateRange.start || undefined,
    endDate: dateRange.end || undefined,
    sortBy,
    sortOrder,
    uploadedToEcw: activeTab === "uploaded",
    locationId: parseLocationId(locationFilter),
  });

  // Query for tab counts (session-based)
  const { data: counts } = trpc.completedForms.getSessionCounts.useQuery();

  // Mutation to mark session as uploaded with optimistic updates
  const markAsUploadedMutation = trpc.completedForms.markSessionAsUploaded.useMutation({
    onMutate: async (variables) => {
      await utils.completedForms.listBySession.cancel();
      await utils.completedForms.getSessionCounts.cancel();

      const previousList = utils.completedForms.listBySession.getData({
        limit: pageSize,
        offset,
        search: searchQuery,
        startDate: dateRange.start || undefined,
        endDate: dateRange.end || undefined,
        sortBy,
        sortOrder,
        uploadedToEcw: activeTab === "uploaded",
      });
      const previousCounts = utils.completedForms.getSessionCounts.getData();

      // Optimistically update the list - remove the session from pending
      if (activeTab === "pending" && previousList) {
        utils.completedForms.listBySession.setData(
          {
            limit: pageSize,
            offset,
            search: searchQuery,
            startDate: dateRange.start || undefined,
            endDate: dateRange.end || undefined,
            sortBy,
            sortOrder,
            uploadedToEcw: false,
          },
          {
            sessions: previousList.sessions.filter((s) => s.sessionId !== variables.sessionId),
            total: previousList.total - 1,
          }
        );
      }

      // Optimistically update the counts
      if (previousCounts) {
        utils.completedForms.getSessionCounts.setData(undefined, {
          pending: Math.max(0, previousCounts.pending - 1),
          uploaded: previousCounts.uploaded + 1,
        });
      }

      // Remove from selection if selected
      setSelectedIds((prev) => {
        if (prev.has(variables.sessionId)) {
          const newSet = new Set(prev);
          newSet.delete(variables.sessionId);
          return newSet;
        }
        return prev;
      });

      return { previousList, previousCounts };
    },
    onSuccess: (result) => {
      if (result.success) {
        toast.success(`Marked ${result.markedCount} document${result.markedCount !== 1 ? 's' : ''} as uploaded to eCW`);
      } else {
        toast.error("Failed to mark as uploaded");
        utils.completedForms.listBySession.invalidate();
        utils.completedForms.getSessionCounts.invalidate();
      }
    },
    onError: (_err, _variables, context) => {
      if (context?.previousList) {
        utils.completedForms.listBySession.setData(
          {
            limit: pageSize,
            offset,
            search: searchQuery,
            startDate: dateRange.start || undefined,
            endDate: dateRange.end || undefined,
            sortBy,
            sortOrder,
            uploadedToEcw: activeTab === "uploaded",
          },
          context.previousList
        );
      }
      if (context?.previousCounts) {
        utils.completedForms.getSessionCounts.setData(undefined, context.previousCounts);
      }
      toast.error("Failed to mark as uploaded");
    },
  });

  // Mutation to restore session to pending with optimistic updates
  const restoreToPendingMutation = trpc.completedForms.restoreSessionToPending.useMutation({
    onMutate: async (variables) => {
      await utils.completedForms.listBySession.cancel();
      await utils.completedForms.getSessionCounts.cancel();

      const previousList = utils.completedForms.listBySession.getData({
        limit: pageSize,
        offset,
        search: searchQuery,
        startDate: dateRange.start || undefined,
        endDate: dateRange.end || undefined,
        sortBy,
        sortOrder,
        uploadedToEcw: activeTab === "uploaded",
      });
      const previousCounts = utils.completedForms.getSessionCounts.getData();

      // Optimistically update the list - remove the session from uploaded
      if (activeTab === "uploaded" && previousList) {
        utils.completedForms.listBySession.setData(
          {
            limit: pageSize,
            offset,
            search: searchQuery,
            startDate: dateRange.start || undefined,
            endDate: dateRange.end || undefined,
            sortBy,
            sortOrder,
            uploadedToEcw: true,
          },
          {
            sessions: previousList.sessions.filter((s) => s.sessionId !== variables.sessionId),
            total: previousList.total - 1,
          }
        );
      }

      // Optimistically update the counts
      if (previousCounts) {
        utils.completedForms.getSessionCounts.setData(undefined, {
          pending: previousCounts.pending + 1,
          uploaded: Math.max(0, previousCounts.uploaded - 1),
        });
      }

      // Remove from selection if selected
      setSelectedIds((prev) => {
        if (prev.has(variables.sessionId)) {
          const newSet = new Set(prev);
          newSet.delete(variables.sessionId);
          return newSet;
        }
        return prev;
      });

      return { previousList, previousCounts };
    },
    onSuccess: (result) => {
      if (result.success) {
        toast.success(`Restored ${result.restoredCount} document${result.restoredCount !== 1 ? 's' : ''} to pending`);
      } else {
        toast.error("Failed to restore");
        utils.completedForms.listBySession.invalidate();
        utils.completedForms.getSessionCounts.invalidate();
      }
    },
    onError: (_err, _variables, context) => {
      if (context?.previousList) {
        utils.completedForms.listBySession.setData(
          {
            limit: pageSize,
            offset,
            search: searchQuery,
            startDate: dateRange.start || undefined,
            endDate: dateRange.end || undefined,
            sortBy,
            sortOrder,
            uploadedToEcw: activeTab === "uploaded",
          },
          context.previousList
        );
      }
      if (context?.previousCounts) {
        utils.completedForms.getSessionCounts.setData(undefined, context.previousCounts);
      }
      toast.error("Failed to restore");
    },
  });

  const sessions = data?.sessions || [];
  const total = data?.total || 0;

  // Handle single download - download merged PDF for session
  const handleDownload = async (accessToken: string, patientName: string) => {
    try {
      const downloadUrl = `/api/forms/${accessToken}/download`;
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `${patientName}_forms_${new Date().toISOString().split('T')[0]}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success("Download started");
    } catch (error) {
      console.error("Download error:", error);
      toast.error("Failed to download file");
    }
  };

  // Handle batch download
  const handleBatchDownload = async () => {
    if (selectedIds.size === 0) {
      toast.error("No form packets selected");
      return;
    }

    toast.info(`Downloading ${selectedIds.size} form packet${selectedIds.size !== 1 ? 's' : ''}...`);

    const selectedSessions = sessions.filter((s) => selectedIds.has(s.sessionId));
    for (let i = 0; i < selectedSessions.length; i++) {
      const session = selectedSessions[i];
      setTimeout(() => {
        handleDownload(
          session.accessToken,
          `${session.patientLastName}_${session.patientFirstName}`
        );
      }, i * 500);
    }
  };

  // Handle mark as uploaded
  const handleMarkAsUploaded = (sessionId: number) => {
    markAsUploadedMutation.mutate({ sessionId });
  };

  // Handle restore to pending
  const handleRestoreToPending = (sessionId: number) => {
    restoreToPendingMutation.mutate({ sessionId });
  };

  // Toggle selection
  const toggleSelection = (sessionId: number) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(sessionId)) {
        newSet.delete(sessionId);
      } else {
        newSet.add(sessionId);
      }
      return newSet;
    });
  };

  // Select all on current page
  const toggleSelectAll = () => {
    if (selectedIds.size === sessions.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sessions.map((s) => s.sessionId)));
    }
  };

  // Handle sort
  const handleSort = (column: "date" | "patient") => {
    if (sortBy === column) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(column);
      setSortOrder("desc");
    }
    setCurrentPage(1);
  };

  // Reset filters
  const resetFilters = () => {
    setSearchQuery("");
    setDateRange({ start: "", end: "" });
    setLocationFilter("all");
    setSortBy("date");
    setSortOrder("desc");
    setCurrentPage(1);
    setSelectedIds(new Set());
  };

  // Handle tab change
  const handleTabChange = (value: string) => {
    setActiveTab(value as "pending" | "uploaded");
    setCurrentPage(1);
    setSelectedIds(new Set());
  };

  const SortIcon = ({ column }: { column: "date" | "patient" }) => {
    if (sortBy !== column) return null;
    return sortOrder === "asc" ? (
      <ChevronUp className="h-4 w-4 inline ml-1" />
    ) : (
      <ChevronDown className="h-4 w-4 inline ml-1" />
    );
  };

  // Format appointment info display
  const formatAppointmentInfo = (session: typeof sessions[0]) => {
    if (!session.appointmentDate) {
      return <span className="text-muted-foreground italic">No appointment</span>;
    }

    const dateStr = formatDateDisplayLA(new Date(session.appointmentDate));
    const timeStr = session.appointmentTime || "";
    const visitType = session.visitTypeName || "";

    return (
      <div className="space-y-0.5">
        <div className="font-medium">{dateStr}{timeStr && ` @ ${timeStr}`}</div>
        {visitType && (
          <Badge variant="outline" className="font-normal text-xs">
            {visitType}
          </Badge>
        )}
      </div>
    );
  };

  const SessionsTable = () => (
    <>
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : sessions.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>
            {activeTab === "pending"
              ? "No form packets pending upload"
              : "No uploaded form packets found"}
          </p>
          {(searchQuery || dateRange.start || dateRange.end) && (
            <p className="text-sm mt-2">Try adjusting your filters</p>
          )}
        </div>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[40px]">
                  <Checkbox
                    checked={selectedIds.size === sessions.length && sessions.length > 0}
                    onCheckedChange={toggleSelectAll}
                  />
                </TableHead>
                <TableHead>
                  Patient ID
                </TableHead>
                <TableHead
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => handleSort("patient")}
                >
                  <User className="h-4 w-4 inline mr-2" />
                  Name
                  <SortIcon column="patient" />
                </TableHead>
                <TableHead>
                  <Calendar className="h-4 w-4 inline mr-2" />
                  Appointment
                </TableHead>
                <TableHead>
                  <MapPin className="h-4 w-4 inline mr-2" />
                  Location
                </TableHead>
                <TableHead>
                  <Files className="h-4 w-4 inline mr-2" />
                  Documents
                </TableHead>
                <TableHead
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => handleSort("date")}
                >
                  <Calendar className="h-4 w-4 inline mr-2" />
                  Completed
                  <SortIcon column="date" />
                </TableHead>
                <TableHead className="w-[140px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sessions.map((session) => (
                <TableRow
                  key={session.sessionId}
                  className={selectedIds.has(session.sessionId) ? "bg-muted/50" : ""}
                >
                  <TableCell>
                    <Checkbox
                      checked={selectedIds.has(session.sessionId)}
                      onCheckedChange={() => toggleSelection(session.sessionId)}
                    />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {session.chartNumber || "—"}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">
                      {session.patientLastName}, {session.patientFirstName}
                    </div>
                  </TableCell>
                  <TableCell>
                    {formatAppointmentInfo(session)}
                  </TableCell>
                  <TableCell>
                    {session.locationName || "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="font-normal">
                      {session.documentCount} PDF{session.documentCount !== 1 ? 's' : ''}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {formatDateTimeShortLA(new Date(session.completedAt))}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          handleDownload(
                            session.accessToken,
                            `${session.patientLastName}_${session.patientFirstName}`
                          )
                        }
                        title="Download merged PDF"
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                      {activeTab === "pending" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleMarkAsUploaded(session.sessionId)}
                          disabled={markAsUploadedMutation.isPending}
                          title="Mark as uploaded to eCW"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </Button>
                      )}
                      {activeTab === "uploaded" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRestoreToPending(session.sessionId)}
                          disabled={restoreToPendingMutation.isPending}
                          title="Restore to pending"
                        >
                          <Undo2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <div className="mt-4">
            <TablePagination
              currentPage={currentPage}
              pageSize={pageSize}
              totalItems={total}
              onPageChange={setCurrentPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
            />
          </div>
        </>
      )}
    </>
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Completed Forms</h1>
          <p className="text-muted-foreground">
            Download completed patient form packets and upload to eCW
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          {selectedIds.size > 0 && (
            <Button onClick={handleBatchDownload}>
              <Download className="h-4 w-4 mr-2" />
              Download Selected ({selectedIds.size})
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[200px]">
              <label className="text-sm font-medium mb-1 block">Search</label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by name or DOB (e.g., 08/24/2001)"
                  className="pl-9"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>
            </div>
            <div className="w-[160px]">
              <label className="text-sm font-medium mb-1 block">From Date</label>
              <Input
                type="date"
                value={dateRange.start}
                onChange={(e) => {
                  setDateRange((prev) => ({ ...prev, start: e.target.value }));
                  setCurrentPage(1);
                }}
              />
            </div>
            <div className="w-[160px]">
              <label className="text-sm font-medium mb-1 block">To Date</label>
              <Input
                type="date"
                value={dateRange.end}
                onChange={(e) => {
                  setDateRange((prev) => ({ ...prev, end: e.target.value }));
                  setCurrentPage(1);
                }}
              />
            </div>
            <div className="w-[180px]">
              <label className="text-sm font-medium mb-1 block">Location</label>
              <Select
                value={locationFilter}
                onValueChange={(value) => {
                  setLocationFilter(value);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger>
                  <MapPin className="h-4 w-4 mr-2 text-muted-foreground" />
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
            <Button variant="ghost" onClick={resetFilters}>
              Reset
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Tabs and Results */}
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <Card>
          <CardHeader className="pb-3">
            <TabsList>
              <TabsTrigger value="pending" className="flex items-center gap-2">
                <Upload className="h-4 w-4" />
                Pending Upload
                {counts && (
                  <Badge variant="secondary" className="ml-1">
                    {counts.pending}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="uploaded" className="flex items-center gap-2">
                <Archive className="h-4 w-4" />
                Uploaded
                {counts && counts.uploaded > 0 && (
                  <Badge variant="outline" className="ml-1">
                    {counts.uploaded}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>
          </CardHeader>
          <CardContent className="pt-0">
            <TabsContent value="pending" className="mt-0">
              <p className="text-sm text-muted-foreground mb-4">
                {total} form packet{total !== 1 ? "s" : ""} pending upload to eCW.
                Each packet contains all forms for one appointment — download, upload to patient chart, then mark as uploaded.
              </p>
              <SessionsTable />
            </TabsContent>

            <TabsContent value="uploaded" className="mt-0">
              <p className="text-sm text-muted-foreground mb-4">
                {total} form packet{total !== 1 ? "s" : ""} already uploaded to eCW.
              </p>
              <SessionsTable />
            </TabsContent>
          </CardContent>
        </Card>
      </Tabs>
    </div>
  );
}
