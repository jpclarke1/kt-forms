import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Dashboard from "./pages/Dashboard";
import Patients from "./pages/Patients";
import PatientDetail from "./pages/PatientDetail";
import Forms from "./pages/Forms";

import Settings from "./pages/Settings";
import DashboardLayout from "./components/DashboardLayout";
// Document Management System
import DocumentManager from "./pages/DocumentManager";
import FormFieldMapper from "./pages/FormFieldMapper";
import FormPackets from "./pages/FormPackets";
import PatientFormFill from "./pages/PatientFormFill";
import SendFormLink from "./pages/SendFormLink";
import CompletedForms from "./pages/CompletedForms";
import UnmappedForms from "./pages/UnmappedForms";
import LocationSchedule from "./pages/LocationSchedule";
import PatientChat from "./pages/PatientChat";
import TextNotifications from "./pages/TextNotifications";
import Automations from "./pages/Automations";
import Logs from "./pages/Logs";
import Kiosk from "./pages/Kiosk";
import Diagnostic from "./pages/Diagnostic";
import Dev from "./pages/Dev";
// Standalone Auth Pages
import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import InviteRegister from "./pages/InviteRegister";
// UserManagement and RoleManagement are now in Settings tab

function Router() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/patients" component={Patients} />
      <Route path="/patients/:id" component={PatientDetail} />
      <Route path="/patient-chat/:id" component={PatientChat} />
      <Route path="/text-notifications" component={TextNotifications} />
      <Route path="/forms" component={Forms} />

      <Route path="/settings" component={Settings} />
      {/* Document Management System */}
      <Route path="/documents" component={DocumentManager} />
      <Route path="/documents/:id/fields" component={FormFieldMapper} />
      <Route path="/form-packets" component={FormPackets} />
      <Route path="/send-form-link" component={SendFormLink} />
      <Route path="/completed-forms" component={CompletedForms} />
      <Route path="/blank-forms" component={UnmappedForms} />
      <Route path="/location-schedule/:id" component={LocationSchedule} />
      <Route path="/automations" component={Automations} />
      <Route path="/logs" component={Logs} />
      <Route path="/diagnostic" component={Diagnostic} />
      <Route path="/dev" component={Dev} />
      {/* User and Role management moved to Settings > Users & Roles tab */}
      {/* Patient Form Filling (public route - no auth required) */}
      <Route path="/forms/:token" component={PatientFormFill} />
      {/* Kiosk mode - tablet optimized patient check-in */}
      <Route path="/kiosk" component={Kiosk} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

// Auth routes that don't require login
function AuthRouter() {
  return (
    <Switch>
      <Route path="/login" component={Login} />
      <Route path="/register" component={Register} />
      <Route path="/forgot-password" component={ForgotPassword} />
      <Route path="/reset-password" component={ResetPassword} />
      {/* Invite registration - public route with token in path */}
      <Route path="/invite/:token" component={InviteRegister} />
      {/* Patient Form Filling (public route - no auth required) */}
      <Route path="/forms/:token" component={PatientFormFill} />
      {/* Kiosk mode - tablet optimized patient check-in */}
      <Route path="/kiosk" component={Kiosk} />
    </Switch>
  );
}

// Wrapper to conditionally show DashboardLayout
function AppContent() {
  const [location] = useLocation();
  
  // Public routes that don't require authentication
  const publicRoutes = ['/login', '/register', '/forgot-password', '/reset-password', '/invite/', '/kiosk'];
  const isAuthRoute = publicRoutes.some(route => location.startsWith(route));
  
  // Check if current path is a public form filling route
  const isPublicFormRoute = location.startsWith('/forms/') && 
                            location.split('/').length === 3;
  
  // Check if current path is the document field mapper (full-page editor)
  const isFieldMapperRoute = /^\/documents\/\d+\/fields/.test(location);
  
  // Show auth pages without dashboard layout
  if (isAuthRoute) {
    return <AuthRouter />;
  }
  
  // Show public form routes without dashboard layout
  if (isPublicFormRoute) {
    return <Router />;
  }
  
  // Show kiosk without dashboard layout
  if (location.startsWith('/kiosk')) {
    return <Router />;
  }
  
  // Show field mapper without dashboard layout (full-page editor)
  if (isFieldMapperRoute) {
    return <Router />;
  }
  
  return (
    <DashboardLayout>
      <Router />
    </DashboardLayout>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <AppContent />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
