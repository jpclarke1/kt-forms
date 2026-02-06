/**
 * Translations for patient-facing content
 * Used in PatientFormFill and SignatureAdoptionModal
 */

export type Language = 'en' | 'es';

export interface Translations {
  // Loading and errors
  loadingForms: string;
  unableToLoadForms: string;
  formLinkExpired: string;
  formLinkInvalid: string;
  noFormsFound: string;
  noFormsToComplete: string;
  
  // Success messages
  formsSubmittedSuccess: string;
  thankYouMessage: string;
  
  // Navigation
  previousDocument: string;
  nextDocument: string;
  submitAllForms: string;
  submitting: string;
  
  // Document info
  documentOf: string; // "Document X of Y"
  pageOf: string; // "Page X/Y"
  
  // Auto-save
  saving: string;
  saved: string;
  saveFailed: string;
  lastSaved: string;
  
  // Pre-fill disclosure
  prefilledNoticeTitle: string;
  prefilledNoticeDescription: string;
  
  // Signature modal
  createSignature: string;
  createInitials: string;
  signatureDescription: string;
  initialsDescription: string;
  type: string;
  draw: string;
  upload: string;
  typeFullName: string;
  typeNameForInitials: string;
  selectStyle: string;
  drawSignature: string;
  drawInitials: string;
  clear: string;
  useMouseOrFinger: string;
  uploadSignature: string;
  uploadInitials: string;
  clickToUpload: string;
  clickToChange: string;
  pngJpgUpTo5mb: string;
  legalNoticeSignature: string;
  legalNoticeInitials: string;
  cancel: string;
  adoptAndSign: string;
  
  // Field interactions
  clickToSign: string;
  clickToInitial: string;
  uploadFiles: string;
  
  // Validation
  pleaseUploadImage: string;
  requiredFieldMissing: string;
  requiredFieldsMissing: string;
  
  // Page review
  iHaveReviewedPage: string;
  initials: string;
  pleaseInitialPage: string;
  applySignature: string;
  applyInitials: string;
  loadingPage: string;

  // Download completed forms
  downloadYourForms: string;
  formsReadyForDownload: string;
  downloadFormsDescription: string;
  downloadAll: string;
  downloadingForms: string;
  formsProcessing: string;
  formsProcessingDescription: string;
  tryAgain: string;
  noFormsAvailable: string;
  download: string;
  closeWindow: string;
}

