import { useAuth } from "@/_core/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { 
  Settings as SettingsIcon,
  MessageSquare,
  FileText,
  CheckCircle2,
  XCircle,
  Send,
  Loader2,
  RefreshCw,
  Phone,
  AlertTriangle,
  Link,
  Unlink,
  MapPin,
  Plus,
  Building2,
  Search,
  Calendar,
  Trash2,
  Edit,
  MoreHorizontal,
  ArrowUp,
  ArrowDown,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle,
  AlertCircle,
  Image,
  Palette,
  Globe,
  Mail,
  Eye,
  Shield,
  Lock,
  Key,
  Activity,
  UserCheck,
  LogIn,
  LogOut,
  AlertOctagon,
  Monitor,
  Tablet,
  BarChart3,
  TrendingUp,
  Clock,
  Users,
  Power,
  Smartphone,
  Languages
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { formatDateTimeLA, formatDateDisplayLA } from "@shared/dateUtils";

// Clinic Configuration Component
// Available placeholders for message templates
const MESSAGE_PLACEHOLDERS = [
  { key: '[patient_name]', description: 'Full patient name' },
  { key: '[patient_first_name]', description: 'Patient first name only' },
  { key: '[appointment_date]', description: 'Appointment date' },
  { key: '[appointment_time]', description: 'Appointment time' },
  { key: '[location]', description: 'Appointment location name' },
  { key: '[location_address]', description: 'Appointment location address' },
  { key: '[form_link]', description: 'Link to complete forms' },
  { key: '[clinic_name]', description: 'Your clinic name' },
  { key: '[clinic_phone]', description: 'Your clinic phone number' },
  { key: '[clinic_email]', description: 'Your clinic email' },
];

