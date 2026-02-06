import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { 
  FileText, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  Users,
  Calendar as CalendarIcon,
  MapPin,
  PlayCircle,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  XCircle
} from "lucide-react";
import { addDaysLA } from "@shared/dateUtils";
import { Link, useLocation } from "wouter";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { TablePagination } from "@/components/TablePagination";
import { formatDateDisplay, formatAge, isTodayLA, formatDateFullLA, formatDateOnlyLA, getRelativeTimeLA, formatDateTimeLA } from "@shared/dateUtils";
import { MessageSquare, Search, ArrowUp, ArrowDown, ArrowUpDown, History } from "lucide-react";

import { useState, useMemo, useEffect } from "react";
import { cn } from "@/lib/utils";
import { useLocationFilter, parseLocationId } from "@/hooks/useLocationFilter";
import { useLanguageFilter } from "@/hooks/useLanguageFilter";

function StatCard({ 
  title, 
  value, 
  description, 
  icon: Icon, 
  variant = "default",
  onClick,
  size = "default"
}: { 
  title: string; 
  value: number | string; 
  description: string; 
  icon: React.ElementType;
  variant?: "default" | "warning" | "success" | "danger" | "info";
  onClick?: () => void;
  size?: "default" | "small";
}) {
  const variantStyles = {
    default: "bg-blue-50 text-blue-600",
    warning: "bg-amber-50 text-amber-600",
    success: "bg-green-50 text-green-600",
    danger: "bg-red-50 text-red-600",
    info: "bg-purple-50 text-purple-600",
  };

  if (size === "small") {
    return (
      <div 
        className={cn(
          "flex items-center gap-3 p-3 rounded-lg border bg-card",
          onClick && "cursor-pointer hover:shadow-md transition-shadow"
        )}
        onClick={onClick}
      >
        <div className={`p-2 rounded-lg ${variantStyles[variant]}`}>
          <Icon className="h-4 w-4" />
        </div>
        <div>
          <div className="text-lg font-bold">{value}</div>
          <p className="text-xs text-muted-foreground">{title}</p>
        </div>
      </div>
    );
  }

  return (
    <Card 
      className={onClick ? "cursor-pointer hover:shadow-md transition-shadow" : ""}
      onClick={onClick}
    >
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <div className={`p-2 rounded-lg ${variantStyles[variant]}`}>
          <Icon className="h-4 w-4" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        <p className="text-xs text-muted-foreground mt-1">{description}</p>
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }: { status: string }) {
  const statusConfig: Record<string, { label: string; className: string }> = {
    pending: { label: "Not Started", className: "bg-gray-100 text-gray-800" },
    not_started: { label: "Not Started", className: "bg-gray-100 text-gray-800" },
    in_progress: { label: "In Progress", className: "bg-amber-100 text-amber-800" },
    completed: { label: "Completed", className: "bg-green-100 text-green-800" },
    expired: { label: "Expired", className: "bg-red-100 text-red-800" },
    no_forms: { label: "No Forms", className: "bg-slate-100 text-slate-600" },
  };

  const config = statusConfig[status] || { label: status, className: "bg-gray-100 text-gray-800" };

  return (
    <Badge variant="outline" className={config.className}>
      {config.label}
    </Badge>
  );
}

