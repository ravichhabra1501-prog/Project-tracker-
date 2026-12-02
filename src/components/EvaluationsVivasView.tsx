import { ArrowUpRight, Award, Calendar } from 'lucide-react';
import type { EvaluationCriterion, ProjectDetail } from '../types/splms.ts';
import { StatusLabel } from './StatusLabel.tsx';

interface EvaluationsVivasViewProps {
  projects: ProjectDetail[];
  criteria: EvaluationCriterion[];
  onSelectProject: (projectId: number) => void;
}

export function EvaluationsVivasView({
  projects,
  criteria,
  onSelectProject,
}: EvaluationsVivasViewProps) {
  return (
    <div className="space-y-8">
      {/* Rubric Summary */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#1E3A8A]" />
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Active Evaluation Weighting Rubric
            </h2>
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-[#16A34A]">
            Total Weight: {criteria.reduce((s, c) => s + c.weightPercent, 0)}%
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 pt-4">
          {criteria.map((c) => (
            <div key={c.id} className="border-l border-slate-200 pl-3 first:border-l-0 first:pl-0">
              <p className="text-xs font-medium text-slate-700 truncate" title={c.name}>
                {c.name}
              </p>
              <p className="font-mono text-lg font-bold tabular-nums text-slate-900 mt-0.5">
                {c.weightPercent}%
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Vivas & Evaluation Ledger */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-slate-600" />
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Viva Readiness & Final Scorecards
            </h2>
            <p className="text-xs text-slate-500">
              Vivas unlock automatically when 100% of core milestones are completed.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-2.5 px-5">Project & Team</th>
                <th className="py-2.5 px-4">Core Milestones</th>
                <th className="py-2.5 px-4">Viva Schedule</th>
                <th className="py-2.5 px-4">Venue & Panel</th>
                <th className="py-2.5 px-4 text-right">Weighted Score</th>
                <th className="py-2.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="py-3 px-5">
                    <p className="font-medium text-slate-900">{p.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {p.team?.name} · {p.supervisor?.name ?? 'No supervisor'}
                    </p>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                    {p.progress.completedMilestones}/{p.progress.totalMilestones}{' '}
                    ({p.progress.allCoreCompleted ? 'Ready' : 'In Progress'})
                  </td>
                  <td className="py-3 px-4">
                    {p.viva ? (
                      <div>
                        <StatusLabel status={p.viva.status} />
                        <p className="font-mono tabular-nums text-[11px] text-slate-600 mt-0.5">
                          {new Date(p.viva.scheduledAt).toLocaleString()}
                        </p>
                      </div>
                    ) : (
                      <span className="text-slate-400">Not scheduled</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    {p.viva ? (
                      <div>
                        <p className="font-medium text-slate-800">{p.viva.room}</p>
                        <p className="text-[11px] text-slate-500">{p.viva.evaluators}</p>
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                    {p.evaluation
                      ? `${p.evaluation.totalWeightedScore.toFixed(2)}%`
                      : 'Pending'}
                  </td>
                  <td className="py-3 px-5 text-right">
                    <button
                      onClick={() => onSelectProject(p.id)}
                      className="inline-flex items-center gap-1 font-medium text-[#1E3A8A] hover:underline cursor-pointer"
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
      </div>
    </div>
  );
}
