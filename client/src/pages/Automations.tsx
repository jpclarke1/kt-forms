import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { usePermissions } from "@/hooks/usePermissions";
import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import { 
  Bell, 
  MessageSquare, 
  Clock, 
  Settings, 
  Plus, 
  Edit, 
  Trash2, 
  Eye, 
  Save,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Copy,
  Users,
  Calendar,
  FileText,
  Send,
  History,
  Mail
} from "lucide-react";
import { formatDateOnlyLA, formatDateTimeLA } from "@shared/dateUtils";

export default function Automations() {
  const { isAdmin, isLoading } = usePermissions();
  const [activeTab, setActiveTab] = useState("reminders");

  // Show loading state while permissions are being fetched
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Check if user is admin
  if (!isAdmin) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Access Denied
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">
              You don't have permission to access the Automations settings. 
              Please contact an administrator if you need access.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
      <div className="p-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Automations</h1>
          <p className="text-muted-foreground text-sm">
            Configure automated appointment reminders and recall campaigns
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full grid-cols-4 lg:w-auto lg:inline-grid">
            <TabsTrigger value="reminders" className="gap-2">
              <Bell className="h-4 w-4" />
              <span className="hidden sm:inline">Reminders</span>
            </TabsTrigger>
            <TabsTrigger value="recalls" className="gap-2">
              <RefreshCw className="h-4 w-4" />
              <span className="hidden sm:inline">Recalls</span>
            </TabsTrigger>
            <TabsTrigger value="templates" className="gap-2">
              <FileText className="h-4 w-4" />
              <span className="hidden sm:inline">Templates</span>
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-2">
              <History className="h-4 w-4" />
              <span className="hidden sm:inline">History</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="reminders" className="space-y-4">
            <ReminderSettings />
          </TabsContent>

          <TabsContent value="recalls" className="space-y-4">
            <RecallCampaigns />
          </TabsContent>

          <TabsContent value="templates" className="space-y-4">
            <MessageTemplates />
          </TabsContent>

          <TabsContent value="history" className="space-y-4">
            <MessageHistory />
          </TabsContent>
        </Tabs>
      </div>
  );
}

