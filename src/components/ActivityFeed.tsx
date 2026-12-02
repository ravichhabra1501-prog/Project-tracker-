import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  MessageSquare,
  Upload,
  XCircle,
} from 'lucide-react';
import type { ProjectDetail } from '../types/splms.ts';

interface ActivityFeedProps {
  projects: ProjectDetail[];
  onSelectProject: (projectId: number) => void;
}

type EventCategory = 'all' | 'proposal' | 'milestone' | 'review';

interface ActivityEvent {
  id: string;
  projectId: number;
  projectTitle: string;
  teamName: string;
  category: Exclude<EventCategory, 'all'>;
  title: string;
  detail: string;
  actor: string;
  timestamp: string;
  tone: 'positive' | 'info' | 'warning' | 'danger';
}

function formatEventTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function EventIcon({
  title,
  tone,
}: {
  title: string;
  tone: ActivityEvent['tone'];
}) {
  const colorClass =
    tone === 'positive'
      ? 'text-[#16A34A]'
      : tone === 'danger'
      ? 'text-[#DC2626]'
      : tone === 'warning'
      ? 'text-[#D97706]'
      : 'text-[#1E3A8A]';

  if (title.includes('Approved') || title.includes('Completed')) {
    return <CheckCircle2 className={`w-4 h-4 shrink-0 ${colorClass}`} />;
  }
  if (title.includes('Rejected') || title.includes('Revision')) {
    return <XCircle className={`w-4 h-4 shrink-0 ${colorClass}`} />;
  }
  if (title.includes('Document')) {
    return <Upload className={`w-4 h-4 shrink-0 ${colorClass}`} />;
  }
  if (title.includes('Viva')) {
    return <Calendar className={`w-4 h-4 shrink-0 ${colorClass}`} />;
  }
  if (title.includes('Evaluation')) {
    return <Award className={`w-4 h-4 shrink-0 ${colorClass}`} />;
  }
  if (title.includes('Feedback')) {
    return <MessageSquare className={`w-4 h-4 shrink-0 ${colorClass}`} />;
  }
  if (title.includes('Proposal')) {
    return <FileText className={`w-4 h-4 shrink-0 ${colorClass}`} />;
  }
  return <Clock className={`w-4 h-4 shrink-0 ${colorClass}`} />;
}

