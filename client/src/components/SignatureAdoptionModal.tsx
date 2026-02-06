import { useState, useRef, useEffect, useCallback } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Type, PenTool, Upload, RotateCcw, Check } from "lucide-react";
import { t, type Language } from "@shared/translations";

interface SignatureAdoptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdopt: (signatureData: string) => void;
  type: 'signature' | 'initials';
  patientName?: string;
  language?: Language;
  embedded?: boolean; // When true, renders inline without dialog wrapper
}

// Signature font styles - using web-safe cursive fonts
const SIGNATURE_FONTS = [
  { name: 'Brush Script', fontFamily: '"Brush Script MT", cursive' },
  { name: 'Lucida', fontFamily: '"Lucida Handwriting", cursive' },
  { name: 'Segoe Script', fontFamily: '"Segoe Script", cursive' },
  { name: 'Comic Sans', fontFamily: '"Comic Sans MS", cursive' },
  { name: 'Monotype Corsiva', fontFamily: '"Monotype Corsiva", cursive' },
];

export default function SignatureAdoptionModal({
  isOpen,
  onClose,
  onAdopt,
  type,
  patientName = '',
  language = 'en',
  embedded = false,
}: SignatureAdoptionModalProps) {
  const [activeTab, setActiveTab] = useState<'type' | 'draw' | 'upload'>('type');
  const [typedName, setTypedName] = useState(patientName);
  const [selectedFont, setSelectedFont] = useState(0);
  const [isDrawing, setIsDrawing] = useState(false);
  const [lastPoint, setLastPoint] = useState<{ x: number; y: number } | null>(null);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const typeCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setTypedName(patientName);
      setSelectedFont(0);
      setHasDrawn(false);
      setUploadedImage(null);
      setActiveTab('type');
    }
  }, [isOpen, patientName]);

  // Initialize draw canvas
  useEffect(() => {
    if (activeTab === 'draw' && drawCanvasRef.current) {
      const canvas = drawCanvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#1a1a1a';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
    }
  }, [activeTab]);

  // Render typed signature to canvas
  useEffect(() => {
    if (activeTab === 'type' && typeCanvasRef.current && typedName) {
      const canvas = typeCanvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        const font = SIGNATURE_FONTS[selectedFont];
        const fontSize = type === 'initials' ? 36 : 32;
        ctx.font = `${fontSize}px ${font.fontFamily}`;
        ctx.fillStyle = '#1a1a1a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        const displayText = type === 'initials' 
          ? typedName.split(' ').map(n => n.charAt(0).toUpperCase()).join('')
          : typedName;
        
        ctx.fillText(displayText, canvas.width / 2, canvas.height / 2);
      }
    }
  }, [activeTab, typedName, selectedFont, type]);

  // Drawing handlers
  const startDrawing = useCallback((e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    
    setIsDrawing(true);
    setHasDrawn(true);
    
    const rect = canvas.getBoundingClientRect();
    let x, y;
    
    if ('touches' in e) {
      x = (e.touches[0].clientX - rect.left) * (canvas.width / rect.width);
      y = (e.touches[0].clientY - rect.top) * (canvas.height / rect.height);
    } else {
      x = (e.clientX - rect.left) * (canvas.width / rect.width);
      y = (e.clientY - rect.top) * (canvas.height / rect.height);
    }
    
    setLastPoint({ x, y });
  }, []);

  const draw = useCallback((e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !lastPoint) return;
    
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    const rect = canvas.getBoundingClientRect();
    let x, y;
    
    if ('touches' in e) {
      e.preventDefault();
      x = (e.touches[0].clientX - rect.left) * (canvas.width / rect.width);
      y = (e.touches[0].clientY - rect.top) * (canvas.height / rect.height);
    } else {
      x = (e.clientX - rect.left) * (canvas.width / rect.width);
      y = (e.clientY - rect.top) * (canvas.height / rect.height);
    }
    
    ctx.beginPath();
    ctx.moveTo(lastPoint.x, lastPoint.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    
    setLastPoint({ x, y });
  }, [isDrawing, lastPoint]);

  const stopDrawing = useCallback(() => {
    setIsDrawing(false);
    setLastPoint(null);
  }, []);

  const clearDrawing = () => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  // File upload handler
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    if (!file.type.startsWith('image/')) {
      alert(t('pleaseUploadImage', language));
      return;
    }
    
    const reader = new FileReader();
    reader.onload = (event) => {
      setUploadedImage(event.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  // Get signature data based on active tab
  const getSignatureData = (): string | null => {
    switch (activeTab) {
      case 'type':
        if (!typedName.trim()) return null;
        return typeCanvasRef.current?.toDataURL('image/png') || null;
      
      case 'draw':
        if (!hasDrawn) return null;
        return drawCanvasRef.current?.toDataURL('image/png') || null;
      
      case 'upload':
        return uploadedImage;
      
      default:
        return null;
    }
  };

  const handleAdopt = () => {
    const signatureData = getSignatureData();
    if (signatureData) {
      onAdopt(signatureData);
      if (!embedded) {
        onClose();
      }
    }
  };

  const canAdopt = () => {
    switch (activeTab) {
      case 'type':
        return typedName.trim().length > 0;
      case 'draw':
        return hasDrawn;
      case 'upload':
        return uploadedImage !== null;
      default:
        return false;
    }
  };

  const title = type === 'initials' ? t('createInitials', language) : t('createSignature', language);
  const description = type === 'initials' 
    ? t('initialsDescription', language)
    : t('signatureDescription', language);

  // Shared content for both embedded and modal modes
  const signatureContent = (
    <div className="space-y-4">
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'type' | 'draw' | 'upload')} className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="type" className="flex items-center gap-2">
            <Type className="h-4 w-4" />
            {t('type', language)}
          </TabsTrigger>
          <TabsTrigger value="draw" className="flex items-center gap-2">
            <PenTool className="h-4 w-4" />
            {t('draw', language)}
          </TabsTrigger>
          <TabsTrigger value="upload" className="flex items-center gap-2">
            <Upload className="h-4 w-4" />
            {t('upload', language)}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="type" className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="typed-name">
              {type === 'initials' ? t('typeNameForInitials', language) : t('typeFullName', language)}
            </Label>
            <Input
              id="typed-name"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder={type === 'initials' ? 'John Doe' : 'Enter your full name'}
            />
          </div>
          
          <div className="space-y-2">
            <Label>{t('selectStyle', language)}</Label>
            <div className="grid grid-cols-5 gap-2">
              {SIGNATURE_FONTS.map((font, index) => (
                <button
                  key={font.name}
                  onClick={() => setSelectedFont(index)}
                  className={`p-2 border rounded text-center transition-colors ${
                    selectedFont === index 
                      ? 'border-primary bg-primary/10' 
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                  style={{ fontFamily: font.fontFamily, fontSize: '14px' }}
                >
                  {type === 'initials' ? 'AB' : 'Aa'}
                </button>
              ))}
            </div>
          </div>
          
          <div className="border rounded-lg bg-gray-50 p-4">
            <Label className="text-xs text-muted-foreground mb-2 block">Preview</Label>
            <canvas
              ref={typeCanvasRef}
              width={400}
              height={100}
              className="w-full h-24 bg-white border rounded"
            />
          </div>
        </TabsContent>

        <TabsContent value="draw" className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>{type === 'initials' ? t('drawInitials', language) : t('drawSignature', language)}</Label>
              <Button variant="ghost" size="sm" onClick={clearDrawing}>
                <RotateCcw className="h-4 w-4 mr-1" />
                {t('clear', language)}
              </Button>
            </div>
            <div className="border rounded-lg bg-white p-1">
              <canvas
                ref={drawCanvasRef}
                width={400}
                height={150}
                className="w-full h-36 cursor-crosshair touch-none"
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={draw}
                onTouchEnd={stopDrawing}
              />
            </div>
            <p className="text-xs text-muted-foreground text-center">
              {t('useMouseOrFinger', language)}
            </p>
          </div>
        </TabsContent>

        <TabsContent value="upload" className="space-y-4">
          <div className="space-y-2">
            <Label>{type === 'initials' ? t('uploadInitials', language) : t('uploadSignature', language)}</Label>
            <div 
              className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadedImage ? (
                <div className="space-y-2">
                  <img 
                    src={uploadedImage} 
                    alt="Uploaded signature" 
                    className="max-h-24 mx-auto"
                  />
                  <p className="text-sm text-muted-foreground">{t('clickToChange', language)}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <Upload className="h-8 w-8 mx-auto text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    {t('clickToUpload', language)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t('pngJpgUpTo5mb', language)}
                  </p>
                </div>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              className="hidden"
            />
          </div>
        </TabsContent>
      </Tabs>

      <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
        <p className="text-xs text-amber-800">
          <strong>{language === 'es' ? 'Aviso Legal:' : 'Legal Notice:'}</strong>{' '}
          {type === 'initials' ? t('legalNoticeInitials', language) : t('legalNoticeSignature', language)}
        </p>
      </div>

      {embedded && (
        <Button onClick={handleAdopt} disabled={!canAdopt()} className="w-full" size="lg">
          <Check className="h-4 w-4 mr-2" />
          {t('adoptAndSign', language)}
        </Button>
      )}
    </div>
  );

  // Embedded mode - render inline without dialog
  if (embedded) {
    if (!isOpen) return null;
    return signatureContent;
  }

  // Modal mode - wrap in dialog
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <p className="text-sm text-muted-foreground">{description}</p>
        </DialogHeader>

        {signatureContent}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('cancel', language)}
          </Button>
          <Button onClick={handleAdopt} disabled={!canAdopt()}>
            <Check className="h-4 w-4 mr-2" />
            {t('adoptAndSign', language)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