// Reminder Settings Component
function ReminderSettings() {
  const [reminderDays, setReminderDays] = useState("3,2,1");
  const [reminderTime, setReminderTime] = useState("09:00");
  const [isEnabled, setIsEnabled] = useState(true);
  const [sendSms, setSendSms] = useState(true);
  const [sendEmail, setSendEmail] = useState(false);
  const [selectedTemplateIncomplete, setSelectedTemplateIncomplete] = useState<string>("");
  const [selectedTemplateComplete, setSelectedTemplateComplete] = useState<string>("");
  const [selectedTemplateIncompleteEs, setSelectedTemplateIncompleteEs] = useState<string>("");
  const [selectedTemplateCompleteEs, setSelectedTemplateCompleteEs] = useState<string>("");
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const { data: settings, refetch: refetchSettings, isLoading: settingsLoading, error: settingsError } = trpc.automations.reminders.get.useQuery({ locationId: undefined });
  const { data: templates, isLoading: templatesLoading, error: templatesError } = trpc.automations.templates.getAll.useQuery();

  // Debug logging
  useEffect(() => {
    if (templatesError) {
      console.error('[Automations] Templates query error:', templatesError);
    }
    if (settingsError) {
      console.error('[Automations] Settings query error:', settingsError);
    }
    console.log('[Automations] Templates loaded:', templates?.length ?? 0, 'templates');
    console.log('[Automations] Settings loaded:', settings ? 'yes' : 'no');
  }, [templates, settings, templatesError, settingsError]);
  const triggerRemindersMutation = trpc.admin.triggerJob.useMutation({
    onSuccess: (data) => {
      toast.success("Appointment reminders job triggered successfully. Check the History tab for results.");
    },
    onError: (error) => {
      toast.error(`Failed to trigger reminders: ${error.message}`);
    },
  });

  const saveMutation = trpc.automations.reminders.save.useMutation({
    onSuccess: () => {
      toast.success("Reminder settings saved");
      refetchSettings();
    },
    onError: (error) => {
      toast.error(`Failed to save: ${error.message}`);
    },
  });

  useEffect(() => {
    if (settings) {
      setReminderDays(settings.reminderDays);
      setReminderTime(settings.reminderTime);
      setIsEnabled(settings.isEnabled);
      setSendSms(settings.sendSms ?? true);
      setSendEmail(settings.sendEmail ?? false);
      setSelectedTemplateIncomplete(settings.templateIdFormsIncomplete?.toString() || "");
      setSelectedTemplateComplete(settings.templateIdFormsComplete?.toString() || "");
      setSelectedTemplateIncompleteEs(settings.templateIdFormsIncompleteEs?.toString() || "");
      setSelectedTemplateCompleteEs(settings.templateIdFormsCompleteEs?.toString() || "");
      setSettingsLoaded(true);
      setHasUnsavedChanges(false);
    }
  }, [settings]);

  // Track unsaved changes
  useEffect(() => {
    if (!settingsLoaded) return;

    const currentMatches = settings &&
      reminderDays === settings.reminderDays &&
      reminderTime === settings.reminderTime &&
      isEnabled === settings.isEnabled &&
      sendSms === (settings.sendSms ?? true) &&
      sendEmail === (settings.sendEmail ?? false) &&
      selectedTemplateIncomplete === (settings.templateIdFormsIncomplete?.toString() || "") &&
      selectedTemplateComplete === (settings.templateIdFormsComplete?.toString() || "") &&
      selectedTemplateIncompleteEs === (settings.templateIdFormsIncompleteEs?.toString() || "") &&
      selectedTemplateCompleteEs === (settings.templateIdFormsCompleteEs?.toString() || "");

    setHasUnsavedChanges(!currentMatches);
  }, [settingsLoaded, settings, reminderDays, reminderTime, isEnabled, sendSms, sendEmail,
      selectedTemplateIncomplete, selectedTemplateComplete, selectedTemplateIncompleteEs, selectedTemplateCompleteEs]);

  const handleSave = () => {
    saveMutation.mutate({
      reminderDays,
      reminderTime,
      isEnabled,
      sendSms,
      sendEmail,
      templateIdFormsIncomplete: selectedTemplateIncomplete ? parseInt(selectedTemplateIncomplete) : null,
      templateIdFormsComplete: selectedTemplateComplete ? parseInt(selectedTemplateComplete) : null,
      templateIdFormsIncompleteEs: selectedTemplateIncompleteEs ? parseInt(selectedTemplateIncompleteEs) : null,
      templateIdFormsCompleteEs: selectedTemplateCompleteEs ? parseInt(selectedTemplateCompleteEs) : null,
    });
  };

  // Check if templates are missing
  const incompleteTemplates = templates?.filter(t => t.type === "appointment_reminder_forms_incomplete") || [];
  const completeTemplates = templates?.filter(t => t.type === "appointment_reminder_forms_complete") || [];
  const hasNoTemplates = !templatesLoading && (!templates || templates.length === 0);

  return (
    <div className="space-y-6">
      {/* Alert for unsaved changes or no settings in database */}
      {!settings && settingsLoaded === false && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>No Settings Saved</AlertTitle>
          <AlertDescription>
            These are default values. Click "Save Settings" to store your configuration in the database and sync across all devices.
          </AlertDescription>
        </Alert>
      )}

      {hasUnsavedChanges && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Unsaved Changes</AlertTitle>
          <AlertDescription>
            You have unsaved changes. Click "Save Settings" to sync your changes across all devices.
          </AlertDescription>
        </Alert>
      )}

      {templatesError && (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertTitle>Failed to Load Templates</AlertTitle>
          <AlertDescription>
            Error loading templates: {templatesError.message}. Check the browser console for details.
          </AlertDescription>
        </Alert>
      )}

      {hasNoTemplates && !templatesError && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Templates Not Configured</AlertTitle>
          <AlertDescription>
            No message templates exist. Go to the <strong>Templates</strong> tab and click "Initialize Defaults" to create them.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5" />
                Appointment Reminders
              </CardTitle>
              <CardDescription>
                Configure when and how appointment reminders are sent to patients
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Label htmlFor="reminder-enabled">Enabled</Label>
              <Switch
                id="reminder-enabled"
                checked={isEnabled}
                onCheckedChange={setIsEnabled}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="reminder-days">Reminder Days (before appointment)</Label>
              <Input
                id="reminder-days"
                value={reminderDays}
                onChange={(e) => setReminderDays(e.target.value)}
                placeholder="3,2,1"
              />
              <p className="text-xs text-muted-foreground">
                Comma-separated days. Example: "3,2,1" sends reminders 3, 2, and 1 day(s) before
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="reminder-time">Send Time</Label>
              <Input
                id="reminder-time"
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Time of day to send reminders (in your local timezone)
              </p>
            </div>
          </div>

          <Separator />

          {/* Notification Channels */}
          <div className="space-y-4">
            <h4 className="font-medium">Notification Channels</h4>
            <p className="text-sm text-muted-foreground">
              Choose how reminders are sent to patients. You can enable both SMS and email.
            </p>
            <div className="flex flex-wrap gap-6">
              <div className="flex items-center gap-2">
                <Switch
                  id="send-sms"
                  checked={sendSms}
                  onCheckedChange={setSendSms}
                />
                <Label htmlFor="send-sms" className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4" />
                  Send SMS
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="send-email"
                  checked={sendEmail}
                  onCheckedChange={setSendEmail}
                />
                <Label htmlFor="send-email" className="flex items-center gap-2">
                  <Mail className="h-4 w-4" />
                  Send Email
                </Label>
              </div>
            </div>
            {!sendSms && !sendEmail && (
              <p className="text-sm text-amber-600">
                Warning: No notification channels selected. Reminders will not be sent.
              </p>
            )}
          </div>

          <Separator />

          <div className="space-y-4">
            <h4 className="font-medium">English Templates</h4>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Forms Incomplete Template</Label>
                <Select value={selectedTemplateIncomplete} onValueChange={setSelectedTemplateIncomplete}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select template..." />
                  </SelectTrigger>
                  <SelectContent>
                    {incompleteTemplates.filter(t => t.language === "en").map((t) => (
                      <SelectItem key={t.id} value={t.id.toString()}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Forms Complete Template</Label>
                <Select value={selectedTemplateComplete} onValueChange={setSelectedTemplateComplete}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select template..." />
                  </SelectTrigger>
                  <SelectContent>
                    {completeTemplates.filter(t => t.language === "en").map((t) => (
                      <SelectItem key={t.id} value={t.id.toString()}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="font-medium">Spanish Templates</h4>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Forms Incomplete Template (Spanish)</Label>
                <Select value={selectedTemplateIncompleteEs} onValueChange={setSelectedTemplateIncompleteEs}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select template..." />
                  </SelectTrigger>
                  <SelectContent>
                    {incompleteTemplates.filter(t => t.language === "es").map((t) => (
                      <SelectItem key={t.id} value={t.id.toString()}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Forms Complete Template (Spanish)</Label>
                <Select value={selectedTemplateCompleteEs} onValueChange={setSelectedTemplateCompleteEs}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select template..." />
                  </SelectTrigger>
                  <SelectContent>
                    {completeTemplates.filter(t => t.language === "es").map((t) => (
                      <SelectItem key={t.id} value={t.id.toString()}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => triggerRemindersMutation.mutate({ job: 'appointmentReminders' })}
              disabled={triggerRemindersMutation.isPending || !isEnabled}
            >
              <Send className="h-4 w-4 mr-2" />
              {triggerRemindersMutation.isPending ? "Sending..." : "Test Send Now"}
            </Button>
            <Button
              onClick={handleSave}
              disabled={saveMutation.isPending}
              variant={hasUnsavedChanges ? "destructive" : "default"}
            >
              <Save className="h-4 w-4 mr-2" />
              {saveMutation.isPending ? "Saving..." : hasUnsavedChanges ? "Save Changes*" : "Save Settings"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>How Reminders Work</AlertTitle>
        <AlertDescription>
          <ul className="list-disc list-inside mt-2 space-y-1 text-sm">
            <li>Reminders are sent automatically at the configured time each day</li>
            <li>The system checks if forms are completed before sending</li>
            <li>If forms are incomplete, the form link is included in the message</li>
            <li>If forms are complete, a simple reminder is sent without the link</li>
            <li>Spanish-speaking patients receive messages in Spanish</li>
            <li>Each reminder is only sent once per appointment per day</li>
          </ul>
        </AlertDescription>
      </Alert>
    </div>
  );
}

// Recall Campaigns Component
function RecallCampaigns() {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<any>(null);
  const [viewingCampaign, setViewingCampaign] = useState<any>(null);

  const { data: campaigns, refetch } = trpc.automations.recalls.getAll.useQuery();
  const { data: templates } = trpc.automations.templates.getAll.useQuery();
  
  const createMutation = trpc.automations.recalls.create.useMutation({
    onSuccess: () => {
      toast.success("Campaign created");
      setIsCreateOpen(false);
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to create: ${error.message}`);
    },
  });

  const updateMutation = trpc.automations.recalls.update.useMutation({
    onSuccess: () => {
      toast.success("Campaign updated");
      setEditingCampaign(null);
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to update: ${error.message}`);
    },
  });

  const deleteMutation = trpc.automations.recalls.delete.useMutation({
    onSuccess: () => {
      toast.success("Campaign deleted");
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to delete: ${error.message}`);
    },
  });

  const recallTemplates = templates?.filter(t => t.type === "recall") || [];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <RefreshCw className="h-5 w-5" />
                Recall Campaigns
              </CardTitle>
              <CardDescription>
                Create and manage patient recall campaigns for physicals, follow-ups, and more
              </CardDescription>
            </div>
            <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="h-4 w-4 mr-2" />
                  New Campaign
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle>Create Recall Campaign</DialogTitle>
                  <DialogDescription>
                    Set up a new recall campaign to reach out to patients
                  </DialogDescription>
                </DialogHeader>
                <CampaignForm
                  templates={recallTemplates}
                  onSubmit={(data) => createMutation.mutate(data)}
                  isLoading={createMutation.isPending}
                />
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          {campaigns && campaigns.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Targeting</TableHead>
                  <TableHead>Frequency</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.map((campaign) => {
                  // Build targeting summary
                  const targetingParts: string[] = [];
                  if (campaign.monthsSinceLastVisit) {
                    const months = campaign.monthsSinceLastVisit;
                    targetingParts.push(months >= 12 ? `${Math.floor(months/12)}y+ since visit` : `${months}m+ since visit`);
                  }
                  if (campaign.minAgeMonths || campaign.maxAgeMonths) {
                    const min = campaign.minAgeMonths;
                    const max = campaign.maxAgeMonths;
                    if (min && max) {
                      targetingParts.push(`Age ${min}-${max}m`);
                    } else if (min) {
                      targetingParts.push(`Age ${min}m+`);
                    } else if (max) {
                      targetingParts.push(`Age <${max}m`);
                    }
                  }
                  if (campaign.excludeIfScheduled) {
                    targetingParts.push("Excl. scheduled");
                  }
                  
                  return (
                    <TableRow key={campaign.id}>
                      <TableCell>
                        <div>
                          <span className="font-medium">{campaign.name}</span>
                          {campaign.description && (
                            <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                              {campaign.description}
                            </p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {campaign.recallType.replace(/_/g, " ")}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {targetingParts.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {targetingParts.map((part, i) => (
                              <Badge key={i} variant="secondary" className="text-xs">
                                {part}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-sm">All patients</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">
                          {campaign.frequencyDays ? `Every ${campaign.frequencyDays}d` : "One-time"}
                          <span className="text-muted-foreground"> · {campaign.maxAttempts} max</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        {campaign.isActive ? (
                          <Badge className="bg-green-500">Active</Badge>
                        ) : (
                          <Badge variant="secondary">Inactive</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setViewingCampaign(campaign)}
                            title="View patients"
                          >
                            <Users className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setEditingCampaign(campaign)}
                            title="Edit campaign"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              if (confirm("Are you sure you want to delete this campaign?")) {
                                deleteMutation.mutate({ id: campaign.id });
                              }
                            }}
                            title="Delete campaign"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <RefreshCw className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No recall campaigns yet</p>
              <p className="text-sm">Create your first campaign to start reaching out to patients</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Campaign Dialog */}
      <Dialog open={!!editingCampaign} onOpenChange={(open) => !open && setEditingCampaign(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit Campaign</DialogTitle>
          </DialogHeader>
          {editingCampaign && (
            <CampaignForm
              templates={recallTemplates}
              initialData={editingCampaign}
              onSubmit={(data) => updateMutation.mutate({ id: editingCampaign.id, ...data })}
              isLoading={updateMutation.isPending}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* View Campaign Patients Dialog */}
      <Dialog open={!!viewingCampaign} onOpenChange={(open) => !open && setViewingCampaign(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Campaign Patients: {viewingCampaign?.name}</DialogTitle>
          </DialogHeader>
          {viewingCampaign && <CampaignPatients campaignId={viewingCampaign.id} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Campaign Form Component
function CampaignForm({ 
  templates, 
  initialData, 
  onSubmit, 
  isLoading 
}: { 
  templates: any[];
  initialData?: any;
  onSubmit: (data: any) => void;
  isLoading: boolean;
}) {
  const [name, setName] = useState(initialData?.name || "");
  const [description, setDescription] = useState(initialData?.description || "");
  const [recallType, setRecallType] = useState(initialData?.recallType || "physical_due");
  const [templateId, setTemplateId] = useState(initialData?.templateId?.toString() || "");
  const [templateIdEs, setTemplateIdEs] = useState(initialData?.templateIdEs?.toString() || "");
  const [frequencyDays, setFrequencyDays] = useState(initialData?.frequencyDays?.toString() || "");
  const [maxAttempts, setMaxAttempts] = useState(initialData?.maxAttempts?.toString() || "3");
  const [isActive, setIsActive] = useState(initialData?.isActive ?? true);
  
  // Notification channel settings
  const [sendSms, setSendSms] = useState(initialData?.sendSms ?? true);
  const [sendEmail, setSendEmail] = useState(initialData?.sendEmail ?? false);
  
  // Enhanced campaign settings
  const [targetVisitTypeId, setTargetVisitTypeId] = useState(initialData?.targetVisitTypeId?.toString() || "");
  const [monthsSinceLastVisit, setMonthsSinceLastVisit] = useState(initialData?.monthsSinceLastVisit?.toString() || "");
  const [checkScheduledAppointment, setCheckScheduledAppointment] = useState(initialData?.checkScheduledAppointment ?? false);
  const [scheduledVisitTypeId, setScheduledVisitTypeId] = useState(initialData?.scheduledVisitTypeId?.toString() || "");
  const [excludeIfScheduled, setExcludeIfScheduled] = useState(initialData?.excludeIfScheduled ?? true);
  const [minAgeMonths, setMinAgeMonths] = useState(initialData?.minAgeMonths?.toString() || "");
  const [maxAgeMonths, setMaxAgeMonths] = useState(initialData?.maxAgeMonths?.toString() || "");
  const [selectedLocationIds, setSelectedLocationIds] = useState<number[]>(() => {
    if (initialData?.locationIds) {
      try {
        return JSON.parse(initialData.locationIds);
      } catch { return []; }
    }
    return [];
  });
  const [visitTypeSearch, setVisitTypeSearch] = useState("");
  const [scheduledVisitTypeSearch, setScheduledVisitTypeSearch] = useState("");
  
  // Fetch visit types and locations
  const { data: visitTypes } = trpc.automations.recalls.getVisitTypes.useQuery();
  const { data: locations } = trpc.locations.list.useQuery();
  
  // Filter visit types based on search
  const filteredVisitTypes = visitTypes?.filter(vt => 
    vt.name.toLowerCase().includes(visitTypeSearch.toLowerCase()) ||
    vt.code.toLowerCase().includes(visitTypeSearch.toLowerCase())
  ) || [];
  
  const filteredScheduledVisitTypes = visitTypes?.filter(vt => 
    vt.name.toLowerCase().includes(scheduledVisitTypeSearch.toLowerCase()) ||
    vt.code.toLowerCase().includes(scheduledVisitTypeSearch.toLowerCase())
  ) || [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      name,
      description: description || undefined,
      recallType,
      templateId: templateId ? parseInt(templateId) : null,
      templateIdEs: templateIdEs ? parseInt(templateIdEs) : null,
      frequencyDays: frequencyDays ? parseInt(frequencyDays) : null,
      maxAttempts: parseInt(maxAttempts),
      isActive,
      // Notification channels
      sendSms,
      sendEmail,
      // Enhanced settings
      targetVisitTypeId: targetVisitTypeId ? parseInt(targetVisitTypeId) : null,
      monthsSinceLastVisit: monthsSinceLastVisit ? parseInt(monthsSinceLastVisit) : null,
      checkScheduledAppointment,
      scheduledVisitTypeId: scheduledVisitTypeId ? parseInt(scheduledVisitTypeId) : null,
      excludeIfScheduled,
      minAgeMonths: minAgeMonths ? parseInt(minAgeMonths) : null,
      maxAgeMonths: maxAgeMonths ? parseInt(maxAgeMonths) : null,
      locationIds: selectedLocationIds.length > 0 ? JSON.stringify(selectedLocationIds) : null,
    });
  };
  
  // Helper to convert months to display string
  const monthsToDisplay = (months: string) => {
    if (!months) return "";
    const m = parseInt(months);
    if (m >= 12 && m % 12 === 0) {
      return `${m / 12} year${m / 12 > 1 ? 's' : ''}`;
    }
    return `${m} month${m > 1 ? 's' : ''}`;
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <ScrollArea className="h-[60vh] pr-4">
        <div className="space-y-4">
          {/* Basic Settings */}
          <div className="space-y-2">
            <Label htmlFor="name">Campaign Name *</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Annual Physical Reminder"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Remind patients when they're due for their annual physical..."
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="recallType">Recall Type *</Label>
            <Select value={recallType} onValueChange={setRecallType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="physical_due">Physical Due</SelectItem>
                <SelectItem value="follow_up_due">Follow-up Due</SelectItem>
                <SelectItem value="custom">Custom</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Separator />
          
          {/* Patient Targeting Settings */}
          <div className="space-y-4">
            <h4 className="font-medium flex items-center gap-2">
              <Users className="h-4 w-4" />
              Patient Targeting
            </h4>
            
            {/* Time Since Last Visit */}
            <div className="space-y-2">
              <Label>Time Since Last Appointment Type</Label>
              <div className="grid gap-2 md:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Appointment Type</Label>
                  <div className="relative">
                    <Input
                      placeholder="Search appointment types..."
                      value={visitTypeSearch}
                      onChange={(e) => setVisitTypeSearch(e.target.value)}
                      className="mb-1"
                    />
                    <Select value={targetVisitTypeId} onValueChange={setTargetVisitTypeId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Any appointment type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Any appointment type</SelectItem>
                        {filteredVisitTypes.map((vt) => (
                          <SelectItem key={vt.id} value={vt.id.toString()}>
                            {vt.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Months Since Last Visit</Label>
                  <Input
                    type="number"
                    value={monthsSinceLastVisit}
                    onChange={(e) => setMonthsSinceLastVisit(e.target.value)}
                    placeholder="e.g., 12 for 1 year"
                    min="1"
                  />
                  {monthsSinceLastVisit && (
                    <p className="text-xs text-muted-foreground">
                      = {monthsToDisplay(monthsSinceLastVisit)}
                    </p>
                  )}
                </div>
              </div>
            </div>
            
            {/* Scheduled Appointment Check */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Switch
                  id="checkScheduled"
                  checked={checkScheduledAppointment}
                  onCheckedChange={setCheckScheduledAppointment}
                />
                <Label htmlFor="checkScheduled">Check for scheduled appointments</Label>
              </div>
              
              {checkScheduledAppointment && (
                <div className="ml-6 space-y-2 border-l-2 pl-4">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Check for this appointment type</Label>
                    <div className="relative">
                      <Input
                        placeholder="Search appointment types..."
                        value={scheduledVisitTypeSearch}
                        onChange={(e) => setScheduledVisitTypeSearch(e.target.value)}
                        className="mb-1"
                      />
                      <Select value={scheduledVisitTypeId} onValueChange={setScheduledVisitTypeId}>
                        <SelectTrigger>
                          <SelectValue placeholder="Any scheduled appointment" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="any">Any scheduled appointment</SelectItem>
                          {filteredScheduledVisitTypes.map((vt) => (
                            <SelectItem key={vt.id} value={vt.id.toString()}>
                              {vt.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      id="excludeIfScheduled"
                      checked={excludeIfScheduled}
                      onCheckedChange={setExcludeIfScheduled}
                    />
                    <Label htmlFor="excludeIfScheduled" className="text-sm">
                      Exclude patients who already have this appointment scheduled
                    </Label>
                  </div>
                </div>
              )}
            </div>
            
            {/* Age Range */}
            <div className="space-y-2">
              <Label>Age Range (in months)</Label>
              <div className="grid gap-2 md:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Minimum Age</Label>
                  <Input
                    type="number"
                    value={minAgeMonths}
                    onChange={(e) => setMinAgeMonths(e.target.value)}
                    placeholder="No minimum"
                    min="0"
                  />
                  {minAgeMonths && (
                    <p className="text-xs text-muted-foreground">
                      = {monthsToDisplay(minAgeMonths)}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Maximum Age</Label>
                  <Input
                    type="number"
                    value={maxAgeMonths}
                    onChange={(e) => setMaxAgeMonths(e.target.value)}
                    placeholder="No maximum"
                    min="0"
                  />
                  {maxAgeMonths && (
                    <p className="text-xs text-muted-foreground">
                      = {monthsToDisplay(maxAgeMonths)}
                    </p>
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Common ages: 0-24 months (infant), 24-60 months (toddler), 60-144 months (child), 144-216 months (teen), 216+ months (adult)
              </p>
            </div>
            
            {/* Location Filter */}
            <div className="space-y-2">
              <Label>Filter by Locations</Label>
              <div className="border rounded-md p-2 max-h-32 overflow-y-auto">
                {locations?.map((loc) => (
                  <div key={loc.id} className="flex items-center gap-2 py-1">
                    <input
                      type="checkbox"
                      id={`loc-${loc.id}`}
                      checked={selectedLocationIds.includes(loc.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedLocationIds([...selectedLocationIds, loc.id]);
                        } else {
                          setSelectedLocationIds(selectedLocationIds.filter(id => id !== loc.id));
                        }
                      }}
                      className="h-4 w-4"
                    />
                    <label htmlFor={`loc-${loc.id}`} className="text-sm">{loc.name}</label>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {selectedLocationIds.length === 0 ? "All locations" : `${selectedLocationIds.length} location(s) selected`}
              </p>
            </div>
          </div>

          <Separator />
          
          {/* Message Templates */}
          <div className="space-y-4">
            <h4 className="font-medium flex items-center gap-2">
              <MessageSquare className="h-4 w-4" />
              Message Templates
            </h4>
            
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>English Template</Label>
                <Select value={templateId} onValueChange={setTemplateId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select template..." />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.filter(t => t.language === "en").map((t) => (
                      <SelectItem key={t.id} value={t.id.toString()}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Spanish Template</Label>
                <Select value={templateIdEs} onValueChange={setTemplateIdEs}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select template..." />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.filter(t => t.language === "es").map((t) => (
                      <SelectItem key={t.id} value={t.id.toString()}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <Separator />
          
          {/* Notification Channels */}
          <div className="space-y-4">
            <h4 className="font-medium flex items-center gap-2">
              <Send className="h-4 w-4" />
              Notification Channels
            </h4>
            <p className="text-sm text-muted-foreground">
              Choose how recalls are sent to patients. You can enable both SMS and email.
            </p>
            <div className="flex flex-wrap gap-6">
              <div className="flex items-center gap-2">
                <Switch
                  id="campaign-send-sms"
                  checked={sendSms}
                  onCheckedChange={setSendSms}
                />
                <Label htmlFor="campaign-send-sms" className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4" />
                  Send SMS
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="campaign-send-email"
                  checked={sendEmail}
                  onCheckedChange={setSendEmail}
                />
                <Label htmlFor="campaign-send-email" className="flex items-center gap-2">
                  <Mail className="h-4 w-4" />
                  Send Email
                </Label>
              </div>
            </div>
            {!sendSms && !sendEmail && (
              <p className="text-sm text-amber-600">
                Warning: No notification channels selected. Recalls will not be sent.
              </p>
            )}
          </div>

          <Separator />
          
          {/* Sending Settings */}
          <div className="space-y-4">
            <h4 className="font-medium flex items-center gap-2">
              <Clock className="h-4 w-4" />
              Timing Settings
            </h4>
            
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="frequencyDays">Frequency (days)</Label>
                <Input
                  id="frequencyDays"
                  type="number"
                  value={frequencyDays}
                  onChange={(e) => setFrequencyDays(e.target.value)}
                  placeholder="Leave empty for one-time"
                />
                <p className="text-xs text-muted-foreground">
                  Days between recall attempts. Leave empty for one-time.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="maxAttempts">Max Attempts</Label>
                <Input
                  id="maxAttempts"
                  type="number"
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(e.target.value)}
                  min="1"
                  max="10"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Switch
                id="isActive"
                checked={isActive}
                onCheckedChange={setIsActive}
              />
              <Label htmlFor="isActive">Campaign Active</Label>
            </div>
          </div>
        </div>
      </ScrollArea>

      <DialogFooter>
        <Button type="submit" disabled={isLoading || !name}>
          {isLoading ? "Saving..." : initialData ? "Update Campaign" : "Create Campaign"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// Campaign Patients Component
function CampaignPatients({ campaignId }: { campaignId: number }) {
  const { data: campaignPatients, refetch } = trpc.automations.recalls.getPatients.useQuery({ campaignId });
  const { data: eligiblePatients, isLoading: loadingEligible } = trpc.automations.recalls.getEligiblePatients.useQuery({ campaignId });
  const [patientSearchQuery, setPatientSearchQuery] = useState("");
  const [showEligiblePreview, setShowEligiblePreview] = useState(false);

  // Search patients instead of loading all
  const { data: searchResults, isLoading: searchLoading } = trpc.patients.search.useQuery(
    { query: patientSearchQuery },
    { enabled: patientSearchQuery.length >= 2 }
  );

  const addPatientMutation = trpc.automations.recalls.addPatient.useMutation({
    onSuccess: () => {
      toast.success("Patient added to campaign");
      setPatientSearchQuery("");
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to add patient: ${error.message}`);
    },
  });

  const addEligiblePatientsMutation = trpc.automations.recalls.addEligiblePatients.useMutation({
    onSuccess: (result) => {
      toast.success(`Added ${result.addedCount} patients to campaign`);
      setShowEligiblePreview(false);
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to add patients: ${error.message}`);
    },
  });

  const removePatientMutation = trpc.automations.recalls.removePatient.useMutation({
    onSuccess: () => {
      toast.success("Patient removed from campaign");
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to remove patient: ${error.message}`);
    },
  });

  const updateStatusMutation = trpc.automations.recalls.updatePatientStatus.useMutation({
    onSuccess: () => {
      toast.success("Status updated");
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to update status: ${error.message}`);
    },
  });

  // Filter out patients already in the campaign
  const existingPatientIds = new Set(campaignPatients?.map((cp: any) => cp.patient.id) || []);

  // Filter search results to exclude patients already in campaign
  const availableSearchResults = searchResults?.filter((p: any) => !existingPatientIds.has(p.id)) || [];

  // Filter eligible patients to only show those not already in campaign
  const newEligiblePatients = eligiblePatients?.filter(ep => !existingPatientIds.has(ep.patient.id)) || [];

  return (
    <div className="space-y-4">
      {/* Eligible Patients Preview */}
      <div className="border rounded-lg p-4 bg-muted/30">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h4 className="font-medium flex items-center gap-2">
              <Users className="h-4 w-4" />
              Eligible Patients Based on Campaign Criteria
            </h4>
            <p className="text-sm text-muted-foreground">
              {loadingEligible ? "Loading..." : `${newEligiblePatients.length} patient(s) match the campaign criteria`}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowEligiblePreview(!showEligiblePreview)}
              disabled={loadingEligible || newEligiblePatients.length === 0}
            >
              {showEligiblePreview ? "Hide Preview" : "Preview Patients"}
            </Button>
            <Button
              size="sm"
              onClick={() => addEligiblePatientsMutation.mutate({ campaignId })}
              disabled={loadingEligible || newEligiblePatients.length === 0 || addEligiblePatientsMutation.isPending}
            >
              {addEligiblePatientsMutation.isPending ? "Adding..." : `Add All (${newEligiblePatients.length})`}
            </Button>
          </div>
        </div>
        
        {showEligiblePreview && newEligiblePatients.length > 0 && (
          <div className="mt-3 border rounded bg-background">
            <ScrollArea className="h-[200px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Patient</TableHead>
                    <TableHead>Age</TableHead>
                    <TableHead>Last Appointment</TableHead>
                    <TableHead>Has Scheduled</TableHead>
                    <TableHead>Phone</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {newEligiblePatients.map(({ patient, contact, lastAppointmentDate, hasScheduledAppointment }) => {
                    const dob = new Date(patient.dateOfBirth);
                    const ageInMonths = Math.floor((new Date().getTime() - dob.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
                    const ageDisplay = ageInMonths >= 12 
                      ? `${Math.floor(ageInMonths / 12)}y ${ageInMonths % 12}m`
                      : `${ageInMonths}m`;
                    
                    return (
                      <TableRow key={patient.id}>
                        <TableCell className="font-medium">
                          {patient.firstName} {patient.lastName}
                        </TableCell>
                        <TableCell>{ageDisplay}</TableCell>
                        <TableCell>
                          {lastAppointmentDate 
                            ? formatDateOnlyLA(lastAppointmentDate)
                            : "Never"}
                        </TableCell>
                        <TableCell>
                          {hasScheduledAppointment ? (
                            <Badge variant="outline" className="bg-green-50 text-green-700">Yes</Badge>
                          ) : (
                            <Badge variant="outline" className="bg-gray-50">No</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {contact?.phone || "No phone"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </ScrollArea>
          </div>
        )}
      </div>
      
      <Separator />
      
      {/* Manual Patient Add */}
      <div className="space-y-2">
        <Label>Search and add a patient</Label>
        <Input
          placeholder="Search by name or DOB (type at least 2 characters)..."
          value={patientSearchQuery}
          onChange={(e) => setPatientSearchQuery(e.target.value)}
        />
        {searchLoading && (
          <p className="text-sm text-muted-foreground">Searching...</p>
        )}
        {patientSearchQuery.length >= 2 && availableSearchResults.length > 0 && (
          <div className="border rounded-md max-h-48 overflow-y-auto">
            {availableSearchResults.map((patient: any) => (
              <div
                key={patient.id}
                className="flex items-center justify-between p-2 hover:bg-muted cursor-pointer border-b last:border-b-0"
                onClick={() => {
                  addPatientMutation.mutate({
                    campaignId,
                    patientId: patient.id,
                  });
                }}
              >
                <span className="font-medium">
                  {patient.firstName} {patient.lastName}
                </span>
                <Button size="sm" variant="ghost" disabled={addPatientMutation.isPending}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
        {patientSearchQuery.length >= 2 && !searchLoading && availableSearchResults.length === 0 && (
          <p className="text-sm text-muted-foreground">No patients found (or all matches already in campaign)</p>
        )}
      </div>

      {/* Current Campaign Patients */}
      {campaignPatients && campaignPatients.length > 0 ? (
        <ScrollArea className="h-[400px]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Attempts</TableHead>
                <TableHead>Last Sent</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaignPatients.map(({ campaignPatient, patient }) => (
                <TableRow key={campaignPatient.id}>
                  <TableCell className="font-medium">
                    {patient.firstName} {patient.lastName}
                  </TableCell>
                  <TableCell>
                    <Select
                      value={campaignPatient.status}
                      onValueChange={(status) => {
                        updateStatusMutation.mutate({
                          id: campaignPatient.id,
                          status: status as any,
                        });
                      }}
                    >
                      <SelectTrigger className="w-[130px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="sent">Sent</SelectItem>
                        <SelectItem value="responded">Responded</SelectItem>
                        <SelectItem value="scheduled">Scheduled</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                        <SelectItem value="opted_out">Opted Out</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>{campaignPatient.attemptsCount}</TableCell>
                  <TableCell>
                    {campaignPatient.lastSentAt
                      ? formatDateOnlyLA(campaignPatient.lastSentAt)
                      : "-"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        if (confirm("Remove this patient from the campaign?")) {
                          removePatientMutation.mutate({
                            campaignId,
                            patientId: patient.id,
                          });
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ScrollArea>
      ) : (
        <div className="text-center py-8 text-muted-foreground">
          <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No patients in this campaign yet</p>
          <p className="text-sm">Add patients using the dropdown above</p>
        </div>
      )}
    </div>
  );
}

// Message Templates Component
function MessageTemplates() {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<any>(null);
  const [previewContent, setPreviewContent] = useState("");
  const [previewLanguage, setPreviewLanguage] = useState<"en" | "es">("en");
  const [autoInitAttempted, setAutoInitAttempted] = useState(false);

  const { data: templates, refetch, isLoading: templatesLoading } = trpc.automations.templates.getAll.useQuery();
  const { data: placeholders } = trpc.automations.getPlaceholderFields.useQuery();
  const { data: preview } = trpc.automations.previewTemplate.useQuery(
    { content: previewContent, language: previewLanguage },
    { enabled: previewContent.length > 0 }
  );

  const initDefaultsMutation = trpc.automations.initializeDefaults.useMutation({
    onSuccess: (result) => {
      toast.success(result.message);
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to initialize: ${error.message}`);
    },
  });

  // Auto-initialize templates if none exist
  useEffect(() => {
    if (!templatesLoading && templates !== undefined && templates.length === 0 && !autoInitAttempted && !initDefaultsMutation.isPending) {
      setAutoInitAttempted(true);
      toast.info("Initializing default message templates...");
      initDefaultsMutation.mutate();
    }
  }, [templatesLoading, templates, autoInitAttempted, initDefaultsMutation]);

  const createMutation = trpc.automations.templates.create.useMutation({
    onSuccess: () => {
      toast.success("Template created");
      setIsCreateOpen(false);
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to create: ${error.message}`);
    },
  });

  const updateMutation = trpc.automations.templates.update.useMutation({
    onSuccess: () => {
      toast.success("Template updated");
      setEditingTemplate(null);
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to update: ${error.message}`);
    },
  });

  const deleteMutation = trpc.automations.templates.delete.useMutation({
    onSuccess: () => {
      toast.success("Template deleted");
      refetch();
    },
    onError: (error) => {
      toast.error(`Failed to delete: ${error.message}`);
    },
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Message Templates
              </CardTitle>
              <CardDescription>
                Create and manage message templates with placeholder support
              </CardDescription>
            </div>
            <div className="flex gap-2">
              {(!templates || templates.length === 0) && (
                <Button
                  variant="outline"
                  onClick={() => initDefaultsMutation.mutate()}
                  disabled={initDefaultsMutation.isPending}
                >
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Initialize Defaults
                </Button>
              )}
              <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="h-4 w-4 mr-2" />
                    New Template
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-4xl">
                  <DialogHeader>
                    <DialogTitle>Create Message Template</DialogTitle>
                  </DialogHeader>
                  <TemplateForm
                    placeholders={placeholders || []}
                    onSubmit={(data) => createMutation.mutate(data)}
                    isLoading={createMutation.isPending}
                    onPreview={(content, language) => {
                      setPreviewContent(content);
                      setPreviewLanguage(language);
                    }}
                    preview={preview?.preview}
                  />
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {templates && templates.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Language</TableHead>
                  <TableHead>Default</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.map((template) => (
                  <TableRow key={template.id}>
                    <TableCell className="font-medium">{template.name}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs">
                        {template.type.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={template.language === "es" ? "secondary" : "default"}>
                        {template.language === "es" ? "Spanish" : "English"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {template.isDefault && <CheckCircle2 className="h-4 w-4 text-green-500" />}
                    </TableCell>
                    <TableCell>
                      {template.isActive ? (
                        <Badge className="bg-green-500">Active</Badge>
                      ) : (
                        <Badge variant="secondary">Inactive</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setEditingTemplate(template)}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            if (confirm("Are you sure you want to delete this template?")) {
                              deleteMutation.mutate({ id: template.id });
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No message templates yet</p>
              <p className="text-sm">Click "Initialize Defaults" to create standard templates</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Template Dialog */}
      <Dialog open={!!editingTemplate} onOpenChange={(open) => !open && setEditingTemplate(null)}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Edit Template</DialogTitle>
          </DialogHeader>
          {editingTemplate && (
            <TemplateForm
              placeholders={placeholders || []}
              initialData={editingTemplate}
              onSubmit={(data) => updateMutation.mutate({ id: editingTemplate.id, ...data })}
              isLoading={updateMutation.isPending}
              onPreview={(content, language) => {
                setPreviewContent(content);
                setPreviewLanguage(language);
              }}
              preview={preview?.preview}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Placeholder Reference */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Available Placeholders</CardTitle>
          <CardDescription>
            Use these placeholders in your templates. They will be replaced with actual values when sending.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
            {placeholders?.map((p) => (
              <div key={p.key} className="flex items-center gap-2 p-2 rounded-md bg-muted/50">
                <code className="text-xs bg-background px-2 py-1 rounded">{p.key}</code>
                <span className="text-xs text-muted-foreground">{p.description}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// Template Form Component
function TemplateForm({
  placeholders,
  initialData,
  onSubmit,
  isLoading,
  onPreview,
  preview,
}: {
  placeholders: any[];
  initialData?: any;
  onSubmit: (data: any) => void;
  isLoading: boolean;
  onPreview: (content: string, language: "en" | "es") => void;
  preview?: string;
}) {
  const [name, setName] = useState(initialData?.name || "");
  const [type, setType] = useState(initialData?.type || "appointment_reminder_forms_incomplete");
  const [content, setContent] = useState(initialData?.content || "");
  const [language, setLanguage] = useState<"en" | "es">(initialData?.language || "en");
  const [isDefault, setIsDefault] = useState(initialData?.isDefault || false);
  const [isActive, setIsActive] = useState(initialData?.isActive ?? true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      name,
      type,
      content,
      language,
      isDefault,
      isActive,
    });
  };

  const insertPlaceholder = (key: string) => {
    setContent((prev: string) => prev + key);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name">Template Name *</Label>
          <Input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Appointment Reminder - English"
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="type">Template Type *</Label>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="appointment_reminder_forms_incomplete">
                Appointment Reminder (Forms Incomplete)
              </SelectItem>
              <SelectItem value="appointment_reminder_forms_complete">
                Appointment Reminder (Forms Complete)
              </SelectItem>
              <SelectItem value="recall">Recall</SelectItem>
              <SelectItem value="custom">Custom</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="language">Language *</Label>
        <Select value={language} onValueChange={(v) => setLanguage(v as "en" | "es")}>
          <SelectTrigger className="w-[200px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="en">English</SelectItem>
            <SelectItem value="es">Spanish</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="content">Message Content *</Label>
          <div className="flex gap-1 flex-wrap">
            {placeholders.slice(0, 5).map((p) => (
              <Button
                key={p.key}
                type="button"
                variant="outline"
                size="sm"
                className="text-xs h-6"
                onClick={() => insertPlaceholder(p.key)}
              >
                {p.key}
              </Button>
            ))}
          </div>
        </div>
        <Textarea
          id="content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Hi [patient_first_name]! This is a reminder..."
          rows={6}
          required
        />
        <p className="text-xs text-muted-foreground">
          Click placeholder buttons above to insert them into your message
        </p>
      </div>

      {content && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Preview</Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onPreview(content, language)}
            >
              <Eye className="h-4 w-4 mr-2" />
              Update Preview
            </Button>
          </div>
          <div className="p-4 rounded-md bg-muted/50 whitespace-pre-wrap text-sm">
            {preview || content}
          </div>
        </div>
      )}

      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <Switch
            id="isDefault"
            checked={isDefault}
            onCheckedChange={setIsDefault}
          />
          <Label htmlFor="isDefault">Default Template</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            id="isActive"
            checked={isActive}
            onCheckedChange={setIsActive}
          />
          <Label htmlFor="isActive">Active</Label>
        </div>
      </div>

      <DialogFooter>
        <Button type="submit" disabled={isLoading || !name || !content}>
          {isLoading ? "Saving..." : initialData ? "Update Template" : "Create Template"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// Message History Component
function MessageHistory() {
  const { data: messages } = trpc.automations.messages.getAll.useQuery({ limit: 100 });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="h-5 w-5" />
          Message History
        </CardTitle>
        <CardDescription>
          View all automated messages sent to patients
        </CardDescription>
      </CardHeader>
      <CardContent>
        {messages && messages.length > 0 ? (
          <ScrollArea className="h-[500px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Patient</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Sent At</TableHead>
                  <TableHead className="text-right">Message</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {messages.map(({ message, patient }) => (
                  <TableRow key={message.id}>
                    <TableCell className="font-medium">
                      {patient.firstName} {patient.lastName}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {message.messageType.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-sm">
                      {message.phoneNumber}
                    </TableCell>
                    <TableCell>
                      {message.status === "delivered" && (
                        <Badge className="bg-green-500">Delivered</Badge>
                      )}
                      {message.status === "sent" && (
                        <Badge className="bg-blue-500">Sent</Badge>
                      )}
                      {message.status === "pending" && (
                        <Badge variant="secondary">Pending</Badge>
                      )}
                      {message.status === "failed" && (
                        <Badge variant="destructive">Failed</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {message.sentAt
                        ? formatDateTimeLA(message.sentAt)
                        : "-"}
                    </TableCell>
                    <TableCell className="text-right max-w-[200px] truncate">
                      <span title={message.messageContent}>
                        {message.messageContent.substring(0, 50)}...
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ScrollArea>
        ) : (
          <div className="text-center py-8 text-muted-foreground">
            <MessageSquare className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No messages sent yet</p>
            <p className="text-sm">Automated messages will appear here once sent</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