export function ActivityFeed({ projects, onSelectProject }: ActivityFeedProps) {
  const [categoryFilter, setCategoryFilter] = useState<EventCategory>('all');

  const events = useMemo(() => {
    const list: ActivityEvent[] = [];

    for (const p of projects) {
      const teamName = p.team?.name ?? 'Team';

      // Proposal lifecycle events
      for (const rev of p.revisions) {
        const statusTitleMap: Record<string, string> = {
          draft: 'Proposal Draft Created',
          submitted:
            rev.version > 1 ? 'Proposal Resubmitted' : 'Proposal Submitted',
          under_review: 'Proposal Under Review',
          approved: 'Proposal Approved',
          rejected: 'Proposal Revisions Requested',
        };
        const toneMap: Record<string, ActivityEvent['tone']> = {
          draft: 'info',
          submitted: 'info',
          under_review: 'warning',
          approved: 'positive',
          rejected: 'danger',
        };
        list.push({
          id: `rev-${p.id}-${rev.id}`,
          projectId: p.id,
          projectTitle: p.title,
          teamName,
          category: 'proposal',
          title: statusTitleMap[rev.statusAtEvent] ?? 'Proposal Updated',
          detail: rev.reviewNotes
            ? `v${rev.version} · ${rev.reviewNotes}`
            : `Proposal version v${rev.version}`,
          actor: rev.actorName,
          timestamp: rev.createdAt,
          tone: toneMap[rev.statusAtEvent] ?? 'info',
        });
      }

      // Milestone completions & document uploads
      for (const m of p.milestones) {
        if (m.status === 'completed' && m.completedAt) {
          list.push({
            id: `ms-done-${p.id}-${m.id}`,
            projectId: p.id,
            projectTitle: p.title,
            teamName,
            category: 'milestone',
            title: 'Milestone Completed',
            detail: `${m.orderIndex}. ${m.name}`,
            actor: p.supervisor?.name ?? 'Reviewer',
            timestamp: m.completedAt,
            tone: 'positive',
          });
        }

        for (const doc of m.documents) {
          list.push({
            id: `doc-${p.id}-${doc.id}`,
            projectId: p.id,
            projectTitle: p.title,
            teamName,
            category: 'milestone',
            title: 'Document Uploaded',
            detail: `${doc.originalName} (v${doc.versionNumber}) · ${m.name}`,
            actor: doc.uploadedByName ?? 'Team Member',
            timestamp: doc.createdAt,
            tone: 'info',
          });
        }
      }

      // Supervisor feedback events
      for (const fb of p.feedback) {
        const title =
          fb.decision === 'approved'
            ? 'Milestone Feedback Approved'
            : fb.decision === 'revision_requested'
            ? 'Revision Feedback Issued'
            : 'Supervisor Feedback Posted';
        const tone: ActivityEvent['tone'] =
          fb.decision === 'approved'
            ? 'positive'
            : fb.decision === 'revision_requested' || fb.decision === 'rejected'
            ? 'warning'
            : 'info';

        list.push({
          id: `fb-${p.id}-${fb.id}`,
          projectId: p.id,
          projectTitle: p.title,
          teamName,
          category: 'review',
          title,
          detail: fb.comment,
          actor: fb.authorName,
          timestamp: fb.createdAt,
          tone,
        });
      }

      // Viva scheduling
      if (p.viva) {
        list.push({
          id: `viva-${p.id}-${p.viva.id}`,
          projectId: p.id,
          projectTitle: p.title,
          teamName,
          category: 'review',
          title:
            p.viva.status === 'rescheduled'
              ? 'Viva Rescheduled'
              : 'Viva Scheduled',
          detail: `${p.viva.room} · ${new Date(
            p.viva.scheduledAt
          ).toLocaleDateString()}`,
          actor: 'Academic Committee',
          timestamp: p.viva.createdAt,
          tone: 'info',
        });
      }

      // Weighted evaluation submission
      if (p.evaluation) {
        list.push({
          id: `eval-${p.id}-${p.evaluation.id}`,
          projectId: p.id,
          projectTitle: p.title,
          teamName,
          category: 'review',
          title: 'Evaluation Submitted',
          detail: `Final weighted score: ${p.evaluation.totalWeightedScore.toFixed(
            1
          )}%`,
          actor: p.evaluation.evaluatorName,
          timestamp: p.evaluation.submittedAt,
          tone: 'positive',
        });
      }
    }

    return list.sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [projects]);

  const filteredEvents = useMemo(() => {
    const matching =
      categoryFilter === 'all'
        ? events
        : events.filter((e) => e.category === categoryFilter);
    return matching.slice(0, 12);
  }, [events, categoryFilter]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#1E3A8A]" />
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Activity Feed
            </h3>
            <p className="text-[11px] text-slate-500">
              Chronological project lifecycle events
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
          {[
            { id: 'all', label: 'All' },
            { id: 'proposal', label: 'Proposals' },
            { id: 'milestone', label: 'Milestones' },
            { id: 'review', label: 'Reviews & Vivas' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id as EventCategory)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoryFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredEvents.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500">
          No lifecycle events recorded for this filter yet.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 max-h-[300px] overflow-y-auto pr-1">
          {filteredEvents.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => onSelectProject(ev.projectId)}
              className="w-full py-3 px-2 -mx-2 text-left flex items-start justify-between gap-4 hover:bg-slate-50 transition-colors rounded cursor-pointer"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5">
                  <EventIcon title={ev.title} tone={ev.tone} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">
                    {ev.title}{' '}
                    <span className="font-normal text-slate-500">
                      · {ev.projectTitle}
                    </span>
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 line-clamp-1">
                    {ev.detail}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {ev.teamName} · {ev.actor}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0 mt-0.5">
                {formatEventTime(ev.timestamp)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
