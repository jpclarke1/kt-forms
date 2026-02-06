import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  Download,
  Search,
  FileText,
  RefreshCw,
  Loader2,
  Eye,
  Edit,
} from "lucide-react";
import { useState } from "react";
import { formatDateTimeShortLA } from "@shared/dateUtils";
import { Link } from "wouter";
import { usePermissions } from "@/hooks/usePermissions";
import { useLanguageFilter } from "@/hooks/useLanguageFilter";

export default function UnmappedForms() {
  const [searchQuery, setSearchQuery] = useState("");
  const [languageFilter, setLanguageFilter] = useLanguageFilter();
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [downloading, setDownloading] = useState(false);

  const { isAdmin } = usePermissions();

  // Query for all documents (for blank form downloads)
  const { data: documents, isLoading, refetch } = trpc.documents.list.useQuery();

  // Get fresh URL function using trpc client directly
  const utils = trpc.useUtils();

  // Filter documents based on search, language, and active status
  const filteredDocuments = documents?.filter(doc => {
    // Only show active documents
    if (!doc.isActive) return false;

    const matchesSearch = !searchQuery ||
      doc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doc.originalFileName.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesLanguage = languageFilter === "all" || doc.language === languageFilter;

    return matchesSearch && matchesLanguage;
  }) || [];

  // Handle single document view
  const handleView = async (docId: number) => {
    try {
      const result = await utils.documents.getUnmappedDownloadUrls.fetch({ documentIds: [docId] });
      if (result.length > 0) {
        window.open(result[0].url, "_blank");
      }
    } catch (error) {
      toast.error("Failed to open document");
    }
  };

  // Handle single document download
  const handleDownload = async (docId: number, fileName: string) => {
    try {
      const result = await utils.documents.getUnmappedDownloadUrls.fetch({ documentIds: [docId] });
      if (result.length > 0) {
        const link = document.createElement("a");
        link.href = result[0].url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success("Download started");
      }
    } catch (error) {
      toast.error("Failed to download document");
    }
  };

  // Handle batch download
  const handleBatchDownload = async () => {
    if (selectedIds.size === 0) {
      toast.error("No documents selected");
      return;
    }

    setDownloading(true);
    try {
      const result = await utils.documents.getUnmappedDownloadUrls.fetch({
        documentIds: Array.from(selectedIds)
      });

      toast.info(`Downloading ${result.length} document${result.length !== 1 ? 's' : ''}...`);

      // Download each document with a small delay to avoid browser blocking
      for (let i = 0; i < result.length; i++) {
        const doc = result[i];
        setTimeout(() => {
          const link = document.createElement("a");
          link.href = doc.url;
          link.download = doc.fileName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }, i * 500);
      }
    } catch (error) {
      toast.error("Failed to download documents");
    } finally {
      setDownloading(false);
    }
  };

  // Toggle selection
  const toggleSelection = (docId: number) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(docId)) {
        newSet.delete(docId);
      } else {
        newSet.add(docId);
      }
      return newSet;
    });
  };

  // Select all visible documents
  const toggleSelectAll = () => {
    if (selectedIds.size === filteredDocuments.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredDocuments.map((d) => d.id)));
    }
  };

  // Reset filters
  const resetFilters = () => {
    setSearchQuery("");
    setLanguageFilter("all");
    setSelectedIds(new Set());
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Blank Forms</h1>
          <p className="text-muted-foreground">
            Download forms that haven't been mapped with fillable fields yet
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          {selectedIds.size > 0 && (
            <Button onClick={handleBatchDownload} disabled={downloading}>
              {downloading ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Download className="h-4 w-4 mr-2" />
              )}
              Download Selected ({selectedIds.size})
            </Button>
          )}
        </div>
      </div>

      {/* Info Banner */}
      <Card className="border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950">
        <CardContent className="py-4">
          <div className="flex items-start gap-3">
            <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5" />
            <div>
              <p className="font-medium text-blue-800 dark:text-blue-200">
                Download blank forms for manual completion
              </p>
              <p className="text-sm text-blue-700 dark:text-blue-300 mt-1">
                Select forms below and download them as blank PDFs for patients to fill out by hand.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Filters */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[200px]">
              <label className="text-sm font-medium mb-1 block">Search</label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by document name..."
                  className="pl-9"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="w-[180px]">
              <label className="text-sm font-medium mb-1 block">Language</label>
              <Select value={languageFilter} onValueChange={setLanguageFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="All Languages" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Languages</SelectItem>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="es">Spanish</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button variant="ghost" onClick={resetFilters}>
              Reset
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Documents Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            All Documents
            <Badge variant="secondary" className="ml-2">
              {filteredDocuments.length}
            </Badge>
          </CardTitle>
          <CardDescription>
            Select documents to download as blank PDFs
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredDocuments.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
              {documents?.length === 0 ? (
                <>
                  <p className="font-medium">No documents available</p>
                  <p className="text-sm mt-1">
                    No forms have been uploaded yet.
                  </p>
                </>
              ) : (
                <>
                  <p>No documents match your filters</p>
                  <p className="text-sm mt-2">Try adjusting your search or filters</p>
                </>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[40px]">
                    <Checkbox
                      checked={selectedIds.size === filteredDocuments.length && filteredDocuments.length > 0}
                      onCheckedChange={toggleSelectAll}
                    />
                  </TableHead>
                  <TableHead>Document Name</TableHead>
                  <TableHead>File Name</TableHead>
                  <TableHead>Language</TableHead>
                  <TableHead>Pages</TableHead>
                  <TableHead>Uploaded</TableHead>
                  <TableHead className="w-[140px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredDocuments.map((doc) => (
                  <TableRow
                    key={doc.id}
                    className={selectedIds.has(doc.id) ? "bg-muted/50" : ""}
                  >
                    <TableCell>
                      <Checkbox
                        checked={selectedIds.has(doc.id)}
                        onCheckedChange={() => toggleSelection(doc.id)}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{doc.name}</div>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {doc.originalFileName}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {doc.language === "en" ? "English" : "Spanish"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{doc.pageCount}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {formatDateTimeShortLA(new Date(doc.createdAt))}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleView(doc.id)}
                          title="View document"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDownload(doc.id, doc.originalFileName)}
                          title="Download document"
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                        {isAdmin && (
                          <Button
                            variant="ghost"
                            size="sm"
                            asChild
                            title="Map fields (admin only)"
                          >
                            <Link href={`/documents/${doc.id}/fields`}>
                              <Edit className="h-4 w-4" />
                            </Link>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
