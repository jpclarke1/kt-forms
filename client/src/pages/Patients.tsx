
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
import { Users, Search, Plus, MessageSquare, MapPin, Filter, X, ArrowUpDown, ArrowUp, ArrowDown, Archive, RotateCcw, UserX } from "lucide-react";
import { usePermissions } from "@/hooks/usePermissions";


import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Link } from "wouter";
// date-fns removed - using LA timezone utilities
import { CreatePatientModal } from "@/components/CreatePatientModal";
import { formatDateDisplay, formatAge, getRelativeTimeLA } from "@shared/dateUtils";
import { TablePagination } from "@/components/TablePagination";
import { useState, useMemo } from "react";
import { useLocationFilter } from "@/hooks/useLocationFilter";
import { useLanguageFilter } from "@/hooks/useLanguageFilter";

type SortField = "patientId" | "name" | "dateOfBirth" | "age" | "language" | "updatedAt";
type SortDirection = "asc" | "desc";

// formatAge imported from dateUtils

function SortableHeader({ 
  label, 
  field, 
  currentSort, 
  currentDirection, 
  onSort 
}: { 
  label: string; 
  field: SortField; 
  currentSort: SortField; 
  currentDirection: SortDirection;
  onSort: (field: SortField) => void;
}) {
  const isActive = currentSort === field;
  
  return (
    <TableHead 
      className="cursor-pointer hover:bg-muted/50 select-none"
      onClick={() => onSort(field)}
    >
      <div className="flex items-center gap-1">
        {label}
        {isActive ? (
          currentDirection === "asc" ? (
            <ArrowUp className="h-4 w-4" />
          ) : (
            <ArrowDown className="h-4 w-4" />
          )
        ) : (
          <ArrowUpDown className="h-4 w-4 opacity-30" />
        )}
      </div>
    </TableHead>
  );
}

