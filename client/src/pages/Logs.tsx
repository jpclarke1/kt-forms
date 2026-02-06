import { useState } from 'react';
import { trpc } from '@/lib/trpc';
import { usePermissions } from '@/hooks/usePermissions';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { 
  Users, 
  Calendar, 
  FileText, 
  Clock, 
  ChevronLeft, 
  ChevronRight,
  Filter,
  RefreshCw,
  User,
  Edit,
  Trash,
  Send,
  CheckCircle,
  AlertCircle,
  Search,
  Download,
  CalendarIcon,
  X
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar as CalendarComponent } from '@/components/ui/calendar';

import { 
  LogIn, 
  LogOut, 
  Eye, 
  Shield, 
  AlertOctagon,
  Server
} from 'lucide-react';

type EntityType = 'patient' | 'appointment' | 'form' | 'form_session' | 'auth' | 'system';
type ActionType = 'create' | 'update' | 'delete' | 'send' | 'complete' | 'status_change' | 'view' | 'login' | 'logout' | 'login_failed';

const ACTION_ICONS: Record<ActionType, React.ReactNode> = {
  create: <User className="h-4 w-4 text-green-500" />,
  update: <Edit className="h-4 w-4 text-blue-500" />,
  delete: <Trash className="h-4 w-4 text-red-500" />,
  send: <Send className="h-4 w-4 text-purple-500" />,
  complete: <CheckCircle className="h-4 w-4 text-emerald-500" />,
  status_change: <AlertCircle className="h-4 w-4 text-orange-500" />,
  view: <Eye className="h-4 w-4 text-blue-400" />,
  login: <LogIn className="h-4 w-4 text-green-600" />,
  logout: <LogOut className="h-4 w-4 text-gray-500" />,
  login_failed: <AlertOctagon className="h-4 w-4 text-red-600" />,
};

const ACTION_LABELS: Record<ActionType, string> = {
  create: 'Created',
  update: 'Updated',
  delete: 'Deleted',
  send: 'Sent',
  complete: 'Completed',
  status_change: 'Status Changed',
  view: 'Viewed',
  login: 'Logged In',
  logout: 'Logged Out',
  login_failed: 'Login Failed',
};

const ENTITY_LABELS: Record<EntityType, string> = {
  patient: 'Patient',
  appointment: 'Appointment',
  form: 'Form',
  form_session: 'Form Session',
  auth: 'Authentication',
  system: 'System',
};

function formatChanges(changesJson: string | null): React.ReactNode {
  if (!changesJson) return null;
  
  try {
    const changes = JSON.parse(changesJson);
    return (
      <div className="mt-2 space-y-1 text-sm">
        {Object.entries(changes).map(([field, value]: [string, any]) => (
          <div key={field} className="flex items-center gap-2">
            <span className="font-medium text-muted-foreground">{field}:</span>
            {value.old !== undefined && (
              <span className="text-red-600 line-through">{String(value.old)}</span>
            )}
            {value.old !== undefined && value.new !== undefined && (
              <span className="text-muted-foreground">→</span>
            )}
            {value.new !== undefined && (
              <span className="text-green-600">{String(value.new)}</span>
            )}
          </div>
        ))}
      </div>
    );
  } catch {
    return null;
  }
}

function formatMetadata(metadataJson: string | null, action?: string): string {
  if (!metadataJson) return '';
  
  try {
    const metadata = JSON.parse(metadataJson);
    // Handle auth events
    if (action === 'login_failed' && metadata.attemptedEmail) {
      return `Attempted: ${metadata.attemptedEmail}${metadata.reason ? ` (${metadata.reason})` : ''}`;
    }
    if (metadata.patientName) return metadata.patientName;
    if (metadata.event) {
      // Format event names nicely
      return metadata.event.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase());
    }
    return '';
  } catch {
    return '';
  }
}

