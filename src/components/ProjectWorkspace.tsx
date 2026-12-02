import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Box,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  MessageSquare,
  Search,
  Upload,
  UserCheck,
} from 'lucide-react';
import type {
  EvaluationCriterion,
  ProjectDetail,
  ProjectMilestone,
  SplmsUser,
} from '../types/splms.ts';
import { apiRequest, downloadProtectedFile } from '../lib/api.ts';
import { StatusLabel } from './StatusLabel.tsx';

interface ProjectWorkspaceProps {
  project: ProjectDetail | null;
  projects?: ProjectDetail[];
  user: SplmsUser;
  supervisors: SplmsUser[];
  criteria: EvaluationCriterion[];
  onBack: () => void;
  onSelectProject?: (projectId: number) => void;
  onOpenNewProposal?: () => void;
  onOpen3D?: (projectId: number) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type WorkspaceTab = 'proposal' | 'milestones' | 'feedback' | 'viva_eval';

function getMilestoneStatusMeta(milestone: ProjectMilestone) {
  switch (milestone.status) {
    case 'completed':
      return {
        weight: 1,
        segmentPercent: 100,
        fillClass: 'bg-[#16A34A]',
        trackClass: 'bg-emerald-50',
        statusLabel: 'Completed',
      };
    case 'submitted':
      return {
        weight: 0.75,
        segmentPercent: 75,
        fillClass: milestone.isOverdue ? 'bg-[#DC2626]' : 'bg-[#1E3A8A]',
        trackClass: milestone.isOverdue ? 'bg-red-50' : 'bg-slate-100',
        statusLabel: 'Submitted',
      };
    case 'revision_requested':
      return {
        weight: 0.5,
        segmentPercent: 50,
        fillClass: milestone.isOverdue ? 'bg-[#DC2626]' : 'bg-[#D97706]',
        trackClass: milestone.isOverdue ? 'bg-red-50' : 'bg-amber-50',
        statusLabel: 'Revision Requested',
      };
    case 'in_progress':
      return {
        weight: 0.35,
        segmentPercent: 35,
        fillClass: milestone.isOverdue ? 'bg-[#DC2626]' : 'bg-[#3B82F6]',
        trackClass: milestone.isOverdue ? 'bg-red-50' : 'bg-slate-100',
        statusLabel: 'In Progress',
      };
    default:
      return {
        weight: 0,
        segmentPercent: 0,
        fillClass: 'bg-slate-300',
        trackClass: milestone.isOverdue ? 'bg-red-100' : 'bg-slate-100',
        statusLabel: 'Pending',
      };
  }
}

function computeMilestoneProgress(project: ProjectDetail) {
  const ordered = [...project.milestones].sort(
    (a, b) => a.orderIndex - b.orderIndex
  );
  const totalMilestones = ordered.length;

  if (totalMilestones === 0) {
    return {
      ordered,
      totalMilestones: project.progress.totalMilestones,
      completedCount: project.progress.completedMilestones,
      submittedCount: 0,
      inProgressCount: 0,
      revisionCount: 0,
      overdueCount: project.progress.overdueCount,
      completionPercent: project.progress.completionPercent,
    };
  }

  let weightSum = 0;
  let completedCount = 0;
  let submittedCount = 0;
  let inProgressCount = 0;
  let revisionCount = 0;
  let overdueCount = 0;

  for (const m of ordered) {
    weightSum += getMilestoneStatusMeta(m).weight;
    if (m.status === 'completed') completedCount += 1;
    else if (m.status === 'submitted') submittedCount += 1;
    else if (m.status === 'in_progress') inProgressCount += 1;
    else if (m.status === 'revision_requested') revisionCount += 1;
    if (m.isOverdue) overdueCount += 1;
  }

  return {
    ordered,
    totalMilestones,
    completedCount,
    submittedCount,
    inProgressCount,
    revisionCount,
    overdueCount,
    completionPercent: Math.round((weightSum / totalMilestones) * 100),
  };
}

function ProjectProgressBar({
  percent,
  overdueCount,
  label,
  milestones = [],
  compact = false,
}: {
  percent: number;
  overdueCount: number;
  label: string;
  milestones?: ProjectMilestone[];
  compact?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, percent));

  if (milestones.length > 0) {
    const ordered = [...milestones].sort((a, b) => a.orderIndex - b.orderIndex);
    return (
      <div
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
        className={`${
          compact ? 'w-32 h-2' : 'w-full h-2.5'
        } flex items-center gap-1`}
      >
        {ordered.map((m) => {
          const meta = getMilestoneStatusMeta(m);
          return (
            <div
              key={m.id}
              title={`${String(m.orderIndex).padStart(2, '0')}. ${m.name} — ${
                meta.statusLabel
              }${m.isOverdue ? ' (Overdue)' : ''}`}
              className={`flex-1 h-full rounded-xs overflow-hidden ${meta.trackClass}`}
            >
              <div
                className={`h-full rounded-xs transition-[width,background-color] duration-500 ease-out motion-reduce:transition-none ${meta.fillClass}`}
                style={{ width: `${meta.segmentPercent}%` }}
              />
            </div>
          );
        })}
      </div>
    );
  }