export default function Dashboard() {
  const { user, loading: authLoading } = useAuth();

  const [locationFilter, setLocationFilter] = useLocationFilter();
  const selectedLocationId = parseLocationId(locationFilter);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [, navigate] = useLocation();

  // Pagination state for daily appointments
  const [appointmentsPage, setAppointmentsPage] = useState(1);
  const [appointmentsPageSize, setAppointmentsPageSize] = useState(10);

  // Format date for API
  const dateString = useMemo(() => {
    return selectedDate.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  }, [selectedDate]);

  // Combined dashboard data - single API call instead of 6 separate ones
  const { data: dashboardData, isLoading: dashboardLoading } = trpc.dashboard.getInitialData.useQuery(
    { date: dateString, locationId: selectedLocationId },
    { enabled: !!user }
  );

  // Extract data from combined response
  const locations = dashboardData?.locations;
  const dailyStats = dashboardData?.dailyStats;
  const globalStats = dashboardData?.globalStats;
  const pendingForms = dashboardData?.pendingForms;
  const recentlyCompleted = dashboardData?.completedForms;
  const recentCommData = dashboardData?.recentCommunications;

  // Loading states - all derived from the single query
  const dailyLoading = dashboardLoading;
  const globalLoading = dashboardLoading;
  const pendingLoading = dashboardLoading;
  const completedLoading = dashboardLoading;

  // Create a set of recently communicated patient IDs for quick lookup
  const recentlyContactedPatientIds = useMemo(() => {
    if (!recentCommData?.data) return new Set<number>();
    return new Set(recentCommData.data.map((p: any) => p.id));
  }, [recentCommData]);

  const handleLocationChange = (value: string) => {
    setLocationFilter(value);
  };

  const goToPreviousDay = () => {
    setSelectedDate(prev => addDaysLA(prev, -1));
  };

  const goToNextDay = () => {
    setSelectedDate(prev => addDaysLA(prev, 1));
  };

  const goToToday = () => {
    setSelectedDate(new Date());
  };

  // Reset appointments pagination when date or location changes
  useEffect(() => {
    setAppointmentsPage(1);
  }, [dateString, selectedLocationId]);

  // Paginated appointments
  const allAppointments = dailyStats?.appointments || [];
  const totalAppointments = allAppointments.length;
  const paginatedAppointments = useMemo(() => {
    const startIndex = (appointmentsPage - 1) * appointmentsPageSize;
    return allAppointments.slice(startIndex, startIndex + appointmentsPageSize);
  }, [allAppointments, appointmentsPage, appointmentsPageSize]);

  if (authLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle>Welcome to Forms Management</CardTitle>
            <CardDescription>Please sign in to access the dashboard</CardDescription>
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

  const selectedLocation = locations?.find(l => l.id === selectedLocationId);

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-muted-foreground">Overview of patient forms and appointments</p>
        </div>
        <div className="flex items-center gap-3">
          {/* Location Filter */}
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-muted-foreground" />
            <Select
              value={locationFilter}
              onValueChange={handleLocationChange}
            >
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="All Locations" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Locations</SelectItem>
                {locations?.map((location) => (
                  <SelectItem key={location.id} value={location.id.toString()}>
                    {location.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

        </div>
      </div>

      {/* Location Badge */}
      {selectedLocation && (
        <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-lg border border-blue-200">
          <MapPin className="h-4 w-4 text-blue-600" />
          <span className="text-sm font-medium text-blue-800">
            Filtering by: {selectedLocation.name}
          </span>
          <span className="text-xs text-blue-600">
            {selectedLocation.address}, {selectedLocation.city}, {selectedLocation.state} {selectedLocation.zipCode}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto text-blue-600 hover:text-blue-800 hover:bg-blue-100"
            onClick={() => setLocationFilter("all")}
          >
            Clear Filter
          </Button>
        </div>
      )}

      {/* Daily Appointments Section */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CalendarIcon className="h-5 w-5 text-blue-500" />
                Daily Appointments
              </CardTitle>
              <CardDescription>
                {isTodayLA(selectedDate) ? "Today's" : formatDateFullLA(selectedDate)} appointment overview
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={goToPreviousDay}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="min-w-[180px]">
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {isTodayLA(selectedDate) ? "Today" : formatDateOnlyLA(selectedDate)}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="end">
                  <Calendar
                    mode="single"
                    selected={selectedDate}
                    onSelect={(date) => {
                      if (date) {
                        setSelectedDate(date);
                        setCalendarOpen(false);
                      }
                    }}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
              <Button variant="outline" size="icon" onClick={goToNextDay}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              {!isTodayLA(selectedDate) && (
                <Button variant="ghost" size="sm" onClick={goToToday}>
                  Today
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {dailyLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {[1, 2, 3, 4, 5].map(i => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          ) : (
            <>
              {/* Daily Stats Grid */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
                <div className="flex items-center gap-3 p-4 rounded-lg border bg-card">
                  <div className="p-2 rounded-lg bg-blue-50 text-blue-600">
                    <CalendarIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-2xl font-bold">{dailyStats?.totalAppointments || 0}</div>
                    <p className="text-xs text-muted-foreground">Total Appointments</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 rounded-lg border bg-green-50/50">
                  <div className="p-2 rounded-lg bg-green-100 text-green-600">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-green-700">{dailyStats?.completedForms || 0}</div>
                    <p className="text-xs text-green-600">Forms Completed</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 rounded-lg border bg-amber-50/50">
                  <div className="p-2 rounded-lg bg-amber-100 text-amber-600">
                    <PlayCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-amber-700">{dailyStats?.inProgressForms || 0}</div>
                    <p className="text-xs text-amber-600">In Progress</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 rounded-lg border bg-gray-50">
                  <div className="p-2 rounded-lg bg-gray-100 text-gray-600">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-gray-700">{dailyStats?.notStartedForms || 0}</div>
                    <p className="text-xs text-gray-600">Not Started</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 rounded-lg border bg-slate-50">
                  <div className="p-2 rounded-lg bg-slate-100 text-slate-600">
                    <XCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-slate-600">{dailyStats?.noFormsRequired || 0}</div>
                    <p className="text-xs text-slate-500">No Forms Needed</p>
                  </div>
                </div>
              </div>

              {/* Appointments List */}
              {totalAppointments > 0 ? (
                <div className="space-y-0">
                  <div className="border rounded-lg overflow-hidden">
                    <table className="w-full">
                      <thead className="bg-muted/50">
                        <tr>
                          <th className="text-left p-3 text-sm font-medium">Time</th>
                          <th className="text-left p-3 text-sm font-medium">Patient</th>
                          <th className="text-left p-3 text-sm font-medium">Visit Type</th>
                          <th className="text-left p-3 text-sm font-medium">Location</th>
                          <th className="text-left p-3 text-sm font-medium">Form Status</th>
                          <th className="text-right p-3 text-sm font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {paginatedAppointments.map((apt) => (
                        <tr key={apt.id} className="hover:bg-muted/30">
                          <td className="p-3 text-sm">
                            {apt.appointmentTime || '—'}
                          </td>
                          <td className="p-3">
                            <Link 
                              href={`/patient-chat/${apt.patientId}`}
                              className="font-medium text-sm hover:text-blue-600 hover:underline"
                            >
                              {apt.patientName}
                            </Link>
                          </td>
                          <td className="p-3 text-sm text-muted-foreground">
                            {apt.visitCode}
                          </td>
                          <td className="p-3 text-sm text-muted-foreground">
                            {apt.locationName || '—'}
                          </td>
                          <td className="p-3">
                            <StatusBadge status={apt.formStatus} />
                          </td>
                          <td className="p-3 text-right">
                            {apt.formStatus !== 'no_forms' && apt.formStatus !== 'completed' && (
                              <Button 
                                variant="ghost" 
                                size="sm"
                                onClick={() => navigate(`/patient-chat/${apt.patientId}`)}
                              >
                                View
                              </Button>
                            )}
                          </td>
                        </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {totalAppointments > appointmentsPageSize && (
                    <TablePagination
                      currentPage={appointmentsPage}
                      pageSize={appointmentsPageSize}
                      totalItems={totalAppointments}
                      onPageChange={setAppointmentsPage}
                      onPageSizeChange={setAppointmentsPageSize}
                    />
                  )}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground border rounded-lg">
                  <CalendarIcon className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p>No appointments scheduled for {isTodayLA(selectedDate) ? 'today' : formatDateFullLA(selectedDate)}</p>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Recent Communications Section - moved right after Daily Appointments */}
      <RecentCommunicationsSection
        locationFilter={locationFilter}
        setLocationFilter={setLocationFilter}
        locations={locations}
      />

      {/* Global Stats Section */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-4 w-4 text-purple-500" />
            Global Form Statistics
          </CardTitle>
          <CardDescription>All-time form status overview</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard
              title="Total Pending"
              value={globalLoading ? "..." : globalStats?.totalPending || 0}
              description="Awaiting patient action"
              icon={Clock}
              variant="default"
              size="small"
              onClick={() => navigate("/forms")}
            />
            <StatCard
              title="Total In Progress"
              value={globalLoading ? "..." : globalStats?.totalInProgress || 0}
              description="Partially completed"
              icon={PlayCircle}
              variant="warning"
              size="small"
              onClick={() => navigate("/forms")}
            />
            <StatCard
              title="Total Completed"
              value={globalLoading ? "..." : globalStats?.totalCompleted || 0}
              description="Successfully submitted"
              icon={CheckCircle2}
              variant="success"
              size="small"
              onClick={() => navigate("/forms")}
            />
            <StatCard
              title="Total Expired"
              value={globalLoading ? "..." : globalStats?.totalExpired || 0}
              description="Past expiration date"
              icon={XCircle}
              variant="danger"
              size="small"
            />
          </div>
        </CardContent>
      </Card>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Pending Forms Section */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-amber-500" />
                Forms Awaiting Completion
              </CardTitle>
              <CardDescription>Forms that need patient attention</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/forms">View All</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {pendingLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map(i => (
                  <Skeleton key={i} className="h-16" />
                ))}
              </div>
            ) : pendingForms?.data && pendingForms.data.length > 0 ? (
              <div className="space-y-3">
                {/* Sort forms: recently contacted patients first */}
                {[...pendingForms.data]
                  .sort((a, b) => {
                    const aContacted = recentlyContactedPatientIds.has(a.patientId);
                    const bContacted = recentlyContactedPatientIds.has(b.patientId);
                    if (aContacted && !bContacted) return -1;
                    if (!aContacted && bContacted) return 1;
                    return 0;
                  })
                  .slice(0, 5)
                  .map((form) => {
                    const isRecentlyContacted = recentlyContactedPatientIds.has(form.patientId);
                    return (
                      <Link
                        key={form.id}
                        href={`/patient-chat/${form.patientId}`}
                        className={cn(
                          "flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors cursor-pointer",
                          isRecentlyContacted && "ring-2 ring-blue-200 bg-blue-50/30"
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded-full ${form.status === 'in_progress' ? 'bg-amber-100' : 'bg-blue-100'}`}>
                            <Users className={`h-4 w-4 ${form.status === 'in_progress' ? 'text-amber-600' : 'text-blue-600'}`} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="font-medium">
                                {form.patient.firstName} {form.patient.lastName}
                              </p>
                              {isRecentlyContacted && (
                                <Badge variant="secondary" className="text-xs bg-blue-100 text-blue-700">
                                  <MessageSquare className="h-3 w-3 mr-1" />
                                  Recently Contacted
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                              <span>{form.documentGroupName || 'Form Packet'}</span>
                              {form.location && (
                                <>
                                  <span>•</span>
                                  <span className="flex items-center gap-1">
                                    <MapPin className="h-3 w-3" />
                                    {form.location.name}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <StatusBadge status={form.status} />
                            <p className="text-xs text-muted-foreground mt-1">
                              Sent {getRelativeTimeLA(form.createdAt)}
                            </p>
                          </div>
                        </div>
                      </Link>
                    );
                  })}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <CheckCircle2 className="h-12 w-12 mx-auto mb-3 text-green-500" />
                <p>No pending forms</p>
                <p className="text-sm mt-1">All forms have been completed!</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Quick Actions Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Quick Actions
            </CardTitle>
            <CardDescription>Common tasks</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">

            <Button 
              variant="outline" 
              className="w-full justify-start" 
              asChild
            >
              <Link href="/patients">
                <Users className="mr-2 h-4 w-4" />
                View All Patients
              </Link>
            </Button>
            <Button 
              variant="outline" 
              className="w-full justify-start" 
              asChild
            >
              <Link href="/forms">
                <FileText className="mr-2 h-4 w-4" />
                View All Forms
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Recently Completed Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-green-500" />
            Recently Completed
          </CardTitle>
          <CardDescription>Forms completed in the last 24 hours</CardDescription>
        </CardHeader>
        <CardContent>
          {completedLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {[1, 2, 3].map(i => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          ) : recentlyCompleted && recentlyCompleted.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {recentlyCompleted.slice(0, 6).map((form) => (
                <Link
                  key={form.id}
                  href={`/patient-chat/${form.patientId}`}
                  className="p-3 rounded-lg border bg-green-50/50 hover:bg-green-100/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                    <p className="font-medium text-sm">
                      {form.patient.firstName} {form.patient.lastName}
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {form.documentGroupName || 'Form Packet'}
                  </p>
                  {form.location && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                      <MapPin className="h-3 w-3" />
                      {form.location.name}
                    </p>
                  )}
                  {form.appointment && (
                    <p className="text-xs text-blue-600 flex items-center gap-1 mt-0.5">
                      <CalendarIcon className="h-3 w-3" />
                      Appt: {formatDateOnlyLA(form.appointment.appointmentDate)} at {form.appointment.appointmentTime}
                    </p>
                  )}
                  <p className="text-xs text-green-600 mt-1">
                    Completed {form.completedAt ? getRelativeTimeLA(form.completedAt) : 'recently'}
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-3" />
              <p>No recently completed forms</p>
              <p className="text-sm mt-1">Forms completed in the last 24 hours will appear here</p>
            </div>
          )}
        </CardContent>
      </Card>

    </div>
  );
}

// Sortable header component for Recent Communications
type RecentCommSortField = "dateOfBirth" | "age" | "language";
type SortDirection = "asc" | "desc";

function RecentCommSortableHeader({ 
  label, 
  field, 
  currentSort, 
  currentDirection, 
  onSort 
}: { 
  label: string; 
  field: RecentCommSortField; 
  currentSort: RecentCommSortField | null; 
  currentDirection: SortDirection;
  onSort: (field: RecentCommSortField) => void;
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

function RecentCommunicationsSection({
  locationFilter,
  setLocationFilter,
  locations,
}: {
  locationFilter: string;
  setLocationFilter: (value: string) => void;
  locations: { id: number; name: string; address: string | null; city: string | null; state: string | null; zipCode: string | null; phone: string | null; fax: string | null; createdAt: Date; updatedAt: Date }[] | undefined;
}) {
  const [, navigate] = useLocation();
  const [searchQuery, setSearchQuery] = useState("");
  const [languageFilter, setLanguageFilter] = useLanguageFilter();
  const [sortField, setSortField] = useState<RecentCommSortField | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [showSearch, setShowSearch] = useState(false);
  
  // Fetch recent communications
  const { data: recentComm, isLoading } = trpc.dashboard.recentCommunications.useQuery({
    limit: pageSize,
    offset: (currentPage - 1) * pageSize,
    search: searchQuery || undefined,
    language: languageFilter !== "all" ? languageFilter : undefined,
    locationId: locationFilter !== "all" ? parseInt(locationFilter) : undefined,
    sortBy: sortField || undefined,
    sortOrder: sortDirection,
  });
  
  // Search patients (for the search feature)
  const { data: searchResults, isLoading: searchLoading } = trpc.dashboard.searchPatients.useQuery(
    {
      search: searchQuery,
      language: languageFilter !== "all" ? languageFilter : undefined,
      locationId: locationFilter !== "all" ? parseInt(locationFilter) : undefined,
      limit: 20,
    },
    { enabled: showSearch && searchQuery.length >= 2 }
  );
  
  // Record interaction mutation
  const recordInteraction = trpc.dashboard.recordInteraction.useMutation();
  
  const handleSort = (field: RecentCommSortField) => {
    if (sortField === field) {
      setSortDirection(prev => prev === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("desc");
    }
    setCurrentPage(1);
  };
  
  const handleOpenPatient = (patientId: number) => {
    // Record the interaction
    recordInteraction.mutate({
      patientId,
      interactionType: "patient_viewed",
    });
    navigate(`/patient-chat/${patientId}`);
  };
  
  // Determine which data to show
  const displayData = showSearch && searchQuery.length >= 2 ? searchResults : recentComm?.data;
  const totalItems = showSearch && searchQuery.length >= 2 ? (searchResults?.length || 0) : (recentComm?.total || 0);
  
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-blue-500" />
              Recent Communications
            </CardTitle>
            <CardDescription>Patients you've recently interacted with</CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSearch(!showSearch)}
          >
            <Search className="h-4 w-4 mr-2" />
            {showSearch ? "Hide Search" : "Search Patients"}
          </Button>
        </div>
        
        {/* Filters */}
        <div className="flex flex-wrap gap-3 mt-4">
          {showSearch && (
            <div className="flex-1 min-w-[200px]">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search all patients by name..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="pl-10"
                />
              </div>
            </div>
          )}
          
          <div className="w-[180px]">
            <Select value={languageFilter} onValueChange={(val) => {
              setLanguageFilter(val);
              setCurrentPage(1);
            }}>
              <SelectTrigger>
                <SelectValue placeholder="Language" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Languages</SelectItem>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="es">Spanish</SelectItem>
              </SelectContent>
            </Select>
          </div>
          
          <div className="w-[180px]">
            <Select value={locationFilter} onValueChange={(val) => {
              setLocationFilter(val);
              setCurrentPage(1);
            }}>
              <SelectTrigger>
                <MapPin className="h-4 w-4 mr-2 text-muted-foreground" />
                <SelectValue placeholder="Location" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Locations</SelectItem>
                {locations?.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id.toString()}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading || searchLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : displayData && displayData.length > 0 ? (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <RecentCommSortableHeader
                    label="Date of Birth"
                    field="dateOfBirth"
                    currentSort={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <RecentCommSortableHeader
                    label="Age"
                    field="age"
                    currentSort={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <RecentCommSortableHeader
                    label="Language"
                    field="language"
                    currentSort={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <TableHead>Default Location</TableHead>
                  <TableHead>Last Updated</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayData.map((patient: any) => (
                  <TableRow key={patient.id} className="cursor-pointer hover:bg-muted/50">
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
                    <TableCell>
                      {patient.location ? (
                        <div className="flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-muted-foreground" />
                          <span className="text-sm">{patient.location.name}</span>
                        </div>
                      ) : patient.defaultLocationId ? (
                        <div className="flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-muted-foreground" />
                          <span className="text-sm">
                            {locations?.find((l) => l.id === patient.defaultLocationId)?.name || "Unknown"}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-sm">Not set</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {patient.lastInteractionAt 
                        ? getRelativeTimeLA(patient.lastInteractionAt)
                        : getRelativeTimeLA(patient.updatedAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => handleOpenPatient(patient.id)}
                      >
                        <MessageSquare className="h-4 w-4 mr-1" />
                        Open
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <TablePagination
              currentPage={currentPage}
              pageSize={pageSize}
              totalItems={totalItems}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
            />
          </>
        ) : (
          <div className="text-center py-8 text-muted-foreground">
            <History className="h-12 w-12 mx-auto mb-3 text-gray-300" />
            <p>{showSearch && searchQuery ? "No patients found" : "No recent communications"}</p>
            <p className="text-sm mt-1">
              {showSearch && searchQuery 
                ? "Try adjusting your search or filters" 
                : "Patients you interact with will appear here"}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