function getEntityBadgeVariant(entityType: EntityType): "default" | "secondary" | "destructive" | "outline" {
  switch (entityType) {
    case 'auth':
      return 'secondary';
    case 'patient':
      return 'default';
    case 'form_session':
      return 'outline';
    default:
      return 'outline';
  }
}

function LogEntry({ log }: { log: any }) {
  const action = log.action as ActionType;
  const entityType = log.entityType as EntityType;
  const metadata = formatMetadata(log.metadata, action);
  
  // Parse metadata for additional info
  let ipAddress = log.ipAddress;
  let userAgent = log.userAgent;
  
  return (
    <div className="flex items-start gap-4 p-4 border-b last:border-b-0 hover:bg-muted/50 transition-colors">
      <div className="flex-shrink-0 mt-1">
        {ACTION_ICONS[action] || <AlertCircle className="h-4 w-4 text-gray-400" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant={getEntityBadgeVariant(entityType)} className="text-xs">
            {ENTITY_LABELS[entityType] || entityType}
          </Badge>
          <span className="font-medium">{ACTION_LABELS[action] || action}</span>
          {metadata && (
            <span className="text-muted-foreground">- {metadata}</span>
          )}
        </div>
        {formatChanges(log.changes)}
        <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground flex-wrap">
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {new Date(log.createdAt).toLocaleString()}
          </span>
          {log.userName && (
            <span className="flex items-center gap-1">
              <User className="h-3 w-3" />
              {log.userName}
            </span>
          )}
          {!log.userName && entityType !== 'auth' && (
            <span className="italic">System/Patient action</span>
          )}
          {ipAddress && (
            <span className="flex items-center gap-1">
              <Server className="h-3 w-3" />
              IP: {ipAddress}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function LogsTab({ 
  entityType, 
  title, 
  description, 
  icon: Icon,
  defaultAction,
  actionsFilter
}: { 
  entityType?: EntityType; 
  title: string; 
  description: string; 
  icon: React.ElementType;
  defaultAction?: ActionType;
  actionsFilter?: ActionType[];
}) {
  const [action, setAction] = useState<ActionType | 'all'>(defaultAction || 'all');
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  const limit = 50;
  
  const { data, isLoading, refetch } = trpc.auditLogs.list.useQuery({
    entityType,
    action: action === 'all' ? undefined : action,
    actions: action === 'all' && actionsFilter ? actionsFilter : undefined,
    limit,
    offset: page * limit,
    search: search || undefined,
    startDate: startDate?.toISOString(),
    endDate: endDate?.toISOString(),
  });
  
  const logs = data?.logs || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / limit);
  
  const handleSearch = () => {
    setSearch(searchInput);
    setPage(0);
  };
  
  const clearFilters = () => {
    setSearch('');
    setSearchInput('');
    setStartDate(undefined);
    setEndDate(undefined);
    setAction('all');
    setPage(0);
  };
  
  const exportToCsv = () => {
    if (!logs.length) return;
    
    const headers = ['Date', 'Entity Type', 'Action', 'User', 'Patient/Details', 'Changes'];
    const rows = logs.map(log => {
      const metadata = log.metadata ? JSON.parse(log.metadata) : {};
      const changes = log.changes ? JSON.parse(log.changes) : {};
      const changesStr = Object.entries(changes)
        .map(([k, v]: [string, any]) => `${k}: ${v.old || ''} → ${v.new || ''}`)
        .join('; ');
      return [
        new Date(log.createdAt).toLocaleString(),
        ENTITY_LABELS[log.entityType as EntityType] || log.entityType,
        ACTION_LABELS[log.action as ActionType] || log.action,
        log.userName || 'System/Patient',
        metadata.patientName || '',
        changesStr
      ];
    });
    
    const csvContent = [headers, ...rows]
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `audit-logs-${entityType || 'all'}-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  
  const hasActiveFilters = search || startDate || endDate || action !== 'all';
  
  return (
    <Card>
      <CardHeader className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon className="h-5 w-5 text-primary" />
            <div>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={exportToCsv} disabled={!logs.length}>
              <Download className="h-4 w-4 mr-2" />
              Export CSV
            </Button>
            <Button variant="outline" size="icon" onClick={() => refetch()}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </div>
        
        {/* Search and Filters Row */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Search Bar */}
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by patient name, user, or details..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="pl-9"
              />
            </div>
            <Button variant="secondary" size="sm" onClick={handleSearch}>
              Search
            </Button>
          </div>
          
          {/* Date Range Filters */}
          <div className="flex items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="w-[140px] justify-start">
                  <CalendarIcon className="h-4 w-4 mr-2" />
                  {startDate ? startDate.toLocaleDateString() : 'Start Date'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <CalendarComponent
                  mode="single"
                  selected={startDate}
                  onSelect={(date) => { setStartDate(date); setPage(0); }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
            <span className="text-muted-foreground">to</span>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="w-[140px] justify-start">
                  <CalendarIcon className="h-4 w-4 mr-2" />
                  {endDate ? endDate.toLocaleDateString() : 'End Date'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <CalendarComponent
                  mode="single"
                  selected={endDate}
                  onSelect={(date) => { setEndDate(date); setPage(0); }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
          
          {/* Action Filter */}
          <Select value={action} onValueChange={(v) => { setAction(v as ActionType | 'all'); setPage(0); }}>
            <SelectTrigger className="w-[150px]">
              <Filter className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Filter action" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Actions</SelectItem>
              {(!actionsFilter || actionsFilter.includes('create')) && <SelectItem value="create">Created</SelectItem>}
              {(!actionsFilter || actionsFilter.includes('update')) && <SelectItem value="update">Updated</SelectItem>}
              {(!actionsFilter || actionsFilter.includes('delete')) && <SelectItem value="delete">Deleted</SelectItem>}
              {(!actionsFilter || actionsFilter.includes('send')) && <SelectItem value="send">Sent</SelectItem>}
              {(!actionsFilter || actionsFilter.includes('complete')) && <SelectItem value="complete">Completed</SelectItem>}
              {(!actionsFilter || actionsFilter.includes('status_change')) && <SelectItem value="status_change">Status Changed</SelectItem>}
              {(!actionsFilter || actionsFilter.includes('view')) && <SelectItem value="view">Viewed (PHI Access)</SelectItem>}
              {(!actionsFilter || actionsFilter.includes('login')) && <SelectItem value="login">Logged In</SelectItem>}
              {(!actionsFilter || actionsFilter.includes('logout')) && <SelectItem value="logout">Logged Out</SelectItem>}
              {(!actionsFilter || actionsFilter.includes('login_failed')) && <SelectItem value="login_failed">Login Failed</SelectItem>}
            </SelectContent>
          </Select>
          
          {/* Clear Filters */}
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="h-4 w-4 mr-1" />
              Clear
            </Button>
          )}
        </div>
        
        {/* Active Filters Display */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Active filters:</span>
            {search && (
              <Badge variant="secondary" className="gap-1">
                Search: "{search}"
                <X className="h-3 w-3 cursor-pointer" onClick={() => { setSearch(''); setSearchInput(''); }} />
              </Badge>
            )}
            {startDate && (
              <Badge variant="secondary" className="gap-1">
                From: {startDate.toLocaleDateString()}
                <X className="h-3 w-3 cursor-pointer" onClick={() => setStartDate(undefined)} />
              </Badge>
            )}
            {endDate && (
              <Badge variant="secondary" className="gap-1">
                To: {endDate.toLocaleDateString()}
                <X className="h-3 w-3 cursor-pointer" onClick={() => setEndDate(undefined)} />
              </Badge>
            )}
            {action !== 'all' && (
              <Badge variant="secondary" className="gap-1">
                Action: {ACTION_LABELS[action]}
                <X className="h-3 w-3 cursor-pointer" onClick={() => setAction('all')} />
              </Badge>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : logs && logs.length > 0 ? (
          <>
            <ScrollArea className="h-[500px]">
              <div className="divide-y">
                {logs.map((log) => (
                  <LogEntry key={log.id} log={log} />
                ))}
              </div>
            </ScrollArea>
            <div className="flex items-center justify-between mt-4 pt-4 border-t">
              <div className="text-sm text-muted-foreground">
                Showing {page * limit + 1} - {Math.min(page * limit + logs.length, total)} of {total.toLocaleString()} entries
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">Page {page + 1} of {totalPages || 1}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(0)}
                    disabled={page === 0}
                  >
                    First
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(p => Math.max(0, p - 1))}
                    disabled={page === 0}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(p => p + 1)}
                    disabled={page >= totalPages - 1}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(totalPages - 1)}
                    disabled={page >= totalPages - 1}
                  >
                    Last
                  </Button>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <FileText className="h-12 w-12 mb-2 opacity-50" />
            <p>No logs found</p>
            <p className="text-sm">Actions will appear here as they occur</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function Logs() {
  const { hasPermission, isAdmin, isLoading: authLoading } = usePermissions();

  // Audit logs require settings.manage permission or legacy admin role
  const canViewAuditLogs = hasPermission('settings.manage') || isAdmin;

  if (authLoading) {
    return (
      <div className="p-6 flex items-center justify-center h-64">
        <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!canViewAuditLogs) {
    return (
      <div className="p-6 flex flex-col items-center justify-center h-64 text-muted-foreground">
        <AlertCircle className="h-12 w-12 mb-4" />
        <h2 className="text-xl font-semibold mb-2">Access Denied</h2>
        <p>You need admin permissions to view audit logs.</p>
      </div>
    );
  }
  
  return (
    <div className="p-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Audit Logs</h1>
          <p className="text-muted-foreground">
            Track all changes to patients, appointments, and forms
          </p>
        </div>
        
        <Tabs defaultValue="all" className="space-y-4">
          <TabsList className="flex-wrap">
            <TabsTrigger value="all" className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              All Logs
            </TabsTrigger>
            <TabsTrigger value="patients" className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              Patients
            </TabsTrigger>
            <TabsTrigger value="appointments" className="flex items-center gap-2">
              <Calendar className="h-4 w-4" />
              Appointments
            </TabsTrigger>
            <TabsTrigger value="forms" className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Forms
            </TabsTrigger>
            <TabsTrigger value="auth" className="flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Authentication
            </TabsTrigger>
            <TabsTrigger value="phi" className="flex items-center gap-2">
              <Eye className="h-4 w-4" />
              PHI Access
            </TabsTrigger>
          </TabsList>
          
          <TabsContent value="all">
            <LogsTab
              title="All Activity"
              description="View all system activity logs"
              icon={FileText}
            />
          </TabsContent>
          
          <TabsContent value="patients">
            <LogsTab
              entityType="patient"
              title="Patient Logs"
              description="Track patient creation, updates, and deactivation"
              icon={Users}
            />
          </TabsContent>
          
          <TabsContent value="appointments">
            <LogsTab
              entityType="appointment"
              title="Appointment Logs"
              description="Track appointment creation, updates, and form sending"
              icon={Calendar}
            />
          </TabsContent>
          
          <TabsContent value="forms">
            <LogsTab
              entityType="form_session"
              title="Form Logs"
              description="Track form status changes and completions"
              icon={FileText}
            />
          </TabsContent>
          
          <TabsContent value="auth">
            <LogsTab
              entityType="auth"
              title="Authentication Logs"
              description="Track login, logout, and failed login attempts"
              icon={Shield}
              actionsFilter={['login', 'logout', 'login_failed']}
            />
          </TabsContent>
          
          <TabsContent value="phi">
            <LogsTab
              title="PHI Access Logs"
              description="Track views of patient records and form data"
              icon={Eye}
              actionsFilter={['view']}
            />
          </TabsContent>
        </Tabs>
    </div>
  );
}
