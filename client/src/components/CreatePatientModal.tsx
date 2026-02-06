import { useState, useEffect, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Loader2, MapPin, AlertTriangle, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

interface CreatePatientModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Debounce hook for duplicate checking
function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debouncedValue;
}

export function CreatePatientModal({ open, onOpenChange }: CreatePatientModalProps) {
  const [formData, setFormData] = useState({
    patientId: "",
    firstName: "",
    lastName: "",
    dateOfBirth: "",
    gender: "" as "" | "male" | "female",
    preferredLanguage: "en" as "en" | "es",
    email: "",
    phone: "",
    defaultLocationId: "" as string,
  });
  const [acknowledgedDuplicates, setAcknowledgedDuplicates] = useState(false);

  const utils = trpc.useUtils();

  // Fetch locations for the dropdown
  const { data: locations } = trpc.locations.list.useQuery();

  // Debounce the search parameters to avoid too many API calls
  const debouncedSearch = useDebounce(
    {
      firstName: formData.firstName.trim(),
      lastName: formData.lastName.trim(),
      dateOfBirth: formData.dateOfBirth || undefined,
      mrn: formData.patientId || undefined,
    },
    300
  );

  // Check for duplicates when name fields have content
  const shouldCheckDuplicates = debouncedSearch.firstName.length >= 2 && debouncedSearch.lastName.length >= 2;

  const { data: duplicates, isLoading: checkingDuplicates } = trpc.patients.checkDuplicates.useQuery(
    {
      firstName: debouncedSearch.firstName,
      lastName: debouncedSearch.lastName,
      dateOfBirth: debouncedSearch.dateOfBirth,
      mrn: debouncedSearch.mrn,
    },
    {
      enabled: shouldCheckDuplicates,
    }
  );

  // Reset acknowledged state when duplicates change
  useEffect(() => {
    setAcknowledgedDuplicates(false);
  }, [duplicates]);

  // Categorize duplicates by severity
  const duplicateWarnings = useMemo(() => {
    if (!duplicates || duplicates.length === 0) return null;

    const exact = duplicates.filter(d => d.matchType === 'exact');
    const mrn = duplicates.filter(d => d.matchType === 'mrn');
    const nameOnly = duplicates.filter(d => d.matchType === 'name_only');

    return {
      exact,
      mrn,
      nameOnly,
      hasBlockingDuplicates: exact.length > 0 || mrn.length > 0,
      hasWarnings: nameOnly.length > 0,
    };
  }, [duplicates]);

  const createPatient = trpc.patients.create.useMutation({
    onSuccess: () => {
      toast.success("Patient created successfully");
      utils.patients.list.invalidate();
      onOpenChange(false);
      resetForm();
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const resetForm = () => {
    setFormData({
      patientId: "",
      firstName: "",
      lastName: "",
      dateOfBirth: "",
      gender: "",
      preferredLanguage: "en",
      email: "",
      phone: "",
      defaultLocationId: "",
    });
    setAcknowledgedDuplicates(false);
  };

  const handleSubmit = () => {
    if (!formData.patientId || !formData.firstName || !formData.lastName || !formData.dateOfBirth || !formData.gender) {
      toast.error("Please fill in all required fields (MRN, name, DOB, and gender)");
      return;
    }

    if (!/^\d+$/.test(formData.patientId)) {
      toast.error("MRN must contain only numbers");
      return;
    }

    // Block creation if there are exact matches or MRN duplicates
    if (duplicateWarnings?.hasBlockingDuplicates) {
      toast.error("Cannot create patient: A patient with this exact information already exists. Please use the existing record.");
      return;
    }

    // Require acknowledgment if there are name-only matches
    if (duplicateWarnings?.hasWarnings && !acknowledgedDuplicates) {
      toast.error("Please review the potential duplicates and check the acknowledgment box before creating this patient.");
      return;
    }

    createPatient.mutate({
      patientId: formData.patientId,
      firstName: formData.firstName,
      lastName: formData.lastName,
      dateOfBirth: formData.dateOfBirth,
      gender: formData.gender as "male" | "female",
      preferredLanguage: formData.preferredLanguage,
      email: formData.email || undefined,
      phone: formData.phone || undefined,
      defaultLocationId: formData.defaultLocationId ? parseInt(formData.defaultLocationId) : undefined,
    });
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString + 'T00:00:00');
    return date.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
  };

  const openPatientChart = (patientId: number) => {
    window.open(`/patients/${patientId}`, '_blank');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add New Patient</DialogTitle>
          <DialogDescription>
            Enter the patient's information to create a new record.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label>MRN (Patient ID) *</Label>
            <Input
              value={formData.patientId}
              onChange={(e) => {
                // Only allow numeric input
                const value = e.target.value.replace(/\D/g, '');
                setFormData(prev => ({ ...prev, patientId: value }));
              }}
              placeholder="e.g., 12345"
              maxLength={50}
              inputMode="numeric"
              pattern="[0-9]*"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>First Name *</Label>
              <Input
                value={formData.firstName}
                onChange={(e) => setFormData(prev => ({ ...prev, firstName: e.target.value }))}
                placeholder="John"
              />
            </div>
            <div>
              <Label>Last Name *</Label>
              <Input
                value={formData.lastName}
                onChange={(e) => setFormData(prev => ({ ...prev, lastName: e.target.value }))}
                placeholder="Doe"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Date of Birth *</Label>
              <Input
                type="date"
                value={formData.dateOfBirth}
                onChange={(e) => setFormData(prev => ({ ...prev, dateOfBirth: e.target.value }))}
              />
            </div>
            <div>
              <Label>Gender *</Label>
              <RadioGroup
                value={formData.gender}
                onValueChange={(value: "male" | "female") =>
                  setFormData(prev => ({ ...prev, gender: value }))
                }
                className="flex gap-4 mt-2"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="male" id="gender-male" />
                  <Label htmlFor="gender-male" className="font-normal cursor-pointer">Male</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="female" id="gender-female" />
                  <Label htmlFor="gender-female" className="font-normal cursor-pointer">Female</Label>
                </div>
              </RadioGroup>
            </div>
          </div>

          {/* Duplicate Warning Section */}
          {shouldCheckDuplicates && checkingDuplicates && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking for existing patients...
            </div>
          )}

          {duplicateWarnings && (duplicateWarnings.exact.length > 0 || duplicateWarnings.mrn.length > 0) && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Duplicate Patient Found</AlertTitle>
              <AlertDescription className="space-y-2">
                <p>A patient with this information already exists:</p>
                <ul className="space-y-2 mt-2">
                  {duplicateWarnings.exact.map((dup) => (
                    <li key={dup.patient.id} className="flex items-center justify-between bg-destructive/10 rounded p-2">
                      <div>
                        <span className="font-medium">{dup.patient.firstName} {dup.patient.lastName}</span>
                        <span className="text-sm ml-2">DOB: {formatDate(dup.patient.dateOfBirth)}</span>
                        {dup.patient.patientId && (
                          <span className="text-sm ml-2">MRN: {dup.patient.patientId}</span>
                        )}
                        <span className="text-xs block text-destructive-foreground/70">{dup.matchReason}</span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openPatientChart(dup.patient.id)}
                        className="ml-2 shrink-0"
                      >
                        <ExternalLink className="h-3 w-3 mr-1" />
                        View Chart
                      </Button>
                    </li>
                  ))}
                  {duplicateWarnings.mrn.map((dup) => (
                    <li key={dup.patient.id} className="flex items-center justify-between bg-destructive/10 rounded p-2">
                      <div>
                        <span className="font-medium">{dup.patient.firstName} {dup.patient.lastName}</span>
                        <span className="text-sm ml-2">DOB: {formatDate(dup.patient.dateOfBirth)}</span>
                        <span className="text-sm ml-2 font-medium">MRN: {dup.patient.patientId}</span>
                        <span className="text-xs block text-destructive-foreground/70">{dup.matchReason}</span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openPatientChart(dup.patient.id)}
                        className="ml-2 shrink-0"
                      >
                        <ExternalLink className="h-3 w-3 mr-1" />
                        View Chart
                      </Button>
                    </li>
                  ))}
                </ul>
                <p className="text-sm mt-2">Please use the existing patient record instead of creating a duplicate.</p>
              </AlertDescription>
            </Alert>
          )}

          {duplicateWarnings && duplicateWarnings.nameOnly.length > 0 && !duplicateWarnings.hasBlockingDuplicates && (
            <Alert variant="default" className="border-yellow-500 bg-yellow-50 dark:bg-yellow-950/20">
              <AlertTriangle className="h-4 w-4 text-yellow-600" />
              <AlertTitle className="text-yellow-800 dark:text-yellow-200">Potential Duplicate Warning</AlertTitle>
              <AlertDescription className="space-y-2">
                <p className="text-yellow-700 dark:text-yellow-300">Patients with similar names exist:</p>
                <ul className="space-y-2 mt-2">
                  {duplicateWarnings.nameOnly.map((dup) => (
                    <li key={dup.patient.id} className="flex items-center justify-between bg-yellow-100 dark:bg-yellow-900/30 rounded p-2">
                      <div>
                        <span className="font-medium">{dup.patient.firstName} {dup.patient.lastName}</span>
                        <span className="text-sm ml-2">DOB: {formatDate(dup.patient.dateOfBirth)}</span>
                        {dup.patient.patientId && (
                          <span className="text-sm ml-2">MRN: {dup.patient.patientId}</span>
                        )}
                        <span className="text-xs block text-yellow-600 dark:text-yellow-400">{dup.matchReason}</span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openPatientChart(dup.patient.id)}
                        className="ml-2 shrink-0"
                      >
                        <ExternalLink className="h-3 w-3 mr-1" />
                        View Chart
                      </Button>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center gap-2 mt-3 pt-2 border-t border-yellow-300 dark:border-yellow-700">
                  <input
                    type="checkbox"
                    id="acknowledge-duplicates"
                    checked={acknowledgedDuplicates}
                    onChange={(e) => setAcknowledgedDuplicates(e.target.checked)}
                    className="h-4 w-4 rounded border-yellow-500"
                  />
                  <label htmlFor="acknowledge-duplicates" className="text-sm text-yellow-700 dark:text-yellow-300 cursor-pointer">
                    I've verified this is a different patient and not a duplicate
                  </label>
                </div>
              </AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Preferred Language</Label>
              <Select
                value={formData.preferredLanguage}
                onValueChange={(value: "en" | "es") =>
                  setFormData(prev => ({ ...prev, preferredLanguage: value }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="es">Spanish</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                Default Location
              </Label>
              <Select
                value={formData.defaultLocationId}
                onValueChange={(value) =>
                  setFormData(prev => ({ ...prev, defaultLocationId: value }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select location..." />
                </SelectTrigger>
                <SelectContent>
                  {locations?.map((location) => (
                    <SelectItem key={location.id} value={location.id.toString()}>
                      {location.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                placeholder="patient@email.com"
              />
            </div>
            <div>
              <Label>Phone</Label>
              <Input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                placeholder="(555) 123-4567"
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={
              createPatient.isPending ||
              duplicateWarnings?.hasBlockingDuplicates ||
              (duplicateWarnings?.hasWarnings && !acknowledgedDuplicates)
            }
          >
            {createPatient.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Create Patient
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
