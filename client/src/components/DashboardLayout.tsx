import { useAuth } from "@/_core/hooks/useAuth";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useIsMobile } from "@/hooks/useMobile";
import {
  LayoutDashboard,
  LogOut,
  PanelLeft,
  Users,
  FileText,
  Shield,
  ClipboardList,
  MapPin,
  FileStack,
  Settings,
  FolderOpen,
  Calendar,
  Package,
  FileUp,
  Send,
  ChevronRight,
  Files,
  Bot,
  ScrollText,
  MessageSquare,
  Download,
  Clock
} from "lucide-react";
import { CSSProperties, useEffect, useRef, useState, useMemo } from "react";
import { useLocation } from "wouter";
import { DashboardLayoutSkeleton } from './DashboardLayoutSkeleton';
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { trpc } from "@/lib/trpc";
import { usePermissions } from "@/hooks/usePermissions";

// Menu items with permission requirements
const menuItems = [
  { icon: LayoutDashboard, label: "Dashboard", path: "/", permission: null },
  { icon: Users, label: "Patients", path: "/patients", permission: "patients.view" },
  { icon: FileText, label: "Forms", path: "/forms", permission: "forms.view" },
  { icon: Send, label: "Send Documents", path: "/send-form-link", permission: "forms.send" },
  { icon: MessageSquare, label: "Text Notifications", path: "/text-notifications", permission: null, showBadge: true },
  { icon: Download, label: "Completed Forms", path: "/completed-forms", permission: "completed_forms.view" },
];

// User-only menu items (visible to users but NOT admins - for non-mapped forms download)
const userOnlyMenuItems = [
  { icon: FileStack, label: "Blank Forms", path: "/blank-forms", permission: null },
];

// Admin-only menu items (between Send Documents and Settings)
const adminOnlyMenuItems = [
  { icon: Bot, label: "Automations", path: "/automations" },
  { icon: ScrollText, label: "Logs", path: "/logs" },
];

// Settings menu item (always at the bottom before Document Management)
const settingsMenuItem = { icon: Settings, label: "Settings", path: "/settings", permission: "settings.view" };

// Document Management items - admin only (Documents and Form Packets)
const documentMenuItems = [
  { icon: FileUp, label: "Documents", path: "/documents", permission: "documents.view" },
  { icon: FolderOpen, label: "Form Packets", path: "/form-packets", permission: "form_packets.view" },
];

const SIDEBAR_WIDTH_KEY = "sidebar-width";
const DEFAULT_WIDTH = 260;
const MIN_WIDTH = 200;
const MAX_WIDTH = 400;

// Pacific Time Widget Component
function PacificTimeWidget({ isCollapsed }: { isCollapsed: boolean }) {
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 60000); // Update every minute (reduced from 1s to cut unnecessary re-renders)
    return () => clearInterval(timer);
  }, []);

  const formattedTime = currentTime.toLocaleTimeString('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });

  const formattedDate = currentTime.toLocaleDateString('en-US', {
    timeZone: 'America/Los_Angeles',
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  });

  // Determine if currently PST or PDT
  const tzAbbr = currentTime.toLocaleTimeString('en-US', {
    timeZone: 'America/Los_Angeles',
    timeZoneName: 'short'
  }).split(' ').pop();

  if (isCollapsed) {
    return (
      <div className="flex flex-col items-center py-2 px-1">
        <Clock className="h-4 w-4 text-primary/70 mb-1" />
        <span className="text-[10px] font-mono font-semibold text-foreground/80">
          {formattedTime.slice(0, 5)}
        </span>
      </div>
    );
  }

  return (
    <div className="mx-2 mb-2 p-3 rounded-lg bg-gradient-to-br from-primary/5 via-primary/10 to-primary/5 border border-primary/20">
      <div className="flex items-center gap-2 mb-1">
        <div className="p-1.5 rounded-md bg-primary/10">
          <Clock className="h-3.5 w-3.5 text-primary" />
        </div>
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
          Pacific Time
        </span>
        <span className="ml-auto text-[10px] font-medium text-primary/70 bg-primary/10 px-1.5 py-0.5 rounded">
          {tzAbbr}
        </span>
      </div>
      <div className="font-mono text-xl font-bold tracking-tight text-foreground">
        {formattedTime}
      </div>
      <div className="text-xs text-muted-foreground mt-0.5">
        {formattedDate}
      </div>
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH;
  });
  const { loading, user } = useAuth();

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, sidebarWidth.toString());
  }, [sidebarWidth]);

  if (loading) {
    return <DashboardLayoutSkeleton />
  }

  if (!user) {
    // Redirect to login page - this will handle Manus auth check
    window.location.href = "/login";
    return <DashboardLayoutSkeleton />;
  }

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": `${sidebarWidth}px`,
        } as CSSProperties
      }
    >
      <DashboardLayoutContent setSidebarWidth={setSidebarWidth}>
        {children}
      </DashboardLayoutContent>
    </SidebarProvider>
  );
}

