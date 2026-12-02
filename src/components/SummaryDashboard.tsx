import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ProjectDetail, SplmsUser } from '../types/splms.ts';

interface SummaryDashboardProps {
  user: SplmsUser;
  projects: ProjectDetail[];
  onFilterStatus?: (status: string) => void;
  onSelectProject?: (projectId: number) => void;
}

const STATUS_COLORS: Record<string, string> = {
  Approved: '#16A34A',
  Pending: '#1E3A8A',
  Rejected: '#DC2626',
  Draft: '#94A3B8',
};

export function SummaryDashboard({
  user,
  projects,
  onFilterStatus,
  onSelectProject,
}: SummaryDashboardProps) {
  const metrics = useMemo(() => {
    const totalProjects = projects.length;
    const approvedCount = projects.filter(
      (p) => p.proposalStatus === 'approved'
    ).length;
    const pendingApprovals = projects.filter((p) =>
      ['submitted', 'under_review'].includes(p.proposalStatus)
    ).length;
    const rejectedCount = projects.filter(
      (p) => p.proposalStatus === 'rejected'
    ).length;
    const draftCount = projects.filter(
      (p) => p.proposalStatus === 'draft'
    ).length;

    const now = Date.now();
    const upcomingVivas = projects.filter(
      (p) => p.viva !== null && new Date(p.viva.scheduledAt).getTime() >= now - 86400000
    );
    const readyForViva = projects.filter(
      (p) => p.progress.allCoreCompleted && p.viva === null
    ).length;
    const inProgressMilestones = projects.filter(
      (p) => p.proposalStatus === 'approved' && !p.progress.allCoreCompleted
    ).length;

    const overdueMilestones = projects.reduce(
      (sum, p) => sum + p.progress.overdueCount,
      0
    );

    const avgCompletion =
      totalProjects > 0
        ? Math.round(
            projects.reduce((sum, p) => sum + p.progress.completionPercent, 0) /
              totalProjects
          )
        : 0;

    const statusDistribution = [
      { name: 'Approved', value: approvedCount, filterKey: 'approved' },
      { name: 'Pending', value: pendingApprovals, filterKey: 'submitted' },
      { name: 'Rejected', value: rejectedCount, filterKey: 'rejected' },
      { name: 'Draft', value: draftCount, filterKey: 'draft' },
    ].filter((item) => item.value > 0);

    const milestoneProgressBars = projects.slice(0, 6).map((p) => ({
      projectId: p.id,
      name: p.team?.name ? p.team.name.replace(/^Team\s+/i, '') : `P${p.id}`,
      fullTitle: p.title,
      completion: p.progress.completionPercent,
      overdue: p.progress.overdueCount,
      status: p.proposalStatus,
    }));

    const vivaPipelineData = [
      { stage: 'Scheduled', count: upcomingVivas.length, fill: '#16A34A' },
      { stage: 'Core Ready', count: readyForViva, fill: '#1E3A8A' },
      { stage: 'In Progress', count: inProgressMilestones, fill: '#D97706' },
    ];

    const nextViva = upcomingVivas
      .slice()
      .sort(
        (a, b) =>
          new Date(a.viva!.scheduledAt).getTime() -
          new Date(b.viva!.scheduledAt).getTime()
      )[0];

    return {
      totalProjects,
      approvedCount,
      pendingApprovals,
      overdueMilestones,
      avgCompletion,
      upcomingVivaCount: upcomingVivas.length,
      readyForViva,
      nextViva,
      statusDistribution,
      milestoneProgressBars,
      vivaPipelineData,
    };
  }, [projects]);

  return (
    <section aria-label="Project Summary Metrics" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Card 1: Total Projects (Proposal Lifecycle Donut) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between min-w-0">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {user.role === 'student'
                ? 'Total Projects'
                : user.role === 'supervisor'
                ? 'Total Projects Supervised'
                : 'Total Projects'}
            </p>
            <p className="font-display text-3xl font-bold text-slate-900 tabular-nums mt-1">
              {metrics.totalProjects}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-500">Avg. Completion</p>
            <p className="font-mono text-sm font-semibold text-[#1E3A8A] tabular-nums mt-0.5">
              {metrics.avgCompletion}%
            </p>
          </div>
        </div>

        <div className="h-40 w-full mt-3 flex items-center gap-4">
          {metrics.statusDistribution.length === 0 ? (
            <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
              No project records yet
            </div>
          ) : (
            <>
              <div className="w-36 h-36 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics.statusDistribution}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={36}
                      outerRadius={56}
                      paddingAngle={2}
                      stroke="none"
                      onClick={(entry) => {
                        const filterKey = (entry as unknown as { payload?: { filterKey?: string } })?.payload?.filterKey;
                        if (onFilterStatus && filterKey) {
                          onFilterStatus(filterKey);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      {metrics.statusDistribution.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={STATUS_COLORS[entry.name] || '#64748B'}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const item = payload[0];
                        return (
                          <div className="bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs shadow-sm">
                            <span className="font-medium text-slate-900">
                              {item.name}:{' '}
                            </span>
                            <span className="font-mono tabular-nums font-semibold">
                              {item.value}
                            </span>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="flex-1 space-y-2 min-w-0">
                {metrics.statusDistribution.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => onFilterStatus?.(item.filterKey)}
                    className="w-full flex items-center justify-between text-xs hover:bg-slate-50 px-1.5 py-1 rounded transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 text-slate-700 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{
                          backgroundColor: STATUS_COLORS[item.name] || '#64748B',
                        }}
                      />
                      <span>{item.name}</span>
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {item.value}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Card 2: Pending Approvals & Milestone Progress */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between min-w-0">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <p className="text-xs font-medium text-slate-500">Pending Approvals</p>
            <p className="font-display text-3xl font-bold text-slate-900 tabular-nums mt-1">
              {metrics.pendingApprovals}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-500">Overdue Milestones</p>
            <p
              className={`font-mono text-sm font-semibold tabular-nums mt-0.5 ${
                metrics.overdueMilestones > 0 ? 'text-[#DC2626]' : 'text-slate-700'
              }`}
            >
              {metrics.overdueMilestones}
            </p>
          </div>
        </div>

        <div className="h-40 w-full mt-3">
          {metrics.milestoneProgressBars.length === 0 ? (
            <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
              No milestone progress available
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.milestoneProgressBars}
                margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
              >
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 10, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F8FAFC' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const data = payload[0].payload;
                    return (
                      <div className="bg-white border border-slate-200 rounded-md px-3 py-2 text-xs shadow-sm max-w-[210px]">
                        <p className="font-semibold text-slate-900 truncate">
                          {data.fullTitle}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          Completion:{' '}
                          <span className="font-mono tabular-nums font-semibold">
                            {data.completion}%
                          </span>
                        </p>
                        {data.overdue > 0 && (
                          <p className="text-[#DC2626] font-mono tabular-nums">
                            {data.overdue} overdue milestone(s)
                          </p>
                        )}
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="completion"
                  radius={[3, 3, 0, 0]}
                  barSize={24}
                  onClick={(entry) => {
                    const projectId = (entry as unknown as { payload?: { projectId?: number } })?.payload?.projectId;
                    if (onSelectProject && projectId) {
                      onSelectProject(projectId);
                    }
                  }}
                  className="cursor-pointer"
                >
                  {metrics.milestoneProgressBars.map((entry) => (
                    <Cell
                      key={entry.projectId}
                      fill={
                        entry.overdue > 0
                          ? '#DC2626'
                          : entry.completion === 100
                          ? '#16A34A'
                          : '#1E3A8A'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Card 3: Upcoming Viva Sessions */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between min-w-0">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Upcoming Viva Sessions
            </p>
            <p className="font-display text-3xl font-bold text-slate-900 tabular-nums mt-1">
              {metrics.upcomingVivaCount}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-500">Core-Ready</p>
            <p className="font-mono text-sm font-semibold text-[#16A34A] tabular-nums mt-0.5">
              {metrics.readyForViva} awaiting slot
            </p>
          </div>
        </div>

        <div className="h-40 w-full mt-3 flex flex-col justify-between">
          <div className="h-28 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.vivaPipelineData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
              >
                <XAxis
                  type="number"
                  allowDecimals={false}
                  hide
                />
                <YAxis
                  type="category"
                  dataKey="stage"
                  width={76}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F8FAFC' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload;
                    return (
                      <div className="bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs shadow-sm">
                        <span className="font-medium text-slate-900">
                          {item.stage}:{' '}
                        </span>
                        <span className="font-mono tabular-nums font-semibold">
                          {item.count} project(s)
                        </span>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="count" radius={[0, 3, 3, 0]} barSize={16}>
                  {metrics.vivaPipelineData.map((entry) => (
                    <Cell key={entry.stage} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
            {metrics.nextViva ? (
              <>
                <span className="text-slate-600 truncate">
                  Next: {metrics.nextViva.team?.name} · {metrics.nextViva.viva?.room}
                </span>
                <span className="font-mono tabular-nums text-slate-800 shrink-0">
                  {new Date(metrics.nextViva.viva!.scheduledAt).toLocaleDateString()}
                </span>
              </>
            ) : (
              <span className="text-slate-500">
                Vivas unlock once all core milestones are complete
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
