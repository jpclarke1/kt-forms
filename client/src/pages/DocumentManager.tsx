import { trpc } from "@/lib/trpc";
// DashboardLayout is provided by App.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { toast } from "sonner";
import { 
  Upload, 
  FileText, 
  File, 
  Trash2, 
  Edit, 
  Eye, 
  Plus,
  Search,
  Filter,
  MoreHorizontal,
  CheckCircle,
  XCircle,
  Languages
} from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useLocation } from "wouter";
import { formatDateDisplayLA } from "@shared/dateUtils";
import { TablePagination } from "@/components/TablePagination";
import { useState, useRef, useMemo } from "react";
import { useLanguageFilter } from "@/hooks/useLanguageFilter";

export default function DocumentManager() {
  const [, navigate] = useLocation();
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [languageFilter, setLanguageFilter] = useLanguageFilter();
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Form state for upload
  const [uploadForm, setUploadForm] = useState({
    name: "",
    description: "",
    language: "en" as "en" | "es",
    file: null as File | null,
  });

  const utils = trpc.useUtils();
  const { data: documents, isLoading } = trpc.documents.list.useQuery();
  
  const uploadMutation = trpc.documents.upload.useMutation({
    onSuccess: () => {
      toast.success("Document uploaded successfully");
      setUploadDialogOpen(false);
      setUploadForm({ name: "", description: "", language: "en", file: null });
      utils.documents.list.invalidate();
    },
    onError: (error) => {
      toast.error(`Upload failed: ${error.message}`);
    },
  });

  const deleteMutation = trpc.documents.delete.useMutation({
    onSuccess: () => {
      toast.success("Document deleted");
      utils.documents.list.invalidate();
    },
    onError: (error) => {
      toast.error(`Delete failed: ${error.message}`);
    },
  });

  const saveAsTemplateMutation = trpc.documents.saveAsTemplate.useMutation({
    onSuccess: () => {
      toast.success("Document saved as template");
      utils.documents.list.invalidate();
    },
    onError: (error: any) => {
      toast.error(`Failed to save as template: ${error.message}`);
    },
  });

  // Helper to view document with fresh presigned URL
  const handleViewDocument = async (docId: number) => {
    try {
      const result = await utils.documents.getFreshUrl.fetch({ id: docId });
      window.open(result.url, '_blank');
    } catch (error: any) {
      toast.error(`Failed to open document: ${error.message}`);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const fileType = file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : null;
      
      if (!fileType) {
        toast.error("Please select a PDF file. Only PDF files are supported for form field mapping.");
        return;
      }
      
      setUploadForm(prev => ({
        ...prev,
        file,
        name: prev.name || file.name.replace(/\.pdf$/i, ''),
      }));
    }
  };

  const handleUpload = async () => {
    if (!uploadForm.file || !uploadForm.name) {
      toast.error("Please provide a name and select a file");
      return;
    }

    const fileType = 'pdf'; // System only supports PDF files
    
    // Read file as base64
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = (reader.result as string).split(',')[1];
      
      uploadMutation.mutate({
        name: uploadForm.name,
        description: uploadForm.description || undefined,
        fileType,
        originalFileName: uploadForm.file!.name,
        fileData: base64,
        language: uploadForm.language,
        pageCount: 1, // Will be updated when viewing
      });
    };
    reader.readAsDataURL(uploadForm.file);
  };

  const filteredDocuments = documents?.filter(doc => {
    const matchesSearch = doc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         doc.originalFileName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesLanguage = languageFilter === "all" || doc.language === languageFilter;
    return matchesSearch && matchesLanguage;
  });

  // Paginate documents
  const allDocs = useMemo(() => {
    const startIdx = (currentPage - 1) * pageSize;
    const endIdx = startIdx + pageSize;
    return filteredDocuments?.slice(startIdx, endIdx) || [];
  }, [filteredDocuments, currentPage, pageSize]);

  // Reset to first page when filters change
  useMemo(() => {
    setCurrentPage(1);
  }, [searchQuery, languageFilter]);

  return (
    <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Document Manager</h1>
            <p className="text-muted-foreground">
              Upload, manage, and configure form documents
            </p>
          </div>
          <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Upload className="mr-2 h-4 w-4" />
                Upload Document
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
              <DialogHeader>
                <DialogTitle>Upload Document</DialogTitle>
                <DialogDescription>
                  Upload a PDF file to use as a form template
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="file">File</Label>
                  <div 
                    className="border-2 border-dashed rounded-lg p-6 text-center cursor-pointer hover:border-primary transition-colors"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf"
                      className="hidden"
                      onChange={handleFileSelect}
                    />
                    {uploadForm.file ? (
                      <div className="flex items-center justify-center gap-2">
                        <FileText className="h-8 w-8 text-primary" />
                        <span className="font-medium">{uploadForm.file.name}</span>
                      </div>
                    ) : (
                      <div>
                        <Upload className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                        <p className="text-sm text-muted-foreground">
                          Click to select a PDF file
                        </p>
                      </div>
                    )}
                  </div>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="name">Document Name</Label>
                  <Input
                    id="name"
                    value={uploadForm.name}
                    onChange={(e) => setUploadForm(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g., Patient Intake Form"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="description">Description (optional)</Label>
                  <Textarea
                    id="description"
                    value={uploadForm.description}
                    onChange={(e) => setUploadForm(prev => ({ ...prev, description: e.target.value }))}
                    placeholder="Brief description of this document"
                    rows={2}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="language">Language</Label>
                  <Select
                    value={uploadForm.language}
                    onValueChange={(value: "en" | "es") => setUploadForm(prev => ({ ...prev, language: value }))}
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
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setUploadDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleUpload} disabled={uploadMutation.isPending}>
                  {uploadMutation.isPending ? "Uploading..." : "Upload"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex gap-4">
              <div className="flex-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search documents..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
              <Select value={languageFilter} onValueChange={setLanguageFilter}>
                <SelectTrigger className="w-[180px]">
                  <Languages className="mr-2 h-4 w-4 shrink-0" />
                  <SelectValue placeholder="Language" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Languages</SelectItem>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="es">Spanish</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Documents List */}
        <Card>
          <CardHeader>
            <CardTitle>Documents ({filteredDocuments?.length || 0})</CardTitle>
            <CardDescription>
              Manage all form documents and templates
            </CardDescription>
          </CardHeader>
          <CardContent>
                {isLoading ? (
                  <div className="text-center py-8 text-muted-foreground">Loading documents...</div>
                ) : filteredDocuments?.length === 0 ? (
                  <div className="text-center py-8">
                    <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">No documents uploaded yet</p>
                    <Button variant="outline" className="mt-4" onClick={() => setUploadDialogOpen(true)}>
                      <Upload className="mr-2 h-4 w-4" />
                      Upload Your First Document
                    </Button>
                  </div>
                ) : (
                  <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Language</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Uploaded</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {allDocs?.map((doc) => (
                        <TableRow key={doc.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              {doc.fileType === 'pdf' ? (
                                <FileText className="h-4 w-4 text-red-500" />
                              ) : (
                                <File className="h-4 w-4 text-blue-500" />
                              )}
                              <div>
                                <div className="font-medium">{doc.name}</div>
                                <div className="text-xs text-muted-foreground">{doc.originalFileName}</div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{doc.fileType.toUpperCase()}</Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={doc.language === 'en' ? 'default' : 'secondary'}>
                              {doc.language === 'en' ? 'English' : 'Spanish'}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {doc.isActive ? (
                              <Badge variant="default" className="bg-green-500">
                                <CheckCircle className="mr-1 h-3 w-3" />
                                Active
                              </Badge>
                            ) : (
                              <Badge variant="secondary">
                                <XCircle className="mr-1 h-3 w-3" />
                                Inactive
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            {formatDateDisplayLA(doc.createdAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => handleViewDocument(doc.id)}>
                                  <Eye className="mr-2 h-4 w-4" />
                                  View Document
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => navigate(`/documents/${doc.id}/fields`)}>
                                  <Edit className="mr-2 h-4 w-4" />
                                  Map Fields
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => saveAsTemplateMutation.mutate({ id: doc.id })}>
                                  <CheckCircle className="mr-2 h-4 w-4" />
                                  Save as Template
                                </DropdownMenuItem>
                                <DropdownMenuItem 
                                  className="text-destructive"
                                  onClick={() => {
                                    if (confirm('Are you sure you want to delete this document?')) {
                                      deleteMutation.mutate({ id: doc.id });
                                    }
                                  }}
                                >
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {filteredDocuments && filteredDocuments.length > 0 && (
                    <TablePagination
                      currentPage={currentPage}
                      pageSize={pageSize}
                      totalItems={filteredDocuments.length}
                      onPageChange={setCurrentPage}
                      onPageSizeChange={setPageSize}
                    />
                  )}
                  </>
                )}
          </CardContent>
        </Card>
    </div>
  );
}
