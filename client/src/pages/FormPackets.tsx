import { useState, useMemo } from "react";
import { useLanguageFilter } from "@/hooks/useLanguageFilter";
import { trpc } from "@/lib/trpc";
// DashboardLayout is provided by App.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { 
  Plus, 
  Trash2, 
  Edit, 
  FolderOpen,
  FileText,
  Calendar,
  Package,
  MoreHorizontal,
  Star,
  Shield,
  Languages,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Link as LinkIcon,
  CheckCircle,
  AlertTriangle,
  Search,
  GripVertical
} from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useLocation } from "wouter";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { TablePagination } from "@/components/TablePagination";

export default function FormPackets() {
  const [, navigate] = useLocation();
  const [activeTab, setActiveTab] = useState("groups");
  
  // Document Groups state
  const [createGroupDialogOpen, setCreateGroupDialogOpen] = useState(false);
  const [editGroupDialogOpen, setEditGroupDialogOpen] = useState(false);
  const [manageDocsDialogOpen, setManageDocsDialogOpen] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<any>(null);
  const [groupFormData, setGroupFormData] = useState({
    name: "",
    description: "",
    language: "en" as "en" | "es",
    isConsent: false,
    ageGroup: "all" as "all" | "pediatric" | "adult",
  });

  // Pagination state for Document Groups
  const [groupsCurrentPage, setGroupsCurrentPage] = useState(1);
  const [groupsPageSize, setGroupsPageSize] = useState(25);
  
  // Pagination state for Form Packets
  const [packetsCurrentPage, setPacketsCurrentPage] = useState(1);
  const [packetsPageSize, setPacketsPageSize] = useState(25);

  // Document search state
  const [documentSearch, setDocumentSearch] = useState("");
  const [languageFilter, setLanguageFilter] = useLanguageFilter();

  // Form Packets state
  const [createPacketDialogOpen, setCreatePacketDialogOpen] = useState(false);
  const [packetFormData, setPacketFormData] = useState({
    visitTypeId: "",
    documentGroupId: "",
    isDefault: false,
  });

  const utils = trpc.useUtils();
  
  // Document Groups queries
  const { data: groups, isLoading: groupsLoading } = trpc.documentGroups.list.useQuery();
  const { data: documents } = trpc.documents.list.useQuery();
  const { data: groupDetails } = trpc.documentGroups.getById.useQuery(
    { id: selectedGroup?.id },
    { enabled: !!selectedGroup?.id && manageDocsDialogOpen }
  );

  // Form Packets queries
  const { data: packets, isLoading: packetsLoading } = trpc.formPackets.list.useQuery();
  const { data: visitTypes } = trpc.visitTypes.active.useQuery();

  // Document Groups mutations
  const createGroupMutation = trpc.documentGroups.create.useMutation({
    onSuccess: (newGroup) => {
      toast.success("Document group created - now add documents");
      setCreateGroupDialogOpen(false);
      setGroupFormData({ name: "", description: "", language: "en", isConsent: false, ageGroup: "all" });
      utils.documentGroups.list.invalidate();
      // Open the manage documents dialog for the newly created group
      setSelectedGroup(newGroup);
      setManageDocsDialogOpen(true);
    },
    onError: (error) => {
      toast.error(`Failed to create group: ${error.message}`);
    },
  });

  const updateGroupMutation = trpc.documentGroups.update.useMutation({
    onSuccess: () => {
      toast.success("Document group updated");
      setEditGroupDialogOpen(false);
      utils.documentGroups.list.invalidate();
    },
    onError: (error) => {
      toast.error(`Failed to update group: ${error.message}`);
    },
  });

  const deleteGroupMutation = trpc.documentGroups.delete.useMutation({
    onSuccess: () => {
      toast.success("Document group deleted");
      utils.documentGroups.list.invalidate();
    },
    onError: (error) => {
      toast.error(`Failed to delete group: ${error.message}`);
    },
  });

  const addDocMutation = trpc.documentGroups.addDocument.useMutation({
    onSuccess: () => {
      toast.success("Document added to group");
      utils.documentGroups.getById.invalidate({ id: selectedGroup?.id });
    },
    onError: (error) => {
      toast.error(`Failed to add document: ${error.message}`);
    },
  });

  const removeDocMutation = trpc.documentGroups.removeDocument.useMutation({
    onSuccess: () => {
      toast.success("Document removed from group");
      utils.documentGroups.getById.invalidate({ id: selectedGroup?.id });
    },
    onError: (error) => {
      toast.error(`Failed to remove document: ${error.message}`);
    },
  });

  const reorderDocMutation = trpc.documentGroups.updateOrder.useMutation({
    onSuccess: () => {
      utils.documentGroups.getById.invalidate({ id: selectedGroup?.id });
    },
    onError: (error: any) => {
      toast.error(`Failed to reorder document: ${error.message}`);
    },
  });

  // Form Packets mutations
  const createPacketMutation = trpc.formPackets.create.useMutation({
    onSuccess: () => {
      toast.success("Form packet created");
      setCreatePacketDialogOpen(false);
      setPacketFormData({ visitTypeId: "", documentGroupId: "", isDefault: false });
      utils.formPackets.list.invalidate();
    },
    onError: (error) => {
      toast.error(`Failed to create packet: ${error.message}`);
    },
  });

  const updatePacketMutation = trpc.formPackets.update.useMutation({
    onSuccess: () => {
      toast.success("Form packet updated");
      utils.formPackets.list.invalidate();
    },
    onError: (error) => {
      toast.error(`Failed to update packet: ${error.message}`);
    },
  });

  const deletePacketMutation = trpc.formPackets.delete.useMutation({
    onSuccess: () => {
      toast.success("Form packet deleted");
      utils.formPackets.list.invalidate();
    },
    onError: (error) => {
      toast.error(`Failed to delete packet: ${error.message}`);
    },
  });

  // Document Groups handlers
  const handleCreateGroup = () => {
    if (!groupFormData.name) {
      toast.error("Please enter a name");
      return;
    }
    createGroupMutation.mutate({
      name: groupFormData.name,
      description: groupFormData.description || undefined,
      language: groupFormData.language,
      isConsent: groupFormData.isConsent,
      ageGroup: groupFormData.ageGroup,
    });
  };

  const handleUpdateGroup = () => {
    if (!selectedGroup || !groupFormData.name) return;
    updateGroupMutation.mutate({
      id: selectedGroup.id,
      name: groupFormData.name,
      description: groupFormData.description || undefined,
      language: groupFormData.language,
      isConsent: groupFormData.isConsent,
      ageGroup: groupFormData.ageGroup,
    });
  };

  const handleAddDocument = (documentId: number) => {
    if (!selectedGroup) return;
    
    // Check for language mismatch
    const docToAdd = documents?.find(d => d.id === documentId);
    if (docToAdd && primaryGroupLanguage && docToAdd.language !== primaryGroupLanguage) {
      const confirmAdd = window.confirm(
        `Warning: This document is in ${docToAdd.language?.toUpperCase() || 'unknown language'} but the group contains ${String(primaryGroupLanguage).toUpperCase()} documents. ` +
        `Adding documents in different languages may cause confusion for patients. Continue anyway?`
      );
      if (!confirmAdd) return;
    }
    
    const sortOrder = groupDetails?.items?.length || 0;
    addDocMutation.mutate({
      groupId: selectedGroup.id,
      documentId,
      sortOrder,
    });
  };

  const handleRemoveDocument = (documentId: number) => {
    if (!selectedGroup) return;
    removeDocMutation.mutate({
      groupId: selectedGroup.id,
      documentId,
    });
  };

  const handleMoveDocument = (documentId: number, direction: 'up' | 'down') => {
    if (!selectedGroup || !groupDetails?.items) return;
    const items = [...groupDetails.items].sort((a: any, b: any) => a.sortOrder - b.sortOrder);
    const currentIndex = items.findIndex((item: any) => item.documentId === documentId);
    if (currentIndex === -1) return;
    
    const newIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (newIndex < 0 || newIndex >= items.length) return;
    
    // Swap sort orders
    const currentItem = items[currentIndex];
    const swapItem = items[newIndex];
    
    // Update both items
    reorderDocMutation.mutate({
      groupId: selectedGroup.id,
      documentId: currentItem.documentId,
      sortOrder: swapItem.sortOrder,
    });
    reorderDocMutation.mutate({
      groupId: selectedGroup.id,
      documentId: swapItem.documentId,
      sortOrder: currentItem.sortOrder,
    });
  };

  const openEditGroupDialog = (group: any) => {
    setSelectedGroup(group);
    setGroupFormData({
      name: group.name,
      description: group.description || "",
      language: group.language,
      isConsent: group.isConsent || false,
      ageGroup: group.ageGroup || "all",
    });
    setEditGroupDialogOpen(true);
  };

  const openManageDocsDialog = (group: any) => {
    setSelectedGroup(group);
    setManageDocsDialogOpen(true);
  };

  // Form Packets handlers
  const handleCreatePacket = () => {
    if (!packetFormData.visitTypeId || !packetFormData.documentGroupId) {
      toast.error("Please select a visit type and document group");
      return;
    }
    
    // Check if the selected group is a consent group
    const selectedDocGroup = groups?.find(g => g.id === parseInt(packetFormData.documentGroupId));
    if (selectedDocGroup?.isConsent) {
      toast.error("Consent form groups cannot be mapped to visit types. They are automatically added when needed.");
      return;
    }
    
    createPacketMutation.mutate({
      visitTypeId: parseInt(packetFormData.visitTypeId),
      documentGroupId: parseInt(packetFormData.documentGroupId),
      isDefault: packetFormData.isDefault,
    });
  };

  const togglePacketDefault = (packet: any) => {
    updatePacketMutation.mutate({
      id: packet.id,
      isDefault: !packet.isDefault,
    });
  };

  const togglePacketActive = (packet: any) => {
    updatePacketMutation.mutate({
      id: packet.id,
      isActive: !packet.isActive,
    });
  };

  // Filter non-consent groups for packet creation
  const nonConsentGroups = groups?.filter(g => !g.isConsent && g.isActive) || [];
  const consentGroups = groups?.filter(g => g.isConsent) || [];

  // Group packets by visit type
  const packetsByVisitType = packets?.reduce((acc, packet) => {
    const visitTypeName = packet.visitType?.name || 'Unknown';
    if (!acc[visitTypeName]) {
      acc[visitTypeName] = [];
    }
    acc[visitTypeName].push(packet);
    return acc;
  }, {} as Record<string, typeof packets>);

  // Get documents in group
  const groupDocIds = new Set(groupDetails?.items?.map((item: any) => item.documentId) || []);
  const availableDocuments = documents?.filter(d => !groupDocIds.has(d.id)) || [];
  
  // Filter available documents by search and language
  const filteredAvailableDocuments = availableDocuments.filter(d => {
    const matchesSearch = documentSearch === '' || d.name.toLowerCase().includes(documentSearch.toLowerCase());
    const matchesLanguage = languageFilter === 'all' || d.language === languageFilter;
    return matchesSearch && matchesLanguage;
  });
  
  // Sort group items by sortOrder
  const sortedGroupItems = groupDetails?.items ? 
    [...groupDetails.items].sort((a: any, b: any) => a.sortOrder - b.sortOrder) : [];
  
  // Get unique languages in the group for mismatch detection
  const groupLanguages = new Set(
    sortedGroupItems.map((item: any) => item.document?.language).filter(Boolean)
  );
  const hasMultipleLanguages = groupLanguages.size > 1;
  const primaryGroupLanguage = groupLanguages.size === 1 ? Array.from(groupLanguages)[0] : null;
  
  // Get all unique languages from available documents for the filter dropdown
  const availableLanguages = Array.from(new Set(documents?.map(d => d.language).filter(Boolean) || [])).sort();

  // Paginated groups
  const paginatedGroups = useMemo(() => {
    if (!groups) return [];
    const startIdx = (groupsCurrentPage - 1) * groupsPageSize;
    return groups.slice(startIdx, startIdx + groupsPageSize);
  }, [groups, groupsCurrentPage, groupsPageSize]);

  // Paginated packets
  const paginatedPackets = useMemo(() => {
    if (!packets) return [];
    const startIdx = (packetsCurrentPage - 1) * packetsPageSize;
    return packets.slice(startIdx, startIdx + packetsPageSize);
  }, [packets, packetsCurrentPage, packetsPageSize]);

  return (
    <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Form Packets</h1>
            <p className="text-muted-foreground">
              Create document groups and assign them to visit types
            </p>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Document Groups</CardTitle>
              <FolderOpen className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{groups?.length || 0}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Consent Groups</CardTitle>
              <Shield className="h-4 w-4 text-amber-500" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{consentGroups.length}</div>
              <p className="text-xs text-muted-foreground">Auto-added yearly</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Form Packets</CardTitle>
              <Package className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{packets?.length || 0}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Visit Types Covered</CardTitle>
              <Calendar className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {Object.keys(packetsByVisitType || {}).length}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="groups">Document Groups</TabsTrigger>
            <TabsTrigger value="packets">Visit Type Mappings</TabsTrigger>
          </TabsList>

          {/* Document Groups Tab */}
          <TabsContent value="groups" className="space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">
                Create groups of documents that will be sent together
              </p>
              <Dialog open={createGroupDialogOpen} onOpenChange={setCreateGroupDialogOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="mr-2 h-4 w-4" />
                    Create Group
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Create Document Group</DialogTitle>
                    <DialogDescription>
                      Create a new group of documents to send to patients
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label>Group Name</Label>
                      <Input
                        placeholder="e.g., New Patient Forms - English"
                        value={groupFormData.name}
                        onChange={(e) => setGroupFormData(prev => ({ ...prev, name: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Description</Label>
                      <Textarea
                        placeholder="Optional description..."
                        value={groupFormData.description}
                        onChange={(e) => setGroupFormData(prev => ({ ...prev, description: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Language</Label>
                      <Select
                        value={groupFormData.language}
                        onValueChange={(value: "en" | "es") => setGroupFormData(prev => ({ ...prev, language: value }))}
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
                    <div className="pt-3 border-t">
                      <div className="flex items-center gap-3">
                        <Checkbox
                          id="isConsent"
                          checked={groupFormData.isConsent}
                          onCheckedChange={(checked) => setGroupFormData(prev => ({ ...prev, isConsent: checked as boolean }))}
                          className="mt-0.5"
                        />
                        <Label htmlFor="isConsent" className="flex items-center gap-2 cursor-pointer font-medium">
                          <Shield className="h-4 w-4 text-amber-500 flex-shrink-0" />
                          <span>This is a Consent Form Group</span>
                        </Label>
                      </div>
                      <p className="text-xs text-muted-foreground mt-2 ml-7">
                        Consent groups are automatically added to patient form packets once per year.
                        They cannot be mapped to specific visit types.
                      </p>
                      {groupFormData.isConsent && (
                        <div className="mt-4 ml-7 space-y-2">
                          <Label>Age Group</Label>
                          <Select
                            value={groupFormData.ageGroup}
                            onValueChange={(value: "all" | "pediatric" | "adult") => setGroupFormData(prev => ({ ...prev, ageGroup: value }))}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">All Ages</SelectItem>
                              <SelectItem value="pediatric">Pediatric (Under 18)</SelectItem>
                              <SelectItem value="adult">Adult (18+)</SelectItem>
                            </SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">
                            Select which age group this consent applies to. Pediatric consents are for patients under 18, adult consents are for patients 18 and older.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setCreateGroupDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button onClick={handleCreateGroup} disabled={createGroupMutation.isPending}>
                      {createGroupMutation.isPending ? "Creating..." : "Create Group"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>


            <Card>
              <CardContent className="pt-6">
                {groupsLoading ? (
                  <div className="text-center py-8 text-muted-foreground">Loading groups...</div>
                ) : groups?.length === 0 ? (
                  <div className="text-center py-8">
                    <FolderOpen className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">No document groups created yet</p>
                    <Button variant="outline" className="mt-4" onClick={() => setCreateGroupDialogOpen(true)}>
                      <Plus className="mr-2 h-4 w-4" />
                      Create Your First Group
                    </Button>
                  </div>
                ) : (
                  <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Group Name</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Language</TableHead>
                        <TableHead>Documents</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedGroups.map((group) => (
                        <TableRow key={group.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <FolderOpen className="h-4 w-4 text-primary" />
                              <span className="font-medium">{group.name}</span>
                            </div>
                            {group.description && (
                              <p className="text-xs text-muted-foreground mt-1">{group.description}</p>
                            )}
                          </TableCell>
                          <TableCell>
                            {group.isConsent ? (
                              <div className="flex flex-col gap-1">
                                <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 w-fit">
                                  <Shield className="h-3 w-3 mr-1" />
                                  Consent
                                </Badge>
                                {group.ageGroup && group.ageGroup !== 'all' && (
                                  <Badge variant="secondary" className="text-[10px] w-fit">
                                    {group.ageGroup === 'pediatric' ? 'Under 18' : '18+'}
                                  </Badge>
                                )}
                              </div>
                            ) : (
                              <Badge variant="outline">Regular</Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary">
                              {group.language === 'en' ? 'English' : 'Spanish'}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">
                              {group.itemCount || 0} docs
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={group.isActive ? "default" : "secondary"}>
                              {group.isActive ? "Active" : "Inactive"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => openManageDocsDialog(group)}>
                                  <FileText className="mr-2 h-4 w-4" />
                                  Manage Documents
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => openEditGroupDialog(group)}>
                                  <Edit className="mr-2 h-4 w-4" />
                                  Edit Group
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-destructive"
                                  onClick={() => {
                                    if (confirm("Delete this group?")) {
                                      deleteGroupMutation.mutate({ id: group.id });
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
                  <TablePagination
                    currentPage={groupsCurrentPage}
                    pageSize={groupsPageSize}
                    totalItems={groups?.length || 0}
                    onPageChange={setGroupsCurrentPage}
                    onPageSizeChange={setGroupsPageSize}
                  />
                  </>)}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Visit Type Mappings Tab */}
          <TabsContent value="packets" className="space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">
                Link document groups to visit types to create form packets
              </p>
              <Dialog open={createPacketDialogOpen} onOpenChange={setCreatePacketDialogOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="mr-2 h-4 w-4" />
                    Create Mapping
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Create Visit Type Mapping</DialogTitle>
                    <DialogDescription>
                      Link a document group to a visit type
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label>Visit Type</Label>
                      <Select
                        value={packetFormData.visitTypeId}
                        onValueChange={(value) => setPacketFormData(prev => ({ ...prev, visitTypeId: value }))}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select a visit type" />
                        </SelectTrigger>
                        <SelectContent>
                          {visitTypes?.map((type) => (
                            <SelectItem key={type.id} value={type.id.toString()}>
                              <div className="flex items-center gap-2">
                                <Calendar className="h-4 w-4" />
                                {type.name}
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label>Document Group</Label>
                      <Select
                        value={packetFormData.documentGroupId}
                        onValueChange={(value) => setPacketFormData(prev => ({ ...prev, documentGroupId: value }))}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select a document group" />
                        </SelectTrigger>
                        <SelectContent>
                          {nonConsentGroups.length === 0 ? (
                            <div className="p-2 text-sm text-muted-foreground">
                              No regular document groups available
                            </div>
                          ) : (
                            nonConsentGroups.map((group) => (
                              <SelectItem key={group.id} value={group.id.toString()}>
                                <div className="flex items-center gap-2">
                                  <FolderOpen className="h-4 w-4" />
                                  {group.name}
                                  <Badge variant="outline" className="ml-2 text-xs">
                                    {group.language === 'en' ? 'EN' : 'ES'}
                                  </Badge>
                                </div>
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Note: Consent form groups are not shown here as they are automatically added when needed.
                      </p>
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <Label htmlFor="isDefault">Set as Default</Label>
                        <p className="text-xs text-muted-foreground">
                          Default packets are automatically selected for this visit type
                        </p>
                      </div>
                      <Switch
                        id="isDefault"
                        checked={packetFormData.isDefault}
                        onCheckedChange={(checked) => setPacketFormData(prev => ({ ...prev, isDefault: checked }))}
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setCreatePacketDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button onClick={handleCreatePacket} disabled={createPacketMutation.isPending}>
                      {createPacketMutation.isPending ? "Creating..." : "Create Mapping"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>

            <Card>
              <CardContent className="pt-6">
                {packetsLoading ? (
                  <div className="text-center py-8 text-muted-foreground">Loading mappings...</div>
                ) : packets?.length === 0 ? (
                  <div className="text-center py-8">
                    <Package className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">No visit type mappings created yet</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Create document groups first, then link them to visit types
                    </p>
                    <Button variant="outline" className="mt-4" onClick={() => setCreatePacketDialogOpen(true)}>
                      <Plus className="mr-2 h-4 w-4" />
                      Create Your First Mapping
                    </Button>
                  </div>
                ) : (
                  <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Visit Type</TableHead>
                        <TableHead>Document Group</TableHead>
                        <TableHead>Language</TableHead>
                        <TableHead>Default</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedPackets.map((packet) => (
                        <TableRow key={packet.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Calendar className="h-4 w-4 text-primary" />
                              {packet.visitType?.name || 'Unknown'}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <FolderOpen className="h-4 w-4" />
                              {packet.documentGroup?.name || 'Unknown'}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary">
                              {packet.documentGroup?.language === 'en' ? 'English' : 'Spanish'}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Switch
                              checked={packet.isDefault}
                              onCheckedChange={() => togglePacketDefault(packet)}
                            />
                          </TableCell>
                          <TableCell>
                            <Badge variant={packet.isActive ? "default" : "secondary"}>
                              {packet.isActive ? "Active" : "Inactive"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => togglePacketActive(packet)}>
                                  {packet.isActive ? "Deactivate" : "Activate"}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-destructive"
                                  onClick={() => {
                                    if (confirm("Delete this mapping?")) {
                                      deletePacketMutation.mutate({ id: packet.id });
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
                  <TablePagination
                    currentPage={packetsCurrentPage}
                    pageSize={packetsPageSize}
                    totalItems={packets?.length || 0}
                    onPageChange={setPacketsCurrentPage}
                    onPageSizeChange={setPacketsPageSize}
                  />
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Edit Group Dialog */}
        <Dialog open={editGroupDialogOpen} onOpenChange={setEditGroupDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Document Group</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Group Name</Label>
                <Input
                  value={groupFormData.name}
                  onChange={(e) => setGroupFormData(prev => ({ ...prev, name: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Description</Label>
                <Textarea
                  value={groupFormData.description}
                  onChange={(e) => setGroupFormData(prev => ({ ...prev, description: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Language</Label>
                <Select
                  value={groupFormData.language}
                  onValueChange={(value: "en" | "es") => setGroupFormData(prev => ({ ...prev, language: value }))}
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
              <div className="pt-3 border-t">
                <div className="flex items-center gap-3">
                  <Checkbox
                    id="editIsConsent"
                    checked={groupFormData.isConsent}
                    onCheckedChange={(checked) => setGroupFormData(prev => ({ ...prev, isConsent: checked as boolean }))}
                    className="mt-0.5"
                  />
                  <Label htmlFor="editIsConsent" className="flex items-center gap-2 cursor-pointer font-medium">
                    <Shield className="h-4 w-4 text-amber-500 flex-shrink-0" />
                    <span>This is a Consent Form Group</span>
                  </Label>
                </div>
                <p className="text-xs text-muted-foreground mt-2 ml-7">
                  Consent groups are automatically added to patient form packets once per year.
                </p>
                {groupFormData.isConsent && (
                  <div className="mt-4 ml-7 space-y-2">
                    <Label>Age Group</Label>
                    <Select
                      value={groupFormData.ageGroup}
                      onValueChange={(value: "all" | "pediatric" | "adult") => setGroupFormData(prev => ({ ...prev, ageGroup: value }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Ages</SelectItem>
                        <SelectItem value="pediatric">Pediatric (Under 18)</SelectItem>
                        <SelectItem value="adult">Adult (18+)</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Pediatric consents are for patients under 18, adult consents are for patients 18 and older.
                    </p>
                  </div>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditGroupDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleUpdateGroup} disabled={updateGroupMutation.isPending}>
                {updateGroupMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Manage Documents Dialog */}
        <Dialog open={manageDocsDialogOpen} onOpenChange={(open) => {
          setManageDocsDialogOpen(open);
          if (!open) setDocumentSearch('');
        }}>
          <DialogContent className="!max-w-[1400px] w-[95vw] max-h-[90vh]" style={{ maxWidth: '1400px' }}>
            <DialogHeader>
              <DialogTitle className="text-xl">Manage Documents in "{selectedGroup?.name}"</DialogTitle>
              <DialogDescription>
                Add, remove, and reorder documents in this group. Use the arrows to change document order.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-12 py-4" style={{ minHeight: '500px' }}>
              {/* Documents in group */}
              <div className="flex flex-col">
                <h4 className="font-medium mb-2 flex items-center gap-2 text-base">
                  <CheckCircle className="h-5 w-5 text-green-500" />
                  In Group ({sortedGroupItems.length})
                </h4>
                <p className="text-sm text-muted-foreground mb-3">Use arrow buttons to reorder documents</p>
                <div className="border rounded-md overflow-y-auto" style={{ maxHeight: '400px' }}>
                  {sortedGroupItems.length === 0 ? (
                    <div className="p-6 text-center text-muted-foreground">
                      No documents in this group
                    </div>
                  ) : (
                    <div className="divide-y">
                      {sortedGroupItems.map((item: any, index: number) => (
                        <div key={item.id} className="p-4 flex items-center hover:bg-muted/50">
                          <div className="flex items-center gap-3 flex-1">
                            <GripVertical className="h-5 w-5 text-muted-foreground" />
                            <span className="text-sm font-medium text-muted-foreground w-8">{index + 1}.</span>
                            <FileText className="h-5 w-5 text-primary" />
                            <span className="font-medium">{item.document?.name || 'Unknown'}</span>
                          </div>
                          <div className="flex items-center gap-2 ml-4">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleMoveDocument(item.documentId, 'up')}
                              disabled={index === 0 || reorderDocMutation.isPending}
                              className="h-8 w-8 p-0"
                            >
                              <ChevronUp className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleMoveDocument(item.documentId, 'down')}
                              disabled={index === sortedGroupItems.length - 1 || reorderDocMutation.isPending}
                              className="h-8 w-8 p-0"
                            >
                              <ChevronDown className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleRemoveDocument(item.documentId)}
                              disabled={removeDocMutation.isPending}
                              className="h-8 w-8 p-0"
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Available documents */}
              <div className="flex flex-col">
                <h4 className="font-medium mb-2 flex items-center gap-2 text-base">
                  <FileText className="h-5 w-5" />
                  Available Documents ({filteredAvailableDocuments.length} of {availableDocuments.length})
                </h4>
                <div className="flex gap-3 mb-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search documents..."
                      value={documentSearch}
                      onChange={(e) => setDocumentSearch(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <Select value={languageFilter} onValueChange={setLanguageFilter}>
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="Language" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Languages</SelectItem>
                      {availableLanguages.map((lang) => (
                        <SelectItem key={String(lang)} value={String(lang)}>
                          {lang === 'en' ? 'English' : lang === 'es' ? 'Spanish' : String(lang).toUpperCase()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {hasMultipleLanguages && (
                  <div className="mb-3 p-3 bg-yellow-50 border border-yellow-200 rounded-md flex items-center gap-2 text-yellow-800 text-sm">
                    <AlertTriangle className="h-4 w-4" />
                    <span>Warning: This group contains documents in multiple languages ({Array.from(groupLanguages).map(l => l === 'en' ? 'English' : l === 'es' ? 'Spanish' : String(l).toUpperCase()).join(', ')})</span>
                  </div>
                )}
                <div className="border rounded-md overflow-y-auto" style={{ maxHeight: '400px' }}>
                  {filteredAvailableDocuments.length === 0 ? (
                    <div className="p-6 text-center text-muted-foreground">
                      {documentSearch ? 'No documents match your search' : 'No more documents available'}
                    </div>
                  ) : (
                    <div className="divide-y">
                      {filteredAvailableDocuments.map((doc) => (
                        <div key={doc.id} className="p-4 flex items-center hover:bg-muted/50">
                          <div className="flex items-center gap-3 flex-1">
                            <FileText className="h-5 w-5" />
                            <span>{doc.name}</span>
                            {doc.language && doc.language !== 'en' && (
                              <Badge variant="secondary" className="text-xs">
                                {doc.language === 'es' ? 'Spanish' : String(doc.language).toUpperCase()}
                              </Badge>
                            )}
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleAddDocument(doc.id)}
                            disabled={addDocMutation.isPending}
                            className="ml-4"
                          >
                            <Plus className="h-4 w-4 mr-1" />
                            Add
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => setManageDocsDialogOpen(false)}>
                Done
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
    </div>
  );
}