function ClinicConfigurationTab() {
  const [clinicName, setClinicName] = useState("");
  const [clinicPhone, setClinicPhone] = useState("");
  const [clinicEmail, setClinicEmail] = useState("");
  // Branding fields
  const [clinicLogoUrl, setClinicLogoUrl] = useState("");
  const [clinicPrimaryColor, setClinicPrimaryColor] = useState("#2563eb");
  const [clinicAddress, setClinicAddress] = useState("");
  const [clinicWebsite, setClinicWebsite] = useState("");
  // SMS templates
  const [formsMessageEn, setFormsMessageEn] = useState("");
  const [formsMessageEs, setFormsMessageEs] = useState("");
  // Email templates
  const [emailSubjectEn, setEmailSubjectEn] = useState("");
  const [emailSubjectEs, setEmailSubjectEs] = useState("");
  const [emailTemplateEn, setEmailTemplateEn] = useState("");
  const [emailTemplateEs, setEmailTemplateEs] = useState("");
  // Logo upload state
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  
  const [previewLanguage, setPreviewLanguage] = useState<'en' | 'es'>('en');
  const [previewType, setPreviewType] = useState<'sms' | 'email'>('sms');
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const utils = trpc.useUtils();
  const { data: clinicSettings } = trpc.clinicSettings.get.useQuery();
  
  // Preview query for the current template
  const currentTemplate = previewType === 'sms' 
    ? (previewLanguage === 'en' ? formsMessageEn : formsMessageEs)
    : (previewLanguage === 'en' ? emailTemplateEn : emailTemplateEs);
  const currentSubject = previewLanguage === 'en' ? emailSubjectEn : emailSubjectEs;
  const { data: previewData } = trpc.clinicSettings.previewTemplate.useQuery(
    { template: currentTemplate, language: previewLanguage, type: previewType },
    { enabled: !!currentTemplate }
  );
  const { data: subjectPreviewData } = trpc.clinicSettings.previewTemplate.useQuery(
    { template: currentSubject, language: previewLanguage, type: 'email' },
    { enabled: !!currentSubject && previewType === 'email' }
  );

  useEffect(() => {
    if (clinicSettings) {
      setClinicName(clinicSettings.clinicName);
      setClinicPhone(clinicSettings.clinicPhoneNumber);
      setClinicEmail(clinicSettings.clinicEmail || '');
      // Branding fields
      setClinicLogoUrl(clinicSettings.clinicLogoUrl || '');
      setClinicPrimaryColor(clinicSettings.clinicPrimaryColor || '#2563eb');
      setClinicAddress(clinicSettings.clinicAddress || '');
      setClinicWebsite(clinicSettings.clinicWebsite || '');
      // SMS templates
      setFormsMessageEn(clinicSettings.formsMessageTemplateEn || '');
      setFormsMessageEs(clinicSettings.formsMessageTemplateEs || '');
      // Email templates
      setEmailSubjectEn(clinicSettings.formsEmailSubjectEn || '');
      setEmailSubjectEs(clinicSettings.formsEmailSubjectEs || '');
      setEmailTemplateEn(clinicSettings.formsEmailTemplateEn || '');
      setEmailTemplateEs(clinicSettings.formsEmailTemplateEs || '');
      setIsLoading(false);
    }
  }, [clinicSettings]);

  const updateClinicSettings = trpc.clinicSettings.update.useMutation({
    onSuccess: () => {
      toast.success("Clinic settings updated successfully");
      utils.clinicSettings.get.invalidate();
      setIsSaving(false);
    },
    onError: (error) => {
      toast.error(error.message);
      setIsSaving(false);
    },
  });

  const handleSave = async () => {
    if (!clinicName.trim() || !clinicPhone.trim()) {
      toast.error("Please fill in clinic name and phone number");
      return;
    }
    setIsSaving(true);
    updateClinicSettings.mutate({
      clinicName: clinicName.trim(),
      clinicPhoneNumber: clinicPhone.trim(),
      clinicEmail: clinicEmail.trim() || undefined,
      // Branding fields
      clinicLogoUrl: clinicLogoUrl.trim() || undefined,
      clinicPrimaryColor: clinicPrimaryColor.trim() || undefined,
      clinicAddress: clinicAddress.trim() || undefined,
      clinicWebsite: clinicWebsite.trim() || undefined,
      // SMS templates
      formsMessageTemplateEn: formsMessageEn.trim(),
      formsMessageTemplateEs: formsMessageEs.trim(),
      // Email templates
      formsEmailSubjectEn: emailSubjectEn.trim(),
      formsEmailSubjectEs: emailSubjectEs.trim(),
      formsEmailTemplateEn: emailTemplateEn.trim(),
      formsEmailTemplateEs: emailTemplateEs.trim(),
    });
  };

  // Handle logo upload
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    // Validate file size (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Image must be less than 2MB');
      return;
    }

    setIsUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', 'clinic-branding');

      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        throw new Error('Upload failed');
      }

      const data = await response.json();
      setClinicLogoUrl(data.url);
      toast.success('Logo uploaded successfully');
    } catch (error) {
      console.error('Logo upload error:', error);
      toast.error('Failed to upload logo');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const insertPlaceholder = (placeholder: string, target: 'sms-en' | 'sms-es' | 'email-subject-en' | 'email-subject-es' | 'email-body-en' | 'email-body-es') => {
    switch (target) {
      case 'sms-en': setFormsMessageEn(prev => prev + placeholder); break;
      case 'sms-es': setFormsMessageEs(prev => prev + placeholder); break;
      case 'email-subject-en': setEmailSubjectEn(prev => prev + placeholder); break;
      case 'email-subject-es': setEmailSubjectEs(prev => prev + placeholder); break;
      case 'email-body-en': setEmailTemplateEn(prev => prev + placeholder); break;
      case 'email-body-es': setEmailTemplateEs(prev => prev + placeholder); break;
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Clinic Information</CardTitle>
          <CardDescription>Configure your clinic details</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Clinic Information Card */}
      <Card>
        <CardHeader>
          <CardTitle>Clinic Information</CardTitle>
          <CardDescription>
            Update your clinic name and phone number. These values will be used in automated messages and templates.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="clinic-name">Clinic Name</Label>
              <Input
                id="clinic-name"
                placeholder="e.g., Modulo Pediatrics"
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Used in templates as [clinic_name]
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="clinic-phone">Clinic Phone Number</Label>
              <Input
                id="clinic-phone"
                placeholder="e.g., (626) 555-0100"
                value={clinicPhone}
                onChange={(e) => setClinicPhone(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Used in templates as [clinic_phone]
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="clinic-email">Clinic Email (Optional)</Label>
            <Input
              id="clinic-email"
              type="email"
              placeholder="e.g., info@clinic.com"
              value={clinicEmail}
              onChange={(e) => setClinicEmail(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Used in templates as [clinic_email] and as the reply-to address for emails
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Email Branding Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Palette className="h-5 w-5" />
            Email Branding
          </CardTitle>
          <CardDescription>
            Customize the look and feel of your emails with your clinic logo, colors, and contact information.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Logo Upload */}
          <div className="space-y-4">
            <Label className="flex items-center gap-2">
              <Image className="h-4 w-4" />
              Clinic Logo
            </Label>
            <div className="flex items-start gap-4">
              {/* Logo Preview */}
              <div className="w-32 h-32 border-2 border-dashed rounded-lg flex items-center justify-center bg-muted/50 overflow-hidden">
                {clinicLogoUrl ? (
                  <img 
                    src={clinicLogoUrl} 
                    alt="Clinic Logo" 
                    className="max-w-full max-h-full object-contain"
                  />
                ) : (
                  <div className="text-center text-muted-foreground">
                    <Image className="h-8 w-8 mx-auto mb-1 opacity-50" />
                    <span className="text-xs">No logo</span>
                  </div>
                )}
              </div>
              <div className="flex-1 space-y-2">
                <input
                  type="file"
                  ref={logoInputRef}
                  onChange={handleLogoUpload}
                  accept="image/*"
                  className="hidden"
                />
                <Button
                  variant="outline"
                  onClick={() => logoInputRef.current?.click()}
                  disabled={isUploadingLogo}
                >
                  {isUploadingLogo ? (
                    <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Uploading...</>
                  ) : (
                    <><Upload className="h-4 w-4 mr-2" />Upload Logo</>
                  )}
                </Button>
                <p className="text-xs text-muted-foreground">
                  Recommended: PNG or SVG, max 2MB. Will appear in email header.
                </p>
                {clinicLogoUrl && (
                  <div className="space-y-1">
                    <Label htmlFor="logo-url" className="text-xs">Or enter URL directly:</Label>
                    <Input
                      id="logo-url"
                      placeholder="https://example.com/logo.png"
                      value={clinicLogoUrl}
                      onChange={(e) => setClinicLogoUrl(e.target.value)}
                      className="text-xs"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Brand Color */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="primary-color" className="flex items-center gap-2">
                <Palette className="h-4 w-4" />
                Brand Color
              </Label>
              <div className="flex gap-2">
                <input
                  type="color"
                  id="primary-color"
                  value={clinicPrimaryColor}
                  onChange={(e) => setClinicPrimaryColor(e.target.value)}
                  className="w-12 h-10 rounded border cursor-pointer"
                />
                <Input
                  value={clinicPrimaryColor}
                  onChange={(e) => setClinicPrimaryColor(e.target.value)}
                  placeholder="#2563eb"
                  className="flex-1 font-mono"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Used for email header background and buttons
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="clinic-website" className="flex items-center gap-2">
                <Globe className="h-4 w-4" />
                Website (Optional)
              </Label>
              <Input
                id="clinic-website"
                placeholder="https://www.yourclinic.com"
                value={clinicWebsite}
                onChange={(e) => setClinicWebsite(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Linked in email footer
              </p>
            </div>
          </div>

          {/* Clinic Address */}
          <div className="space-y-2">
            <Label htmlFor="clinic-address" className="flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              Clinic Address (Optional)
            </Label>
            <Textarea
              id="clinic-address"
              placeholder="123 Main Street\nSuite 100\nLos Angeles, CA 90001"
              value={clinicAddress}
              onChange={(e) => setClinicAddress(e.target.value)}
              rows={3}
            />
            <p className="text-xs text-muted-foreground">
              Displayed in email footer. Use line breaks for formatting.
            </p>
          </div>

          {/* Email Preview */}
          <div className="border rounded-lg overflow-hidden">
            <div className="bg-muted px-4 py-2 border-b flex items-center gap-2">
              <Eye className="h-4 w-4" />
              <span className="text-sm font-medium">Email Preview</span>
            </div>
            <div className="bg-gray-100 p-4">
              {/* Email Container */}
              <div className="max-w-lg mx-auto bg-white rounded-lg shadow-sm overflow-hidden">
                {/* Header */}
                <div 
                  className="p-6 text-center"
                  style={{ backgroundColor: clinicPrimaryColor }}
                >
                  {clinicLogoUrl ? (
                    <img 
                      src={clinicLogoUrl} 
                      alt="Logo" 
                      className="h-12 mx-auto object-contain"
                      style={{ filter: 'brightness(0) invert(1)' }}
                    />
                  ) : (
                    <span className="text-white text-xl font-bold">{clinicName || 'Your Clinic'}</span>
                  )}
                </div>
                {/* Body Preview */}
                <div className="p-6">
                  <p className="text-gray-600 text-sm">Dear Patient Name,</p>
                  <p className="text-gray-600 text-sm mt-2">Your email content will appear here...</p>
                  <div className="mt-4">
                    <span 
                      className="inline-block px-4 py-2 rounded text-white text-sm"
                      style={{ backgroundColor: clinicPrimaryColor }}
                    >
                      Complete Forms
                    </span>
                  </div>
                </div>
                {/* Footer */}
                <div className="bg-gray-50 p-4 text-center text-xs text-gray-500 border-t">
                  <p className="font-medium">{clinicName || 'Your Clinic'}</p>
                  {clinicAddress && (
                    <p className="whitespace-pre-line mt-1">{clinicAddress}</p>
                  )}
                  <p className="mt-1">
                    {clinicPhone && <span>{clinicPhone}</span>}
                    {clinicPhone && clinicEmail && <span> • </span>}
                    {clinicEmail && <span>{clinicEmail}</span>}
                  </p>
                  {clinicWebsite && (
                    <p className="mt-1 text-blue-600">{clinicWebsite}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SMS Message Template Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            SMS Message Template
          </CardTitle>
          <CardDescription>
            Customize the SMS message sent to patients when you send them forms to complete.
            Use placeholders to personalize the message.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Available Placeholders */}
          <div className="p-4 bg-muted rounded-lg">
            <p className="text-sm font-medium mb-2">Available Placeholders:</p>
            <div className="flex flex-wrap gap-2">
              {MESSAGE_PLACEHOLDERS.map((p) => (
                <Badge 
                  key={p.key} 
                  variant="secondary" 
                  className="cursor-pointer hover:bg-primary hover:text-primary-foreground transition-colors"
                  onClick={() => insertPlaceholder(p.key, previewLanguage === 'en' ? 'sms-en' : 'sms-es')}
                  title={p.description}
                >
                  {p.key}
                </Badge>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Click a placeholder to insert it into the current template
            </p>
          </div>

          {/* English Template */}
          <div className="space-y-2">
            <Label htmlFor="forms-message-en" className="flex items-center gap-2">
              English Template
              <Badge variant="outline">EN</Badge>
            </Label>
            <Textarea
              id="forms-message-en"
              placeholder="Hi [patient_name], please complete your medical forms before your appointment..."
              value={formsMessageEn}
              onChange={(e) => setFormsMessageEn(e.target.value)}
              rows={4}
              className="font-mono text-sm"
            />
          </div>

          {/* Spanish Template */}
          <div className="space-y-2">
            <Label htmlFor="forms-message-es" className="flex items-center gap-2">
              Spanish Template
              <Badge variant="outline">ES</Badge>
            </Label>
            <Textarea
              id="forms-message-es"
              placeholder="Hola [patient_name], por favor complete sus formularios médicos antes de su cita..."
              value={formsMessageEs}
              onChange={(e) => setFormsMessageEs(e.target.value)}
              rows={4}
              className="font-mono text-sm"
            />
          </div>
        </CardContent>
      </Card>

      {/* Email Template Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Email Template
          </CardTitle>
          <CardDescription>
            Customize the email sent to patients when you send them forms to complete.
            Use placeholders to personalize the message.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Available Placeholders */}
          <div className="p-4 bg-muted rounded-lg">
            <p className="text-sm font-medium mb-2">Available Placeholders:</p>
            <div className="flex flex-wrap gap-2">
              {MESSAGE_PLACEHOLDERS.map((p) => (
                <Badge 
                  key={p.key} 
                  variant="secondary" 
                  className="cursor-pointer hover:bg-primary hover:text-primary-foreground transition-colors"
                  onClick={() => insertPlaceholder(p.key, previewLanguage === 'en' ? 'email-body-en' : 'email-body-es')}
                  title={p.description}
                >
                  {p.key}
                </Badge>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Click a placeholder to insert it into the current template
            </p>
          </div>

          {/* English Email Template */}
          <div className="space-y-4 p-4 border rounded-lg">
            <div className="flex items-center gap-2">
              <Badge variant="outline">EN</Badge>
              <span className="text-sm font-medium">English Email</span>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email-subject-en">Subject Line</Label>
              <Input
                id="email-subject-en"
                placeholder="[clinic_name] - Please Complete Your Medical Forms"
                value={emailSubjectEn}
                onChange={(e) => setEmailSubjectEn(e.target.value)}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email-body-en">Email Body</Label>
              <Textarea
                id="email-body-en"
                placeholder="Dear [patient_name],\n\nYou have an upcoming appointment..."
                value={emailTemplateEn}
                onChange={(e) => setEmailTemplateEn(e.target.value)}
                rows={8}
                className="font-mono text-sm"
              />
            </div>
          </div>

          {/* Spanish Email Template */}
          <div className="space-y-4 p-4 border rounded-lg">
            <div className="flex items-center gap-2">
              <Badge variant="outline">ES</Badge>
              <span className="text-sm font-medium">Spanish Email</span>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email-subject-es">Subject Line</Label>
              <Input
                id="email-subject-es"
                placeholder="[clinic_name] - Por Favor Complete Sus Formularios Médicos"
                value={emailSubjectEs}
                onChange={(e) => setEmailSubjectEs(e.target.value)}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email-body-es">Email Body</Label>
              <Textarea
                id="email-body-es"
                placeholder="Estimado/a [patient_name],\n\nTiene una cita próxima..."
                value={emailTemplateEs}
                onChange={(e) => setEmailTemplateEs(e.target.value)}
                rows={8}
                className="font-mono text-sm"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Preview Section Card */}
      <Card>
        <CardHeader>
          <CardTitle>Template Preview</CardTitle>
          <CardDescription>
            Preview how your messages will appear with sample data filled in.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="flex gap-2">
              <Button
                variant={previewType === 'sms' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setPreviewType('sms')}
              >
                <MessageSquare className="h-4 w-4 mr-1" />
                SMS
              </Button>
              <Button
                variant={previewType === 'email' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setPreviewType('email')}
              >
                <FileText className="h-4 w-4 mr-1" />
                Email
              </Button>
            </div>
            <div className="flex gap-2">
              <Button
                variant={previewLanguage === 'en' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setPreviewLanguage('en')}
              >
                English
              </Button>
              <Button
                variant={previewLanguage === 'es' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setPreviewLanguage('es')}
              >
                Spanish
              </Button>
            </div>
          </div>
          
          <div className="bg-muted/50 rounded-lg p-4 space-y-3">
            {previewType === 'email' && (
              <div className="border-b pb-2">
                <p className="text-xs text-muted-foreground">Subject:</p>
                <p className="text-sm font-medium">
                  {subjectPreviewData?.preview || currentSubject || 'Enter a subject above'}
                </p>
              </div>
            )}
            <div>
              {previewType === 'email' && <p className="text-xs text-muted-foreground mb-1">Body:</p>}
              <p className="text-sm whitespace-pre-wrap">
                {previewData?.preview || currentTemplate || 'Enter a template above to see preview'}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Save Button */}
      <Button
        onClick={handleSave}
        disabled={isSaving}
        className="w-full"
        size="lg"
      >
        {isSaving ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Saving...
          </>
        ) : (
          "Save All Settings"
        )}
      </Button>
    </div>
  );
}

export default function Settings() {
  const { user, loading: authLoading } = useAuth();
  const [location] = useLocation();
  
  // Integration state
  const [testPhone, setTestPhone] = useState("");
  const [testMessage, setTestMessage] = useState("This is a test message from your Modulo system.");
  // SignNow removed - using internal document system
  const [isRefreshingGoto, setIsRefreshingGoto] = useState(false);

  // Visit Types state
  const [createVisitTypeDialogOpen, setCreateVisitTypeDialogOpen] = useState(false);
  const [editVisitTypeDialogOpen, setEditVisitTypeDialogOpen] = useState(false);
  const [selectedVisitType, setSelectedVisitType] = useState<any>(null);
  const [visitTypeFormData, setVisitTypeFormData] = useState({
    code: "",
    name: "",
    description: "",
    category: "well_visit" as "well_visit" | "sick_visit" | "follow_up" | "shot_visit" | "telehealth" | "other" | "no_forms",
    sortOrder: 0,
  });

  // Locations state
  const [searchQuery, setSearchQuery] = useState("");
  const [addLocationDialogOpen, setAddLocationDialogOpen] = useState(false);
  const [editLocationDialogOpen, setEditLocationDialogOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<{
    id: number;
    name: string;
    address: string;
    city: string;
    state: string;
    zipCode: string;
  } | null>(null);
  const [newLocation, setNewLocation] = useState({
    name: "",
    address: "",
    city: "",
    state: "",
    zipCode: "",
  });

  const utils = trpc.useUtils();

  // Check for OAuth callback results in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gotoSuccess = params.get('goto_success');
    const gotoError = params.get('goto_error');
    
    if (gotoSuccess === 'true') {
      toast.success('Successfully connected to GoTo!');
      window.history.replaceState({}, '', '/settings');
    } else if (gotoError) {
      toast.error(`GoTo connection failed: ${decodeURIComponent(gotoError)}`);
      window.history.replaceState({}, '', '/settings');
    }
  }, [location]);

  // ============ INTEGRATION QUERIES ============
  // SignNow removed - using internal document system

  const { data: gotoOAuthStatus, isLoading: loadingGotoOAuth, refetch: refetchGotoOAuth } = trpc.goto.connectionStatus.useQuery(undefined, {
    enabled: !!user,
  });

  const { data: gotoSmsStatus, isLoading: loadingGotoSms, refetch: refetchGotoSms } = trpc.testSms.connectionStatus.useQuery(undefined, {
    enabled: !!user,
  });

  const redirectUri = typeof window !== 'undefined' 
    ? `${window.location.origin}/api/goto/callback`
    : '';
  
  const { data: authUrlData, refetch: refetchAuthUrl } = trpc.goto.getAuthUrl.useQuery(
    { redirectUri },
    { enabled: !!user && !!redirectUri }
  );

  const disconnectGotoMutation = trpc.goto.disconnect.useMutation({
    onSuccess: () => {
      toast.success('Disconnected from GoTo');
      refetchGotoOAuth();
      refetchGotoSms();
      refetchAuthUrl();
    },
    onError: (error: any) => {
      toast.error(`Failed to disconnect: ${error.message}`);
    },
  });

  const testSmsMutation = trpc.testSms.send.useMutation({
    onSuccess: (result) => {
      if (result.success) {
        toast.success(`Test SMS sent successfully!${result.messageId ? ` ID: ${result.messageId}` : ''}`);
      } else {
        toast.error(`Failed to send: ${result.error}`);
      }
    },
    onError: (error: any) => {
      toast.error(`Error: ${error.message}`);
    },
  });

  // ============ VISIT TYPES QUERIES ============
  const { data: visitTypes, isLoading: loadingVisitTypes } = trpc.visitTypes.list.useQuery(undefined, {
    enabled: !!user,
  });

  const createVisitTypeMutation = trpc.visitTypes.create.useMutation({
    onSuccess: () => {
      toast.success("Visit type created");
      setCreateVisitTypeDialogOpen(false);
      setVisitTypeFormData({ code: "", name: "", description: "", category: "well_visit", sortOrder: 0 });
      utils.visitTypes.list.invalidate();
    },
    onError: (error: any) => {
      toast.error(`Failed to create visit type: ${error.message}`);
    },
  });

  const updateVisitTypeMutation = trpc.visitTypes.update.useMutation({
    onSuccess: () => {
      toast.success("Visit type updated");
      setEditVisitTypeDialogOpen(false);
      utils.visitTypes.list.invalidate();
    },
    onError: (error: any) => {
      toast.error(`Failed to update visit type: ${error.message}`);
    },
  });

  const deleteVisitTypeMutation = trpc.visitTypes.delete.useMutation({
    onSuccess: () => {
      toast.success("Visit type deleted");
      utils.visitTypes.list.invalidate();
    },
    onError: (error: any) => {
      toast.error(`Failed to delete visit type: ${error.message}`);
    },
  });

  const seedVisitTypesMutation = trpc.visitTypes.seed.useMutation({
    onSuccess: () => {
      toast.success("Default visit types seeded");
      utils.visitTypes.list.invalidate();
    },
    onError: (error: any) => {
      toast.error(`Failed to seed visit types: ${error.message}`);
    },
  });

  // Seed ALL defaults (roles, permissions, visit types, locations)
  const seedAllMutation = trpc.userManagement.seedAll.useMutation({
    onSuccess: (result) => {
      const messages = [];
      if (result.roles) messages.push("roles & permissions");
      if (result.visitTypes) messages.push("visit types");
      if (result.locations) messages.push("locations");
      toast.success(`Successfully seeded: ${messages.join(", ")}`);
      utils.visitTypes.list.invalidate();
      utils.locations.list.invalidate();
      utils.userManagement.listRoles.invalidate();
    },
    onError: (error: any) => {
      toast.error(`Failed to seed defaults: ${error.message}`);
    },
  });

  // ============ LOCATIONS QUERIES ============
  const { data: locations, isLoading: loadingLocations, refetch: refetchLocations } = trpc.locations.list.useQuery(undefined, {
    enabled: !!user,
  });

  const createLocationMutation = trpc.locations.create.useMutation({
    onSuccess: () => {
      toast.success("Location added successfully");
      setAddLocationDialogOpen(false);
      setNewLocation({ name: "", address: "", city: "", state: "", zipCode: "" });
      refetchLocations();
    },
    onError: (error: any) => {
      toast.error(`Failed to add location: ${error.message}`);
    },
  });

  const updateLocationMutation = trpc.locations.update.useMutation({
    onSuccess: () => {
      toast.success("Location updated successfully");
      setEditLocationDialogOpen(false);
      setEditingLocation(null);
      refetchLocations();
    },
    onError: (error: any) => {
      toast.error(`Failed to update location: ${error.message}`);
    },
  });

  // ============ HANDLERS ============
  // SignNow handler removed - using internal document system

  const handleRefreshGoto = async () => {
    setIsRefreshingGoto(true);
    toast.info('Checking GoTo connection...');
    try {
      await Promise.all([refetchGotoOAuth(), refetchGotoSms(), refetchAuthUrl()]);
      toast.success('GoTo status refreshed');
    } catch (e) {
      toast.error('Failed to refresh GoTo status');
    } finally {
      setIsRefreshingGoto(false);
    }
  };

  const handleConnectGoTo = () => {
    if (authUrlData?.url) {
      window.location.href = authUrlData.url;
    } else if (authUrlData?.error) {
      toast.error(`Cannot connect: ${authUrlData.error}`);
    } else {
      toast.error('GoTo OAuth not configured. Add GoTo_OAuth_Client_ID and GoTo_OAuth_Secret in Settings > Secrets.');
    }
  };

  const handleDisconnectGoTo = () => {
    if (confirm('Are you sure you want to disconnect from GoTo? You will need to reconnect to send SMS messages.')) {
      disconnectGotoMutation.mutate();
    }
  };

  const handleSendTestSms = () => {
    if (!testPhone) {
      toast.error("Please enter a phone number");
      return;
    }
    testSmsMutation.mutate({
      phoneNumber: testPhone,
      message: testMessage,
    });
  };

  const handleCreateVisitType = () => {
    if (!visitTypeFormData.code || !visitTypeFormData.name) {
      toast.error("Please enter a code and name");
      return;
    }
    createVisitTypeMutation.mutate({
      code: visitTypeFormData.code.toUpperCase().replace(/\s+/g, '_'),
      name: visitTypeFormData.name,
      description: visitTypeFormData.description || undefined,
      category: visitTypeFormData.category,
      sortOrder: visitTypeFormData.sortOrder,
    });
  };

  const handleUpdateVisitType = () => {
    if (!selectedVisitType || !visitTypeFormData.name) return;
    updateVisitTypeMutation.mutate({
      id: selectedVisitType.id,
      name: visitTypeFormData.name,
      description: visitTypeFormData.description || undefined,
      category: visitTypeFormData.category,
      sortOrder: visitTypeFormData.sortOrder,
    });
  };

  const openEditVisitTypeDialog = (type: any) => {
    setSelectedVisitType(type);
    setVisitTypeFormData({
      code: type.code,
      name: type.name,
      description: type.description || "",
      category: type.category || "well_visit",
      sortOrder: type.sortOrder,
    });
    setEditVisitTypeDialogOpen(true);
  };

  const toggleVisitTypeActive = (type: any) => {
    updateVisitTypeMutation.mutate({
      id: type.id,
      isActive: !type.isActive,
    });
  };

  const handleAddLocation = () => {
    if (!newLocation.name) {
      toast.error("Please enter a location name");
      return;
    }
    createLocationMutation.mutate(newLocation);
  };

  const handleEditLocation = (loc: typeof editingLocation) => {
    if (loc) {
      setEditingLocation({
        id: loc.id,
        name: loc.name,
        address: loc.address,
        city: loc.city,
        state: loc.state,
        zipCode: loc.zipCode,
      });
      setEditLocationDialogOpen(true);
    }
  };

  const handleUpdateLocation = () => {
    if (!editingLocation) return;
    if (!editingLocation.name) {
      toast.error("Please enter a location name");
      return;
    }
    updateLocationMutation.mutate({
      id: editingLocation.id,
      name: editingLocation.name,
      address: editingLocation.address || undefined,
      city: editingLocation.city || undefined,
      state: editingLocation.state || undefined,
      zipCode: editingLocation.zipCode || undefined,
    });
  };

  // Auto-generate code from name for visit types
  useEffect(() => {
    if (!editVisitTypeDialogOpen && visitTypeFormData.name && !visitTypeFormData.code) {
      setVisitTypeFormData(prev => ({
        ...prev,
        code: prev.name.toUpperCase().replace(/\s+/g, '_'),
      }));
    }
  }, [visitTypeFormData.name, editVisitTypeDialogOpen]);

  // Derived state
  const isGotoOAuthConnected = gotoOAuthStatus?.connected === true;
  const isGotoPATConnected = gotoSmsStatus?.method === 'token' && gotoSmsStatus?.connected === true;
  const isGotoConnected = isGotoOAuthConnected || isGotoPATConnected;
  const hasOAuthCredentials = gotoOAuthStatus?.hasClientCredentials === true;
  const loadingGoto = loadingGotoOAuth || loadingGotoSms;
  const showConnectButton = !isGotoOAuthConnected && hasOAuthCredentials;

  const filteredLocations = locations?.filter(location =>
    location.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    location.city.toLowerCase().includes(searchQuery.toLowerCase()) ||
    location.address.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (authLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle>Access Denied</CardTitle>
            <CardDescription>Please sign in to access settings</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  // Check if system needs initialization
  const needsInit = !loadingLocations && !loadingVisitTypes &&
    ((!locations || locations.length === 0) || (!visitTypes || visitTypes.length === 0));

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <SettingsIcon className="h-6 w-6" />
          Settings
        </h1>
        <p className="text-muted-foreground">Manage integrations, visit types, and locations</p>
      </div>

      {/* System Initialization Banner */}
      {needsInit && (
        <Card className="border-amber-500 bg-amber-50 dark:bg-amber-950/20">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
              System Setup Required
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-amber-700 dark:text-amber-400 mb-4">
              Your system hasn't been initialized yet. Click the button below to seed all default data including:
              <ul className="list-disc ml-6 mt-2">
                <li>22 practice locations</li>
                <li>50+ visit types (well visits, sick visits, follow-ups, etc.)</li>
                <li>Admin and User roles with permissions</li>
              </ul>
            </p>
            <Button
              onClick={() => seedAllMutation.mutate()}
              disabled={seedAllMutation.isPending}
              className="bg-amber-600 hover:bg-amber-700"
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${seedAllMutation.isPending ? 'animate-spin' : ''}`} />
              {seedAllMutation.isPending ? "Initializing System..." : "Initialize System with Default Data"}
            </Button>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="integrations" className="space-y-4">
        <TabsList>
          <TabsTrigger value="clinic">Clinic Configuration</TabsTrigger>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
          <TabsTrigger value="security">Security & Compliance</TabsTrigger>
          <TabsTrigger value="visit-types">Visit Types</TabsTrigger>
          <TabsTrigger value="locations">Locations</TabsTrigger>
          <TabsTrigger value="users">Users & Roles</TabsTrigger>
          <TabsTrigger value="data">Data Management</TabsTrigger>
          <TabsTrigger value="kiosk">Kiosk Management</TabsTrigger>
        </TabsList>

        {/* ============ CLINIC CONFIGURATION TAB ============ */}
        <TabsContent value="clinic" className="space-y-4">
          <ClinicConfigurationTab />
        </TabsContent>

        {/* ============ INTEGRATIONS TAB ============ */}
        <TabsContent value="integrations" className="space-y-4">
          {/* Integration Status */}
          <Card>
            <CardHeader>
              <CardTitle>Integration Status</CardTitle>
              <CardDescription>
                Check the connection status of your external services
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* GoTo Status */}
              <div className="p-4 border rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <MessageSquare className="h-8 w-8 text-green-600" />
                    <div>
                      <p className="font-medium">GoTo / Jive</p>
                      <p className="text-sm text-muted-foreground">SMS messaging</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {loadingGoto || isRefreshingGoto ? (
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    ) : isGotoConnected ? (
                      <Badge variant="default" className="bg-green-600">
                        <CheckCircle2 className="h-3 w-3 mr-1" />
                        Connected
                      </Badge>
                    ) : (
                      <Badge variant="destructive">
                        <XCircle className="h-3 w-3 mr-1" />
                        Not Connected
                      </Badge>
                    )}
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={handleRefreshGoto}
                      disabled={isRefreshingGoto}
                    >
                      <RefreshCw className={`h-4 w-4 ${isRefreshingGoto ? 'animate-spin' : ''}`} />
                    </Button>
                  </div>
                </div>

                {gotoSmsStatus?.message && (
                  <p className="text-sm text-muted-foreground pl-11">
                    {gotoSmsStatus.message}
                  </p>
                )}

                <div className="pl-11 flex gap-2 flex-wrap">
                  {isGotoConnected && (
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={handleDisconnectGoTo}
                      disabled={disconnectGotoMutation.isPending}
                    >
                      {disconnectGotoMutation.isPending ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <Unlink className="h-4 w-4 mr-2" />
                      )}
                      Disconnect
                    </Button>
                  )}
                  
                  {showConnectButton && (
                    <Button 
                      variant="default" 
                      size="sm"
                      onClick={handleConnectGoTo}
                    >
                      <Link className="h-4 w-4 mr-2" />
                      Connect to GoTo
                    </Button>
                  )}
                  
                  {!hasOAuthCredentials && !isGotoConnected && (
                    <p className="text-sm text-amber-600">
                      Add GoTo_OAuth_Client_ID and GoTo_OAuth_Secret in Management UI → Settings → Secrets
                    </p>
                  )}
                </div>

                {isGotoOAuthConnected && gotoOAuthStatus?.expiresAt && (
                  <p className="text-xs text-muted-foreground pl-11">
                    Token expires: {formatDateTimeLA(gotoOAuthStatus.expiresAt)}
                  </p>
                )}
              </div>

              {/* Debug info for troubleshooting */}
              {gotoOAuthStatus?.debug && !isGotoConnected && (
                <div className="p-3 bg-slate-100 border rounded-lg text-xs font-mono">
                  <p className="font-semibold mb-1">Debug Info:</p>
                  <ul className="space-y-1 text-slate-600">
                    <li>Client ID configured: {gotoOAuthStatus.debug.clientIdConfigured ? '✓' : '✗'}</li>
                    <li>Client Secret configured: {gotoOAuthStatus.debug.clientSecretConfigured ? '✓' : '✗'}</li>
                    <li>Phone configured: {gotoOAuthStatus.debug.phoneConfigured ? '✓' : '✗'}</li>
                    {gotoOAuthStatus.error && <li className="text-red-600">Error: {gotoOAuthStatus.error}</li>}
                    {authUrlData?.error && <li className="text-red-600">Auth URL Error: {authUrlData.error}</li>}
                  </ul>
                </div>
              )}

              {!isGotoConnected && !hasOAuthCredentials && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5" />
                    <div>
                      <p className="font-medium text-amber-800">Configuration Required</p>
                      <p className="text-sm text-amber-700">
                        GoTo API credentials are missing. Add the following environment variables:
                      </p>
                      <ul className="text-sm text-amber-700 mt-2 list-disc list-inside">
                        <li>GoTo_OAuth_Client_ID</li>
                        <li>GoTo_OAuth_Secret</li>
                        <li>GOTO_PHONE_NUMBER</li>
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Test SMS */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Phone className="h-5 w-5" />
                Test SMS
              </CardTitle>
              <CardDescription>
                Send a test SMS message to verify your GoTo/Jive integration
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="testPhone">Phone Number</Label>
                <Input
                  id="testPhone"
                  type="tel"
                  placeholder="(555) 123-4567"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="testMessage">Message</Label>
                <Textarea
                  id="testMessage"
                  placeholder="Enter test message..."
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  rows={3}
                />
              </div>

              <Button 
                onClick={handleSendTestSms}
                disabled={testSmsMutation.isPending || !isGotoConnected}
              >
                {testSmsMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4 mr-2" />
                    Send Test SMS
                  </>
                )}
              </Button>

              {!isGotoConnected && (
                <p className="text-sm text-muted-foreground">
                  GoTo/Jive must be connected to send test messages.
                </p>
              )}
            </CardContent>
          </Card>

          {/* Quick Links */}
          <Card>
            <CardHeader>
              <CardTitle>Quick Links</CardTitle>
              <CardDescription>
                Helpful resources for managing your integrations
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-2">
                <a 
                  href="/doc-management/documents" 
                  className="p-4 border rounded-lg hover:bg-muted transition-colors"
                >
                  <p className="font-medium">Document Management</p>
                  <p className="text-sm text-muted-foreground">Manage forms and document templates</p>
                </a>
                <a 
                  href="https://developer.goto.com/" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="p-4 border rounded-lg hover:bg-muted transition-colors"
                >
                  <p className="font-medium">GoTo Developer Center</p>
                  <p className="text-sm text-muted-foreground">Manage OAuth clients and API access</p>
                </a>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ============ SECURITY & COMPLIANCE TAB ============ */}
        <TabsContent value="security" className="space-y-4">
          <SecurityComplianceTab />
        </TabsContent>

        {/* ============ VISIT TYPES TAB ============ */}
        <TabsContent value="visit-types" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Calendar className="h-5 w-5" />
                    Visit Types
                  </CardTitle>
                  <CardDescription>
                    Manage the types of visits for your practice
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  {visitTypes?.length === 0 && (
                    <Button variant="outline" onClick={() => seedVisitTypesMutation.mutate()} disabled={seedVisitTypesMutation.isPending}>
                      <RefreshCw className={`mr-2 h-4 w-4 ${seedVisitTypesMutation.isPending ? 'animate-spin' : ''}`} />
                      Load Defaults
                    </Button>
                  )}
                  <Dialog open={createVisitTypeDialogOpen} onOpenChange={setCreateVisitTypeDialogOpen}>
                    <DialogTrigger asChild>
                      <Button>
                        <Plus className="mr-2 h-4 w-4" />
                        Add Visit Type
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Add Visit Type</DialogTitle>
                        <DialogDescription>
                          Create a new visit type for your practice
                        </DialogDescription>
                      </DialogHeader>
                      <div className="space-y-4 py-4">
                        <div className="space-y-2">
                          <Label htmlFor="vtName">Name</Label>
                          <Input
                            id="vtName"
                            value={visitTypeFormData.name}
                            onChange={(e) => setVisitTypeFormData(prev => ({ ...prev, name: e.target.value }))}
                            placeholder="e.g., Well Visit"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="vtCode">Code</Label>
                          <Input
                            id="vtCode"
                            value={visitTypeFormData.code}
                            onChange={(e) => setVisitTypeFormData(prev => ({ ...prev, code: e.target.value.toUpperCase().replace(/\s+/g, '_') }))}
                            placeholder="e.g., WELL_VISIT"
                          />
                          <p className="text-xs text-muted-foreground">
                            Unique identifier used in the system
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="vtDescription">Description (optional)</Label>
                          <Textarea
                            id="vtDescription"
                            value={visitTypeFormData.description}
                            onChange={(e) => setVisitTypeFormData(prev => ({ ...prev, description: e.target.value }))}
                            placeholder="Brief description of this visit type"
                            rows={2}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="vtCategory">Category</Label>
                          <Select
                            value={visitTypeFormData.category}
                            onValueChange={(value: "well_visit" | "sick_visit" | "follow_up" | "shot_visit" | "telehealth" | "other" | "no_forms") => setVisitTypeFormData(prev => ({ ...prev, category: value }))}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select category" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="well_visit">Well Visit</SelectItem>
                              <SelectItem value="sick_visit">Sick Visit</SelectItem>
                              <SelectItem value="follow_up">Follow Up</SelectItem>
                              <SelectItem value="shot_visit">Shot Visit</SelectItem>
                              <SelectItem value="telehealth">Telehealth</SelectItem>
                              <SelectItem value="other">Other</SelectItem>
                              <SelectItem value="no_forms">No Forms</SelectItem>
                            </SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">
                            Determines which form packets are sent automatically
                          </p>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="vtSortOrder">Sort Order</Label>
                          <Input
                            id="vtSortOrder"
                            type="number"
                            value={visitTypeFormData.sortOrder}
                            onChange={(e) => setVisitTypeFormData(prev => ({ ...prev, sortOrder: parseInt(e.target.value) || 0 }))}
                          />
                        </div>
                      </div>
                      <DialogFooter>
                        <Button variant="outline" onClick={() => setCreateVisitTypeDialogOpen(false)}>
                          Cancel
                        </Button>
                        <Button onClick={handleCreateVisitType} disabled={createVisitTypeMutation.isPending}>
                          {createVisitTypeMutation.isPending ? "Creating..." : "Create"}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {loadingVisitTypes ? (
                <div className="text-center py-8 text-muted-foreground">Loading visit types...</div>
              ) : visitTypes?.length === 0 ? (
                <div className="text-center py-8">
                  <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No visit types configured yet</p>
                  <div className="flex flex-col gap-2 items-center mt-4">
                    <Button onClick={() => seedAllMutation.mutate()} disabled={seedAllMutation.isPending} variant="default">
                      <RefreshCw className={`mr-2 h-4 w-4 ${seedAllMutation.isPending ? 'animate-spin' : ''}`} />
                      {seedAllMutation.isPending ? "Seeding..." : "Seed All Defaults (Locations, Visit Types, Roles)"}
                    </Button>
                    <span className="text-xs text-muted-foreground">or</span>
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={() => seedVisitTypesMutation.mutate()} disabled={seedVisitTypesMutation.isPending}>
                        <RefreshCw className={`mr-2 h-4 w-4 ${seedVisitTypesMutation.isPending ? 'animate-spin' : ''}`} />
                        Load Visit Types Only
                      </Button>
                      <Button variant="outline" onClick={() => setCreateVisitTypeDialogOpen(true)}>
                        <Plus className="mr-2 h-4 w-4" />
                        Create Custom Type
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Code</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visitTypes?.map((type) => (
                      <TableRow key={type.id}>
                        <TableCell className="font-medium">{type.name}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{type.code}</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge 
                            variant={type.category === 'well_visit' ? 'default' : type.category === 'sick_visit' ? 'destructive' : 'outline'}
                            className={type.category === 'follow_up' ? 'bg-amber-500 text-white hover:bg-amber-600' : type.category === 'shot_visit' ? 'bg-green-500 text-white hover:bg-green-600' : type.category === 'telehealth' ? 'bg-purple-500 text-white hover:bg-purple-600' : ''}
                          >
                            {type.category === 'well_visit' ? 'Well Visit' : 
                             type.category === 'sick_visit' ? 'Sick Visit' : 
                             type.category === 'follow_up' ? 'Follow Up' :
                             type.category === 'shot_visit' ? 'Shot Visit' :
                             type.category === 'telehealth' ? 'Telehealth' :
                             type.category === 'other' ? 'Other' : 'No Forms'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground max-w-[200px] truncate">
                          {type.description || "-"}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={type.isActive}
                              onCheckedChange={() => toggleVisitTypeActive(type)}
                            />
                            <span className="text-sm text-muted-foreground">
                              {type.isActive ? "Active" : "Inactive"}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => openEditVisitTypeDialog(type)}>
                                <Edit className="h-4 w-4 mr-2" />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem 
                                onClick={() => {
                                  if (confirm('Are you sure you want to delete this visit type?')) {
                                    deleteVisitTypeMutation.mutate({ id: type.id });
                                  }
                                }}
                                className="text-destructive"
                              >
                                <Trash2 className="h-4 w-4 mr-2" />
                                Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* Edit Visit Type Dialog */}
          <Dialog open={editVisitTypeDialogOpen} onOpenChange={setEditVisitTypeDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Edit Visit Type</DialogTitle>
                <DialogDescription>
                  Update the visit type details
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="editVtName">Name</Label>
                  <Input
                    id="editVtName"
                    value={visitTypeFormData.name}
                    onChange={(e) => setVisitTypeFormData(prev => ({ ...prev, name: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="editVtCode">Code</Label>
                  <Input
                    id="editVtCode"
                    value={visitTypeFormData.code}
                    disabled
                    className="bg-muted"
                  />
                  <p className="text-xs text-muted-foreground">
                    Code cannot be changed after creation
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="editVtDescription">Description</Label>
                  <Textarea
                    id="editVtDescription"
                    value={visitTypeFormData.description}
                    onChange={(e) => setVisitTypeFormData(prev => ({ ...prev, description: e.target.value }))}
                    rows={2}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="editVtCategory">Category</Label>
                  <Select
                    value={visitTypeFormData.category}
                    onValueChange={(value: "well_visit" | "sick_visit" | "follow_up" | "shot_visit" | "telehealth" | "other" | "no_forms") => setVisitTypeFormData(prev => ({ ...prev, category: value }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="well_visit">Well Visit</SelectItem>
                      <SelectItem value="sick_visit">Sick Visit</SelectItem>
                      <SelectItem value="follow_up">Follow Up</SelectItem>
                      <SelectItem value="shot_visit">Shot Visit</SelectItem>
                      <SelectItem value="telehealth">Telehealth</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                      <SelectItem value="no_forms">No Forms</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Determines which form packets are sent automatically
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="editVtSortOrder">Sort Order</Label>
                  <Input
                    id="editVtSortOrder"
                    type="number"
                    value={visitTypeFormData.sortOrder}
                    onChange={(e) => setVisitTypeFormData(prev => ({ ...prev, sortOrder: parseInt(e.target.value) || 0 }))}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setEditVisitTypeDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleUpdateVisitType} disabled={updateVisitTypeMutation.isPending}>
                  {updateVisitTypeMutation.isPending ? "Saving..." : "Save Changes"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </TabsContent>

        {/* ============ LOCATIONS TAB ============ */}
        <TabsContent value="locations" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <MapPin className="h-5 w-5" />
                    Practice Locations
                  </CardTitle>
                  <CardDescription>
                    Manage your practice locations
                  </CardDescription>
                </div>
                <Dialog open={addLocationDialogOpen} onOpenChange={setAddLocationDialogOpen}>
                  <DialogTrigger asChild>
                    <Button>
                      <Plus className="mr-2 h-4 w-4" />
                      Add Location
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Add New Location</DialogTitle>
                      <DialogDescription>
                        Add a new practice location
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div className="space-y-2">
                        <Label htmlFor="locName">Location Name</Label>
                        <Input
                          id="locName"
                          value={newLocation.name}
                          onChange={(e) => setNewLocation(prev => ({ ...prev, name: e.target.value }))}
                          placeholder="e.g., Main Office"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="locAddress">Street Address</Label>
                        <Input
                          id="locAddress"
                          value={newLocation.address}
                          onChange={(e) => setNewLocation(prev => ({ ...prev, address: e.target.value }))}
                          placeholder="123 Main St"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="locCity">City</Label>
                          <Input
                            id="locCity"
                            value={newLocation.city}
                            onChange={(e) => setNewLocation(prev => ({ ...prev, city: e.target.value }))}
                            placeholder="Los Angeles"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="locState">State</Label>
                          <Input
                            id="locState"
                            value={newLocation.state}
                            onChange={(e) => setNewLocation(prev => ({ ...prev, state: e.target.value }))}
                            placeholder="CA"
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="locZip">ZIP Code</Label>
                        <Input
                          id="locZip"
                          value={newLocation.zipCode}
                          onChange={(e) => setNewLocation(prev => ({ ...prev, zipCode: e.target.value }))}
                          placeholder="90001"
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setAddLocationDialogOpen(false)}>
                        Cancel
                      </Button>
                      <Button onClick={handleAddLocation} disabled={createLocationMutation.isPending}>
                        {createLocationMutation.isPending ? "Adding..." : "Add Location"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
            </CardHeader>
            <CardContent>
              {/* Search */}
              <div className="mb-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search locations..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>

              {loadingLocations ? (
                <div className="text-center py-8 text-muted-foreground">Loading locations...</div>
              ) : filteredLocations?.length === 0 ? (
                <div className="text-center py-8">
                  <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">
                    {searchQuery ? "No locations match your search" : "No locations configured yet"}
                  </p>
                  {!searchQuery && (
                    <div className="flex flex-col gap-2 mt-4 items-center">
                      <Button onClick={() => seedAllMutation.mutate()} disabled={seedAllMutation.isPending} variant="default">
                        <RefreshCw className={`mr-2 h-4 w-4 ${seedAllMutation.isPending ? 'animate-spin' : ''}`} />
                        {seedAllMutation.isPending ? "Seeding..." : "Seed All Defaults (Locations, Visit Types, Roles)"}
                      </Button>
                      <span className="text-xs text-muted-foreground">or</span>
                      <Button onClick={() => setAddLocationDialogOpen(true)} variant="outline">
                        <Plus className="mr-2 h-4 w-4" />
                        Add Manually
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredLocations?.map((loc) => (
                    <Card key={loc.id} className="hover:shadow-md transition-shadow">
                      <CardContent className="pt-6">
                        <div className="flex items-start gap-3">
                          <div className="p-2 bg-primary/10 rounded-lg">
                            <MapPin className="h-5 w-5 text-primary" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3 className="font-semibold truncate">{loc.name}</h3>
                            {loc.address && <p className="text-sm text-muted-foreground">{loc.address}</p>}
                            {(loc.city || loc.state || loc.zipCode) && (
                              <p className="text-sm text-muted-foreground">
                                {[loc.city, loc.state].filter(Boolean).join(', ')} {loc.zipCode}
                              </p>
                            )}
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleEditLocation(loc)}
                            className="h-8 w-8 shrink-0"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              {/* Edit Location Dialog */}
              <Dialog open={editLocationDialogOpen} onOpenChange={setEditLocationDialogOpen}>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Edit Location</DialogTitle>
                    <DialogDescription>
                      Update the location details
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label htmlFor="editLocName">Location Name</Label>
                      <Input
                        id="editLocName"
                        value={editingLocation?.name ?? ""}
                        onChange={(e) => setEditingLocation(prev => prev ? { ...prev, name: e.target.value } : null)}
                        placeholder="e.g., Main Office"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="editLocAddress">Street Address</Label>
                      <Input
                        id="editLocAddress"
                        value={editingLocation?.address ?? ""}
                        onChange={(e) => setEditingLocation(prev => prev ? { ...prev, address: e.target.value } : null)}
                        placeholder="123 Main St"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="editLocCity">City</Label>
                        <Input
                          id="editLocCity"
                          value={editingLocation?.city ?? ""}
                          onChange={(e) => setEditingLocation(prev => prev ? { ...prev, city: e.target.value } : null)}
                          placeholder="Los Angeles"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="editLocState">State</Label>
                        <Input
                          id="editLocState"
                          value={editingLocation?.state ?? ""}
                          onChange={(e) => setEditingLocation(prev => prev ? { ...prev, state: e.target.value } : null)}
                          placeholder="CA"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="editLocZip">ZIP Code</Label>
                      <Input
                        id="editLocZip"
                        value={editingLocation?.zipCode ?? ""}
                        onChange={(e) => setEditingLocation(prev => prev ? { ...prev, zipCode: e.target.value } : null)}
                        placeholder="90001"
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setEditLocationDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button onClick={handleUpdateLocation} disabled={updateLocationMutation.isPending}>
                      {updateLocationMutation.isPending ? "Saving..." : "Save Changes"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ============ USERS & ROLES TAB ============ */}
        <TabsContent value="users" className="space-y-4">
          <UsersAndRolesTab />
        </TabsContent>

        {/* ============ DATA MANAGEMENT TAB ============ */}
        <TabsContent value="data" className="space-y-4">
          <DataManagementTab />
        </TabsContent>

        {/* ============ KIOSK MANAGEMENT TAB ============ */}
        <TabsContent value="kiosk" className="space-y-4">
          <KioskManagementTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ============ USERS & ROLES TAB COMPONENT ============
function UsersAndRolesTab() {
  const { user: currentUser } = useAuth();
  const [activeSubTab, setActiveSubTab] = useState<'active' | 'archived' | 'roles' | 'invites'>('active');
  const [createInviteDialogOpen, setCreateInviteDialogOpen] = useState(false);
  const [inviteExpiresInHours, setInviteExpiresInHours] = useState(24);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [editRoleDialogOpen, setEditRoleDialogOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<any>(null);
  const [rolePermissions, setRolePermissions] = useState<number[]>([]);
  const [createRoleDialogOpen, setCreateRoleDialogOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDescription, setNewRoleDescription] = useState('');
  
  // Bulk import state
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importProgress, setImportProgress] = useState<{ success: number; failed: number; total: number; errors: Array<{ row: number; error: string }> } | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Inline edit state
  const [editingNameUserId, setEditingNameUserId] = useState<number | null>(null);
  const [editNameValue, setEditNameValue] = useState("");
  const [editNameOriginal, setEditNameOriginal] = useState("");
  const [editingEmailUserId, setEditingEmailUserId] = useState<number | null>(null);
  const [editEmailValue, setEditEmailValue] = useState("");
  const [editEmailOriginal, setEditEmailOriginal] = useState("");
  
  const utils = trpc.useUtils();
  
  // Queries
  const { data: users, isLoading: loadingUsers } = trpc.userManagement.listUsers.useQuery();
  const activeUsers = users?.filter((u: any) => u.isActive) || [];
  const archivedUsers = users?.filter((u: any) => !u.isActive) || [];
  const { data: roles, isLoading: loadingRoles } = trpc.userManagement.listRoles.useQuery();
  const { data: permissions, isLoading: loadingPermissions } = trpc.userManagement.listPermissions.useQuery();
  const { data: inviteLinks, isLoading: loadingInvites } = trpc.userManagement.listInviteLinks.useQuery();
  
  // Mutations
  const setUserRoleMutation = trpc.userManagement.setUserRole.useMutation({
    onSuccess: () => {
      toast.success('User role updated');
      utils.userManagement.listUsers.invalidate();
    },
    onError: (error: any) => toast.error(error.message),
  });
  
  const setUserStatusMutation = trpc.userManagement.setUserStatus.useMutation({
    onSuccess: () => {
      toast.success('User status updated');
      utils.userManagement.listUsers.invalidate();
    },
    onError: (error: any) => toast.error(error.message),
  });
  
  const createInviteMutation = trpc.userManagement.createInviteLink.useMutation({
    onSuccess: (data) => {
      toast.success('Invite link created');
      utils.userManagement.listInviteLinks.invalidate();
      setCreateInviteDialogOpen(false);
      // Copy link to clipboard
      const link = `${window.location.origin}/invite/${data?.token}`;
      navigator.clipboard.writeText(link);
      setCopiedLink(link);
      toast.success('Link copied to clipboard!');
    },
    onError: (error: any) => toast.error(error.message),
  });
  
  const deleteInviteMutation = trpc.userManagement.deleteInviteLink.useMutation({
    onSuccess: () => {
      toast.success('Invite link deleted');
      utils.userManagement.listInviteLinks.invalidate();
    },
    onError: (error: any) => toast.error(error.message),
  });
  
  const createRoleMutation = trpc.userManagement.createRole.useMutation({
    onSuccess: () => {
      toast.success('Role created');
      utils.userManagement.listRoles.invalidate();
      setCreateRoleDialogOpen(false);
      setNewRoleName('');
      setNewRoleDescription('');
    },
    onError: (error: any) => toast.error(error.message),
  });
  
  const deleteRoleMutation = trpc.userManagement.deleteRole.useMutation({
    onSuccess: () => {
      toast.success('Role deleted');
      utils.userManagement.listRoles.invalidate();
    },
    onError: (error: any) => toast.error(error.message),
  });
  
  const setRolePermissionsMutation = trpc.userManagement.setRolePermissions.useMutation({
    onSuccess: () => {
      toast.success('Role permissions updated');
      utils.userManagement.listRoles.invalidate();
      setEditRoleDialogOpen(false);
    },
    onError: (error: any) => toast.error(error.message),
  });

  const updateUserNameMutation = trpc.userManagement.updateUserName.useMutation({
    onSuccess: () => {
      toast.success('User name updated');
      utils.userManagement.listUsers.invalidate();
      setEditingNameUserId(null);
      setEditNameValue('');
      setEditNameOriginal('');
    },
    onError: (error: any) => toast.error(error.message),
  });

  const startEditingName = (user: { id: number; name: string | null }) => {
    const originalName = user.name || '';
    setEditingNameUserId(user.id);
    setEditNameValue(originalName);
    setEditNameOriginal(originalName);
  };

  const saveNameEdit = (userId: number) => {
    const trimmedValue = editNameValue.trim();
    // Only save if value changed and is not empty
    if (!trimmedValue || trimmedValue === editNameOriginal) {
      setEditingNameUserId(null);
      setEditNameValue('');
      setEditNameOriginal('');
      return;
    }
    updateUserNameMutation.mutate({ userId, name: trimmedValue });
  };

  const cancelNameEdit = () => {
    setEditingNameUserId(null);
    setEditNameValue('');
    setEditNameOriginal('');
  };

  const handleNameKeyDown = (e: React.KeyboardEvent, userId: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveNameEdit(userId);
    } else if (e.key === 'Escape') {
      cancelNameEdit();
    }
  };

  // Email editing mutation and handlers
  const updateUserEmailMutation = trpc.userManagement.updateUserEmail.useMutation({
    onSuccess: () => {
      toast.success('User email updated');
      utils.userManagement.listUsers.invalidate();
      setEditingEmailUserId(null);
      setEditEmailValue('');
      setEditEmailOriginal('');
    },
    onError: (error: any) => toast.error(error.message),
  });

  const startEditingEmail = (user: { id: number; email: string | null }) => {
    const originalEmail = user.email || '';
    setEditingEmailUserId(user.id);
    setEditEmailValue(originalEmail);
    setEditEmailOriginal(originalEmail);
  };

  const saveEmailEdit = (userId: number) => {
    const trimmedValue = editEmailValue.trim();
    // Only save if value changed and is not empty
    if (!trimmedValue || trimmedValue === editEmailOriginal) {
      setEditingEmailUserId(null);
      setEditEmailValue('');
      setEditEmailOriginal('');
      return;
    }
    updateUserEmailMutation.mutate({ userId, email: trimmedValue });
  };

  const cancelEmailEdit = () => {
    setEditingEmailUserId(null);
    setEditEmailValue('');
    setEditEmailOriginal('');
  };

  const handleEmailKeyDown = (e: React.KeyboardEvent, userId: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveEmailEdit(userId);
    } else if (e.key === 'Escape') {
      cancelEmailEdit();
    }
  };

  // Bulk import mutation
  const bulkImportMutation = trpc.userManagement.bulkImport.useMutation({
    onSuccess: (result) => {
      setImportProgress({
        success: result.success,
        failed: result.failed,
        total: result.success + result.failed,
        errors: result.errors,
      });
      setIsImporting(false);
      if (result.success > 0) {
        utils.userManagement.listUsers.invalidate();
        toast.success(`Successfully imported ${result.success} users`);
      }
    },
    onError: (error: any) => {
      toast.error(error.message || 'Import failed');
      setIsImporting(false);
    },
  });
  
  const seedDefaultsMutation = trpc.userManagement.seedDefaults.useMutation({
    onSuccess: () => {
      toast.success('Default roles and permissions initialized');
      utils.userManagement.listRoles.invalidate();
      utils.userManagement.listPermissions.invalidate();
    },
    onError: (error: any) => toast.error(error.message),
  });
  
  // Load role permissions when editing
  const { data: currentRolePermissions } = trpc.userManagement.getRolePermissions.useQuery(
    { roleId: selectedRole?.id || 0 },
    { enabled: !!selectedRole && editRoleDialogOpen }
  );
  
  useEffect(() => {
    if (currentRolePermissions) {
      setRolePermissions(currentRolePermissions.map((p: any) => p.id));
    }
  }, [currentRolePermissions]);
  
  const handleOpenEditRole = (role: any) => {
    setSelectedRole(role);
    setEditRoleDialogOpen(true);
  };
  
  const handleSaveRolePermissions = () => {
    if (!selectedRole) return;
    setRolePermissionsMutation.mutate({
      roleId: selectedRole.id,
      permissionIds: rolePermissions,
    });
  };
  
  const togglePermission = (permId: number) => {
    setRolePermissions(prev => 
      prev.includes(permId) 
        ? prev.filter(id => id !== permId)
        : [...prev, permId]
    );
  };
  
  const copyInviteLink = (token: string) => {
    const link = `${window.location.origin}/invite/${token}`;
    navigator.clipboard.writeText(link);
    setCopiedLink(link);
    toast.success('Link copied to clipboard!');
  };
  
  // Group permissions by category
  const permissionsByCategory = permissions?.reduce((acc: any, perm: any) => {
    if (!acc[perm.category]) acc[perm.category] = [];
    acc[perm.category].push(perm);
    return acc;
  }, {}) || {};
  
  // Parse CSV file
  const parseCSV = (text: string): Array<Record<string, string>> => {
    const lines = text.split('\n').filter(line => line.trim());
    if (lines.length < 2) return [];
    
    const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/["']/g, ''));
    const rows: Array<Record<string, string>> = [];
    
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map(v => v.trim().replace(/["']/g, ''));
      const row: Record<string, string> = {};
      headers.forEach((header, index) => {
        row[header] = values[index] || '';
      });
      rows.push(row);
    }
    
    return rows;
  };
  
  // Handle file selection
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.name.endsWith('.csv')) {
        toast.error('Please select a CSV file');
        return;
      }
      setImportFile(file);
      setImportProgress(null);
    }
  };
  
  // Handle import
  const handleImport = async () => {
    if (!importFile) return;
    
    setIsImporting(true);
    setImportProgress(null);
    
    try {
      const text = await importFile.text();
      const rows = parseCSV(text);
      
      if (rows.length === 0) {
        toast.error('No valid data found in CSV');
        setIsImporting(false);
        return;
      }
      
      // Map CSV columns to expected format
      const mappedRows = rows.map(row => ({
        name: row.name || '',
        email: row.email || '',
        role: row.role || 'User',
        password: row.password || undefined,
      }));
      
      bulkImportMutation.mutate({ rows: mappedRows });
    } catch (error) {
      toast.error('Failed to read CSV file');
      setIsImporting(false);
    }
  };
  
  // Download CSV template
  const downloadTemplate = () => {
    const template = 'name,email,role,password\nJohn Doe,john@example.com,User,password123\nJane Smith,jane@example.com,Admin,';
    const blob = new Blob([template], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'user-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };
  
  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="flex gap-2 border-b pb-2">
        <Button 
          variant={activeSubTab === 'active' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveSubTab('active')}
        >
          Active Users ({activeUsers.length})
        </Button>
        <Button 
          variant={activeSubTab === 'archived' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveSubTab('archived')}
        >
          Archived ({archivedUsers.length})
        </Button>
        <Button 
          variant={activeSubTab === 'roles' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveSubTab('roles')}
        >
          Roles
        </Button>
        <Button 
          variant={activeSubTab === 'invites' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveSubTab('invites')}
        >
          Invite Links
        </Button>
      </div>
      
      {/* Active Users Sub-tab */}
      {activeSubTab === 'active' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Active Users</CardTitle>
              <CardDescription>Manage active user accounts and assign roles</CardDescription>
            </div>
            <Button variant="outline" onClick={() => setImportDialogOpen(true)}>
              <Upload className="mr-2 h-4 w-4" />
              Import Users
            </Button>
          </CardHeader>
          <CardContent>
            {(!roles || roles.length === 0) && (
              <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                <p className="text-sm text-yellow-800">
                  No roles found. Initialize default roles first.
                </p>
                <Button 
                  size="sm" 
                  className="mt-2"
                  onClick={() => seedDefaultsMutation.mutate()}
                  disabled={seedDefaultsMutation.isPending}
                >
                  {seedDefaultsMutation.isPending ? 'Initializing...' : 'Initialize Roles & Permissions'}
                </Button>
              </div>
            )}
            
            {loadingUsers ? (
              <div className="text-center py-8">Loading users...</div>
            ) : activeUsers.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No active users found</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Last Sign In</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeUsers.map((user: any) => (
                    <TableRow key={user.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          {editingNameUserId === user.id ? (
                            <Input
                              value={editNameValue}
                              onChange={(e) => setEditNameValue(e.target.value)}
                              onBlur={() => saveNameEdit(user.id)}
                              onKeyDown={(e) => handleNameKeyDown(e, user.id)}
                              className="h-7 w-48 text-sm"
                              autoFocus
                            />
                          ) : (
                            <span
                              className="px-2 py-1 -mx-2 rounded cursor-pointer border border-transparent hover:border-border"
                              onClick={() => startEditingName(user)}
                            >
                              {user.name || 'Unknown'}
                            </span>
                          )}
                          {user.openId === currentUser?.openId && (
                            <Badge variant="outline">You</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {editingEmailUserId === user.id ? (
                          <Input
                            value={editEmailValue}
                            onChange={(e) => setEditEmailValue(e.target.value)}
                            onBlur={() => saveEmailEdit(user.id)}
                            onKeyDown={(e) => handleEmailKeyDown(e, user.id)}
                            className="h-7 w-56 text-sm"
                            autoFocus
                          />
                        ) : (
                          <span
                            className="px-2 py-1 -mx-2 rounded cursor-pointer border border-transparent hover:border-border"
                            onClick={() => startEditingEmail(user)}
                          >
                            {user.email || '-'}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Select
                          value={user.roleId?.toString() || (roles?.find((r: any) => r.name === 'User')?.id?.toString() || '')}
                          onValueChange={(value) => {
                            if (value) {
                              setUserRoleMutation.mutate({ userId: user.id, roleId: parseInt(value) });
                            }
                          }}
                          disabled={setUserRoleMutation.isPending}
                        >
                          <SelectTrigger className="w-32">
                            <SelectValue placeholder="Select role" />
                          </SelectTrigger>
                          <SelectContent>
                            {roles?.map((role: any) => (
                              <SelectItem key={role.id} value={role.id.toString()}>
                                {role.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDateDisplayLA(user.lastSignedIn)}
                      </TableCell>
                      <TableCell className="text-right">
                        {/* Hide deactivate button for current user */}
                        {user.openId !== currentUser?.openId && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setUserStatusMutation.mutate({ userId: user.id, isActive: false })}
                            disabled={setUserStatusMutation.isPending}
                          >
                            Deactivate
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
      
      {/* Archived Users Sub-tab */}
      {activeSubTab === 'archived' && (
        <Card>
          <CardHeader>
            <CardTitle>Archived Users</CardTitle>
            <CardDescription>Deactivated user accounts. Click "Restore" to reactivate.</CardDescription>
          </CardHeader>
          <CardContent>
            {loadingUsers ? (
              <div className="text-center py-8">Loading users...</div>
            ) : archivedUsers.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No archived users</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Last Sign In</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {archivedUsers.map((user: any) => (
                    <TableRow key={user.id} className="opacity-60">
                      <TableCell className="font-medium">
                        {editingNameUserId === user.id ? (
                          <Input
                            value={editNameValue}
                            onChange={(e) => setEditNameValue(e.target.value)}
                            onBlur={() => saveNameEdit(user.id)}
                            onKeyDown={(e) => handleNameKeyDown(e, user.id)}
                            className="h-7 w-48 text-sm"
                            autoFocus
                          />
                        ) : (
                          <span
                            className="px-2 py-1 -mx-2 rounded cursor-pointer border border-transparent hover:border-border"
                            onClick={() => startEditingName(user)}
                          >
                            {user.name || 'Unknown'}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {editingEmailUserId === user.id ? (
                          <Input
                            value={editEmailValue}
                            onChange={(e) => setEditEmailValue(e.target.value)}
                            onBlur={() => saveEmailEdit(user.id)}
                            onKeyDown={(e) => handleEmailKeyDown(e, user.id)}
                            className="h-7 w-56 text-sm"
                            autoFocus
                          />
                        ) : (
                          <span
                            className="px-2 py-1 -mx-2 rounded cursor-pointer border border-transparent hover:border-border"
                            onClick={() => startEditingEmail(user)}
                          >
                            {user.email || '-'}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{user.roleName || 'No role'}</Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDateDisplayLA(user.lastSignedIn)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="default"
                          size="sm"
                          onClick={() => setUserStatusMutation.mutate({ userId: user.id, isActive: true })}
                          disabled={setUserStatusMutation.isPending}
                        >
                          Restore
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
      
      {/* Roles Sub-tab */}
      {activeSubTab === 'roles' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Role Management</CardTitle>
              <CardDescription>Create and manage roles with custom permissions</CardDescription>
            </div>
            <Button onClick={() => setCreateRoleDialogOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Create Role
            </Button>
          </CardHeader>
          <CardContent>
            {loadingRoles ? (
              <div className="text-center py-8">Loading roles...</div>
            ) : roles?.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground mb-4">No roles configured yet</p>
                <Button onClick={() => seedDefaultsMutation.mutate()} disabled={seedDefaultsMutation.isPending}>
                  {seedDefaultsMutation.isPending ? 'Initializing...' : 'Initialize Default Roles'}
                </Button>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Role Name</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roles?.map((role: any) => (
                    <TableRow key={role.id}>
                      <TableCell className="font-medium">{role.name}</TableCell>
                      <TableCell className="text-muted-foreground">{role.description || '-'}</TableCell>
                      <TableCell>
                        <Badge variant={role.isSystem ? 'secondary' : 'outline'}>
                          {role.isSystem ? 'System' : 'Custom'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {/* Edit button - disabled for Admin */}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenEditRole(role)}
                            disabled={role.name === 'Admin'}
                            title={role.name === 'Admin' ? 'Admin role cannot be edited' : 'Edit permissions'}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          {/* Delete button - disabled for Admin and User */}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              if (confirm(`Are you sure you want to delete the "${role.name}" role?`)) {
                                deleteRoleMutation.mutate({ id: role.id });
                              }
                            }}
                            disabled={role.isSystem || deleteRoleMutation.isPending}
                            title={role.isSystem ? 'System roles cannot be deleted' : 'Delete role'}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
      
      {/* Invites Sub-tab */}
      {activeSubTab === 'invites' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Invite Links</CardTitle>
              <CardDescription>Generate single-use invite links for new users</CardDescription>
            </div>
            <Dialog open={createInviteDialogOpen} onOpenChange={setCreateInviteDialogOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Create Invite
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create Invite Link</DialogTitle>
                  <DialogDescription>
                    Generate a single-use invite link for a new user
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    New users will be onboarded with basic access. You can assign roles after they register.
                  </p>
                  <div className="space-y-2">
                    <Label>Expires In</Label>
                    <Select
                      value={inviteExpiresInHours.toString()}
                      onValueChange={(value) => setInviteExpiresInHours(parseInt(value))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 hour</SelectItem>
                        <SelectItem value="24">24 hours</SelectItem>
                        <SelectItem value="72">3 days</SelectItem>
                        <SelectItem value="168">7 days</SelectItem>
                        <SelectItem value="720">30 days</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setCreateInviteDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button 
                    onClick={() => createInviteMutation.mutate({ expiresInHours: inviteExpiresInHours })}
                    disabled={createInviteMutation.isPending}
                  >
                    {createInviteMutation.isPending ? 'Creating...' : 'Create & Copy Link'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardHeader>
          <CardContent>
            {loadingInvites ? (
              <div className="text-center py-8">Loading invites...</div>
            ) : inviteLinks?.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No invite links created yet
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Created By</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inviteLinks?.map((link: any) => (
                    <TableRow key={link.id}>
                      <TableCell>{link.createdByName}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDateTimeLA(link.expiresAt)}
                      </TableCell>
                      <TableCell>
                        {link.isUsed ? (
                          <Badge variant="secondary">Used by {link.usedByName}</Badge>
                        ) : link.isExpired ? (
                          <Badge variant="destructive">Expired</Badge>
                        ) : (
                          <Badge variant="default">Active</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {!link.isUsed && !link.isExpired && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => copyInviteLink(link.token)}
                            >
                              <Link className="h-4 w-4 mr-1" />
                              Copy
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => deleteInviteMutation.mutate({ id: link.id })}
                            disabled={deleteInviteMutation.isPending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
      
      {/* Edit Role Permissions Dialog */}
      <Dialog open={editRoleDialogOpen} onOpenChange={setEditRoleDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Role: {selectedRole?.name}</DialogTitle>
            <DialogDescription>
              Toggle permissions for this role
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-6">
            {Object.entries(permissionsByCategory).map(([category, perms]: [string, any]) => (
              <div key={category} className="space-y-3">
                <h4 className="font-medium capitalize border-b pb-2">{category}</h4>
                <div className="space-y-2">
                  {perms.map((perm: any) => (
                    <div key={perm.id} className="flex items-center justify-between py-2">
                      <div>
                        <p className="font-medium text-sm">{perm.name}</p>
                        <p className="text-xs text-muted-foreground">{perm.description}</p>
                      </div>
                      <Switch
                        checked={rolePermissions.includes(perm.id)}
                        onCheckedChange={() => togglePermission(perm.id)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditRoleDialogOpen(false)}>
              Cancel
            </Button>
            <Button 
              onClick={handleSaveRolePermissions}
              disabled={setRolePermissionsMutation.isPending}
            >
              {setRolePermissionsMutation.isPending ? 'Saving...' : 'Save Permissions'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Role Dialog */}
      <Dialog open={createRoleDialogOpen} onOpenChange={setCreateRoleDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Role</DialogTitle>
            <DialogDescription>
              Create a custom role with specific permissions
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Role Name</Label>
              <Input
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="e.g., Front Desk"
              />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input
                value={newRoleDescription}
                onChange={(e) => setNewRoleDescription(e.target.value)}
                placeholder="Optional description"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateRoleDialogOpen(false)}>
              Cancel
            </Button>
            <Button 
              onClick={() => createRoleMutation.mutate({ name: newRoleName, description: newRoleDescription })}
              disabled={!newRoleName || createRoleMutation.isPending}
            >
              {createRoleMutation.isPending ? 'Creating...' : 'Create Role'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      {/* Import Users Dialog */}
      <Dialog open={importDialogOpen} onOpenChange={(open) => {
        setImportDialogOpen(open);
        if (!open) {
          setImportFile(null);
          setImportProgress(null);
          if (fileInputRef.current) fileInputRef.current.value = '';
        }
      }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              Import Users
            </DialogTitle>
            <DialogDescription>
              Upload a CSV file to bulk import users. Users with passwords will be active immediately; users without passwords need to claim their accounts via invite link.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            {/* Template Download */}
            <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
                <span className="text-sm">Download template</span>
              </div>
              <Button variant="outline" size="sm" onClick={downloadTemplate}>
                <Download className="h-4 w-4 mr-1" />
                Template
              </Button>
            </div>
            
            {/* CSV Format Info */}
            <div className="text-sm text-muted-foreground p-3 bg-muted/50 rounded-lg">
              <p className="font-medium mb-1">CSV Format:</p>
              <p>name, email, role, password</p>
              <p className="text-xs mt-1">Role: "Admin" or "User" (defaults to User)</p>
              <p className="text-xs">Password: min 6 chars (optional - leave blank to require invite)</p>
            </div>
            
            {/* File Input */}
            <div className="space-y-2">
              <label className="text-sm font-medium">Select CSV File</label>
              <Input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleFileSelect}
                disabled={isImporting}
              />
              {importFile && (
                <p className="text-sm text-muted-foreground">
                  Selected: {importFile.name}
                </p>
              )}
            </div>
            
            {/* Progress */}
            {importProgress && (
              <div className="space-y-2 p-3 bg-muted rounded-lg">
                <div className="flex items-center gap-2">
                  {importProgress.failed === 0 ? (
                    <CheckCircle className="h-5 w-5 text-green-500" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-yellow-500" />
                  )}
                  <span className="font-medium">
                    Import Complete
                  </span>
                </div>
                <div className="text-sm space-y-1">
                  <p className="text-green-600">✓ {importProgress.success} users imported successfully</p>
                  {importProgress.failed > 0 && (
                    <p className="text-red-600">✗ {importProgress.failed} rows failed</p>
                  )}
                </div>
                {importProgress.errors.length > 0 && (
                  <div className="mt-2 max-h-32 overflow-y-auto text-xs space-y-1">
                    {importProgress.errors.slice(0, 10).map((err, i) => (
                      <p key={i} className="text-red-600">
                        Row {err.row}: {err.error}
                      </p>
                    ))}
                    {importProgress.errors.length > 10 && (
                      <p className="text-muted-foreground">...and {importProgress.errors.length - 10} more errors</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportDialogOpen(false)}>
              {importProgress ? 'Close' : 'Cancel'}
            </Button>
            {!importProgress && (
              <Button onClick={handleImport} disabled={!importFile || isImporting}>
                {isImporting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Importing...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4 mr-2" />
                    Import
                  </>
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}


// ============ SECURITY & COMPLIANCE TAB COMPONENT ============
function SecurityComplianceTab() {
  const { data: auditStats, isLoading: loadingStats } = trpc.auditLogs.stats.useQuery();
  
  return (
    <div className="space-y-6">
      {/* Security Overview */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" />
            <CardTitle>Security & HIPAA Compliance</CardTitle>
          </div>
          <CardDescription>
            Overview of security measures and compliance status for Modulo
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Security Status Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 border rounded-lg bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800">
              <div className="flex items-center gap-2 mb-2">
                <Lock className="h-4 w-4 text-green-600" />
                <span className="font-medium text-green-700 dark:text-green-400">Data Encryption</span>
              </div>
              <p className="text-sm text-green-600 dark:text-green-500">All data encrypted in transit (TLS 1.3) and at rest (AES-256)</p>
            </div>
            
            <div className="p-4 border rounded-lg bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800">
              <div className="flex items-center gap-2 mb-2">
                <Key className="h-4 w-4 text-green-600" />
                <span className="font-medium text-green-700 dark:text-green-400">Access Control</span>
              </div>
              <p className="text-sm text-green-600 dark:text-green-500">Role-based access control (RBAC) with permission management</p>
            </div>
            
            <div className="p-4 border rounded-lg bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800">
              <div className="flex items-center gap-2 mb-2">
                <Activity className="h-4 w-4 text-green-600" />
                <span className="font-medium text-green-700 dark:text-green-400">Audit Logging</span>
              </div>
              <p className="text-sm text-green-600 dark:text-green-500">Comprehensive audit trail for all PHI access and system events</p>
            </div>
          </div>
          
          {/* Audit Log Statistics */}
          <div className="border rounded-lg p-4">
            <h3 className="font-semibold mb-4 flex items-center gap-2">
              <Activity className="h-4 w-4" />
              Audit Log Statistics
            </h3>
            {loadingStats ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map(i => (
                  <Skeleton key={i} className="h-20" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="text-center p-3 bg-muted/50 rounded-lg">
                  <div className="text-2xl font-bold text-primary">{auditStats?.totalLogs?.toLocaleString() || 0}</div>
                  <div className="text-sm text-muted-foreground">Total Audit Entries</div>
                </div>
                <div className="text-center p-3 bg-muted/50 rounded-lg">
                  <div className="flex items-center justify-center gap-1">
                    <LogIn className="h-4 w-4 text-green-600" />
                    <span className="text-2xl font-bold text-green-600">{auditStats?.loginCount?.toLocaleString() || 0}</span>
                  </div>
                  <div className="text-sm text-muted-foreground">Successful Logins</div>
                </div>
                <div className="text-center p-3 bg-muted/50 rounded-lg">
                  <div className="flex items-center justify-center gap-1">
                    <AlertOctagon className="h-4 w-4 text-red-600" />
                    <span className="text-2xl font-bold text-red-600">{auditStats?.failedLoginCount?.toLocaleString() || 0}</span>
                  </div>
                  <div className="text-sm text-muted-foreground">Failed Login Attempts</div>
                </div>
                <div className="text-center p-3 bg-muted/50 rounded-lg">
                  <div className="flex items-center justify-center gap-1">
                    <Eye className="h-4 w-4 text-blue-600" />
                    <span className="text-2xl font-bold text-blue-600">{auditStats?.phiViewCount?.toLocaleString() || 0}</span>
                  </div>
                  <div className="text-sm text-muted-foreground">PHI Access Events</div>
                </div>
              </div>
            )}
            {auditStats?.lastLoginTime && (
              <div className="mt-4 text-sm text-muted-foreground">
                Last successful login: {formatDateTimeLA(auditStats.lastLoginTime)}
              </div>
            )}
            {auditStats?.lastFailedLoginTime && (
              <div className="text-sm text-red-600">
                Last failed login attempt: {formatDateTimeLA(auditStats.lastFailedLoginTime)}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
      
      {/* HIPAA Compliance Measures */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-primary" />
            <CardTitle>HIPAA Compliance Measures</CardTitle>
          </div>
          <CardDescription>
            Technical safeguards implemented to protect Protected Health Information (PHI)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="border-l-4 border-primary pl-4">
              <h4 className="font-semibold">Access Controls</h4>
              <ul className="text-sm text-muted-foreground mt-1 space-y-1">
                <li>• Unique user identification for all system users</li>
                <li>• Role-based access control (RBAC) with granular permissions</li>
                <li>• Automatic session timeout after period of inactivity</li>
                <li>• Password requirements enforced (minimum 8 characters)</li>
              </ul>
            </div>
            
            <div className="border-l-4 border-primary pl-4">
              <h4 className="font-semibold">Audit Controls</h4>
              <ul className="text-sm text-muted-foreground mt-1 space-y-1">
                <li>• All PHI access logged with user ID, timestamp, and action</li>
                <li>• Login/logout events tracked with IP address and user agent</li>
                <li>• Failed login attempts recorded for security monitoring</li>
                <li>• Patient record views logged (not just modifications)</li>
                <li>• Audit logs retained and available for compliance review</li>
              </ul>
            </div>
            
            <div className="border-l-4 border-primary pl-4">
              <h4 className="font-semibold">Transmission Security</h4>
              <ul className="text-sm text-muted-foreground mt-1 space-y-1">
                <li>• All data transmitted over HTTPS with TLS 1.3 encryption</li>
                <li>• Secure cookie handling with HttpOnly and Secure flags</li>
                <li>• API endpoints protected with authentication tokens</li>
              </ul>
            </div>
            
            <div className="border-l-4 border-primary pl-4">
              <h4 className="font-semibold">Data Integrity</h4>
              <ul className="text-sm text-muted-foreground mt-1 space-y-1">
                <li>• Database encryption at rest (AES-256)</li>
                <li>• Regular automated backups with point-in-time recovery</li>
                <li>• Input validation and sanitization on all forms</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>
      
      {/* Internal Use Notice */}
      <Card className="border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20">
        <CardContent className="pt-6">
          <div className="flex items-start gap-3">
            <Shield className="h-5 w-5 text-blue-600 mt-0.5" />
            <div>
              <h4 className="font-semibold text-blue-700 dark:text-blue-400">Internal System Notice</h4>
              <p className="text-sm text-blue-600 dark:text-blue-500 mt-1">
                This system is for internal use by authorized Modulo users only. 
                All access to patient information is logged and monitored. 
                Unauthorized access or disclosure of patient information is prohibited and may result in disciplinary action.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}


// ============ DATA MANAGEMENT TAB COMPONENT ============
function DataManagementTab() {
  const { isAdmin, isLoading: permissionsLoading } = usePermissions();
  const utils = trpc.useUtils();
  
  // Import state
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importProgress, setImportProgress] = useState<{ success: number; failed: number; total: number; errors: Array<{ row: number; error: string }> } | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Export state
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ current: number; total: number } | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Bulk import mutation
  const bulkImportMutation = trpc.patients.bulkImport.useMutation({
    onSuccess: (result) => {
      setImportProgress({
        success: result.success,
        failed: result.failed,
        total: result.success + result.failed,
        errors: result.errors,
      });
      setIsImporting(false);
      if (result.success > 0) {
        utils.patients.list.invalidate();
      }
      if (result.failed === 0) {
        toast.success(`Successfully imported ${result.success} patients`);
      } else {
        toast.warning(`Imported ${result.success} patients, ${result.failed} failed`);
      }
    },
    onError: (error: any) => {
      toast.error(`Import failed: ${error.message}`);
      setIsImporting(false);
    },
  });

  // Parse CSV file
  const parseCSV = (text: string): Array<Record<string, string>> => {
    const lines = text.split('\n').filter(line => line.trim());
    if (lines.length < 2) return [];
    
    const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/["']/g, ''));
    const rows: Array<Record<string, string>> = [];
    
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map(v => v.trim().replace(/["']/g, ''));
      const row: Record<string, string> = {};
      headers.forEach((header, index) => {
        row[header] = values[index] || '';
      });
      rows.push(row);
    }
    
    return rows;
  };

  // Handle file selection
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.name.endsWith('.csv')) {
        toast.error('Please select a CSV file');
        return;
      }
      setImportFile(file);
      setImportProgress(null);
    }
  };

  // Handle import
  const handleImport = async () => {
    if (!importFile) return;
    
    setIsImporting(true);
    setImportProgress(null);
    
    try {
      const text = await importFile.text();
      const rows = parseCSV(text);
      
      if (rows.length === 0) {
        toast.error('No valid data found in CSV');
        setIsImporting(false);
        return;
      }
      
      // Map CSV columns to expected format
      const mappedRows = rows.map(row => ({
        patient_id: row.patient_id || row.patientid || row.mrn || '',
        first_name: row.first_name || row.firstname || '',
        last_name: row.last_name || row.lastname || '',
        date_of_birth: row.date_of_birth || row.dateofbirth || row.dob || '',
        gender: row.gender || row.sex || '',
        preferred_language: row.preferred_language || row.language || '',
        // Primary contact
        contact_relationship: row.contact_relationship || row.relationship || '',
        contact_phone: row.contact_phone || row.phone || '',
        contact_email: row.contact_email || row.email || '',
        // Secondary contact
        secondary_relationship: row.secondary_relationship || '',
        secondary_phone: row.secondary_phone || '',
        secondary_email: row.secondary_email || '',
      }));
      
      bulkImportMutation.mutate({ rows: mappedRows });
    } catch (error) {
      toast.error('Failed to read CSV file');
      setIsImporting(false);
    }
  };

  // Handle export
  const handleExport = async () => {
    setIsExporting(true);
    setExportProgress({ current: 0, total: 0 });
    
    try {
      // Get total count first
      const countResult = await utils.patients.count.fetch({ includeInactive: false });
      const total = countResult;
      setExportProgress({ current: 0, total });
      
      // Fetch in chunks
      const allPatients: any[] = [];
      const chunkSize = 10000;
      let offset = 0;
      
      while (offset < total) {
        const chunk = await utils.patients.bulkExport.fetch({
          offset,
          limit: chunkSize,
          includeInactive: false,
        });
        
        allPatients.push(...chunk.patients);
        offset += chunkSize;
        setExportProgress({ current: Math.min(offset, total), total });
      }
      
      // Generate CSV
      const headers = ['first_name', 'last_name', 'date_of_birth', 'preferred_language', 'notes', 'contact_phone', 'contact_email', 'contact_relationship'];
      const csvContent = [
        headers.join(','),
        ...allPatients.map(p => [
          p.first_name,
          p.last_name,
          p.date_of_birth,
          p.preferred_language,
          p.notes,
          p.contact_phone,
          p.contact_email,
          p.contact_relationship,
        ].map(v => `"${(v || '').replace(/"/g, '""')}"`).join(','))
      ].join('\n');
      
      // Download file
      const blob = new Blob([csvContent], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `patients-export-${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      toast.success(`Exported ${allPatients.length} patients`);
      setExportDialogOpen(false);
    } catch (error: any) {
      toast.error(`Export failed: ${error.message}`);
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  // Show loading state while permissions are being fetched
  if (permissionsLoading) {
    return (
      <Card>
        <CardContent className="py-12">
          <div className="flex items-center justify-center">
            <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        </CardContent>
      </Card>
    );
  }

  // Check if user is admin
  if (!isAdmin) {
    return (
      <Card>
        <CardContent className="py-12">
          <div className="text-center text-muted-foreground">
            <AlertTriangle className="h-12 w-12 mx-auto mb-4 text-yellow-500" />
            <h3 className="text-lg font-medium mb-2">Admin Access Required</h3>
            <p>You need administrator privileges to access data management features.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Patient Data Import/Export */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Patient Data
          </CardTitle>
          <CardDescription>
            Import and export patient records in bulk using CSV files
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {/* Import Section */}
            <div className="p-4 border rounded-lg space-y-3">
              <div className="flex items-center gap-2">
                <Upload className="h-5 w-5 text-blue-500" />
                <h4 className="font-medium">Import Patients</h4>
              </div>
              <p className="text-sm text-muted-foreground">
                Upload a CSV file to bulk import patient records. Only name and date of birth are required.
              </p>
              <Button onClick={() => setImportDialogOpen(true)} className="w-full">
                <Upload className="mr-2 h-4 w-4" />
                Import Patients
              </Button>
            </div>
            
            {/* Export Section */}
            <div className="p-4 border rounded-lg space-y-3">
              <div className="flex items-center gap-2">
                <Download className="h-5 w-5 text-green-500" />
                <h4 className="font-medium">Export Patients</h4>
              </div>
              <p className="text-sm text-muted-foreground">
                Download all patient data as a CSV file for backup or migration purposes.
              </p>
              <Button onClick={() => setExportDialogOpen(true)} variant="outline" className="w-full">
                <Download className="mr-2 h-4 w-4" />
                Export Patients
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Import Dialog */}
      <Dialog open={importDialogOpen} onOpenChange={(open) => {
        setImportDialogOpen(open);
        if (!open) {
          setImportFile(null);
          setImportProgress(null);
          if (fileInputRef.current) fileInputRef.current.value = '';
        }
      }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              Import Patients
            </DialogTitle>
            <DialogDescription>
              Upload a CSV file to bulk import patients. Required: patient_id (MRN), name, DOB, gender.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            {/* Template Download */}
            <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
                <span className="text-sm">Download template</span>
              </div>
              <Button variant="outline" size="sm" asChild>
                <a href="/patient-import-template.csv" download>
                  <Download className="h-4 w-4 mr-1" />
                  Template
                </a>
              </Button>
            </div>
            
            {/* File Input */}
            <div className="space-y-2">
              <Label>Select CSV File</Label>
              <Input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleFileSelect}
                disabled={isImporting}
              />
              {importFile && (
                <p className="text-sm text-muted-foreground">
                  Selected: {importFile.name}
                </p>
              )}
            </div>
            
            {/* Progress */}
            {importProgress && (
              <div className="space-y-2 p-3 bg-muted rounded-lg">
                <div className="flex items-center gap-2">
                  {importProgress.failed === 0 ? (
                    <CheckCircle className="h-5 w-5 text-green-500" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-yellow-500" />
                  )}
                  <span className="font-medium">
                    Import Complete
                  </span>
                </div>
                <div className="text-sm space-y-1">
                  <p className="text-green-600">✓ {importProgress.success} patients imported successfully</p>
                  {importProgress.failed > 0 && (
                    <p className="text-red-600">✗ {importProgress.failed} rows failed</p>
                  )}
                </div>
                {importProgress.errors.length > 0 && (
                  <div className="mt-2 max-h-32 overflow-y-auto text-xs space-y-1">
                    {importProgress.errors.slice(0, 10).map((err, i) => (
                      <p key={i} className="text-red-600">
                        Row {err.row}: {err.error}
                      </p>
                    ))}
                    {importProgress.errors.length > 10 && (
                      <p className="text-muted-foreground">...and {importProgress.errors.length - 10} more errors</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportDialogOpen(false)}>
              {importProgress ? 'Close' : 'Cancel'}
            </Button>
            {!importProgress && (
              <Button onClick={handleImport} disabled={!importFile || isImporting}>
                {isImporting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Importing...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4 mr-2" />
                    Import
                  </>
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Export Dialog */}
      <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="h-5 w-5" />
              Export Patients
            </DialogTitle>
            <DialogDescription>
              Download all patient data as a CSV file.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            {exportProgress && (
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Exporting patients...</span>
                  <span>{exportProgress.current.toLocaleString()} / {exportProgress.total.toLocaleString()}</span>
                </div>
                <Progress value={(exportProgress.current / exportProgress.total) * 100} />
              </div>
            )}
            
            {!isExporting && !exportProgress && (
              <p className="text-sm text-muted-foreground">
                This will export all active patients in CSV format. The file can be used for backup or to import into another system.
              </p>
            )}
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setExportDialogOpen(false)} disabled={isExporting}>
              Cancel
            </Button>
            <Button onClick={handleExport} disabled={isExporting}>
              {isExporting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Exporting...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4 mr-2" />
                  Export CSV
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}


// ============ KIOSK MANAGEMENT TAB COMPONENT ============
function KioskManagementTab() {
  const [activeSubTab, setActiveSubTab] = useState<'analytics' | 'devices'>('analytics');
  const [selectedLocationId, setSelectedLocationId] = useState<number | undefined>(undefined);
  const [dateRange, setDateRange] = useState<'7' | '30' | '90'>('30');
  
  // Queries
  const { data: locations } = trpc.locations.list.useQuery();
  const { data: analytics, isLoading: analyticsLoading } = trpc.kiosk.getAnalytics.useQuery({
    locationId: selectedLocationId,
  });
  const { data: trends, isLoading: trendsLoading } = trpc.kiosk.getTrends.useQuery({
    locationId: selectedLocationId,
    days: parseInt(dateRange),
  });
  const { data: locationAnalytics, isLoading: locationAnalyticsLoading } = trpc.kiosk.getAnalyticsByLocation.useQuery();
  const { data: activeSessions, isLoading: sessionsLoading, refetch: refetchSessions } = trpc.kiosk.getActiveSessions.useQuery();
  const { data: sessionStats, isLoading: statsLoading } = trpc.kiosk.getSessionStats.useQuery();
  
  // Mutations
  const endSessionMutation = trpc.kiosk.endSessionRemotely.useMutation({
    onSuccess: () => {
      toast.success('Kiosk session ended successfully');
      refetchSessions();
    },
    onError: (error) => {
      toast.error(error.message || 'Failed to end session');
    },
  });

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return '-';
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    if (mins === 0) return `${secs}s`;
    return `${mins}m ${secs}s`;
  };

  const formatSessionDuration = (createdAt: Date) => {
    const now = new Date();
    const created = new Date(createdAt);
    const diffMs = now.getTime() - created.getTime();
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    if (hours === 0) return `${mins}m`;
    return `${hours}h ${mins}m`;
  };

  return (
    <div className="space-y-6">
      {/* Sub-tabs */}
      <div className="flex gap-2 border-b pb-2">
        <Button
          variant={activeSubTab === 'analytics' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveSubTab('analytics')}
        >
          <BarChart3 className="h-4 w-4 mr-2" />
          Analytics
        </Button>
        <Button
          variant={activeSubTab === 'devices' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveSubTab('devices')}
        >
          <Tablet className="h-4 w-4 mr-2" />
          Active Devices
        </Button>
      </div>

      {activeSubTab === 'analytics' && (
        <div className="space-y-6">
          {/* Filters */}
          <div className="flex gap-4 items-center">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <Select
                value={selectedLocationId?.toString() || 'all'}
                onValueChange={(v) => setSelectedLocationId(v === 'all' ? undefined : parseInt(v))}
              >
                <SelectTrigger className="w-[200px]">
                  <SelectValue placeholder="All Locations" />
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
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <Select value={dateRange} onValueChange={(v) => setDateRange(v as '7' | '30' | '90')}>
                <SelectTrigger className="w-[150px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7">Last 7 days</SelectItem>
                  <SelectItem value="30">Last 30 days</SelectItem>
                  <SelectItem value="90">Last 90 days</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Summary Stats */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-blue-100 rounded-lg">
                    <Users className="h-6 w-6 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Total Check-ins</p>
                    <div className="text-2xl font-bold">
                      {analyticsLoading ? <Skeleton className="h-8 w-16" /> : analytics?.totalCheckIns || 0}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
            
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-green-100 rounded-lg">
                    <Tablet className="h-6 w-6 text-green-600" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">On Kiosk</p>
                    <div className="text-2xl font-bold">
                      {analyticsLoading ? <Skeleton className="h-8 w-16" /> : analytics?.methodBreakdown?.kiosk_forms || 0}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
            
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-purple-100 rounded-lg">
                    <Smartphone className="h-6 w-6 text-purple-600" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Sent to Phone</p>
                    <div className="text-2xl font-bold">
                      {analyticsLoading ? <Skeleton className="h-8 w-16" /> : analytics?.methodBreakdown?.sent_to_phone || 0}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
            
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-orange-100 rounded-lg">
                    <Clock className="h-6 w-6 text-orange-600" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Avg. Completion</p>
                    <div className="text-2xl font-bold">
                      {analyticsLoading ? <Skeleton className="h-8 w-16" /> : formatDuration(analytics?.averageCompletionTimeSeconds || null)}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Check-in Trends Chart */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5" />
                Check-in Trends
              </CardTitle>
              <CardDescription>Daily check-in volume over the selected period</CardDescription>
            </CardHeader>
            <CardContent>
              {trendsLoading ? (
                <div className="h-64 flex items-center justify-center">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : trends && trends.length > 0 ? (
                <div className="space-y-4">
                  {/* Simple bar chart representation */}
                  <div className="flex items-end gap-1 h-48">
                    {trends.map((day, i) => {
                      const maxCount = Math.max(...trends.map(t => t.count));
                      const height = maxCount > 0 ? (day.count / maxCount) * 100 : 0;
                      return (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1">
                          <div className="w-full flex flex-col items-center">
                            <span className="text-xs text-muted-foreground">{day.count}</span>
                            <div 
                              className="w-full bg-primary rounded-t transition-all"
                              style={{ height: `${Math.max(height, 4)}%` }}
                              title={`${day.date}: ${day.count} check-ins (${day.kioskForms} kiosk, ${day.sentToPhone} phone)`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{trends[0]?.date}</span>
                    <span>{trends[trends.length - 1]?.date}</span>
                  </div>
                  {/* Legend */}
                  <div className="flex gap-4 justify-center text-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 bg-green-500 rounded" />
                      <span>Kiosk Forms</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 bg-purple-500 rounded" />
                      <span>Sent to Phone</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-muted-foreground">
                  No check-in data for the selected period
                </div>
              )}
            </CardContent>
          </Card>

          {/* Analytics by Location */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5" />
                Performance by Location
              </CardTitle>
              <CardDescription>Check-in statistics for each location</CardDescription>
            </CardHeader>
            <CardContent>
              {locationAnalyticsLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
                </div>
              ) : locationAnalytics && locationAnalytics.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Location</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Kiosk</TableHead>
                      <TableHead className="text-right">Phone</TableHead>
                      <TableHead className="text-right">Completed</TableHead>
                      <TableHead className="text-right">Avg. Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {locationAnalytics.map((loc) => (
                      <TableRow key={loc.locationId}>
                        <TableCell className="font-medium">{loc.locationName}</TableCell>
                        <TableCell className="text-right">{loc.totalCheckIns}</TableCell>
                        <TableCell className="text-right">{loc.kioskForms}</TableCell>
                        <TableCell className="text-right">{loc.sentToPhone}</TableCell>
                        <TableCell className="text-right">
                          <Badge variant="outline" className="bg-green-50 text-green-700">
                            {loc.completed}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">{formatDuration(loc.avgCompletionSeconds)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="py-8 text-center text-muted-foreground">
                  No location data available
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeSubTab === 'devices' && (
        <div className="space-y-6">
          {/* Session Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-green-100 rounded-lg">
                    <Monitor className="h-6 w-6 text-green-600" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Active Kiosks</p>
                    <p className="text-2xl font-bold">
                      {statsLoading ? <Skeleton className="h-8 w-12" /> : sessionStats?.activeSessions || 0}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
            
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-blue-100 rounded-lg">
                    <Tablet className="h-6 w-6 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Sessions Today</p>
                    <p className="text-2xl font-bold">
                      {statsLoading ? <Skeleton className="h-8 w-12" /> : sessionStats?.sessionsToday || 0}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
            
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-purple-100 rounded-lg">
                    <Users className="h-6 w-6 text-purple-600" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Check-ins Today</p>
                    <p className="text-2xl font-bold">
                      {statsLoading ? <Skeleton className="h-8 w-12" /> : sessionStats?.checkInsToday || 0}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Active Sessions Table */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Monitor className="h-5 w-5" />
                  Active Kiosk Sessions
                </CardTitle>
                <CardDescription>Currently running kiosk devices</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => refetchSessions()}>
                <RefreshCw className="h-4 w-4 mr-2" />
                Refresh
              </Button>
            </CardHeader>
            <CardContent>
              {sessionsLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
                </div>
              ) : activeSessions && activeSessions.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Location</TableHead>
                      <TableHead>Started By</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead>Last Activity</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activeSessions.map((session) => (
                      <TableRow key={session.id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">{session.locationName}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium">{session.userName}</p>
                            <p className="text-xs text-muted-foreground">{session.userEmail}</p>
                          </div>
                        </TableCell>
                        <TableCell>{formatSessionDuration(session.createdAt)}</TableCell>
                        <TableCell>
                          {session.lastActivityAt ? formatDateTimeLA(new Date(session.lastActivityAt)) : '-'}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="bg-green-50 text-green-700">
                            <div className="w-2 h-2 bg-green-500 rounded-full mr-2 animate-pulse" />
                            Active
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => {
                              if (confirm('Are you sure you want to end this kiosk session? The device will return to the login screen.')) {
                                endSessionMutation.mutate({ sessionId: session.id });
                              }
                            }}
                            disabled={endSessionMutation.isPending}
                          >
                            {endSessionMutation.isPending ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <>
                                <Power className="h-4 w-4 mr-1" />
                                End
                              </>
                            )}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="py-12 text-center">
                  <Monitor className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No active kiosk sessions</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Kiosk sessions will appear here when staff log into kiosk mode
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
