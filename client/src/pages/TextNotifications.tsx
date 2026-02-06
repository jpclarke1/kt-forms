import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MessageSquare,
  X,
  ExternalLink,
  Phone,
  User,
  Clock,
  CheckCheck,
  Inbox,
  Archive,
  ChevronDown,
  ChevronRight
} from "lucide-react";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { formatDistanceToNow } from "date-fns";
import { useState, useMemo } from "react";

type Notification = {
  id: number;
  patientId: number;
  patientName: string;
  contactRelationship: string | null;
  phoneNumber: string;
  content: string;
  timestamp: Date;
};

type GroupedNotifications = {
  patientId: number;
  patientName: string;
  contactRelationship: string | null;
  phoneNumber: string;
  messages: Notification[];
  latestTimestamp: Date;
};

export default function TextNotifications() {
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [archivedExpanded, setArchivedExpanded] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<number>>(new Set());

  const { data: notifications, isLoading } = trpc.notifications.list.useQuery();
  const { data: archivedChats, isLoading: archivedLoading } = trpc.notifications.archivedChats.useQuery();

  const dismissMutation = trpc.notifications.dismiss.useMutation({
    onSuccess: () => {
      utils.notifications.list.invalidate();
      utils.notifications.count.invalidate();
      toast.success("Notification dismissed");
    },
    onError: () => {
      toast.error("Failed to dismiss notification");
    },
  });

  const dismissManyMutation = trpc.notifications.dismissMany.useMutation({
    onSuccess: (result) => {
      utils.notifications.list.invalidate();
      utils.notifications.count.invalidate();
      setSelectedIds(new Set());
      toast.success(`Dismissed ${result.count} notifications`);
    },
    onError: () => {
      toast.error("Failed to dismiss notifications");
    },
  });

  const handleDismiss = (id: number) => {
    dismissMutation.mutate({ messageId: id });
  };

  const handleDismissSelected = () => {
    if (selectedIds.size === 0) return;
    dismissManyMutation.mutate({ messageIds: Array.from(selectedIds) });
  };

  const toggleSelect = (id: number) => {
    const newSelected = new Set(selectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedIds(newSelected);
  };

  const toggleSelectAll = () => {
    if (!notifications) return;
    if (selectedIds.size === notifications.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(notifications.map(n => n.id)));
    }
  };

  const formatPhone = (phone: string) => {
    // Format as (XXX) XXX-XXXX if it's a 10-digit US number
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length === 10) {
      return `(${cleaned.slice(0, 3)}) ${cleaned.slice(3, 6)}-${cleaned.slice(6)}`;
    }
    if (cleaned.length === 11 && cleaned.startsWith('1')) {
      return `(${cleaned.slice(1, 4)}) ${cleaned.slice(4, 7)}-${cleaned.slice(7)}`;
    }
    return phone;
  };

  const getRelationshipLabel = (relationship: string | null) => {
    if (!relationship) return null;
    const labels: Record<string, string> = {
      self: "Patient",
      mother: "Mother",
      father: "Father",
      guardian: "Guardian",
      grandparent: "Grandparent",
      sibling: "Sibling",
      other: "Other",
    };
    return labels[relationship.toLowerCase()] || relationship;
  };

  // Group notifications by patient - must be before any early returns (React hooks rule)
  const notificationsList = notifications || [];
  const groupedNotifications = useMemo(() => {
    const groups = new Map<number, GroupedNotifications>();

    for (const notification of notificationsList) {
      const existing = groups.get(notification.patientId);
      if (existing) {
        existing.messages.push(notification);
        // Keep the latest timestamp for sorting
        if (new Date(notification.timestamp) > new Date(existing.latestTimestamp)) {
          existing.latestTimestamp = notification.timestamp;
        }
      } else {
        groups.set(notification.patientId, {
          patientId: notification.patientId,
          patientName: notification.patientName,
          contactRelationship: notification.contactRelationship,
          phoneNumber: notification.phoneNumber,
          messages: [notification],
          latestTimestamp: notification.timestamp,
        });
      }
    }

    // Sort groups by latest message timestamp (newest first), then sort messages within each group
    const sortedGroups = Array.from(groups.values()).sort(
      (a, b) => new Date(b.latestTimestamp).getTime() - new Date(a.latestTimestamp).getTime()
    );

    // Sort messages within each group by timestamp (newest first)
    for (const group of sortedGroups) {
      group.messages.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }

    return sortedGroups;
  }, [notificationsList]);

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-10 w-32" />
        </div>
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const toggleGroupExpanded = (patientId: number) => {
    setExpandedGroups(prev => {
      const newSet = new Set(prev);
      if (newSet.has(patientId)) {
        newSet.delete(patientId);
      } else {
        newSet.add(patientId);
      }
      return newSet;
    });
  };

  const toggleSelectGroup = (group: GroupedNotifications) => {
    const groupIds = group.messages.map(m => m.id);
    const allSelected = groupIds.every(id => selectedIds.has(id));

    setSelectedIds(prev => {
      const newSet = new Set(prev);
      if (allSelected) {
        // Deselect all in group
        groupIds.forEach(id => newSet.delete(id));
      } else {
        // Select all in group
        groupIds.forEach(id => newSet.add(id));
      }
      return newSet;
    });
  };

  const handleDismissGroup = (group: GroupedNotifications) => {
    const ids = group.messages.map(m => m.id);
    dismissManyMutation.mutate({ messageIds: ids });
  };

  return (
    <div className="p-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <MessageSquare className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Text Notifications</h1>
            <p className="text-sm text-muted-foreground">
              Patient text message responses that need attention
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {selectedIds.size > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleDismissSelected}
              disabled={dismissManyMutation.isPending}
            >
              <CheckCheck className="h-4 w-4 mr-2" />
              Dismiss Selected ({selectedIds.size})
            </Button>
          )}
        </div>
      </div>

      {/* Notifications List */}
      {notificationsList.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Inbox className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium">No new notifications</h3>
            <p className="text-sm text-muted-foreground">
              Patient responses will appear here when they reply to messages
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {/* Select all checkbox */}
          <div className="flex items-center gap-2 px-1">
            <input
              type="checkbox"
              checked={selectedIds.size === notificationsList.length && notificationsList.length > 0}
              onChange={toggleSelectAll}
              className="h-4 w-4 rounded border-gray-300"
            />
            <span className="text-sm text-muted-foreground">
              Select all ({notificationsList.length} message{notificationsList.length !== 1 ? 's' : ''} from {groupedNotifications.length} patient{groupedNotifications.length !== 1 ? 's' : ''})
            </span>
          </div>

          {groupedNotifications.map((group) => {
            const isExpanded = expandedGroups.has(group.patientId);
            const hasMultiple = group.messages.length > 1;
            const allGroupSelected = group.messages.every(m => selectedIds.has(m.id));
            const someGroupSelected = group.messages.some(m => selectedIds.has(m.id));

            return (
              <Card
                key={group.patientId}
                className={`transition-colors ${allGroupSelected ? 'ring-2 ring-primary' : someGroupSelected ? 'ring-1 ring-primary/50' : ''}`}
              >
                <CardContent className="p-4">
                  {/* Group Header */}
                  <div className="flex items-start gap-4">
                    {/* Checkbox for entire group */}
                    <input
                      type="checkbox"
                      checked={allGroupSelected}
                      onChange={() => toggleSelectGroup(group)}
                      className="h-4 w-4 mt-1 rounded border-gray-300"
                    />

                    {/* Expand/Collapse toggle for multi-message groups */}
                    {hasMultiple ? (
                      <button
                        onClick={() => toggleGroupExpanded(group.patientId)}
                        className="mt-0.5 text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </button>
                    ) : (
                      <div className="w-4" /> // Spacer for alignment
                    )}

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className="font-medium hover:text-primary hover:underline cursor-pointer"
                          onClick={() => navigate(`/patient-chat/${group.patientId}`)}
                        >
                          {group.patientName}
                        </span>
                        {group.contactRelationship && group.contactRelationship !== 'self' && (
                          <Badge variant="secondary" className="text-xs">
                            {getRelationshipLabel(group.contactRelationship)}
                          </Badge>
                        )}
                        {hasMultiple && (
                          <Badge variant="outline" className="text-xs">
                            {group.messages.length} messages
                          </Badge>
                        )}
                      </div>

                      {/* Show first (most recent) message always */}
                      <p className="text-sm text-foreground mb-2 whitespace-pre-wrap">
                        {group.messages[0].content}
                      </p>

                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          {formatPhone(group.phoneNumber)}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDistanceToNow(new Date(group.messages[0].timestamp), { addSuffix: true })}
                        </span>
                      </div>

                      {/* Expanded messages */}
                      {hasMultiple && isExpanded && (
                        <div className="mt-4 border-l-2 border-muted pl-4 space-y-3">
                          {group.messages.slice(1).map((message) => (
                            <div key={message.id} className="flex items-start gap-3">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(message.id)}
                                onChange={() => toggleSelect(message.id)}
                                className="h-4 w-4 mt-0.5 rounded border-gray-300"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-sm text-foreground whitespace-pre-wrap">
                                  {message.content}
                                </p>
                                <span className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                                  <Clock className="h-3 w-3" />
                                  {formatDistanceToNow(new Date(message.timestamp), { addSuffix: true })}
                                </span>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDismiss(message.id)}
                                disabled={dismissMutation.isPending}
                                className="shrink-0"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Collapsed hint */}
                      {hasMultiple && !isExpanded && (
                        <button
                          onClick={() => toggleGroupExpanded(group.patientId)}
                          className="mt-2 text-xs text-muted-foreground hover:text-primary transition-colors"
                        >
                          + {group.messages.length - 1} more message{group.messages.length > 2 ? 's' : ''}
                        </button>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(`/patient-chat/${group.patientId}`)}
                      >
                        <ExternalLink className="h-4 w-4 mr-1" />
                        View Chat
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => hasMultiple ? handleDismissGroup(group) : handleDismiss(group.messages[0].id)}
                        disabled={dismissMutation.isPending || dismissManyMutation.isPending}
                        title={hasMultiple ? `Dismiss all ${group.messages.length} messages` : 'Dismiss'}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Archived Chats Section */}
      <div className="mt-8 border-t pt-6">
        <button
          onClick={() => setArchivedExpanded(!archivedExpanded)}
          className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors w-full"
        >
          {archivedExpanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
          <Archive className="h-4 w-4" />
          <span className="font-medium">Archived Patient Chats</span>
          {archivedChats && archivedChats.length > 0 && (
            <Badge variant="secondary" className="ml-2">
              {archivedChats.length}
            </Badge>
          )}
        </button>

        {archivedExpanded && (
          <div className="mt-4 space-y-2">
            {archivedLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : archivedChats && archivedChats.length > 0 ? (
              archivedChats.map((chat) => (
                <Card key={chat.id} className="bg-muted/50">
                  <CardContent className="p-3">
                    <div className="flex items-center justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{chat.patientName}</span>
                          <Badge variant="outline" className="text-xs">
                            Archived
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {chat.messageCount} message{chat.messageCount !== 1 ? 's' : ''}
                          </span>
                        </div>
                        {chat.lastMessagePreview && (
                          <p className="text-sm text-muted-foreground mt-1 truncate">
                            {chat.lastMessagePreview}
                          </p>
                        )}
                        {chat.lastMessageTimestamp && (
                          <p className="text-xs text-muted-foreground mt-1">
                            Last message: {formatDistanceToNow(new Date(chat.lastMessageTimestamp), { addSuffix: true })}
                          </p>
                        )}
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(`/patient-chat/${chat.id}`)}
                      >
                        <ExternalLink className="h-4 w-4 mr-1" />
                        View
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            ) : (
              <p className="text-sm text-muted-foreground py-4 text-center">
                No archived patients with message history
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