const translations: Record<Language, Translations> = {
  en: {
    // Loading and errors
    loadingForms: 'Loading forms...',
    unableToLoadForms: 'Unable to Load Forms',
    formLinkExpired: 'This form link has expired. Please contact the office for a new link.',
    formLinkInvalid: 'This form link is invalid or has already been completed.',
    noFormsFound: 'No Forms Found',
    noFormsToComplete: 'There are no forms to complete at this time.',
    
    // Success messages
    formsSubmittedSuccess: 'Forms Submitted Successfully!',
    thankYouMessage: 'Thank you for completing your forms. The office has been notified and will review your information.',
    
    // Navigation
    previousDocument: 'Previous Document',
    nextDocument: 'Next Document',
    submitAllForms: 'Submit All Forms',
    submitting: 'Submitting...',
    
    // Document info
    documentOf: 'Document {current} of {total}: {name}',
    pageOf: 'Page {current}/{total}',
    
    // Auto-save
    saving: 'Saving...',
    saved: 'Saved',
    saveFailed: 'Save failed',
    lastSaved: 'Last saved {time}',
    
    // Pre-fill disclosure
    prefilledNoticeTitle: 'Some fields have been pre-filled for your convenience',
    prefilledNoticeDescription: 'Your demographic information and common answers have been automatically filled in. Please review all pre-filled information carefully and make any necessary corrections before signing.',
    
    // Signature modal
    createSignature: 'Create Your Signature',
    createInitials: 'Create Your Initials',
    signatureDescription: 'Create a signature that will be used for signing documents',
    initialsDescription: 'Create your initials to use throughout this document',
    type: 'Type',
    draw: 'Draw',
    upload: 'Upload',
    typeFullName: 'Type your full name',
    typeNameForInitials: 'Your Name (initials will be generated)',
    selectStyle: 'Select a style',
    drawSignature: 'Draw your signature',
    drawInitials: 'Draw your initials',
    clear: 'Clear',
    useMouseOrFinger: 'Use your mouse, finger, or stylus to draw',
    uploadSignature: 'Upload an image of your signature',
    uploadInitials: 'Upload an image of your initials',
    clickToUpload: 'Click to upload or drag and drop',
    clickToChange: 'Click to change',
    pngJpgUpTo5mb: 'PNG, JPG up to 5MB',
    legalNoticeSignature: 'By clicking "Adopt and Sign", you agree that your electronic signature is the legal equivalent of your handwritten signature and you consent to be legally bound by this document.',
    legalNoticeInitials: 'By clicking "Adopt and Sign", you agree that your electronic initials are the legal equivalent of your handwritten initials and you consent to be legally bound by this document.',
    cancel: 'Cancel',
    adoptAndSign: 'Adopt and Sign',
    
    // Field interactions
    clickToSign: 'Click to sign',
    clickToInitial: 'Click to initial',
    uploadFiles: 'Upload Files',

    // Validation
    pleaseUploadImage: 'Please upload an image file',
    requiredFieldMissing: 'Please complete the highlighted required field',
    requiredFieldsMissing: 'Please complete the {count} highlighted required fields',
    
    // Page review
    iHaveReviewedPage: 'I have reviewed page',
    initials: 'Initials',
    pleaseInitialPage: 'Please initial page {page} to confirm you have reviewed it',
    applySignature: 'Apply Signature',
    applyInitials: 'Apply Initials',
    loadingPage: 'Loading page {page}...',

    // Download completed forms
    downloadYourForms: 'Download Your Forms',
    formsReadyForDownload: 'Your completed forms are ready for download',
    downloadFormsDescription: 'You can download copies of your completed forms for your records. These documents contain your responses and signatures.',
    downloadAll: 'Download All',
    downloadingForms: 'Downloading...',
    formsProcessing: 'Processing Your Forms',
    formsProcessingDescription: 'Your completed forms are being prepared for download. This usually takes just a moment.',
    tryAgain: 'Try Again',
    noFormsAvailable: 'No forms available for download',
    download: 'Download',
    closeWindow: 'You may close this window',
  },
  es: {
    // Loading and errors
    loadingForms: 'Cargando formularios...',
    unableToLoadForms: 'No se pueden cargar los formularios',
    formLinkExpired: 'Este enlace de formulario ha expirado. Por favor contacte a la oficina para obtener un nuevo enlace.',
    formLinkInvalid: 'Este enlace de formulario no es válido o ya ha sido completado.',
    noFormsFound: 'No se encontraron formularios',
    noFormsToComplete: 'No hay formularios para completar en este momento.',
    
    // Success messages
    formsSubmittedSuccess: '¡Formularios enviados exitosamente!',
    thankYouMessage: 'Gracias por completar sus formularios. La oficina ha sido notificada y revisará su información.',
    
    // Navigation
    previousDocument: 'Documento anterior',
    nextDocument: 'Siguiente documento',
    submitAllForms: 'Enviar todos los formularios',
    submitting: 'Enviando...',
    
    // Document info
    documentOf: 'Documento {current} de {total}: {name}',
    pageOf: 'Página {current}/{total}',
    
    // Auto-save
    saving: 'Guardando...',
    saved: 'Guardado',
    saveFailed: 'Error al guardar',
    lastSaved: 'Último guardado {time}',
    
    // Pre-fill disclosure
    prefilledNoticeTitle: 'Algunos campos han sido pre-llenados para su conveniencia',
    prefilledNoticeDescription: 'Su información demográfica y respuestas comunes han sido llenadas automáticamente. Por favor revise toda la información pre-llenada cuidadosamente y haga las correcciones necesarias antes de firmar.',
    
    // Signature modal
    createSignature: 'Crear su firma',
    createInitials: 'Crear sus iniciales',
    signatureDescription: 'Cree una firma que se utilizará para firmar documentos',
    initialsDescription: 'Cree sus iniciales para usar en este documento',
    type: 'Escribir',
    draw: 'Dibujar',
    upload: 'Subir',
    typeFullName: 'Escriba su nombre completo',
    typeNameForInitials: 'Su nombre (se generarán las iniciales)',
    selectStyle: 'Seleccione un estilo',
    drawSignature: 'Dibuje su firma',
    drawInitials: 'Dibuje sus iniciales',
    clear: 'Borrar',
    useMouseOrFinger: 'Use su ratón, dedo o lápiz para dibujar',
    uploadSignature: 'Suba una imagen de su firma',
    uploadInitials: 'Suba una imagen de sus iniciales',
    clickToUpload: 'Haga clic para subir o arrastre y suelte',
    clickToChange: 'Haga clic para cambiar',
    pngJpgUpTo5mb: 'PNG, JPG hasta 5MB',
    legalNoticeSignature: 'Al hacer clic en "Adoptar y firmar", usted acepta que su firma electrónica es el equivalente legal de su firma manuscrita y consiente estar legalmente obligado por este documento.',
    legalNoticeInitials: 'Al hacer clic en "Adoptar y firmar", usted acepta que sus iniciales electrónicas son el equivalente legal de sus iniciales manuscritas y consiente estar legalmente obligado por este documento.',
    cancel: 'Cancelar',
    adoptAndSign: 'Adoptar y firmar',
    
    // Field interactions
    clickToSign: 'Haga clic para firmar',
    clickToInitial: 'Haga clic para iniciales',
    uploadFiles: 'Subir Archivos',

    // Validation
    pleaseUploadImage: 'Por favor suba un archivo de imagen',
    requiredFieldMissing: 'Por favor complete el campo requerido resaltado',
    requiredFieldsMissing: 'Por favor complete los {count} campos requeridos resaltados',
    
    // Page review
    iHaveReviewedPage: 'He revisado la página',
    initials: 'Iniciales',
    pleaseInitialPage: 'Por favor ponga sus iniciales en la página {page} para confirmar que la ha revisado',
    applySignature: 'Aplicar firma',
    applyInitials: 'Aplicar iniciales',
    loadingPage: 'Cargando página {page}...',

    // Download completed forms
    downloadYourForms: 'Descargar Sus Formularios',
    formsReadyForDownload: 'Sus formularios completados están listos para descargar',
    downloadFormsDescription: 'Puede descargar copias de sus formularios completados para sus registros. Estos documentos contienen sus respuestas y firmas.',
    downloadAll: 'Descargar Todo',
    downloadingForms: 'Descargando...',
    formsProcessing: 'Procesando Sus Formularios',
    formsProcessingDescription: 'Sus formularios completados se están preparando para descargar. Esto generalmente toma solo un momento.',
    tryAgain: 'Intentar de Nuevo',
    noFormsAvailable: 'No hay formularios disponibles para descargar',
    download: 'Descargar',
    closeWindow: 'Puede cerrar esta ventana',
  },
};

export function getTranslations(language: Language): Translations {
  return translations[language] || translations.en;
}

export function t(key: keyof Translations, language: Language, replacements?: Record<string, string | number>): string {
  let text = translations[language]?.[key] || translations.en[key] || key;
  
  if (replacements) {
    Object.entries(replacements).forEach(([placeholder, value]) => {
      text = text.replace(new RegExp(`\\{${placeholder}\\}`, 'g'), String(value));
    });
  }
  
  return text;
}

export default translations;