type DashboardLayoutContentProps = {
  children: React.ReactNode;
  setSidebarWidth: (width: number) => void;
};

function DashboardLayoutContent({
  children,
  setSidebarWidth,
}: DashboardLayoutContentProps) {
  const { user, logout } = useAuth();
  const [location, setLocation] = useLocation();
  const { state, toggleSidebar } = useSidebar();
  const isCollapsed = state === "collapsed";
  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const { hasPermission, isAdmin, isLoading: permissionsLoading } = usePermissions();

  // Get notification count for badge
  const { data: notificationCount } = trpc.notifications.count.useQuery(undefined, {
    refetchInterval: 120000, // Refresh every 2 minutes (reduced from 30s to cut Vercel costs)
    refetchIntervalInBackground: false, // Stop polling when tab is hidden
  });

  // Filter menu items based on permissions
  const filteredMenuItems = menuItems.filter(item =>
    item.permission === null || hasPermission(item.permission)
  );
  // Admin-only menu items (Automations, Logs)
  const filteredAdminOnlyItems = isAdmin ? adminOnlyMenuItems : [];
  // User-only menu items (Blank Forms - visible to users but NOT admins)
  const filteredUserOnlyItems = !isAdmin ? userOnlyMenuItems : [];
  // Settings item - check permission
  const showSettings = hasPermission(settingsMenuItem.permission || '');
  // Document Management - filter by permission
  const filteredDocMenuItems = documentMenuItems.filter(item =>
    hasPermission(item.permission)
  );
  
  const activeMenuItem = filteredMenuItems.find(item => item.path === location)
    || filteredAdminOnlyItems.find(item => item.path === location)
    || filteredUserOnlyItems.find(item => item.path === location)
    || (location === settingsMenuItem.path ? settingsMenuItem : null);
  
  // Check if current location is in document management section
  const isDocumentManagementActive = filteredDocMenuItems.some(item => location === item.path);
  const [docMenuOpen, setDocMenuOpen] = useState(isDocumentManagementActive);



  // Auto-expand document menu when navigating to a document management page
  useEffect(() => {
    if (isDocumentManagementActive && !docMenuOpen) {
      setDocMenuOpen(true);
    }
  }, [isDocumentManagementActive]);

  useEffect(() => {
    if (isCollapsed) {
      setIsResizing(false);
    }
  }, [isCollapsed]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;

      const sidebarLeft = sidebarRef.current?.getBoundingClientRect().left ?? 0;
      const newWidth = e.clientX - sidebarLeft;
      if (newWidth >= MIN_WIDTH && newWidth <= MAX_WIDTH) {
        setSidebarWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing, setSidebarWidth]);

  return (
    <>
      <Sidebar ref={sidebarRef} collapsible="icon">
        <SidebarHeader className={`border-b border-border ${isCollapsed ? 'py-3 px-1' : 'p-4'}`}>
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
            <img 
              src="/kids-teens-logo.png" 
              alt="Kids & Teens" 
              className={`object-contain transition-all duration-200 ${isCollapsed ? 'h-10 w-10' : 'h-10 w-10'}`} 
            />
            {!isCollapsed && (
              <div className="flex flex-col">
                <span className="font-bold text-xl leading-tight tracking-tight">
                  <span className="bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">Mod</span>
                  <span className="text-foreground">ulo</span>
                </span>
                <span className="text-[10px] text-muted-foreground font-medium tracking-wide">A Kids & Teens Product</span>
              </div>
            )}
          </div>
        </SidebarHeader>

        <SidebarContent className="px-2 py-4">
          <SidebarMenu>
            {/* Main menu items (Dashboard, Patients, Forms, Send Documents, Text Notifications) */}
            {filteredMenuItems.map((item) => (
              <SidebarMenuItem key={item.path}>
                <SidebarMenuButton
                  onClick={() => setLocation(item.path)}
                  isActive={location === item.path}
                  tooltip={item.label}
                >
                  <item.icon className="h-4 w-4" />
                  <span className="flex-1">{item.label}</span>
                  {'showBadge' in item && item.showBadge && notificationCount && notificationCount > 0 && (
                    <Badge variant="destructive" className="ml-auto h-5 min-w-[20px] px-1.5 text-xs">
                      {notificationCount > 99 ? '99+' : notificationCount}
                    </Badge>
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
            
            {/* Admin-only items (Automations, Logs) - between Send Documents and Settings */}
            {filteredAdminOnlyItems.map((item) => (
              <SidebarMenuItem key={item.path}>
                <SidebarMenuButton
                  onClick={() => setLocation(item.path)}
                  isActive={location === item.path}
                  tooltip={item.label}
                >
                  <item.icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}

            {/* User-only items (Blank Forms - visible to users but NOT admins) */}
            {filteredUserOnlyItems.map((item) => (
              <SidebarMenuItem key={item.path}>
                <SidebarMenuButton
                  onClick={() => setLocation(item.path)}
                  isActive={location === item.path}
                  tooltip={item.label}
                >
                  <item.icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}

            {/* Settings */}
            {showSettings && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={() => setLocation(settingsMenuItem.path)}
                  isActive={location === settingsMenuItem.path}
                  tooltip={settingsMenuItem.label}
                >
                  <settingsMenuItem.icon className="h-4 w-4" />
                  <span>{settingsMenuItem.label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
            
            {/* Document Management Collapsible Menu */}
            {filteredDocMenuItems.length > 0 && (
              <Collapsible
                open={docMenuOpen}
                onOpenChange={setDocMenuOpen}
                className="group/collapsible"
              >
                <SidebarMenuItem>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton
                      tooltip="Document Management"
                      isActive={isDocumentManagementActive}
                    >
                      <Files className="h-4 w-4" />
                      <span className="truncate">Document Management</span>
                      <ChevronRight className={`ml-auto h-4 w-4 shrink-0 transition-transform duration-200 ${docMenuOpen ? 'rotate-90' : ''}`} />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {filteredDocMenuItems.map((item) => (
                        <SidebarMenuSubItem key={item.path}>
                          <SidebarMenuSubButton
                            onClick={() => setLocation(item.path)}
                            isActive={location === item.path}
                          >
                            <item.icon className="h-4 w-4" />
                            <span>{item.label}</span>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </Collapsible>
            )}
          </SidebarMenu>
        </SidebarContent>

        {/* Pacific Time Widget */}
        <PacificTimeWidget isCollapsed={isCollapsed} />

        <SidebarFooter className="p-2 border-t border-border">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="w-full justify-start gap-2 px-2"
              >
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="bg-primary/10 text-primary">
                    {user?.name?.[0]?.toUpperCase() || user?.email?.[0]?.toUpperCase() || "U"}
                  </AvatarFallback>
                </Avatar>
                {!isCollapsed && (
                  <div className="flex flex-col items-start text-left overflow-hidden">
                    <span className="text-sm font-medium truncate w-full">
                      {user?.name || user?.email || "User"}
                    </span>
                    <span className="text-xs text-muted-foreground truncate w-full">
                      {user?.email || ""}
                    </span>
                  </div>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={logout} className="text-destructive focus:text-destructive">
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarFooter>

        {/* Resize handle */}
        {!isCollapsed && !isMobile && (
          <div
            className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-primary/20 transition-colors"
            onMouseDown={() => setIsResizing(true)}
          />
        )}
      </Sidebar>

      <SidebarInset>
        <header className="flex h-14 items-center gap-4 border-b bg-background px-4 lg:px-6">
          <SidebarTrigger>
            <PanelLeft className="h-5 w-5" />
          </SidebarTrigger>
          <div className="flex-1">
            <h1 className="text-lg font-semibold">
              {activeMenuItem?.label || 
               filteredDocMenuItems.find(item => item.path === location)?.label || 
               "Modulo"}
            </h1>
          </div>
        </header>
        <main className="flex-1 flex flex-col overflow-auto">{children}</main>
      </SidebarInset>
    </>
  );
}
