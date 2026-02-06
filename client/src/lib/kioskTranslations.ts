// Kiosk UI Translations - English and Spanish

export type KioskLanguage = 'en' | 'es';

export const kioskTranslations = {
  // Staff Login Screen
  kioskMode: {
    en: 'Kiosk Mode',
    es: 'Modo Quiosco',
  },
  staffLoginRequired: {
    en: 'Staff login required to start kiosk session',
    es: 'Se requiere inicio de sesión del personal para iniciar la sesión del quiosco',
  },
  selectLocation: {
    en: 'Select Location',
    es: 'Seleccionar Ubicación',
  },
  chooseLocation: {
    en: 'Choose a location',
    es: 'Elegir una ubicación',
  },
  startKioskSession: {
    en: 'Start Kiosk Session',
    es: 'Iniciar Sesión de Quiosco',
  },
  mustBeLoggedIn: {
    en: 'You must be logged in to Modulo to start a kiosk session.',
    es: 'Debe iniciar sesión en Modulo para iniciar una sesión de quiosco.',
  },

  // Patient Lookup Screen
  welcome: {
    en: 'Welcome!',
    es: '¡Bienvenido!',
  },
  enterInfoToCheckIn: {
    en: 'Please enter your information to check in',
    es: 'Por favor ingrese su información para registrarse',
  },
  firstName: {
    en: 'First Name',
    es: 'Nombre',
  },
  lastName: {
    en: 'Last Name',
    es: 'Apellido',
  },
  enterFirstName: {
    en: 'Enter first name',
    es: 'Ingrese el nombre',
  },
  enterLastName: {
    en: 'Enter last name',
    es: 'Ingrese el apellido',
  },
  dateOfBirth: {
    en: 'Date of Birth',
    es: 'Fecha de Nacimiento',
  },
  findMyAppointment: {
    en: 'Find My Appointment',
    es: 'Buscar Mi Cita',
  },
  selectYourName: {
    en: 'Select your name:',
    es: 'Seleccione su nombre:',
  },
  noPatientFound: {
    en: 'No patient found with that information. Please check your details and try again, or ask the front desk for assistance.',
    es: 'No se encontró ningún paciente con esa información. Por favor verifique sus datos e intente de nuevo, o pida ayuda en la recepción.',
  },

  // Appointments Screen
  welcomePatient: {
    en: 'Welcome,',
    es: 'Bienvenido,',
  },
  selectAppointmentForToday: {
    en: 'Select your appointment for today',
    es: 'Seleccione su cita para hoy',
  },
  noAppointmentsFound: {
    en: 'No appointments found for today at this location. Please ask the front desk for assistance.',
    es: 'No se encontraron citas para hoy en esta ubicación. Por favor pida ayuda en la recepción.',
  },
  startOver: {
    en: 'Start Over',
    es: 'Comenzar de Nuevo',
  },
  back: {
    en: 'Back',
    es: 'Atrás',
  },

  // Phone Selection Screen
  howCompleteFormsTitle: {
    en: 'How would you like to complete your forms?',
    es: '¿Cómo le gustaría completar sus formularios?',
  },
  completeFormsHere: {
    en: 'Complete Forms Here',
    es: 'Completar Formularios Aquí',
  },
  or: {
    en: 'Or',
    es: 'O',
  },
  sendFormsToPhone: {
    en: 'Send forms to my phone',
    es: 'Enviar formularios a mi teléfono',
  },
  useDifferentPhone: {
    en: 'Use a different phone number',
    es: 'Usar un número de teléfono diferente',
  },
  phoneNumber: {
    en: 'Phone Number',
    es: 'Número de Teléfono',
  },
  relationshipToPatient: {
    en: 'Relationship to Patient',
    es: 'Relación con el Paciente',
  },
  selectRelationship: {
    en: 'Select relationship',
    es: 'Seleccionar relación',
  },
  sendFormsToPhoneButton: {
    en: 'Send Forms to Phone',
    es: 'Enviar Formularios al Teléfono',
  },

  // Relationships
  self: {
    en: 'Self',
    es: 'Yo mismo',
  },
  mother: {
    en: 'Mother',
    es: 'Madre',
  },
  father: {
    en: 'Father',
    es: 'Padre',
  },
  guardian: {
    en: 'Guardian',
    es: 'Tutor',
  },
  grandparent: {
    en: 'Grandparent',
    es: 'Abuelo/a',
  },
  sibling: {
    en: 'Sibling',
    es: 'Hermano/a',
  },
  other: {
    en: 'Other',
    es: 'Otro',
  },

  // Success Screen
  thankYou: {
    en: 'Thank You!',
    es: '¡Gracias!',
  },
  formsSentToPhone: {
    en: 'Your forms have been sent to your phone.',
    es: 'Sus formularios han sido enviados a su teléfono.',
  },
  allCheckedIn: {
    en: "You're all checked in!",
    es: '¡Ya está registrado!',
  },
  pleaseHaveSeat: {
    en: "Please have a seat in the waiting area. We'll call you when we're ready.",
    es: 'Por favor tome asiento en el área de espera. Le llamaremos cuando estemos listos.',
  },
  done: {
    en: 'Done',
    es: 'Listo',
  },
  returningToCheckIn: {
    en: 'Returning to check-in screen in',
    es: 'Regresando a la pantalla de registro en',
  },
  seconds: {
    en: 'seconds',
    es: 'segundos',
  },

  // Exit Screen
  exitKioskMode: {
    en: 'Exit Kiosk Mode',
    es: 'Salir del Modo Quiosco',
  },
  staffAuthRequired: {
    en: 'Staff authentication required to exit kiosk mode',
    es: 'Se requiere autenticación del personal para salir del modo quiosco',
  },
  loginToExit: {
    en: 'Please log in to your Modulo account to exit kiosk mode and return to the main application.',
    es: 'Por favor inicie sesión en su cuenta de Modulo para salir del modo quiosco y regresar a la aplicación principal.',
  },
  exitKioskModeButton: {
    en: 'Exit Kiosk Mode',
    es: 'Salir del Modo Quiosco',
  },
  cancel: {
    en: 'Cancel',
    es: 'Cancelar',
  },

  // Language selector
  language: {
    en: 'Language',
    es: 'Idioma',
  },
  english: {
    en: 'English',
    es: 'Inglés',
  },
  spanish: {
    en: 'Spanish',
    es: 'Español',
  },
} as const;

// Helper function to get translation
export function t(key: keyof typeof kioskTranslations, lang: KioskLanguage): string {
  return kioskTranslations[key][lang];
}

// Format relationship for display
export function formatRelationship(relationship: string, lang: KioskLanguage): string {
  const key = relationship.toLowerCase() as keyof typeof kioskTranslations;
  if (key in kioskTranslations) {
    return kioskTranslations[key][lang];
  }
  return relationship;
}
