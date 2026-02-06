import { CheckCircle2, Clock, X } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";

interface Document {
  documentId: number;
  documentName: string;
  status: 'not_started' | 'partial' | 'completed';
  filledFields: number;
  totalFields: number;
}

interface FormProgressTooltipProps {
  documents: Document[];
  completed: number;
  total: number;
}

export function FormProgressTooltip({
  documents,
  completed,
  total,
}: FormProgressTooltipProps) {
  if (total === 0 || !documents || documents.length === 0) {
    return <Badge className="bg-gray-100 text-gray-700 font-medium">—</Badge>;
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="h-3.5 w-3.5 text-green-500 flex-shrink-0" />;
      case 'partial':
        return <Clock className="h-3.5 w-3.5 text-orange-500 flex-shrink-0" />;
      default:
        return <X className="h-3.5 w-3.5 text-red-500 flex-shrink-0" />;
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'completed':
        return 'Completed';
      case 'partial':
        return 'In Progress';
      default:
        return 'Not Started';
    }
  };

  const badgeColor =
    completed === total
      ? 'bg-green-100 text-green-700'
      : completed > 0
        ? 'bg-yellow-100 text-yellow-700'
        : 'bg-gray-100 text-gray-700';

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge className={`${badgeColor} font-medium cursor-help`}>
            {completed}/{total}
          </Badge>
        </TooltipTrigger>
        <TooltipContent side="left" className="w-64">
          <div className="space-y-2">
            <p className="font-semibold text-sm">Document Status</p>
            <div className="space-y-1.5">
              {documents.map((doc) => (
                <div key={doc.documentId} className="flex items-center gap-2">
                  {getStatusIcon(doc.status)}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs truncate">{doc.documentName}</p>
                    <p className="text-xs text-muted-foreground">
                      {getStatusLabel(doc.status)} ({doc.filledFields}/{doc.totalFields} fields)
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