export default function Patients() {
  const { user, loading: authLoading } = useAuth();
  const { hasPermission } = usePermissions();
  const [searchQuery, setSearchQuery] = useState("");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [locationFilter, setLocationFilter] = useLocationFilter();
  const [languageFilter, setLanguageFilter] = useLanguageFilter();
  const [sortField, setSortField] = useState<SortField>("updatedAt");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  


  // Server-side paginated query for active patients
  const { data: paginatedData, isLoading } = trpc.patients.listPaginated.useQuery({
    page: currentPage,
    pageSize,
    sortField,
    sortDirection,
    languageFilter: languageFilter !== 'all' ? languageFilter : undefined,
    locationFilter: locationFilter !== 'all' ? locationFilter : undefined,
    isActive: true,
  }, {
    enabled: !!user,
  });

  const { data: inactivePatients, isLoading: inactiveLoading } = trpc.patients.listInactive.useQuery(undefined, {
    enabled: !!user,
  });

  const { data: locations } = trpc.locations.list.useQuery(undefined, {
    enabled: !!user,
  });

  const utils = trpc.useUtils();

  const inactivateMutation = trpc.patients.inactivate.useMutation({
    onSuccess: () => {
      toast.success("Patient archived successfully");
      utils.patients.listPaginated.invalidate();
      utils.patients.listInactive.invalidate();
    },
    onError: (error: any) => {
      toast.error(`Failed to archive patient: ${error.message}`);
    },
  });

  const reactivateMutation = trpc.patients.reactivate.useMutation({
    onSuccess: () => {
      toast.success("Patient reactivated successfully");
      utils.patients.listPaginated.invalidate();
      utils.patients.listInactive.invalidate();
    },
    onError: (error: any) => {
      toast.error(`Failed to reactivate patient: ${error.message}`);
    },
  });

  // Search query - only used when user is searching
  const { data: searchResults, isLoading: searchLoading } = trpc.patients.search.useQuery(
    { query: searchQuery },
    { enabled: searchQuery.length >= 2 && !!user }
  );

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
    setCurrentPage(1); // Reset to first page on sort change
  };

  // When searching, filter results client-side (search returns limited results)
  const searchDisplayPatients = useMemo(() => {
    if (!searchResults || searchQuery.length < 2) return [];

    let result = [...searchResults];

    // Filter by language
    if (languageFilter !== "all") {
      result = result.filter((p: any) => p.preferredLanguage === languageFilter);
    }

    // Filter by default location
    if (locationFilter === "none") {
      result = result.filter((p: any) => !p.defaultLocationId);
    } else if (locationFilter !== "all") {
      result = result.filter((p: any) => p.defaultLocationId === parseInt(locationFilter));
    }

    return result;
  }, [searchResults, searchQuery, languageFilter, locationFilter]);

  // Determine which patients to display - search results or paginated data
  const isSearchMode = searchQuery.length >= 2;
  const displayPatients = isSearchMode ? searchDisplayPatients : (paginatedData?.patients || []);
  const totalItems = isSearchMode ? searchDisplayPatients.length : (paginatedData?.totalCount || 0);

  // Reset to first page when filters change (only for paginated mode)
  const handleLanguageFilterChange = (value: string) => {
    setLanguageFilter(value);
    setCurrentPage(1);
  };

  const handleLocationFilterChange = (value: string) => {
    setLocationFilter(value);
    setCurrentPage(1);
  };

  const clearFilters = () => {
    setLocationFilter("all");
    setLanguageFilter("all");
    setSearchQuery("");
    setCurrentPage(1);
  };

  const hasActiveFilters = locationFilter !== "all" || languageFilter !== "all" || searchQuery.length > 0;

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
            <CardDescription>Please sign in to view patients</CardDescription>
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

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Users className="h-6 w-6" />
            Patients
          </h1>
          <p className="text-muted-foreground">Manage patient records and information</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setCreateModalOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Add Patient
          </Button>
        </div>
      </div>

      {/* Search and Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-wrap gap-4 items-end">
            {/* Search */}
            <div className="flex-1 min-w-[200px]">
              <label className="text-sm font-medium mb-2 block">Search by name or DOB (e.g., 08/24/2001)</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by name or date of birth..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="pl-10"
                />
              </div>
            </div>

            {/* Location Filter */}
            <div className="w-[200px]">
              <label className="text-sm font-medium mb-2 block">Location</label>
              <Select value={locationFilter} onValueChange={handleLocationFilterChange}>
                <SelectTrigger>
                  <MapPin className="h-4 w-4 mr-2 text-muted-foreground" />
                  <SelectValue placeholder="All Locations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Locations</SelectItem>
                  <SelectItem value="none">No Default Location</SelectItem>
                  {locations?.map((loc: any) => (
                    <SelectItem key={loc.id} value={loc.id.toString()}>
                      {loc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Language Filter */}
            <div className="w-[180px]">
              <label className="text-sm font-medium mb-2 block">Language</label>
              <Select value={languageFilter} onValueChange={handleLanguageFilterChange}>
                <SelectTrigger>
                  <SelectValue placeholder="All Languages" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Languages</SelectItem>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="es">Spanish</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Clear Filters */}
            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X className="h-4 w-4 mr-1" />
                Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Patients Tabs */}
      <Tabs defaultValue="active" className="space-y-4">
        <TabsList>
          <TabsTrigger value="active" className="flex items-center gap-2">
            <Users className="h-4 w-4" />
            Active Patients
            {paginatedData && <Badge variant="secondary" className="ml-1">{paginatedData.totalCount.toLocaleString()}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="archive" className="flex items-center gap-2">
            <Archive className="h-4 w-4" />
            Archive
            {inactivePatients && inactivePatients.length > 0 && (
              <Badge variant="outline" className="ml-1">{inactivePatients.length}</Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="active">
          {/* Active Patients Table */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Active Patients</CardTitle>
              <CardDescription className="flex items-center gap-2">
                {totalItems.toLocaleString()} patient(s) found • Click column headers to sort
                {hasActiveFilters && (
                  <Badge variant="secondary" className="ml-2">
                    <Filter className="h-3 w-3 mr-1" />
                    Filtered
                  </Badge>
                )}
              </CardDescription>
            </CardHeader>
        <CardContent>
          {isLoading || searchLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : displayPatients && displayPatients.length > 0 ? (
            <>
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHeader
                    label="Patient ID"
                    field="patientId"
                    currentSort={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortableHeader
                    label="Name"
                    field="name"
                    currentSort={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortableHeader
                    label="Date of Birth"
                    field="dateOfBirth"
                    currentSort={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortableHeader 
                    label="Age" 
                    field="age" 
                    currentSort={sortField} 
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortableHeader 
                    label="Language" 
                    field="language" 
                    currentSort={sortField} 
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <TableHead>Default Location</TableHead>
                  <SortableHeader 
                    label="Last Updated" 
                    field="updatedAt" 
                    currentSort={sortField} 
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayPatients.map((patient: any) => (
                  <TableRow key={patient.id} className="cursor-pointer hover:bg-muted/50">
                    <TableCell className="text-muted-foreground">
                      {patient.patientId || "—"}
                    </TableCell>
                    <TableCell className="font-medium">
                      <Link href={`/patient-chat/${patient.id}`} className="hover:underline">
                        {patient.firstName} {patient.lastName}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {formatDateDisplay(patient.dateOfBirth)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {formatAge(patient.dateOfBirth)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {patient.preferredLanguage === "en" ? "English" : "Spanish"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {patient.defaultLocationId ? (
                        <div className="flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-muted-foreground" />
                          <span className="text-sm">
                            {locations?.find((l: any) => l.id === patient.defaultLocationId)?.name || "Unknown"}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-sm">Not set</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {getRelativeTimeLA(patient.updatedAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/patient-chat/${patient.id}`}>
                            <MessageSquare className="h-4 w-4 mr-1" />
                            Open
                          </Link>
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive">
                              <Archive className="h-4 w-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Archive Patient?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Are you sure you want to archive {patient.firstName} {patient.lastName}? 
                                They will be moved to the Archive tab and can be reactivated later.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction 
                                onClick={() => inactivateMutation.mutate({ id: patient.id })}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                Archive
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {!isSearchMode && (
              <TablePagination
                currentPage={currentPage}
                pageSize={pageSize}
                totalItems={totalItems}
                onPageChange={setCurrentPage}
                onPageSizeChange={(newSize) => {
                  setPageSize(newSize);
                  setCurrentPage(1);
                }}
              />
            )}
            </>
          ) : (
            <div className="text-center py-12 text-muted-foreground">
              <Users className="h-12 w-12 mx-auto mb-3" />
              <p>No patients found</p>
              {hasActiveFilters && (
                <p className="text-sm mt-1">Try adjusting your filters</p>
              )}
            </div>
          )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="archive">
          {/* Archived Patients Table */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Archived Patients</CardTitle>
              <CardDescription>
                {inactivePatients?.length || 0} archived patient(s)
              </CardDescription>
            </CardHeader>
            <CardContent>
              {inactiveLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-16" />
                  ))}
                </div>
              ) : inactivePatients && inactivePatients.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Patient ID</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Date of Birth</TableHead>
                      <TableHead>Age</TableHead>
                      <TableHead>Language</TableHead>
                      <TableHead>Archived</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {inactivePatients.map((patient: any) => (
                      <TableRow key={patient.id} className="opacity-70">
                        <TableCell className="text-muted-foreground">
                          {patient.patientId || "—"}
                        </TableCell>
                        <TableCell className="font-medium">
                          {patient.firstName} {patient.lastName}
                        </TableCell>
                        <TableCell>
                          {formatDateDisplay(patient.dateOfBirth)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {formatAge(patient.dateOfBirth)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">
                            {patient.preferredLanguage === "en" ? "English" : "Spanish"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {getRelativeTimeLA(patient.updatedAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => reactivateMutation.mutate({ id: patient.id })}
                            disabled={reactivateMutation.isPending}
                          >
                            <RotateCcw className="h-4 w-4 mr-1" />
                            Reactivate
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="text-center py-12 text-muted-foreground">
                  <UserX className="h-12 w-12 mx-auto mb-3" />
                  <p>No archived patients</p>
                  <p className="text-sm mt-1">Archived patients will appear here</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create Patient Modal */}
      <CreatePatientModal open={createModalOpen} onOpenChange={setCreateModalOpen} />


    </div>
  );
}