  const fillClass =
    overdueCount > 0
      ? 'bg-[#DC2626]'
      : clamped === 100
      ? 'bg-[#16A34A]'
      : 'bg-[#1E3A8A]';

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={`${
        compact ? 'w-32 h-2' : 'w-full h-2.5'
      } bg-slate-100 rounded-full overflow-hidden`}
    >
      <div
        className={`h-full rounded-full transition-[width,background-color] duration-500 ease-out motion-reduce:transition-none ${fillClass}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function ProjectWorkspace(props: ProjectWorkspaceProps) {
  if (!props.project) {
    return (
      <ProjectWorkspaceList
        projects={props.projects ?? []}
        user={props.user}
        onSelectProject={props.onSelectProject}
        onOpenNewProposal={props.onOpenNewProposal}
      />
    );
  }

  return (
    <ProjectWorkspaceDetail
      project={props.project}
      user={props.user}
      supervisors={props.supervisors}
      criteria={props.criteria}
      onBack={props.onBack}
      onOpen3D={props.onOpen3D}
      onRefresh={props.onRefresh}
      onNotify={props.onNotify}
    />
  );
}

function ProjectWorkspaceList({
  projects,
  user,
  onSelectProject,
  onOpenNewProposal,
}: {
  projects: ProjectDetail[];
  user: SplmsUser;
  onSelectProject?: (projectId: number) => void;
  onOpenNewProposal?: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      const matchesStatus =
        statusFilter === 'all' ? true : p.proposalStatus === statusFilter;
      const matchesQuery =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.team?.name.toLowerCase().includes(q) ?? false) ||
        p.domain.toLowerCase().includes(q) ||
        (p.supervisor?.name.toLowerCase().includes(q) ?? false);
      return matchesStatus && matchesQuery;
    });
  }, [projects, searchQuery, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Projects & Proposals Workspace
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track milestone completion progress across all {projects.length} project record(s).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects or teams..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-56 focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
            {[
              { id: 'all', label: 'All' },
              { id: 'draft', label: 'Draft' },
              { id: 'submitted', label: 'Submitted' },
              { id: 'under_review', label: 'Under Review' },
              { id: 'approved', label: 'Approved' },
              { id: 'rejected', label: 'Rejected' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <p className="text-sm font-medium text-slate-800">
            No projects match your current filter
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {user.role === 'student'
              ? 'Create a proposal for your team to initialize milestones and track progress.'
              : 'Adjust your search query or status filter to view projects.'}
          </p>
          {(user.role === 'student' || user.role === 'admin') && onOpenNewProposal && (
            <button
              type="button"
              onClick={onOpenNewProposal}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
            >
              Create Proposal
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {filtered.map((p) => {
            const msProgress = computeMilestoneProgress(p);
            const activeSubCounts: string[] = [];
            if (msProgress.submittedCount > 0) {
              activeSubCounts.push(`${msProgress.submittedCount} submitted`);
            }
            if (msProgress.inProgressCount > 0) {
              activeSubCounts.push(`${msProgress.inProgressCount} in progress`);
            }
            if (msProgress.revisionCount > 0) {
              activeSubCounts.push(`${msProgress.revisionCount} revision`);
            }

            return (
              <div
                key={p.id}
                onClick={() => onSelectProject?.(p.id)}
                className="p-5 hover:bg-slate-50 transition-colors cursor-pointer grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
              >
                <div className="lg:col-span-5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5 mb-1">
                    <StatusLabel status={p.proposalStatus} />
                    <span className="text-xs text-slate-300">·</span>
                    <span className="text-xs text-slate-500">
                      {p.team?.name ?? 'Team'} ({p.team?.cohort ?? 'Fall 2026'})
                    </span>
                    <span className="text-xs text-slate-300">·</span>
                    <span className="text-xs font-mono text-slate-500">
                      v{p.proposalVersion}
                    </span>
                  </div>
                  <h2 className="font-display text-base font-semibold text-slate-900 truncate">
                    {p.title}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {p.domain} · Supervisor:{' '}
                    {p.supervisor ? p.supervisor.name : 'Unassigned'}
                  </p>
                </div>

                <div className="lg:col-span-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 font-medium">
                      Milestone Progress
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {msProgress.completionPercent}%
                    </span>
                  </div>
                  <ProjectProgressBar
                    percent={msProgress.completionPercent}
                    overdueCount={msProgress.overdueCount}
                    milestones={p.milestones}
                    label={`${p.title} milestone completion progress`}
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="tabular-nums truncate">
                      {msProgress.totalMilestones > 0
                        ? [
                            `${msProgress.completedCount}/${msProgress.totalMilestones} completed`,
                            ...activeSubCounts,
                          ].join(' · ')
                        : 'Milestones initialize upon approval'}
                    </span>
                    {msProgress.overdueCount > 0 && (
                      <span className="text-[#DC2626] font-medium tabular-nums shrink-0">
                        {msProgress.overdueCount} overdue
                      </span>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-3 flex items-center justify-between lg:justify-end gap-5">
                  <div className="text-left lg:text-right">
                    <p className="text-[11px] text-slate-500">Evaluation</p>
                    <p className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                      {p.evaluation
                        ? `${p.evaluation.totalWeightedScore.toFixed(1)}%`
                        : 'Pending'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectProject?.(p.id);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] border border-slate-200 bg-white hover:bg-slate-100 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <span>Open</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ProjectWorkspaceDetail({
  project,
  user,
  supervisors,
  criteria,
  onBack,
  onOpen3D,
  onRefresh,
  onNotify,
}: {
  project: ProjectDetail;
  user: SplmsUser;
  supervisors: SplmsUser[];
  criteria: EvaluationCriterion[];
  onBack: () => void;
  onOpen3D?: (projectId: number) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('proposal');

  // Proposal edit / resubmit state
  const [editingProposal, setEditingProposal] = useState(false);
  const [title, setTitle] = useState(project.title);
  const [domain, setDomain] = useState(project.domain);
  const [abstract, setAbstract] = useState(project.abstract);
  const [problemStatement, setProblemStatement] = useState(project.problemStatement);
  const [objectives, setObjectives] = useState(project.objectives);
  const [methodology, setMethodology] = useState(project.methodology);
  const [savingProposal, setSavingProposal] = useState(false);

  // Admin review & supervisor assignment state
  const [reviewNotes, setReviewNotes] = useState(project.reviewNotes || '');
  const [selectedSupervisorId, setSelectedSupervisorId] = useState<number>(
    project.supervisorId || supervisors[0]?.id || 0
  );

  // Milestone document upload state
  const [uploadingMilestoneId, setUploadingMilestoneId] = useState<number | null>(null);
  const [uploadNotes, setUploadNotes] = useState<Record<number, string>>({});
  const [editingDueDate, setEditingDueDate] = useState<Record<number, string>>({});

  // Feedback form state
  const [fbMilestoneId, setFbMilestoneId] = useState<string>('');
  const [fbDecision, setFbDecision] = useState<string>('comment');
  const [fbComment, setFbComment] = useState('');
  const [postingFeedback, setPostingFeedback] = useState(false);

  // Viva scheduling state
  const [vivaDate, setVivaDate] = useState(
    project.viva
      ? new Date(project.viva.scheduledAt).toISOString().slice(0, 16)
      : ''
  );
  const [vivaRoom, setVivaRoom] = useState(project.viva?.room || '');
  const [vivaEvaluators, setVivaEvaluators] = useState(
    project.viva?.evaluators ||
      (project.supervisor ? `${project.supervisor.name}, External Examiner` : '')
  );
  const [vivaNotes, setVivaNotes] = useState(project.viva?.notes || '');
  const [savingViva, setSavingViva] = useState(false);

  // Evaluation scoring state
  const [evalScores, setEvalScores] = useState<Record<number, number>>({});
  const [evalComments, setEvalComments] = useState<Record<number, string>>({});
  const [overallRemarks, setOverallRemarks] = useState(
    project.evaluation?.overallRemarks || ''
  );
  const [submittingEval, setSubmittingEval] = useState(false);

  useEffect(() => {
    setTitle(project.title);
    setDomain(project.domain);
    setAbstract(project.abstract);
    setProblemStatement(project.problemStatement);
    setObjectives(project.objectives);
    setMethodology(project.methodology);
    setReviewNotes(project.reviewNotes || '');
    if (project.supervisorId) setSelectedSupervisorId(project.supervisorId);
    if (project.viva) {
      setVivaDate(new Date(project.viva.scheduledAt).toISOString().slice(0, 16));
      setVivaRoom(project.viva.room);
      setVivaEvaluators(project.viva.evaluators);
      setVivaNotes(project.viva.notes || '');
    }
    const initScores: Record<number, number> = {};
    const initComments: Record<number, string> = {};
    for (const c of criteria) {
      const existing = project.evaluation?.scores.find(
        (s) => s.criterionId === c.id || s.name === c.name
      );
      initScores[c.id] = existing ? existing.rawScore : 80;
      initComments[c.id] = existing ? existing.comment : '';
    }
    setEvalScores(initScores);
    setEvalComments(initComments);
    setOverallRemarks(project.evaluation?.overallRemarks || '');
  }, [project, criteria]);

  const isTeamMember =
    project.team?.members.some((m) => m.id === user.id) ?? false;
  const isAssignedSupervisor =
    user.role === 'supervisor' && project.supervisorId === user.id;
  const isAdmin = user.role === 'admin';
  const canReviewOrEvaluate = isAdmin || isAssignedSupervisor;
  const canEditProposal =
    (isTeamMember || isAdmin) &&
    ['draft', 'rejected'].includes(project.proposalStatus);

  const liveWeightedTotal = criteria.reduce((sum, c) => {
    const raw = Number(evalScores[c.id] ?? 0);
    return sum + (raw * c.weightPercent) / 100;
  }, 0);

  const handleSaveProposal = async (submitNow: boolean) => {
    setSavingProposal(true);
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title,
          domain,
          abstract,
          problemStatement,
          objectives,
          methodology,
          submitNow,
        }),
      });
      setEditingProposal(false);
      await onRefresh();
      onNotify(
        submitNow
          ? 'Proposal submitted for committee review.'
          : 'Proposal draft saved.'
      );
    } catch (err: any) {
      onNotify(err.message || 'Failed to save proposal.', true);
    } finally {
      setSavingProposal(false);
    }
  };

  const handleAdminReview = async (
    action: 'start_review' | 'approve' | 'reject'
  ) => {
    try {
      await apiRequest(`/api/projects/${project.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ action, reviewNotes }),
      });
      await onRefresh();
      onNotify(`Proposal marked as ${action.replace('_', ' ')}.`);
    } catch (err: any) {
      onNotify(err.message || 'Failed to review proposal.', true);
    }
  };

  const handleAssignSupervisor = async () => {
    try {
      await apiRequest(`/api/projects/${project.id}/assign-supervisor`, {
        method: 'POST',
        body: JSON.stringify({ supervisorId: selectedSupervisorId }),
      });
      await onRefresh();
      onNotify('Supervisor assigned successfully.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to assign supervisor.', true);
    }
  };

  const handleMilestoneStatus = async (milestoneId: number, status: string) => {
    try {
      await apiRequest(`/api/milestones/${milestoneId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefresh();
      onNotify(`Milestone updated to ${status.replace('_', ' ')}.`);
    } catch (err: any) {
      onNotify(err.message || 'Failed to update milestone status.', true);
    }
  };

  const handleUpdateDueDate = async (milestoneId: number) => {
    const dueDate = editingDueDate[milestoneId];
    if (!dueDate) return;
    try {
      await apiRequest(`/api/milestones/${milestoneId}/due-date`, {
        method: 'PATCH',
        body: JSON.stringify({ dueDate }),
      });
      setEditingDueDate((prev) => {
        const next = { ...prev };
        delete next[milestoneId];
        return next;
      });
      await onRefresh();
      onNotify('Milestone deadline updated.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to update deadline.', true);
    }
  };

  const handleFileUpload = async (milestoneId: number, file: File | null) => {
    if (!file) return;
    setUploadingMilestoneId(milestoneId);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (uploadNotes[milestoneId]) {
        formData.append('notes', uploadNotes[milestoneId]);
      }
      await apiRequest(`/api/documents/milestone/${milestoneId}`, {
        method: 'POST',
        body: formData,
      });
      setUploadNotes((prev) => ({ ...prev, [milestoneId]: '' }));
      await onRefresh();
      onNotify(`Uploaded "${file.name}" successfully.`);
    } catch (err: any) {
      onNotify(err.message || 'Document upload failed.', true);
    } finally {
      setUploadingMilestoneId(null);
    }
  };

  const handleDownload = async (docId: number, filename: string) => {
    try {
      await downloadProtectedFile(docId, filename);
    } catch (err: any) {
      onNotify(err.message || 'Failed to download document.', true);
    }
  };

  const handlePostFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbComment.trim()) return;
    setPostingFeedback(true);
    try {
      await apiRequest(`/api/feedback/project/${project.id}`, {
        method: 'POST',
        body: JSON.stringify({
          milestoneId: fbMilestoneId ? Number(fbMilestoneId) : null,
          decision: fbDecision,
          comment: fbComment,
        }),
      });
      setFbComment('');
      await onRefresh();
      onNotify('Feedback posted to team dashboard.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to post feedback.', true);
    } finally {
      setPostingFeedback(false);
    }
  };

  const handleScheduleViva = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingViva(true);
    try {
      await apiRequest(`/api/vivas/project/${project.id}`, {
        method: 'POST',
        body: JSON.stringify({
          scheduledAt: vivaDate,
          room: vivaRoom,
          evaluators: vivaEvaluators,
          notes: vivaNotes,
        }),
      });
      await onRefresh();
      onNotify('Viva scheduled and team notified.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to schedule viva.', true);
    } finally {
      setSavingViva(false);
    }
  };

  const handleSubmitEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingEval(true);
    try {
      const scoresPayload = criteria.map((c) => ({
        criterionId: c.id,
        rawScore: Number(evalScores[c.id] ?? 0),
        comment: evalComments[c.id] || '',
      }));
      await apiRequest(`/api/evaluations/project/${project.id}`, {
        method: 'POST',
        body: JSON.stringify({
          scores: scoresPayload,
          overallRemarks,
        }),
      });
      await onRefresh();
      onNotify('Weighted evaluation submitted.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to submit evaluation.', true);
    } finally {
      setSubmittingEval(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Project Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Directory</span>
          </button>

          {onOpen3D && (
            <button
              type="button"
              onClick={() => onOpen3D(project.id)}
              className="px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Box className="w-3.5 h-3.5" />
              <span>3D Lifecycle View</span>
            </button>
          )}
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <StatusLabel status={project.proposalStatus} />
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs text-slate-600">
                {project.team?.name} ({project.team?.cohort})
              </span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs font-mono text-slate-600">
                Proposal v{project.proposalVersion}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              {project.title}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Domain: {project.domain} · Supervisor:{' '}
              {project.supervisor ? project.supervisor.name : 'Unassigned'} · Team:{' '}
              {project.team?.members.map((m) => m.name).join(', ')}
            </p>
          </div>

          <div className="flex items-center gap-6 shrink-0 border-t lg:border-t-0 pt-4 lg:pt-0 border-slate-200">
            {(() => {
              const detailProgress = computeMilestoneProgress(project);
              return (
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Milestone Completion
                  </p>
                  <div className="flex items-center gap-2.5 mt-1">
                    <ProjectProgressBar
                      percent={detailProgress.completionPercent}
                      overdueCount={detailProgress.overdueCount}
                      milestones={project.milestones}
                      label={`${project.title} completion progress`}
                      compact
                    />
                    <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
                      {detailProgress.completionPercent}%
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {detailProgress.completedCount} of{' '}
                    {detailProgress.totalMilestones} milestones completed
                  </p>
                </div>
              );
            })()}

            {project.evaluation && (
              <div className="pl-6 border-l border-slate-200">
                <p className="text-[11px] font-medium text-slate-500">
                  Final Score
                </p>
                <p className="font-mono text-2xl font-bold tabular-nums text-[#16A34A]">
                  {project.evaluation.totalWeightedScore.toFixed(1)}%
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Workspace Tabs */}
        <div className="mt-6 pt-4 border-t border-slate-200 flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'proposal', label: 'Proposal & Supervisor' },
            {
              id: 'milestones',
              label: `Milestones & Documents (${project.milestones.length})`,
            },
            {
              id: 'feedback',
              label: `Feedback (${project.feedback.length})`,
            },
            { id: 'viva_eval', label: 'Viva & Weighted Evaluation' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as WorkspaceTab)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#1E3A8A] text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: PROPOSAL & SUPERVISOR */}
      {activeTab === 'proposal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Project Proposal Record
              </h2>
              {canEditProposal && !editingProposal && (
                <button
                  onClick={() => setEditingProposal(true)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
                >
                  {project.proposalStatus === 'rejected'
                    ? 'Revise & Resubmit'
                    : 'Edit Proposal'}
                </button>
              )}
            </div>

            {project.reviewNotes && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-md">
                <p className="text-xs font-semibold text-slate-900 mb-1">
                  Committee Review Notes
                </p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {project.reviewNotes}
                </p>
              </div>
            )}

            {editingProposal ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Title
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Domain
                    </label>
                    <input
                      type="text"
                      value={domain}
                      onChange={(e) => setDomain(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Abstract
                  </label>
                  <textarea
                    rows={3}
                    value={abstract}
                    onChange={(e) => setAbstract(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Problem Statement
                  </label>
                  <textarea
                    rows={3}
                    value={problemStatement}
                    onChange={(e) => setProblemStatement(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Objectives
                  </label>
                  <textarea
                    rows={3}
                    value={objectives}
                    onChange={(e) => setObjectives(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Methodology
                  </label>
                  <textarea
                    rows={3}
                    value={methodology}
                    onChange={(e) => setMethodology(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    onClick={() => setEditingProposal(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={savingProposal}
                    onClick={() => handleSaveProposal(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-800 border border-slate-300 rounded-md cursor-pointer"
                  >
                    Save Draft
                  </button>
                  <button
                    disabled={savingProposal}
                    onClick={() => handleSaveProposal(true)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
                  >
                    {project.proposalStatus === 'rejected'
                      ? `Resubmit as v${project.proposalVersion + 1}`
                      : 'Submit Proposal'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5 text-sm">
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 mb-1">
                    Abstract
                  </h3>
                  <p className="text-slate-800 leading-relaxed whitespace-pre-line">
                    {project.abstract}
                  </p>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 mb-1">
                    Problem Statement
                  </h3>
                  <p className="text-slate-800 leading-relaxed whitespace-pre-line">
                    {project.problemStatement}
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-500 mb-1">
                      Objectives
                    </h3>
                    <p className="text-slate-800 leading-relaxed whitespace-pre-line">
                      {project.objectives}
                    </p>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-slate-500 mb-1">
                      Methodology
                    </h3>
                    <p className="text-slate-800 leading-relaxed whitespace-pre-line">
                      {project.methodology}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 space-y-6">
            {/* Admin Proposal Review & Supervisor Assignment */}
            {isAdmin && (
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Administrator Governance
                </h3>

                {project.proposalStatus !== 'approved' && (
                  <div className="space-y-3 pb-4 border-b border-slate-200">
                    <label className="block text-xs font-medium text-slate-700">
                      Committee Review Notes
                    </label>
                    <textarea
                      rows={3}
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="Enter approval remarks or required revision details..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                    />
                    <div className="flex flex-wrap gap-2">
                      {project.proposalStatus === 'submitted' && (
                        <button
                          onClick={() => handleAdminReview('start_review')}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          Mark Under Review
                        </button>
                      )}
                      <button
                        onClick={() => handleAdminReview('approve')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-md cursor-pointer"
                      >
                        Approve Proposal
                      </button>
                      <button
                        onClick={() => handleAdminReview('reject')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-md cursor-pointer"
                      >
                        Reject & Request Revision
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <UserCheck className="w-4 h-4 text-slate-600" />
                    <h4 className="text-xs font-semibold text-slate-900">
                      Supervisor Assignment
                    </h4>
                  </div>

                  {project.proposalStatus !== 'approved' ? (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs text-slate-600 flex items-start gap-2">
                      <Lock className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                      <span>
                        A supervisor can only be assigned after the proposal is Approved.
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <select
                        value={selectedSupervisorId}
                        onChange={(e) =>
                          setSelectedSupervisorId(Number(e.target.value))
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        {supervisors.map((sup) => (
                          <option key={sup.id} value={sup.id}>
                            {sup.name} ({sup.department})
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={handleAssignSupervisor}
                        className="w-full py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
                      >
                        {project.supervisorId
                          ? 'Reassign Supervisor'
                          : 'Assign Supervisor'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Proposal Revision Audit History */}
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900 pb-3 border-b border-slate-200">
                Submission & Revision History
              </h3>
              <div className="divide-y divide-slate-100 mt-2">
                {project.revisions.map((rev) => (
                  <div key={rev.id} className="py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        v{rev.version}
                      </span>
                      <StatusLabel status={rev.statusAtEvent} />
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{rev.actorName}</p>
                    {rev.reviewNotes && (
                      <p className="text-xs text-slate-500 mt-1 italic">
                        "{rev.reviewNotes}"
                      </p>
                    )}
                    <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-1">
                      {new Date(rev.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MILESTONES & VERSIONED DOCUMENTS */}
      {activeTab === 'milestones' && (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {project.milestones.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                Milestones not yet initialized
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Project milestones are automatically generated from the institution template once the proposal is approved.
              </p>
            </div>
          ) : (
            project.milestones.map((m) => (
              <div key={m.id} className="p-6 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        {String(m.orderIndex).padStart(2, '0')}.
                      </span>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {m.name}
                      </h3>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="text-xs text-slate-500">
                        {m.isCore ? 'Core Requirement' : 'Optional'}
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <StatusLabel status={m.status} overdue={m.isOverdue} />
                    </div>
                    <p className="text-xs text-slate-600">{m.description}</p>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <span className="text-xs text-slate-500 font-mono tabular-nums">
                        Due: {new Date(m.dueDate).toLocaleDateString()}
                      </span>
                      {canReviewOrEvaluate && (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="date"
                            value={
                              editingDueDate[m.id] ??
                              new Date(m.dueDate).toISOString().slice(0, 10)
                            }
                            onChange={(e) =>
                              setEditingDueDate((prev) => ({
                                ...prev,
                                [m.id]: e.target.value,
                              }))
                            }
                            className="px-2 py-0.5 text-[11px] font-mono border border-slate-200 rounded"
                          />
                          {editingDueDate[m.id] && (
                            <button
                              onClick={() => handleUpdateDueDate(m.id)}
                              className="px-2 py-0.5 text-[11px] font-medium text-[#1E3A8A] border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                            >
                              Save Date
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Role-gated Milestone Status Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isTeamMember && m.status !== 'completed' && (
                      <>
                        {m.status !== 'in_progress' && (
                          <button
                            onClick={() => handleMilestoneStatus(m.id, 'in_progress')}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                          >
                            Mark In Progress
                          </button>
                        )}
                        {m.status !== 'submitted' && (
                          <button
                            onClick={() => handleMilestoneStatus(m.id, 'submitted')}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
                          >
                            Submit for Review
                          </button>
                        )}
                      </>
                    )}

                    {canReviewOrEvaluate && (
                      <>
                        {m.status !== 'revision_requested' && (
                          <button
                            onClick={() =>
                              handleMilestoneStatus(m.id, 'revision_requested')
                            }
                            className="px-3 py-1.5 text-xs font-medium text-[#D97706] border border-amber-300 rounded-md hover:bg-amber-50 cursor-pointer"
                          >
                            Request Revision
                          </button>
                        )}
                        {m.status !== 'completed' && (
                          <button
                            onClick={() => handleMilestoneStatus(m.id, 'completed')}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-md inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Mark Complete</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Versioned Documents Area */}
                <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        Deliverable Version History ({m.documents.length})
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Allowed: PDF, DOCX, PPTX, XLSX, ZIP, PNG, JPG, TXT, MD · Max 10 MB · Private access
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Version note (optional)"
                        value={uploadNotes[m.id] || ''}
                        onChange={(e) =>
                          setUploadNotes((prev) => ({
                            ...prev,
                            [m.id]: e.target.value,
                          }))
                        }
                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-40"
                      />
                      <label className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingMilestoneId === m.id ? 'Uploading...' : 'Upload File'}
                        </span>
                        <input
                          type="file"
                          className="hidden"
                          disabled={uploadingMilestoneId === m.id}
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            handleFileUpload(m.id, file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  {m.documents.length > 0 && (
                    <div className="divide-y divide-slate-200 border-t border-slate-200 pt-2">
                      {m.documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="py-2 flex items-center justify-between gap-4 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">
                                <span className="font-mono text-[#1E3A8A] mr-1.5">
                                  v{doc.versionNumber}
                                </span>
                                {doc.originalName}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {doc.uploadedByName} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {(doc.sizeBytes / 1024).toFixed(1)} KB
                                </span>{' '}
                                ·{' '}
                                <span className="font-mono tabular-nums">
                                  {new Date(doc.createdAt).toLocaleString()}
                                </span>
                                {doc.notes ? ` · ${doc.notes}` : ''}
                              </p>
                            </div>
                          </div>
                          <button
                            onClick={() => handleDownload(doc.id, doc.originalName)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: FEEDBACK */}
      {activeTab === 'feedback' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 pb-4 border-b border-slate-200">
              Review & Feedback Log
            </h2>
            {project.feedback.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No feedback entries have been recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-200">
                {project.feedback.map((entry) => {
                  const linkedMilestone = project.milestones.find(
                    (m) => m.id === entry.milestoneId
                  );
                  return (
                    <div key={entry.id} className="py-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900">
                          {entry.authorName}{' '}
                          <span className="font-normal text-slate-500">
                            ({entry.authorRole})
                          </span>
                        </p>
                        <StatusLabel status={entry.decision} />
                      </div>
                      {linkedMilestone && (
                        <p className="text-[11px] font-medium text-[#1E3A8A]">
                          Milestone: {linkedMilestone.name}
                        </p>
                      )}
                      <p className="text-sm text-slate-700 leading-relaxed">
                        {entry.comment}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400">
                        {new Date(entry.createdAt).toLocaleString()}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-5">
            {canReviewOrEvaluate ? (
              <form
                onSubmit={handlePostFeedback}
                className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
              >
                <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
                  <MessageSquare className="w-4 h-4 text-[#1E3A8A]" />
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Issue Supervisor Feedback
                  </h3>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Linked Milestone (Optional)
                  </label>
                  <select
                    value={fbMilestoneId}
                    onChange={(e) => setFbMilestoneId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="">General Project Feedback</option>
                    {project.milestones.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.orderIndex}. {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Decision
                  </label>
                  <select
                    value={fbDecision}
                    onChange={(e) => setFbDecision(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="comment">Comment Only</option>
                    <option value="approved">Approve Milestone</option>
                    <option value="revision_requested">Request Revisions</option>
                    <option value="rejected">Reject Deliverable</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Comments & Action Items
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={fbComment}
                    onChange={(e) => setFbComment(e.target.value)}
                    placeholder="Provide structured review feedback for the student team..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>

                <button
                  type="submit"
                  disabled={postingFeedback}
                  className="w-full py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer disabled:opacity-60"
                >
                  {postingFeedback ? 'Posting...' : 'Post Feedback'}
                </button>
              </form>
            ) : (
              <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600">
                Only the assigned supervisor or an administrator can issue official milestone review decisions and feedback.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: VIVA & WEIGHTED EVALUATION */}
      {activeTab === 'viva_eval' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Viva Section */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#1E3A8A]" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Viva Defense Schedule
                </h2>
              </div>
              {project.viva && <StatusLabel status={project.viva.status} />}
            </div>

            {project.viva ? (
              <div className="space-y-3 text-sm bg-slate-50 border border-slate-200 rounded-md p-4">
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Date & Time
                  </p>
                  <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    {new Date(project.viva.scheduledAt).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Room / Venue
                  </p>
                  <p className="text-slate-800">{project.viva.room}</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Evaluation Panel
                  </p>
                  <p className="text-slate-800">{project.viva.evaluators}</p>
                </div>
                {project.viva.notes && (
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">Notes</p>
                    <p className="text-xs text-slate-600">{project.viva.notes}</p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No viva defense has been scheduled yet.
              </p>
            )}

            {isAdmin && (
              <form
                onSubmit={handleScheduleViva}
                className="pt-4 border-t border-slate-200 space-y-3"
              >
                <h3 className="text-xs font-semibold text-slate-900">
                  {project.viva ? 'Reschedule Viva' : 'Schedule Viva Defense'}
                </h3>

                {!project.progress.allCoreCompleted ? (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Viva scheduling is locked until all core milestones are marked Complete (currently {project.progress.completedMilestones}/{project.progress.totalMilestones}).
                    </span>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Date & Time
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={vivaDate}
                        onChange={(e) => setVivaDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Room / Venue
                      </label>
                      <input
                        type="text"
                        required
                        value={vivaRoom}
                        onChange={(e) => setVivaRoom(e.target.value)}
                        placeholder="e.g. Engineering Hall B-204"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Evaluators
                      </label>
                      <input
                        type="text"
                        required
                        value={vivaEvaluators}
                        onChange={(e) => setVivaEvaluators(e.target.value)}
                        placeholder="e.g. Dr. Vance, Prof. Thorne"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Instructions (Optional)
                      </label>
                      <input
                        type="text"
                        value={vivaNotes}
                        onChange={(e) => setVivaNotes(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingViva}
                      className="w-full py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer disabled:opacity-60"
                    >
                      {savingViva ? 'Scheduling...' : 'Save & Notify Team'}
                    </button>
                  </>
                )}
              </form>
            )}
          </div>

          {/* Weighted Evaluation Section */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Weighted Project Evaluation
                </h2>
                <p className="text-xs text-slate-500">
                  Auto-calculated from institutional criteria weights (sum = 100%).
                </p>
              </div>
              {project.evaluation && (
                <div className="text-right">
                  <p className="font-mono text-xl font-bold tabular-nums text-[#16A34A]">
                    {project.evaluation.totalWeightedScore.toFixed(2)}%
                  </p>
                  <p className="text-[11px] text-slate-500">
                    By {project.evaluation.evaluatorName}
                  </p>
                </div>
              )}
            </div>

            {project.evaluation && !canReviewOrEvaluate && (
              <div className="space-y-4">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2">Criterion</th>
                      <th className="py-2 text-right">Weight</th>
                      <th className="py-2 text-right">Score / 100</th>
                      <th className="py-2 text-right">Weighted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {project.evaluation.scores.map((s) => (
                      <tr key={s.criterionId}>
                        <td className="py-2.5 font-medium text-slate-900">
                          {s.name}
                          {s.comment && (
                            <p className="text-[11px] font-normal text-slate-500">
                              {s.comment}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-slate-600">
                          {s.weightPercent}%
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-slate-900">
                          {s.rawScore}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {s.weightedPoints.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700">
                  <span className="font-semibold">Overall Remarks: </span>
                  {project.evaluation.overallRemarks}
                </div>
              </div>
            )}

            {!project.evaluation && !canReviewOrEvaluate && (
              <p className="text-xs text-slate-500 py-6 text-center">
                Evaluation has not been submitted by the supervisor or committee yet.
              </p>
            )}

            {canReviewOrEvaluate && (
              <form onSubmit={handleSubmitEvaluation} className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2">Criterion</th>
                        <th className="py-2 text-right">Weight</th>
                        <th className="py-2 text-right w-24">Score (0–100)</th>
                        <th className="py-2 text-right w-20">Weighted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {criteria.map((c) => {
                        const raw = Number(evalScores[c.id] ?? 0);
                        const weighted = (raw * c.weightPercent) / 100;
                        return (
                          <tr key={c.id}>
                            <td className="py-2.5 pr-3">
                              <p className="font-medium text-slate-900">{c.name}</p>
                              <input
                                type="text"
                                placeholder="Criterion note (optional)"
                                value={evalComments[c.id] || ''}
                                onChange={(e) =>
                                  setEvalComments((prev) => ({
                                    ...prev,
                                    [c.id]: e.target.value,
                                  }))
                                }
                                className="mt-1 w-full px-2 py-1 text-[11px] border border-slate-200 rounded"
                              />
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {c.weightPercent}%
                            </td>
                            <td className="py-2.5 text-right">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                required
                                value={evalScores[c.id] ?? 0}
                                onChange={(e) =>
                                  setEvalScores((prev) => ({
                                    ...prev,
                                    [c.id]: Number(e.target.value),
                                  }))
                                }
                                className="w-20 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded"
                              />
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {weighted.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <span className="text-xs font-semibold text-slate-700">
                    Calculated Final Weighted Score
                  </span>
                  <span className="font-mono text-lg font-bold tabular-nums text-[#1E3A8A]">
                    {liveWeightedTotal.toFixed(2)} / 100
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Overall Evaluation Remarks
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={overallRemarks}
                    onChange={(e) => setOverallRemarks(e.target.value)}
                    placeholder="Summarize technical strengths, verification quality, and final standing..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingEval}
                  className="w-full py-2.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer disabled:opacity-60"
                >
                  {submittingEval
                    ? 'Saving Evaluation...'
                    : project.evaluation
                    ? 'Update Evaluation Score'
                    : 'Submit Official Evaluation'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
