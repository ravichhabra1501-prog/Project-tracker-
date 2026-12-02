import { useMemo } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { ProjectDetail } from '../types/splms.ts';

interface ProjectStatusChartProps {
  projects: ProjectDetail[];
  activeFilter: string;
  onFilterStatus: (status: string) => void;
}

const STATUS_DEFINITIONS = [
  { key: 'draft', label: 'Draft', color: '#94A3B8' },
  { key: 'submitted', label: 'Submitted', color: '#1E3A8A' },
  { key: 'under_review', label: 'Under Review', color: '#D97706' },
  { key: 'approved', label: 'Approved', color: '#16A34A' },
  { key: 'rejected', label: 'Rejected', color: '#DC2626' },
] as const;

export function ProjectStatusChart({
  projects,
  activeFilter,
  onFilterStatus,
}: ProjectStatusChartProps) {
  const { chartData, allStatuses, total } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const def of STATUS_DEFINITIONS) {
      counts.set(def.key, 0);
    }
    for (const p of projects) {
      counts.set(p.proposalStatus, (counts.get(p.proposalStatus) ?? 0) + 1);
    }

    const totalCount = projects.length;
    const all = STATUS_DEFINITIONS.map((def) => {
      const count = counts.get(def.key) ?? 0;
      const percent = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
      return {
        ...def,
        count,
        percent,
      };
    });

    return {
      allStatuses: all,
      chartData: all.filter((item) => item.count > 0),
      total: totalCount,
    };
  }, [projects]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between min-w-0">
      <div className="flex items-center justify-between pb-3 border-b border-slate-200">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Project Status
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Distribution by current lifecycle stage
          </p>
        </div>
        {activeFilter !== 'all' && (
          <button
            type="button"
            onClick={() => onFilterStatus('all')}
            className="text-xs font-medium text-[#1E3A8A] hover:underline cursor-pointer whitespace-nowrap"
          >
            Reset filter
          </button>
        )}
      </div>

      {total === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500">
          No projects available to chart.
        </div>
      ) : (
        <div className="pt-4 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
          <div className="w-44 h-44 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="count"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  outerRadius={72}
                  innerRadius={38}
                  paddingAngle={2}
                  stroke="none"
                  onClick={(entry) => {
                    const key = (
                      entry as unknown as { payload?: { key?: string } }
                    )?.payload?.key;
                    if (key) {
                      onFilterStatus(activeFilter === key ? 'all' : key);
                    }
                  }}
                  className="cursor-pointer outline-none"
                >
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.key}
                      fill={entry.color}
                      opacity={
                        activeFilter === 'all' || activeFilter === entry.key
                          ? 1
                          : 0.35
                      }
                    />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload;
                    return (
                      <div className="bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs shadow-sm">
                        <p className="font-semibold text-slate-900">{item.label}</p>
                        <p className="text-slate-600 font-mono tabular-nums">
                          {item.count} project(s) · {item.percent}%
                        </p>
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="flex-1 w-full divide-y divide-slate-100">
            {allStatuses.map((item) => {
              const isSelected = activeFilter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onFilterStatus(isSelected ? 'all' : item.key)}
                  className={`w-full py-2 px-1.5 flex items-center justify-between gap-2 text-xs transition-colors rounded cursor-pointer ${
                    isSelected ? 'bg-slate-100 font-semibold' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2 text-slate-700 truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span>{item.label}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 shrink-0">
                    {item.count}{' '}
                    <span className="text-slate-400 font-normal">
                      ({item.percent}%)
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
