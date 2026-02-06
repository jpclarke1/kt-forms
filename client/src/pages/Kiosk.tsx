import { useState, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, MapPin, User, Calendar, Phone, ArrowLeft, CheckCircle2, Send, Tablet, Globe } from "lucide-react";
import { format } from "date-fns";
import { t, formatRelationship, type KioskLanguage } from "@/lib/kioskTranslations";

// Kiosk session token stored in sessionStorage (not localStorage for security)
const KIOSK_SESSION_KEY = "kiosk_session_token";
const KIOSK_LANGUAGE_KEY = "kiosk_language";

type KioskStep = 
  | "staff_login" 
  | "location_select" 
  | "patient_lookup" 
  | "patient_confirm"
  | "appointments" 
  | "phone_select" 
  | "forms" 
  | "success"
  | "exit_confirm";

interface KioskState {
  step: KioskStep;
  sessionToken: string | null;
  locationId: number | null;
  locationName: string | null;
  patientId: number | null;
  patientName: string | null;
  appointmentId: number | null;
  checkInId: number | null;
  formSessionToken: string | null;
}

// Language Selector Component
function LanguageSelector({ lang, setLang }: { lang: KioskLanguage; setLang: (l: KioskLanguage) => void }) {
  return (
    <div className="flex items-center gap-2">
      <Globe className="h-5 w-5 text-muted-foreground" />
      <Select value={lang} onValueChange={(v) => setLang(v as KioskLanguage)}>
        <SelectTrigger className="w-[140px] h-10">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="en" className="text-lg py-2">
            <span className="flex items-center gap-2">
              🇬🇧 English
            </span>
          </SelectItem>
          <SelectItem value="es" className="text-lg py-2">
            <span className="flex items-center gap-2">
              🇪🇸 Español
            </span>
          </SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

export default function Kiosk() {
  const [, setLocation] = useLocation();
  const [lang, setLang] = useState<KioskLanguage>(() => {
    const saved = sessionStorage.getItem(KIOSK_LANGUAGE_KEY);
    return (saved === 'es' ? 'es' : 'en') as KioskLanguage;
  });
  const [state, setState] = useState<KioskState>({
    step: "staff_login",
    sessionToken: null,
    locationId: null,
    locationName: null,
    patientId: null,
    patientName: null,
    appointmentId: null,
    checkInId: null,
    formSessionToken: null,
  });

  // Form inputs
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  
  // Phone selection
  const [selectedContactId, setSelectedContactId] = useState<string>("");
  const [newPhone, setNewPhone] = useState("");
  const [newPhoneRelationship, setNewPhoneRelationship] = useState<string>("");
  const [useNewPhone, setUseNewPhone] = useState(false);

  // Exit tap counter
  const [exitTapCount, setExitTapCount] = useState(0);
  const [lastExitTap, setLastExitTap] = useState(0);

  // Inactivity timeout (2 minutes for patient screens)
  const [lastActivity, setLastActivity] = useState(Date.now());
  const INACTIVITY_TIMEOUT = 2 * 60 * 1000; // 2 minutes

  // Save language preference
  useEffect(() => {
    sessionStorage.setItem(KIOSK_LANGUAGE_KEY, lang);
  }, [lang]);

  // Listen for form completion message from iframe
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.data?.type === 'KIOSK_FORMS_COMPLETED') {
        // Mark check-in as complete
        if (state.checkInId && state.sessionToken) {
          try {
            await completeCheckInMutation.mutateAsync({
              sessionToken: state.sessionToken,
              checkInId: state.checkInId,
            });
          } catch (error) {
            console.error('Failed to complete check-in:', error);
          }
        }
        // Show success screen
        setState(prev => ({ ...prev, step: 'success' }));
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [state.checkInId, state.sessionToken]);

  // Queries
  const locationsQuery = trpc.locations.list.useQuery();
  const sessionQuery = trpc.kiosk.getSession.useQuery(
    { sessionToken: state.sessionToken || "" },
    { enabled: !!state.sessionToken, refetchInterval: 30000, refetchIntervalInBackground: false }
  );

  // Patient search
  const patientSearchQuery = trpc.kiosk.findPatient.useQuery(
    {
      sessionToken: state.sessionToken || "",
      firstName,
      lastName,
      dateOfBirth,
    },
    {
      enabled: !!state.sessionToken && !!firstName && !!lastName && !!dateOfBirth && dateOfBirth.length === 10,
    }
  );

  // Appointments for selected patient
  const appointmentsQuery = trpc.kiosk.getPatientAppointments.useQuery(
    {
      sessionToken: state.sessionToken || "",
      patientId: state.patientId || 0,
    },
    {
      enabled: !!state.sessionToken && !!state.patientId && state.step === "appointments",
    }
  );

  // Patient contacts for phone selection
  const contactsQuery = trpc.kiosk.getPatientContacts.useQuery(
    {
      sessionToken: state.sessionToken || "",
      patientId: state.patientId || 0,
    },
    {
      enabled: !!state.sessionToken && !!state.patientId && state.step === "phone_select",
    }
  );

  // Mutations
  const startSessionMutation = trpc.kiosk.startSession.useMutation();
  const endSessionMutation = trpc.kiosk.endSession.useMutation();
  const startCheckInMutation = trpc.kiosk.startCheckIn.useMutation();
  const completeCheckInMutation = trpc.kiosk.completeCheckIn.useMutation();

  // Check for existing session on mount
  useEffect(() => {
    const savedToken = sessionStorage.getItem(KIOSK_SESSION_KEY);
    if (savedToken) {
      setState(prev => ({ ...prev, sessionToken: savedToken, step: "patient_lookup" }));
    }
  }, []);

  // Update session info when query returns
  useEffect(() => {
    if (sessionQuery.data && state.sessionToken) {
      setState(prev => ({
        ...prev,
        locationId: sessionQuery.data!.location.id,
        locationName: sessionQuery.data!.location.name,
      }));
    } else if (sessionQuery.data === null && state.sessionToken) {
      // Session expired or invalid
      sessionStorage.removeItem(KIOSK_SESSION_KEY);
      setState({
        step: "staff_login",
        sessionToken: null,
        locationId: null,
        locationName: null,
        patientId: null,
        patientName: null,
        appointmentId: null,
        checkInId: null,
        formSessionToken: null,
      });
    }
  }, [sessionQuery.data, state.sessionToken]);

  // Inactivity timeout - reset to patient lookup after inactivity
  useEffect(() => {
    const handleActivity = () => setLastActivity(Date.now());
    
    window.addEventListener("touchstart", handleActivity);
    window.addEventListener("click", handleActivity);
    window.addEventListener("keydown", handleActivity);

    const checkInactivity = setInterval(() => {
      const patientSteps: KioskStep[] = ["patient_lookup", "patient_confirm", "appointments", "phone_select"];
      if (patientSteps.includes(state.step) && Date.now() - lastActivity > INACTIVITY_TIMEOUT) {
        // Reset to patient lookup
        resetToPatientLookup();
      }
    }, 10000);

    return () => {
      window.removeEventListener("touchstart", handleActivity);
      window.removeEventListener("click", handleActivity);
      window.removeEventListener("keydown", handleActivity);
      clearInterval(checkInactivity);
    };
  }, [lastActivity, state.step]);

  const resetToPatientLookup = useCallback(() => {
    setFirstName("");
    setLastName("");
    setDateOfBirth("");
    setSelectedContactId("");
    setNewPhone("");
    setNewPhoneRelationship("");
    setUseNewPhone(false);
    setState(prev => ({
      ...prev,
      step: "patient_lookup",
      patientId: null,
      patientName: null,
      appointmentId: null,
      checkInId: null,
      formSessionToken: null,
    }));
  }, []);

  // Handle secret exit tap (5 taps in corner within 3 seconds)
  const handleExitTap = useCallback(() => {
    const now = Date.now();
    if (now - lastExitTap > 3000) {
      // Reset counter if more than 3 seconds since last tap
      setExitTapCount(1);
    } else {
      setExitTapCount(prev => prev + 1);
    }
    setLastExitTap(now);

    if (exitTapCount >= 4) {
      // 5 taps reached, show exit confirmation
      setState(prev => ({ ...prev, step: "exit_confirm" }));
      setExitTapCount(0);
    }
  }, [exitTapCount, lastExitTap]);

  // Handle exit kiosk
  const handleExitKiosk = async () => {
    if (state.sessionToken) {
      try {
        await endSessionMutation.mutateAsync({ sessionToken: state.sessionToken });
      } catch (error) {
        console.error("Failed to end session:", error);
      }
    }
    sessionStorage.removeItem(KIOSK_SESSION_KEY);
    setLocation("/");
  };

  // Handle staff login and location selection
  const handleStartSession = async () => {
    if (!selectedLocationId) return;

    try {
      const result = await startSessionMutation.mutateAsync({
        locationId: parseInt(selectedLocationId),
      });
      
      sessionStorage.setItem(KIOSK_SESSION_KEY, result.sessionToken);
      const location = locationsQuery.data?.find(l => l.id === parseInt(selectedLocationId));
      
      setState(prev => ({
        ...prev,
        sessionToken: result.sessionToken,
        locationId: parseInt(selectedLocationId),
        locationName: location?.name || "Unknown",
        step: "patient_lookup",
      }));
    } catch (error) {
      console.error("Failed to start kiosk session:", error);
    }
  };

  // Handle patient search
  const handlePatientSearch = () => {
    if (!firstName || !lastName || !dateOfBirth) return;
    // Query will automatically run due to enabled condition
  };

  // Handle patient selection
  const handleSelectPatient = (patient: { id: number; firstName: string; lastName: string }) => {
    setState(prev => ({
      ...prev,
      patientId: patient.id,
      patientName: `${patient.firstName} ${patient.lastName}`,
      step: "appointments",
    }));
  };

  // Handle appointment selection
  const handleSelectAppointment = (appointmentId: number) => {
    setState(prev => ({
      ...prev,
      appointmentId,
      step: "phone_select",
    }));
  };

  // Handle check-in method selection
  const handleCheckIn = async (method: "kiosk_forms" | "sent_to_phone") => {
    if (!state.sessionToken || !state.patientId || !state.appointmentId) return;

    try {
      const input: {
        sessionToken: string;
        patientId: number;
        appointmentId: number;
        method: "kiosk_forms" | "sent_to_phone";
        contactId?: number;
        newPhone?: string;
        newPhoneRelationship?: "self" | "mother" | "father" | "guardian" | "grandparent" | "sibling" | "other";
      } = {
        sessionToken: state.sessionToken,
        patientId: state.patientId,
        appointmentId: state.appointmentId,
        method,
      };

      if (method === "sent_to_phone") {
        if (useNewPhone && newPhone && newPhoneRelationship) {
          input.newPhone = newPhone;
          input.newPhoneRelationship = newPhoneRelationship as "self" | "mother" | "father" | "guardian" | "grandparent" | "sibling" | "other";
        } else if (selectedContactId) {
          input.contactId = parseInt(selectedContactId);
        } else {
          return; // No phone selected
        }
      }

      const result = await startCheckInMutation.mutateAsync(input);

      if (method === "kiosk_forms" && result.formSessionToken) {
        setState(prev => ({
          ...prev,
          checkInId: result.checkInId || null,
          formSessionToken: result.formSessionToken || null,
          step: "forms",
        }));
      } else {
        // Sent to phone - show success
        setState(prev => ({
          ...prev,
          checkInId: result.checkInId || null,
          step: "success",
        }));
      }
    } catch (error) {
      console.error("Failed to start check-in:", error);
    }
  };

  // Render based on current step
  const renderStep = () => {
    switch (state.step) {
      case "staff_login":
        return (
          <div className="flex flex-col items-center justify-center h-screen overflow-hidden bg-gradient-to-br from-blue-50 to-indigo-100 p-3">
            <Card className="w-full max-w-md">
              <CardHeader className="text-center px-5 py-4">
                <div className="mx-auto mb-3 h-14 w-14 rounded-full bg-blue-100 flex items-center justify-center">
                  <Tablet className="h-7 w-7 text-blue-600" />
                </div>
                <CardTitle className="text-xl">{t('kioskMode', lang)}</CardTitle>
                <CardDescription className="text-sm">
                  {t('staffLoginRequired', lang)}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 px-5 pb-5">
                <div className="space-y-1">
                  <Label htmlFor="location" className="text-sm">{t('selectLocation', lang)}</Label>
                  <Select value={selectedLocationId} onValueChange={setSelectedLocationId}>
                    <SelectTrigger id="location" className="h-11 text-base">
                      <SelectValue placeholder={t('chooseLocation', lang)} />
                    </SelectTrigger>
                    <SelectContent>
                      {locationsQuery.data?.filter(l => l.isActive).map(location => (
                        <SelectItem key={location.id} value={location.id.toString()} className="text-base py-2">
                          {location.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  onClick={handleStartSession}
                  disabled={!selectedLocationId || startSessionMutation.isPending}
                  className="w-full h-11 text-base"
                >
                  {startSessionMutation.isPending ? (
                    <Loader2 className="h-5 w-5 animate-spin mr-2" />
                  ) : (
                    <MapPin className="h-5 w-5 mr-2" />
                  )}
                  {t('startKioskSession', lang)}
                </Button>
                <p className="text-xs text-muted-foreground text-center">
                  {t('mustBeLoggedIn', lang)}
                </p>
              </CardContent>
            </Card>
          </div>
        );

      case "patient_lookup":
        return (
          <div className="flex flex-col h-screen overflow-hidden bg-gradient-to-br from-blue-50 to-indigo-100">
            {/* Secret exit tap zone - tap 5 times in top-right corner */}
            <div
              className="fixed top-0 right-0 w-16 h-16 z-50"
              onClick={handleExitTap}
              aria-hidden="true"
            />
            {/* Header - Compact */}
            <div className="bg-white shadow-sm px-4 py-2 flex-shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-blue-600 flex-shrink-0" />
                  <span className="font-medium truncate">{state.locationName}</span>
                </div>
                <div className="flex items-center gap-4">
                  <LanguageSelector lang={lang} setLang={setLang} />
                  <div className="text-sm text-muted-foreground">
                    {t('kioskMode', lang)}
                  </div>
                </div>
              </div>
            </div>

            {/* Main content - Compact for 1280x800 */}
            <div className="flex-1 flex items-center justify-center p-3 overflow-y-auto">
              <Card className="w-full max-w-xl">
                <CardHeader className="text-center px-5 py-3">
                  <CardTitle className="text-2xl">{t('welcome', lang)}</CardTitle>
                  <CardDescription className="text-base">
                    {t('enterInfoToCheckIn', lang)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 px-5 pb-5">
                  {/* Two-column layout for names */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="firstName" className="text-sm">{t('firstName', lang)}</Label>
                      <Input
                        id="firstName"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="h-11 text-lg"
                        placeholder={t('enterFirstName', lang)}
                        autoComplete="off"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="lastName" className="text-sm">{t('lastName', lang)}</Label>
                      <Input
                        id="lastName"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className="h-11 text-lg"
                        placeholder={t('enterLastName', lang)}
                        autoComplete="off"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="dob" className="text-sm">{t('dateOfBirth', lang)}</Label>
                    <Input
                      id="dob"
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="h-11 text-lg"
                    />
                  </div>
                  <Button
                    onClick={handlePatientSearch}
                    disabled={!firstName || !lastName || !dateOfBirth || patientSearchQuery.isFetching}
                    className="w-full h-12 text-lg mt-2"
                  >
                    {patientSearchQuery.isFetching ? (
                      <Loader2 className="h-5 w-5 animate-spin mr-2" />
                    ) : (
                      <User className="h-5 w-5 mr-2" />
                    )}
                    {t('findMyAppointment', lang)}
                  </Button>

                  {/* Search results - Compact */}
                  {patientSearchQuery.data && patientSearchQuery.data.length > 0 && (
                    <div className="space-y-2 mt-3">
                      <p className="text-base font-medium">{t('selectYourName', lang)}</p>
                      {patientSearchQuery.data.map(patient => (
                        <Button
                          key={patient.id}
                          variant="outline"
                          className="w-full h-12 text-base justify-start"
                          onClick={() => handleSelectPatient(patient)}
                        >
                          <User className="h-5 w-5 mr-2 flex-shrink-0" />
                          <span className="truncate">{patient.firstName} {patient.lastName}</span>
                          <span className="ml-auto text-sm text-muted-foreground">
                            DOB: {format(new Date(patient.dateOfBirth), "MM/dd/yyyy")}
                          </span>
                        </Button>
                      ))}
                    </div>
                  )}

                  {patientSearchQuery.data && patientSearchQuery.data.length === 0 && (
                    <div className="text-center p-3 bg-yellow-50 rounded-lg">
                      <p className="text-base text-yellow-800">
                        {t('noPatientFound', lang)}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        );

      case "appointments":
        return (
          <div className="flex flex-col h-screen overflow-hidden bg-gradient-to-br from-blue-50 to-indigo-100">
            {/* Header - Compact */}
            <div className="bg-white shadow-sm px-4 py-2 flex-shrink-0">
              <div className="flex items-center justify-between">
                <Button variant="ghost" size="sm" onClick={resetToPatientLookup}>
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  {t('startOver', lang)}
                </Button>
                <div className="flex items-center gap-4">
                  <LanguageSelector lang={lang} setLang={setLang} />
                  <div className="flex items-center gap-2">
                    <MapPin className="h-5 w-5 text-blue-600 flex-shrink-0" />
                    <span className="font-medium truncate">{state.locationName}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Main content - Compact for 1280x800 */}
            <div className="flex-1 flex items-center justify-center p-3 overflow-y-auto">
              <Card className="w-full max-w-xl">
                <CardHeader className="text-center px-5 py-3">
                  <CardTitle className="text-xl">{t('welcomePatient', lang)} {state.patientName}!</CardTitle>
                  <CardDescription className="text-base">
                    {t('selectAppointmentForToday', lang)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 px-5 pb-5">
                  {appointmentsQuery.isLoading ? (
                    <div className="flex items-center justify-center p-6">
                      <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
                    </div>
                  ) : appointmentsQuery.data && appointmentsQuery.data.length > 0 ? (
                    appointmentsQuery.data.map(apt => (
                      <Button
                        key={apt.id}
                        variant="outline"
                        className="w-full h-14 text-base justify-start flex-col items-start px-4 py-2"
                        onClick={() => handleSelectAppointment(apt.id)}
                      >
                        <div className="flex items-center gap-2 w-full">
                          <Calendar className="h-5 w-5 text-blue-600 flex-shrink-0" />
                          <span className="font-semibold">
                            {apt.appointmentTime ? format(new Date(`2000-01-01T${apt.appointmentTime}`), "h:mm a") : "Time TBD"}
                          </span>
                          <span className="text-muted-foreground text-sm ml-auto truncate">
                            {apt.visitTypeName || apt.visitCode}
                          </span>
                        </div>
                      </Button>
                    ))
                  ) : (
                    <div className="text-center p-3 bg-yellow-50 rounded-lg">
                      <p className="text-base text-yellow-800">
                        {t('noAppointmentsFound', lang)}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        );

      case "phone_select":
        return (
          <div className="flex flex-col h-screen overflow-hidden bg-gradient-to-br from-blue-50 to-indigo-100">
            {/* Header - Compact */}
            <div className="bg-white shadow-sm px-4 py-2 flex-shrink-0">
              <div className="flex items-center justify-between">
                <Button variant="ghost" size="sm" onClick={() => setState(prev => ({ ...prev, step: "appointments" }))}>
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  {t('back', lang)}
                </Button>
                <div className="flex items-center gap-4">
                  <LanguageSelector lang={lang} setLang={setLang} />
                  <div className="flex items-center gap-2">
                    <MapPin className="h-5 w-5 text-blue-600 flex-shrink-0" />
                    <span className="font-medium truncate">{state.locationName}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Main content - Compact for 1280x800 */}
            <div className="flex-1 flex items-center justify-center p-3 overflow-y-auto">
              <Card className="w-full max-w-xl">
                <CardHeader className="text-center px-5 py-3">
                  <CardTitle className="text-xl">{t('howCompleteFormsTitle', lang)}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 px-5 pb-5">
                  {/* Option 1: Complete on kiosk */}
                  <Button
                    variant="outline"
                    className="w-full h-14 text-base"
                    onClick={() => handleCheckIn("kiosk_forms")}
                    disabled={startCheckInMutation.isPending}
                  >
                    <Tablet className="h-5 w-5 mr-2 flex-shrink-0" />
                    {t('completeFormsHere', lang)}
                  </Button>

                  <div className="relative py-1">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t" />
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                      <span className="bg-white px-2 text-muted-foreground">{t('or', lang)}</span>
                    </div>
                  </div>

                  {/* Option 2: Send to phone */}
                  <div className="space-y-2">
                    <p className="text-base font-medium text-center">{t('sendFormsToPhone', lang)}</p>

                    {contactsQuery.isLoading ? (
                      <div className="flex items-center justify-center p-3">
                        <Loader2 className="h-6 w-6 animate-spin" />
                      </div>
                    ) : (
                      <>
                        {/* Existing contacts */}
                        {contactsQuery.data && contactsQuery.data.length > 0 && !useNewPhone && (
                          <div className="space-y-2">
                            {contactsQuery.data.map(contact => (
                              <Button
                                key={contact.id}
                                variant={selectedContactId === contact.id.toString() ? "default" : "outline"}
                                className="w-full h-11 text-base justify-start px-3"
                                onClick={() => {
                                  setSelectedContactId(contact.id.toString());
                                  setUseNewPhone(false);
                                }}
                              >
                                <Phone className="h-4 w-4 mr-2 flex-shrink-0" />
                                <span className="truncate">***-***-{contact.lastFourDigits}</span>
                                <span className="ml-auto text-xs capitalize flex-shrink-0">
                                  ({formatRelationship(contact.relationship, lang)})
                                </span>
                              </Button>
                            ))}
                          </div>
                        )}

                        {/* Add new phone option */}
                        <Button
                          variant={useNewPhone ? "default" : "outline"}
                          className="w-full h-11 text-base"
                          onClick={() => {
                            setUseNewPhone(true);
                            setSelectedContactId("");
                          }}
                        >
                          {t('useDifferentPhone', lang)}
                        </Button>

                        {/* New phone form - Compact */}
                        {useNewPhone && (
                          <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-lg">
                            <div className="space-y-1">
                              <Label htmlFor="newPhone" className="text-sm">{t('phoneNumber', lang)}</Label>
                              <Input
                                id="newPhone"
                                type="tel"
                                value={newPhone}
                                onChange={(e) => setNewPhone(e.target.value)}
                                className="h-10 text-base"
                                placeholder="(555) 555-5555"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label htmlFor="relationship" className="text-sm">{t('relationshipToPatient', lang)}</Label>
                              <Select value={newPhoneRelationship} onValueChange={setNewPhoneRelationship}>
                                <SelectTrigger id="relationship" className="h-10 text-base">
                                  <SelectValue placeholder={t('selectRelationship', lang)} />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="self" className="text-base py-2">{t('self', lang)}</SelectItem>
                                  <SelectItem value="mother" className="text-base py-2">{t('mother', lang)}</SelectItem>
                                  <SelectItem value="father" className="text-base py-2">{t('father', lang)}</SelectItem>
                                  <SelectItem value="guardian" className="text-base py-2">{t('guardian', lang)}</SelectItem>
                                  <SelectItem value="grandparent" className="text-base py-2">{t('grandparent', lang)}</SelectItem>
                                  <SelectItem value="sibling" className="text-base py-2">{t('sibling', lang)}</SelectItem>
                                  <SelectItem value="other" className="text-base py-2">{t('other', lang)}</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        )}

                        {/* Send button */}
                        {(selectedContactId || (useNewPhone && newPhone && newPhoneRelationship)) && (
                          <Button
                            className="w-full h-12 text-lg"
                            onClick={() => handleCheckIn("sent_to_phone")}
                            disabled={startCheckInMutation.isPending}
                          >
                            {startCheckInMutation.isPending ? (
                              <Loader2 className="h-5 w-5 animate-spin mr-2" />
                            ) : (
                              <Send className="h-5 w-5 mr-2" />
                            )}
                            {t('sendFormsToPhoneButton', lang)}
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        );

      case "forms":
        // Redirect to the patient form fill page
        if (state.formSessionToken) {
          // We'll embed the form in an iframe or redirect
          return (
            <div className="flex flex-col min-h-screen bg-white">
              <iframe
                src={`/forms/${state.formSessionToken}?kiosk=true&checkInId=${state.checkInId}&sessionToken=${state.sessionToken}&lang=${lang}`}
                className="flex-1 w-full border-0"
                title="Patient Forms"
              />
            </div>
          );
        }
        return null;

      case "success":
        return (
          <div className="flex flex-col items-center justify-center h-screen overflow-hidden bg-gradient-to-br from-green-50 to-emerald-100 p-3">
            {/* Secret exit tap zone */}
            <div
              className="fixed top-0 right-0 w-16 h-16 z-50"
              onClick={handleExitTap}
              aria-hidden="true"
            />
            {/* Language selector in corner */}
            <div className="fixed top-3 left-3">
              <LanguageSelector lang={lang} setLang={setLang} />
            </div>
            <Card className="w-full max-w-md text-center">
              <CardHeader className="px-5 py-4">
                <div className="mx-auto mb-3 h-16 w-16 rounded-full bg-green-100 flex items-center justify-center">
                  <CheckCircle2 className="h-10 w-10 text-green-600" />
                </div>
                <CardTitle className="text-2xl">{t('thankYou', lang)}</CardTitle>
                <CardDescription className="text-base">
                  {state.checkInId ? t('formsSentToPhone', lang) : t('allCheckedIn', lang)}
                </CardDescription>
              </CardHeader>
              <CardContent className="px-5 pb-5">
                <p className="text-muted-foreground mb-4 text-sm">
                  {t('pleaseHaveSeat', lang)}
                </p>
                <Button
                  variant="outline"
                  className="w-full h-11 text-base"
                  onClick={resetToPatientLookup}
                >
                  {t('done', lang)}
                </Button>
              </CardContent>
            </Card>
            {/* Auto-reset after 10 seconds */}
            <AutoReset onReset={resetToPatientLookup} delay={10000} lang={lang} />
          </div>
        );

      case "exit_confirm":
        return (
          <div className="flex flex-col items-center justify-center h-screen overflow-hidden bg-gradient-to-br from-gray-50 to-gray-100 p-3">
            <Card className="w-full max-w-md">
              <CardHeader className="text-center px-5 py-4">
                <CardTitle className="text-xl">{t('exitKioskMode', lang)}</CardTitle>
                <CardDescription className="text-sm">
                  {t('staffAuthRequired', lang)}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 px-5 pb-5">
                <p className="text-xs text-muted-foreground text-center">
                  {t('loginToExit', lang)}
                </p>
                <Button
                  className="w-full h-11 text-base"
                  onClick={handleExitKiosk}
                  disabled={endSessionMutation.isPending}
                >
                  {endSessionMutation.isPending ? (
                    <Loader2 className="h-5 w-5 animate-spin mr-2" />
                  ) : null}
                  {t('exitKioskModeButton', lang)}
                </Button>
                <Button
                  variant="outline"
                  className="w-full h-10"
                  onClick={() => setState(prev => ({ ...prev, step: "patient_lookup" }))}
                >
                  {t('cancel', lang)}
                </Button>
              </CardContent>
            </Card>
          </div>
        );

      default:
        return null;
    }
  };

  return renderStep();
}

// Auto-reset component
function AutoReset({ onReset, delay, lang }: { onReset: () => void; delay: number; lang: KioskLanguage }) {
  const [countdown, setCountdown] = useState(Math.floor(delay / 1000));

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          onReset();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [onReset]);

  return (
    <p className="mt-4 text-sm text-muted-foreground">
      {t('returningToCheckIn', lang)} {countdown} {t('seconds', lang)}...
    </p>
  );
}
