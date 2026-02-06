import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Copy, ExternalLink, CheckCircle, Wrench, Zap, UserPlus, MessageSquare, RefreshCw, Play, AlertTriangle, Clock, Send, XCircle, RotateCcw, Search, Calendar, User, Link2, Trash2 } from "lucide-react";
import { toast } from "sonner";

// Patient Cleanup Card Component
function PatientCleanupCard() {
  const [searchInput, setSearchInput] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);
  const [previewData, setPreviewData] = useState<{
    patient: { id: number; name: string; dob: string; age: number; correctConsentType: string };
    sessionsToDelete: Array<{ id: number; status: string }>;
    wrongConsentsToInvalidate: Array<{ id: number; type: string }>;
  } | null>(null);

  // Search for patients
  const { data: searchResults } = trpc.patients.search.useQuery(
    { query: searchInput },
    { enabled: searchInput.length >= 2 }
  );

  const cleanupMutation = trpc.admin.cleanupPatientSessions.useMutation({
    onSuccess: (data) => {
      if (data.dryRun) {
        setPreviewData(data as typeof previewData);
        toast.info("Preview loaded - review and click Execute to proceed");
      } else {
        setPreviewData(null);
        setSelectedPatientId(null);
        setSearchInput("");
        toast.success(data.message || `Cleanup complete! Deleted ${data.deletedSessions} sessions, invalidated ${data.invalidatedConsents} consents.`);
      }
    },
    onError: (error) => {
      toast.error(`Cleanup failed: ${error.message}`);
    },
  });

  const handlePreview = () => {
    if (!selectedPatientId) {
      toast.error("Please select a patient first");
      return;
    }
    cleanupMutation.mutate({ patientId: selectedPatientId, dryRun: true });
  };

  const handleExecute = () => {
    if (!selectedPatientId) {
      toast.error("Please select a patient first");
      return;
    }
    cleanupMutation.mutate({ patientId: selectedPatientId, dryRun: false });
  };

  const handleSelectPatient = (patient: { id: number; firstName: string; lastName: string }) => {
    setSelectedPatientId(patient.id);
    setSearchInput(`${patient.firstName} ${patient.lastName}`);
  };

  return (
    <Card className="border-orange-200 dark:border-orange-800">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Trash2 className="h-5 w-5 text-orange-500" />
          Patient Session Cleanup
        </CardTitle>
        <CardDescription>
          Remove stuck form sessions and fix wrong consent types (e.g., adult consents for minors)
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label>Search Patient</Label>
          <div className="relative">
            <Input
              placeholder="Search by name..."
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setSelectedPatientId(null);
                setPreviewData(null);
              }}
              className="w-full"
            />
            {searchResults && searchResults.length > 0 && !selectedPatientId && (
              <div className="absolute z-10 w-full mt-1 bg-background border rounded-md shadow-lg max-h-48 overflow-y-auto">
                {searchResults.map((patient) => (
                  <button
                    key={patient.id}
                    className="w-full px-3 py-2 text-left hover:bg-muted flex justify-between items-center"
                    onClick={() => handleSelectPatient(patient)}
                  >
                    <span>{patient.firstName} {patient.lastName}</span>
                    <span className="text-xs text-muted-foreground">
                      DB ID: {patient.id} {patient.patientId && `• #${patient.patientId}`}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {selectedPatientId && (
            <div className="text-sm text-muted-foreground">
              Selected: Database ID <Badge variant="outline">{selectedPatientId}</Badge>
            </div>
          )}
        </div>

        <Button
          onClick={handlePreview}
          disabled={!selectedPatientId || cleanupMutation.isPending}
          variant="outline"
          className="w-full"
        >
          {cleanupMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Search className="h-4 w-4 mr-2" />}
          Preview Cleanup
        </Button>

        {previewData && (
          <div className="space-y-3 p-4 bg-muted/50 rounded-lg">
            <div className="space-y-1">
              <div className="font-medium">{previewData.patient.name}</div>
              <div className="text-sm text-muted-foreground">
                DOB: {previewData.patient.dob} • Age: {previewData.patient.age} years •
                Should get: <Badge variant="outline">{previewData.patient.correctConsentType}</Badge>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="p-2 bg-background rounded border">
                <div className="font-medium text-orange-600 dark:text-orange-400">
                  {previewData.sessionsToDelete.length} sessions to delete
                </div>
                {previewData.sessionsToDelete.map(s => (
                  <div key={s.id} className="text-muted-foreground">
                    #{s.id} ({s.status})
                  </div>
                ))}
                {previewData.sessionsToDelete.length === 0 && (
                  <div className="text-muted-foreground">None</div>
                )}
              </div>

              <div className="p-2 bg-background rounded border">
                <div className="font-medium text-red-600 dark:text-red-400">
                  {previewData.wrongConsentsToInvalidate.length} wrong consents
                </div>
                {previewData.wrongConsentsToInvalidate.map(c => (
                  <div key={c.id} className="text-muted-foreground">
                    #{c.id} ({c.type})
                  </div>
                ))}
                {previewData.wrongConsentsToInvalidate.length === 0 && (
                  <div className="text-muted-foreground">None</div>
                )}
              </div>
            </div>

            <Button
              onClick={handleExecute}
              disabled={cleanupMutation.isPending || (previewData.sessionsToDelete.length === 0 && previewData.wrongConsentsToInvalidate.length === 0)}
              variant="destructive"
              className="w-full"
            >
              {cleanupMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Trash2 className="h-4 w-4 mr-2" />
              )}
              Execute Cleanup
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Session Diagnostic Card Component
function SessionDiagnosticCard() {
  const [diagnosticToken, setDiagnosticToken] = useState("");

  // Extract token from URL or use as-is
  const extractToken = (input: string) => {
    if (input.includes("/forms/")) {
      return input.split("/forms/")[1]?.split("?")[0] || "";
    }
    return input;
  };

  const token = extractToken(diagnosticToken);

  const { data: diagnosticData, isLoading, refetch } = trpc.admin.diagnoseSession.useQuery(
    { token },
    { enabled: token.length > 10 }
  );

  const handleDiagnose = () => {
    if (token.length > 10) {
      refetch();
    } else {
      toast.error("Please enter a valid form link or token");
    }
  };

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Search className="h-5 w-5" />
          Session Diagnostic
        </CardTitle>
        <CardDescription>
          Check why a form link may be expired or invalid
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Token Input */}
        <div className="flex gap-2">
          <Input
            placeholder="Paste form link or token to diagnose..."
            value={diagnosticToken}
            onChange={(e) => setDiagnosticToken(e.target.value)}
            className="flex-1"
          />
          <Button
            onClick={handleDiagnose}
            disabled={!diagnosticToken || isLoading}
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          </Button>
        </div>

        {/* Results */}
        {diagnosticData && (
          <div className="space-y-4">
            {!diagnosticData.found ? (
              <div className="p-4 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg">
                <div className="flex items-center gap-2 text-red-700 dark:text-red-300">
                  <XCircle className="h-5 w-5" />
                  <span className="font-medium">Session Not Found</span>
                </div>
                <p className="text-sm text-red-600 dark:text-red-400 mt-1">
                  {diagnosticData.error}
                </p>
              </div>
            ) : (
              <>
                {/* Status Banner */}
                <div className={`p-4 rounded-lg border ${
                  diagnosticData.isExpired
                    ? 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800'
                    : 'bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800'
                }`}>
                  <div className="flex items-center gap-2">
                    {diagnosticData.isExpired ? (
                      <XCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
                    ) : (
                      <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400" />
                    )}
                    <span className={`font-medium ${
                      diagnosticData.isExpired
                        ? 'text-red-700 dark:text-red-300'
                        : 'text-green-700 dark:text-green-300'
                    }`}>
                      {diagnosticData.isExpired ? 'Link Expired' : 'Link Active'}
                    </span>
                    <Badge variant={diagnosticData.status === 'completed' ? 'default' : 'secondary'}>
                      {diagnosticData.status}
                    </Badge>
                  </div>
                  <p className={`text-sm mt-1 ${
                    diagnosticData.isExpired
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-green-600 dark:text-green-400'
                  }`}>
                    {diagnosticData.expiration?.reason}
                  </p>
                </div>

                {/* Details Grid */}
                <div className="grid md:grid-cols-2 gap-4">
                  {/* Patient Info */}
                  {diagnosticData.patient && (
                    <div className="p-3 bg-muted rounded-lg">
                      <div className="flex items-center gap-2 text-sm font-medium mb-2">
                        <User className="h-4 w-4" />
                        Patient
                      </div>
                      <p className="text-sm">{diagnosticData.patient.name}</p>
                      <p className="text-xs text-muted-foreground">ID: {diagnosticData.patient.id}</p>
                    </div>
                  )}

                  {/* Appointment Info */}
                  <div className="p-3 bg-muted rounded-lg">
                    <div className="flex items-center gap-2 text-sm font-medium mb-2">
                      <Calendar className="h-4 w-4" />
                      Appointment
                    </div>
                    {diagnosticData.appointment ? (
                      <>
                        <p className="text-sm">
                          {new Date(diagnosticData.appointment.date).toLocaleDateString()}
                          {diagnosticData.appointment.time && ` at ${diagnosticData.appointment.time}`}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Visit: {diagnosticData.appointment.visitCode}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-muted-foreground">No appointment linked</p>
                    )}
                  </div>
                </div>

                {/* Expiration Details */}
                {diagnosticData.expiration && (
                  <div className="p-3 bg-muted rounded-lg">
                    <div className="flex items-center gap-2 text-sm font-medium mb-2">
                      <Clock className="h-4 w-4" />
                      Expiration Details
                    </div>
                    <div className="grid md:grid-cols-2 gap-2 text-sm">
                      <div>
                        <span className="text-muted-foreground">Rule: </span>
                        <span className="font-medium">
                          {diagnosticData.expiration.source === 'appointment'
                            ? '48 hours after appointment'
                            : '7-day fallback'}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Expires: </span>
                        <span className="font-medium">
                          {new Date(diagnosticData.expiration.effectiveExpiration).toLocaleString()}
                        </span>
                      </div>
                      {!diagnosticData.isExpired && (
                        <div className="md:col-span-2">
                          <span className="text-muted-foreground">Time remaining: </span>
                          <span className="font-medium text-green-600 dark:text-green-400">
                            {diagnosticData.expiration.hoursUntilExpiration} hours
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Timestamps */}
                {diagnosticData.timestamps && (
                  <div className="text-xs text-muted-foreground space-y-1">
                    <p>Session ID: {diagnosticData.sessionId}</p>
                    <p>Created: {new Date(diagnosticData.timestamps.created).toLocaleString()}</p>
                    {diagnosticData.timestamps.started && (
                      <p>Started: {new Date(diagnosticData.timestamps.started).toLocaleString()}</p>
                    )}
                    {diagnosticData.timestamps.completed && (
                      <p>Completed: {new Date(diagnosticData.timestamps.completed).toLocaleString()}</p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function Dev() {
  // === Form Link Generator State ===
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);
  const [patientSearch, setPatientSearch] = useState("");
  const [selectedVisitTypeId, setSelectedVisitTypeId] = useState<number | null>(null);
  const [linkLanguage, setLinkLanguage] = useState<"en" | "es">("en");
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [linkExpiresAt, setLinkExpiresAt] = useState<string | null>(null);

  // === 1-Click Fill State ===
  const [fillToken, setFillToken] = useState("");
  const [loadedSessionInfo, setLoadedSessionInfo] = useState<{
    documentCount: number;
    fieldCount: number;
    patientName: string;
  } | null>(null);
  const [includeSignatures, setIncludeSignatures] = useState(true);
  const [includeInitials, setIncludeInitials] = useState(true);
  const [fillResult, setFillResult] = useState<{ filled: number; total: number } | null>(null);

  // === Queries ===
  const { data: patients } = trpc.patients.search.useQuery(
    { query: patientSearch },
    { enabled: patientSearch.length >= 2 }
  );

  const { data: visitTypes } = trpc.visitTypes.active.useQuery();

  // === SMS Queue Queries ===
  const { data: smsQueueStats, refetch: refetchSmsStats } = trpc.admin.smsQueueStats.useQuery(undefined, {
    refetchInterval: 15000, // Auto-refresh every 15 seconds
    refetchIntervalInBackground: false, // Stop polling when tab is hidden
  });

  const { data: failedMessages, refetch: refetchFailedMessages } = trpc.admin.smsQueueFailedMessages.useQuery({
    limit: 10,
    onlyPermanentlyFailed: false,
  });

  const { data: jobStatus, refetch: refetchJobStatus } = trpc.admin.jobStatus.useQuery(undefined, {
    refetchInterval: 15000, // Auto-refresh every 15 seconds
    refetchIntervalInBackground: false, // Stop polling when tab is hidden
  });

  // === Mutations ===
  const createTestPatientMutation = trpc.admin.createTestPatient.useMutation({
    onSuccess: (data) => {
      setSelectedPatientId(data.patient.id);
      setPatientSearch(`${data.patient.firstName} ${data.patient.lastName}`);
      toast.success(`Created test patient: ${data.patient.firstName} ${data.patient.lastName}`);
    },
    onError: (error) => {
      toast.error(`Failed to create test patient: ${error.message}`);
    },
  });

  const generateLinkMutation = trpc.admin.generateTestFormLink.useMutation({
    onSuccess: (data) => {
      setGeneratedLink(data.link);
      setLinkExpiresAt(data.expiresAt);
      toast.success("Form link generated!");
    },
    onError: (error) => {
      toast.error(`Failed to generate link: ${error.message}`);
    },
  });

  const loadSessionMutation = trpc.admin.getTestSessionInfo.useMutation({
    onSuccess: (data) => {
      setLoadedSessionInfo({
        documentCount: data.documentCount,
        fieldCount: data.fieldCount,
        patientName: data.patientName,
      });
      setFillResult(null);
      toast.success("Session loaded!");
    },
    onError: (error) => {
      toast.error(`Failed to load session: ${error.message}`);
      setLoadedSessionInfo(null);
    },
  });

  const autoFillMutation = trpc.admin.autoFillFormSession.useMutation({
    onSuccess: (data) => {
      setFillResult({ filled: data.filledCount, total: data.totalFields });
      toast.success(`Filled ${data.filledCount}/${data.totalFields} fields!`);
    },
    onError: (error) => {
      toast.error(`Failed to fill form: ${error.message}`);
    },
  });

  // === SMS Queue Mutations ===
  const processQueueMutation = trpc.admin.smsQueueProcessNow.useMutation({
    onSuccess: (data) => {
      refetchSmsStats();
      refetchFailedMessages();
      toast.success(`Processed ${data.processed}: ${data.sent} sent, ${data.failed} failed`);
    },
    onError: (error) => {
      toast.error(`Failed to process queue: ${error.message}`);
    },
  });

  const retryFailedMutation = trpc.admin.smsQueueRetryFailed.useMutation({
    onSuccess: (data) => {
      refetchSmsStats();
      refetchFailedMessages();
      toast.success(`${data.retriedCount} messages queued for retry`);
    },
    onError: (error) => {
      toast.error(`Failed to retry messages: ${error.message}`);
    },
  });

  const retrySpecificMutation = trpc.admin.smsQueueRetrySpecific.useMutation({
    onSuccess: (data) => {
      refetchSmsStats();
      refetchFailedMessages();
      toast.success(`${data.retriedCount} message(s) queued for retry`);
    },
    onError: (error) => {
      toast.error(`Failed to retry message: ${error.message}`);
    },
  });

  const cancelMessageMutation = trpc.admin.smsQueueCancel.useMutation({
    onSuccess: () => {
      refetchSmsStats();
      toast.success("Message cancelled");
    },
    onError: (error) => {
      toast.error(`Failed to cancel: ${error.message}`);
    },
  });

  const restartJobsMutation = trpc.admin.restartJobs.useMutation({
    onSuccess: () => {
      refetchJobStatus();
      refetchSmsStats();
      toast.success("All scheduled jobs restarted");
    },
    onError: (error) => {
      toast.error(`Failed to restart jobs: ${error.message}`);
    },
  });

  // === Handlers ===
  const handleCreateTestPatient = () => {
    createTestPatientMutation.mutate({ language: linkLanguage });
  };

  const handleGenerateLink = () => {
    if (!selectedPatientId || !selectedVisitTypeId) {
      toast.error("Please select a patient and visit type");
      return;
    }
    generateLinkMutation.mutate({
      patientId: selectedPatientId,
      visitTypeId: selectedVisitTypeId,
      language: linkLanguage,
    });
  };

  const handleCopyLink = () => {
    if (generatedLink) {
      navigator.clipboard.writeText(generatedLink);
      toast.success("Link copied to clipboard!");
    }
  };

  const handleOpenLink = () => {
    if (generatedLink) {
      window.open(generatedLink, "_blank");
    }
  };

  const handleLoadSession = () => {
    // Extract token from URL or use as-is
    const token = fillToken.includes("/forms/")
      ? fillToken.split("/forms/")[1]?.split("?")[0]
      : fillToken;

    if (!token) {
      toast.error("Please enter a valid token or form link");
      return;
    }
    loadSessionMutation.mutate({ token });
  };

  const handleFillAll = () => {
    const token = fillToken.includes("/forms/")
      ? fillToken.split("/forms/")[1]?.split("?")[0]
      : fillToken;

    if (!token) {
      toast.error("Please enter a valid token or form link");
      return;
    }
    autoFillMutation.mutate({
      token,
      includeSignatures,
      includeInitials,
    });
  };

  const selectedPatient = patients?.find(p => p.id === selectedPatientId);

  return (
    <div className="container mx-auto py-8 max-w-5xl">
      <div className="mb-6">
        <div className="flex items-center gap-2 mb-2">
          <Wrench className="h-6 w-6 text-muted-foreground" />
          <h1 className="text-2xl font-bold">Dev Tools</h1>
          <Badge variant="outline" className="ml-2">Hidden Page</Badge>
        </div>
        <p className="text-muted-foreground">
          Development tools for testing form workflows. Access via /dev (not in navigation).
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-6 mb-6">
        {/* Form Link Generator Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5" />
              Form Link Generator
            </CardTitle>
            <CardDescription>
              Create form sessions without SMS/email delivery
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Patient Selection */}
            <div className="space-y-2">
              <Label>Patient</Label>
              <div className="flex gap-2">
                <div className="flex-1 relative">
                  <Input
                    placeholder="Search patients..."
                    value={patientSearch}
                    onChange={(e) => {
                      setPatientSearch(e.target.value);
                      setSelectedPatientId(null);
                    }}
                  />
                  {patientSearch.length >= 2 && patients && patients.length > 0 && !selectedPatientId && (
                    <div className="absolute z-10 mt-1 w-full max-h-48 overflow-auto bg-popover border rounded-md shadow-md">
                      {patients.slice(0, 20).map((patient) => (
                        <button
                          key={patient.id}
                          className="w-full px-3 py-2 text-left hover:bg-muted text-sm"
                          onClick={() => {
                            setSelectedPatientId(patient.id);
                            setPatientSearch(`${patient.firstName} ${patient.lastName}`);
                          }}
                        >
                          {patient.firstName} {patient.lastName}
                          <span className="text-muted-foreground ml-2">
                            ({new Date(patient.dateOfBirth).toLocaleDateString()})
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {selectedPatient && (
                <Badge variant="secondary" className="mt-1">
                  Selected: {selectedPatient.firstName} {selectedPatient.lastName}
                </Badge>
              )}
            </div>

            {/* Create Test Patient Button */}
            <Button
              variant="outline"
              size="sm"
              onClick={handleCreateTestPatient}
              disabled={createTestPatientMutation.isPending}
              className="w-full"
            >
              {createTestPatientMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="mr-2 h-4 w-4" />
              )}
              Create Test Patient
            </Button>

            {/* Visit Type Selection */}
            <div className="space-y-2">
              <Label>Visit Type</Label>
              <Select
                value={selectedVisitTypeId?.toString() || ""}
                onValueChange={(value) => setSelectedVisitTypeId(parseInt(value))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select visit type..." />
                </SelectTrigger>
                <SelectContent>
                  {visitTypes?.map((vt) => (
                    <SelectItem key={vt.id} value={vt.id.toString()}>
                      {vt.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Language Toggle */}
            <div className="space-y-2">
              <Label>Language</Label>
              <div className="flex gap-2">
                <Button
                  variant={linkLanguage === "en" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setLinkLanguage("en")}
                >
                  English
                </Button>
                <Button
                  variant={linkLanguage === "es" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setLinkLanguage("es")}
                >
                  Spanish
                </Button>
              </div>
            </div>

            {/* Generate Button */}
            <Button
              onClick={handleGenerateLink}
              disabled={!selectedPatientId || !selectedVisitTypeId || generateLinkMutation.isPending}
              className="w-full"
            >
              {generateLinkMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Generate Link
            </Button>

            {/* Generated Link Output */}
            {generatedLink && (
              <div className="p-3 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-md space-y-2">
                <div className="flex items-center gap-2 text-green-700 dark:text-green-300">
                  <CheckCircle className="h-4 w-4" />
                  <span className="font-medium">Link Generated!</span>
                </div>
                <div className="text-xs text-muted-foreground break-all font-mono bg-muted p-2 rounded">
                  {generatedLink}
                </div>
                {linkExpiresAt && (
                  <p className="text-xs text-muted-foreground">
                    Expires: {new Date(linkExpiresAt).toLocaleString()}
                  </p>
                )}
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleCopyLink}>
                    <Copy className="mr-2 h-4 w-4" />
                    Copy
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleOpenLink}>
                    <ExternalLink className="mr-2 h-4 w-4" />
                    Open Tab
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 1-Click Fill Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5" />
              1-Click Fill
            </CardTitle>
            <CardDescription>
              Auto-fill all form fields with test data
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Token Input */}
            <div className="space-y-2">
              <Label>Form Link or Token</Label>
              <Input
                placeholder="Paste form link or token..."
                value={fillToken}
                onChange={(e) => {
                  setFillToken(e.target.value);
                  setLoadedSessionInfo(null);
                  setFillResult(null);
                }}
              />
            </div>

            {/* Load Button */}
            <Button
              variant="outline"
              onClick={handleLoadSession}
              disabled={!fillToken || loadSessionMutation.isPending}
              className="w-full"
            >
              {loadSessionMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Load Form
            </Button>

            {/* Session Info */}
            {loadedSessionInfo && (
              <div className="p-3 bg-muted rounded-md space-y-1 text-sm">
                <p><strong>Patient:</strong> {loadedSessionInfo.patientName}</p>
                <p><strong>Documents:</strong> {loadedSessionInfo.documentCount}</p>
                <p><strong>Fields:</strong> {loadedSessionInfo.fieldCount}</p>
              </div>
            )}

            {/* Options */}
            <div className="space-y-3">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="signatures"
                  checked={includeSignatures}
                  onCheckedChange={(checked) => setIncludeSignatures(checked === true)}
                />
                <Label htmlFor="signatures" className="text-sm font-normal cursor-pointer">
                  Include signatures
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="initials"
                  checked={includeInitials}
                  onCheckedChange={(checked) => setIncludeInitials(checked === true)}
                />
                <Label htmlFor="initials" className="text-sm font-normal cursor-pointer">
                  Include initials
                </Label>
              </div>
            </div>

            {/* Fill Button */}
            <Button
              onClick={handleFillAll}
              disabled={!fillToken || autoFillMutation.isPending}
              className="w-full"
            >
              {autoFillMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Fill All Fields
            </Button>

            {/* Fill Result */}
            {fillResult && (
              <div className="p-3 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-md">
                <div className="flex items-center gap-2 text-green-700 dark:text-green-300">
                  <CheckCircle className="h-4 w-4" />
                  <span className="font-medium">
                    Filled {fillResult.filled}/{fillResult.total} fields
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Session Diagnostic Card - Full Width */}
      <SessionDiagnosticCard />

      {/* Patient Cleanup Card - Full Width */}
      <PatientCleanupCard />

      {/* SMS Queue Status Card - Full Width */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5" />
                SMS Queue Status
              </CardTitle>
              <CardDescription>
                Monitor and manage outbound text message queue
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                refetchSmsStats();
                refetchFailedMessages();
              }}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Stats Grid */}
          {smsQueueStats ? (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="p-3 bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-lg">
                <div className="flex items-center gap-2 text-yellow-700 dark:text-yellow-300 mb-1">
                  <Clock className="h-4 w-4" />
                  <span className="text-xs font-medium">Pending</span>
                </div>
                <p className="text-2xl font-bold text-yellow-700 dark:text-yellow-300">
                  {smsQueueStats.pending}
                </p>
              </div>

              <div className="p-3 bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg">
                <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300 mb-1">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="text-xs font-medium">Processing</span>
                </div>
                <p className="text-2xl font-bold text-blue-700 dark:text-blue-300">
                  {smsQueueStats.processing}
                </p>
              </div>

              <div className="p-3 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                <div className="flex items-center gap-2 text-green-700 dark:text-green-300 mb-1">
                  <Send className="h-4 w-4" />
                  <span className="text-xs font-medium">Sent</span>
                </div>
                <p className="text-2xl font-bold text-green-700 dark:text-green-300">
                  {smsQueueStats.sent}
                </p>
              </div>

              <div className="p-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg">
                <div className="flex items-center gap-2 text-red-700 dark:text-red-300 mb-1">
                  <XCircle className="h-4 w-4" />
                  <span className="text-xs font-medium">Failed</span>
                </div>
                <p className="text-2xl font-bold text-red-700 dark:text-red-300">
                  {smsQueueStats.failed}
                </p>
              </div>

              <div className="p-3 bg-muted rounded-lg">
                <div className="flex items-center gap-2 text-muted-foreground mb-1">
                  <Zap className="h-4 w-4" />
                  <span className="text-xs font-medium">Rate</span>
                </div>
                <p className="text-2xl font-bold">
                  {smsQueueStats.messagesPerSecond}/s
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}

          {/* Processor Health */}
          {jobStatus && (
            <div className={`p-3 rounded-lg border ${
              jobStatus.smsProcessorHealth.isHealthy
                ? 'bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800'
                : 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800'
            }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {jobStatus.smsProcessorHealth.isHealthy ? (
                    <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
                  )}
                  <div>
                    <p className={`font-medium ${
                      jobStatus.smsProcessorHealth.isHealthy
                        ? 'text-green-700 dark:text-green-300'
                        : 'text-red-700 dark:text-red-300'
                    }`}>
                      {jobStatus.smsProcessorHealth.isHealthy ? 'Processor Running' : 'Processor Stalled'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {jobStatus.smsProcessorHealth.lastRun ? (
                        <>Last run: {jobStatus.smsProcessorHealth.secondsSinceLastRun}s ago</>
                      ) : (
                        'Never run'
                      )}
                      {jobStatus.smsProcessorHealth.lastResult && jobStatus.smsProcessorHealth.lastResult.processed > 0 && (
                        <> • Last batch: {jobStatus.smsProcessorHealth.lastResult.sent} sent, {jobStatus.smsProcessorHealth.lastResult.failed} failed</>
                      )}
                    </p>
                  </div>
                </div>
                {!jobStatus.smsProcessorHealth.isHealthy && (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => restartJobsMutation.mutate()}
                    disabled={restartJobsMutation.isPending}
                  >
                    {restartJobsMutation.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="mr-2 h-4 w-4" />
                    )}
                    Restart Jobs
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="default"
              size="sm"
              onClick={() => processQueueMutation.mutate({ maxMessages: 20 })}
              disabled={processQueueMutation.isPending || (smsQueueStats?.pending === 0)}
            >
              {processQueueMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Play className="mr-2 h-4 w-4" />
              )}
              Process Now (up to 20)
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => retryFailedMutation.mutate({ delayMinutes: 0 })}
              disabled={retryFailedMutation.isPending || (smsQueueStats?.failed === 0)}
            >
              {retryFailedMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="mr-2 h-4 w-4" />
              )}
              Retry All Failed
            </Button>
          </div>

          {/* Failed Messages List */}
          {failedMessages && failedMessages.messages.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-medium flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-red-500" />
                Recent Failed Messages
              </h4>
              <div className="border rounded-lg divide-y max-h-64 overflow-auto">
                {failedMessages.messages.map((msg) => (
                  <div key={msg.id} className="p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <Badge variant={msg.status === 'failed' ? 'destructive' : 'secondary'} className="text-xs">
                            {msg.status}
                          </Badge>
                          <span className="text-muted-foreground text-xs">
                            ID: {msg.id}
                          </span>
                          <span className="text-muted-foreground text-xs">
                            Retries: {msg.retryCount}/{msg.maxRetries}
                          </span>
                        </div>
                        <p className="font-mono text-xs truncate">
                          To: {msg.phoneNumber}
                        </p>
                        <p className="text-xs text-muted-foreground truncate mt-1">
                          {msg.messagePreview}
                        </p>
                        {msg.lastError && (
                          <p className="text-xs text-red-500 mt-1">
                            Error: {msg.lastError.length > 100 ? msg.lastError.substring(0, 100) + '...' : msg.lastError}
                          </p>
                        )}
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => retrySpecificMutation.mutate({ ids: [msg.id], delayMinutes: 0 })}
                          disabled={retrySpecificMutation.isPending}
                          title="Retry this message"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </Button>
                        {msg.status === 'pending' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => cancelMessageMutation.mutate({ id: msg.id })}
                            disabled={cancelMessageMutation.isPending}
                            title="Cancel this message"
                          >
                            <XCircle className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty state for no failed messages */}
          {failedMessages && failedMessages.messages.length === 0 && smsQueueStats?.failed === 0 && (
            <div className="text-center py-4 text-muted-foreground">
              <CheckCircle className="h-8 w-8 mx-auto mb-2 text-green-500" />
              <p className="text-sm">No failed messages</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
