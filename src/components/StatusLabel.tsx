import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileEdit,
  XCircle,
} from 'lucide-react';

export function StatusLabel({
  status,
  overdue = false,
}: {
  status: string;
  overdue?: boolean;
}) {
  if (overdue && status !== 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DC2626] whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Overdue</span>
      </span>
    );
  }

  switch (status) {
    case 'approved':
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16A34A] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{status === 'approved' ? 'Approved' : 'Completed'}</span>
        </span>
      );
    case 'submitted':
    case 'under_review':
    case 'in_progress':
    case 'scheduled':
    case 'rescheduled':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A8A] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>
            {status === 'under_review'
              ? 'Under Review'
              : status === 'in_progress'
              ? 'In Progress'
              : status === 'submitted'
              ? 'Submitted'
              : status === 'rescheduled'
              ? 'Rescheduled'
              : 'Scheduled'}
          </span>
        </span>
      );
    case 'revision_requested':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D97706] whitespace-nowrap">
          <FileEdit className="w-3.5 h-3.5 shrink-0" />
          <span>Revision Requested</span>
        </span>
      );
    case 'rejected':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DC2626] whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Rejected</span>
        </span>
      );
    case 'draft':
    case 'pending':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span className="capitalize">{status.replace('_', ' ')}</span>
        </span>
      );
  }
}
