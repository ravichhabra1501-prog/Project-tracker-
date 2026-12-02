import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  MessageSquare,
  Search,
  Users,
} from 'lucide-react';
import type {
  ProjectDetail,
  SplmsUser,
  TeamInvitation,
} from '../types/splms.ts';
import { StatusLabel } from './StatusLabel.tsx';
import { SummaryDashboard } from './SummaryDashboard.tsx';
import { ProjectStatusChart } from './ProjectStatusChart.tsx';
import { ActivityFeed } from './ActivityFeed.tsx';

interface OverviewDashboardProps {
  user: SplmsUser;
  projects: ProjectDetail[];
  myInvitations: TeamInvitation[];
  loading: boolean;
  onSelectProject: (projectId: number) => void;
  onRespondInvitation: (invitationId: number, decision: 'accept' | 'decline') => Promise<void>;
  onOpenNewProposal: () => void;
  onGoToTeams: () => void;
}

export function OverviewDashboard({
  user,
  projects,
  myInvitations,
  loading,
  onSelectProject,
  onRespondInvitation,
  onOpenNewProposal,
  onGoToTeams,
}: OverviewDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      const matchesStatus =
        statusFilter === 'all' ? true : p.proposalStatus === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.team?.name.toLowerCase().includes(q) ?? false) ||
        (p.supervisor?.name.toLowerCase().includes(q) ?? false) ||
        p.domain.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [projects, searchQuery, statusFilter]);

  const recentFeedback = useMemo(() => {
    return projects
      .flatMap((p) =>
        p.feedback.map((f) => ({
          ...f,
          projectTitle: p.title,
          projectId: p.id,
        }))
      )
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .slice(0, 4);
  }, [projects]);

  const scheduledVivas = useMemo(() => {
    return projects
      .filter((p) => p.viva !== null)
      .map((p) => ({
        projectId: p.id,
        title: p.title,
        teamName: p.team?.name ?? 'Team',
        viva: p.viva!,
      }))
      .slice(0, 4);
  }, [projects]);

  return (
    <div className="space-y-8">
      {/* Pending Team Invitations */}
      {myInvitations.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#1E3A8A]" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Pending Team Invitations
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {myInvitations.length} pending
            </span>
          </div>
          <div className="divide-y divide-slate-200">
            {myInvitations.map((inv) => (
              <div
                key={inv.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {inv.teamName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {inv.cohort} · Invited by {inv.invitedByName}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => onRespondInvitation(inv.id, 'decline')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    Decline
                  </button>
                  <button
                    onClick={() => onRespondInvitation(inv.id, 'accept')}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer whitespace-nowrap"
                  >
                    Accept Invitation
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Visual Summary Metrics (Recharts) */}
      <SummaryDashboard
        user={user}
        projects={projects}
        onFilterStatus={(status) => setStatusFilter(status)}
        onSelectProject={onSelectProject}
      />

      {/* Main Projects Data Table */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Project Directory
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a project row to inspect milestones, deliverables, feedback, and evaluations.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, team, supervisor..."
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

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-11 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-800">
              No matching projects found
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              {user.role === 'student'
                ? 'Form or join a project team, then submit your capstone proposal to initialize milestones.'
                : 'No projects match your current filter criteria.'}
            </p>
            {user.role === 'student' && (
              <div className="mt-4 flex items-center justify-center gap-3">
                <button
                  onClick={onGoToTeams}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Manage Teams
                </button>
                <button
                  onClick={onOpenNewProposal}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
                >
                  Create Proposal
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-5">Project & Team</th>
                  <th className="py-2.5 px-4">Proposal</th>
                  <th className="py-2.5 px-4">Supervisor</th>
                  <th className="py-2.5 px-4 text-right">Progress</th>
                  <th className="py-2.5 px-4 text-right">Score</th>
                  <th className="py-2.5 px-5 text-right">Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredProjects.map((project) => (
                  <tr
                    key={project.id}
                    onClick={() => onSelectProject(project.id)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-5">
                      <p className="font-medium text-slate-900">{project.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {project.team?.name ?? 'Unassigned'} · {project.domain} · v
                        {project.proposalVersion}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={project.proposalStatus} />
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {project.supervisor ? (
                        <span>{project.supervisor.name}</span>
                      ) : (
                        <span className="text-slate-400">Not assigned</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2 justify-end">
                        <div
                          role="progressbar"
                          aria-valuenow={project.progress.completionPercent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${project.title} completion`}
                          className="w-20 h-2 bg-slate-100 rounded-full overflow-hidden"
                        >
                          <div
                            className={`h-full rounded-full transition-[width,background-color] duration-500 ease-out motion-reduce:transition-none ${
                              project.progress.overdueCount > 0
                                ? 'bg-[#DC2626]'
                                : project.progress.completionPercent === 100
                                ? 'bg-[#16A34A]'
                                : 'bg-[#1E3A8A]'
                            }`}
                            style={{ width: `${project.progress.completionPercent}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs tabular-nums text-slate-700 w-9 text-right">
                          {project.progress.completionPercent}%
                        </span>
                      </div>
                      {project.progress.overdueCount > 0 && (
                        <p className="text-[11px] text-[#DC2626] font-medium tabular-nums mt-0.5">
                          {project.progress.overdueCount} overdue
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                      {project.evaluation
                        ? `${project.evaluation.totalWeightedScore.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectProject(project.id);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Project Status Distribution & Chronological Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5">
          <ProjectStatusChart
            projects={projects}
            activeFilter={statusFilter}
            onFilterStatus={(status) => setStatusFilter(status)}
          />
        </div>
        <div className="lg:col-span-7">
          <ActivityFeed
            projects={projects}
            onSelectProject={onSelectProject}
          />
        </div>
      </div>

      {/* Recent Feedback & Scheduled Vivas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-slate-600" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Recent Supervisor Feedback
              </h3>
            </div>
          </div>
          {recentFeedback.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No supervisor feedback posted yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {recentFeedback.map((item) => (
                <div key={item.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      onClick={() => onSelectProject(item.projectId)}
                      className="text-xs font-semibold text-slate-900 hover:text-[#1E3A8A] text-left cursor-pointer"
                    >
                      {item.projectTitle}
                    </button>
                    <StatusLabel status={item.decision} />
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {item.comment}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {item.authorName} ·{' '}
                    <span className="font-mono tabular-nums">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-600" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Viva Defense Schedule
              </h3>
            </div>
          </div>
          {scheduledVivas.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No viva sessions scheduled yet. Vivas unlock once all core milestones are complete.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {scheduledVivas.map((item) => (
                <div
                  key={item.projectId}
                  onClick={() => onSelectProject(item.projectId)}
                  className="py-3 flex items-start justify-between gap-4 cursor-pointer hover:bg-slate-50 -mx-2 px-2 rounded"
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {item.teamName} · {item.viva.room}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Panel: {item.viva.evaluators}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusLabel status={item.viva.status} />
                    <p className="text-[11px] font-mono tabular-nums text-slate-600 mt-1">
                      {new Date(item.viva.scheduledAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
