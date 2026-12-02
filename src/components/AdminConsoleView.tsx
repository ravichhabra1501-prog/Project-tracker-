import { useEffect, useState } from 'react';
import { Download, Plus, Save, Trash2 } from 'lucide-react';
import type {
  AuditLogItem,
  EvaluationCriterion,
  MilestoneTemplate,
  ProjectDetail,
  SplmsUser,
  UserRole,
} from '../types/splms.ts';
import { apiRequest } from '../lib/api.ts';

interface AdminConsoleViewProps {
  users: SplmsUser[];
  templates: MilestoneTemplate[];
  criteria: EvaluationCriterion[];
  projects: ProjectDetail[];
  onRefresh: () => Promise<void>;
  onSelectProject: (projectId: number) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type AdminSubTab = 'templates' | 'criteria' | 'users' | 'reports';

export function AdminConsoleView({
  users,
  templates,
  criteria,
  projects,
  onRefresh,
  onSelectProject,
  onNotify,
}: AdminConsoleViewProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>('templates');

  // Milestone Template creation
  const [newTplName, setNewTplName] = useState('');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [newTplDays, setNewTplDays] = useState(14);
  const [newTplCore, setNewTplCore] = useState(true);

  // Evaluation Criteria local editor
  const [editableCriteria, setEditableCriteria] = useState<
    Array<{ name: string; description: string; weightPercent: number }>
  >([]);
  const [savingCriteria, setSavingCriteria] = useState(false);

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    setEditableCriteria(
      criteria.map((c) => ({
        name: c.name,
        description: c.description,
        weightPercent: c.weightPercent,
      }))
    );
  }, [criteria]);

  useEffect(() => {
    if (subTab === 'reports') {
      loadAuditLogs();
    }
  }, [subTab]);

  const loadAuditLogs = async () => {
    setLoadingLogs(true);
    try {
      const data = await apiRequest<{ logs: AuditLogItem[] }>(
        '/api/reports/audit-logs'
      );
      setAuditLogs(data.logs);
    } catch (err: any) {
      onNotify(err.message || 'Failed to load audit logs.', true);
    } finally {
      setLoadingLogs(false);
    }
  };

  const handleAddTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/milestones/templates', {
        method: 'POST',
        body: JSON.stringify({
          name: newTplName,
          description: newTplDesc,
          defaultDueDays: Number(newTplDays),
          orderIndex: templates.length + 1,
          isCore: newTplCore,
        }),
      });
      setNewTplName('');
      setNewTplDesc('');
      setNewTplDays(14);
      await onRefresh();
      onNotify('Milestone template added.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to add template.', true);
    }
  };

  const handleDeleteTemplate = async (id: number) => {
    try {
      await apiRequest(`/api/milestones/templates/${id}`, { method: 'DELETE' });
      await onRefresh();
      onNotify('Milestone template deleted.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to delete template.', true);
    }
  };

  const weightSum = editableCriteria.reduce(
    (sum, c) => sum + (Number(c.weightPercent) || 0),
    0
  );

  const handleSaveCriteria = async () => {
    if (weightSum !== 100) {
      onNotify(`Weights must sum to exactly 100% (currently ${weightSum}%).`, true);
      return;
    }
    setSavingCriteria(true);
    try {
      await apiRequest('/api/evaluations/criteria', {
        method: 'PUT',
        body: JSON.stringify({ criteria: editableCriteria }),
      });
      await onRefresh();
      onNotify('Evaluation rubric weights saved.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to update evaluation criteria.', true);
    } finally {
      setSavingCriteria(false);
    }
  };

  const handleRoleChange = async (userId: number, role: UserRole) => {
    try {
      await apiRequest(`/api/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await onRefresh();
      onNotify('User role updated.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to update user role.', true);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Project ID',
      'Project Title',
      'Team',
      'Cohort',
      'Proposal Status',
      'Version',
      'Supervisor',
      'Milestones Completed',
      'Total Milestones',
      'Completion %',
      'Overdue Milestones',
      'Viva Date',
      'Final Score %',
    ];
    const rows = projects.map((p) => [
      p.id,
      `"${p.title.replace(/"/g, '""')}"`,
      `"${(p.team?.name ?? '').replace(/"/g, '""')}"`,
      `"${(p.team?.cohort ?? '').replace(/"/g, '""')}"`,
      p.proposalStatus,
      p.proposalVersion,
      `"${(p.supervisor?.name ?? 'Unassigned').replace(/"/g, '""')}"`,
      p.progress.completedMilestones,
      p.progress.totalMilestones,
      p.progress.completionPercent,
      p.progress.overdueCount,
      p.viva ? new Date(p.viva.scheduledAt).toISOString() : '',
      p.evaluation ? p.evaluation.totalWeightedScore.toFixed(2) : '',
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `splms_semester_report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const filteredLogs = auditLogs.filter((l) => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      l.actorEmail.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.summary.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-2 flex items-center gap-1 overflow-x-auto">
        {[
          { id: 'templates', label: 'Milestone Templates' },
          { id: 'criteria', label: 'Evaluation Weights (100%)' },
          { id: 'users', label: `User Roles (${users.length})` },
          { id: 'reports', label: 'Reports & Audit Trail' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSubTab(tab.id as AdminSubTab)}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === tab.id
                ? 'bg-[#1E3A8A] text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: MILESTONE TEMPLATES */}
      {subTab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Institutional Milestone Template
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Applied automatically whenever a project proposal is approved.
              </p>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-5">#</th>
                  <th className="py-2.5 px-4">Milestone</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4 text-right">Due Offset</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {templates.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-3 px-5 font-mono tabular-nums text-slate-500">
                      {t.orderIndex}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{t.name}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {t.description}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {t.isCore ? 'Core (Viva Gate)' : 'Optional'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      +{t.defaultDueDays}d
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        onClick={() => handleDeleteTemplate(t.id)}
                        className="p-1.5 text-slate-400 hover:text-[#DC2626] rounded hover:bg-red-50 cursor-pointer"
                        title="Remove template"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={handleAddTemplate}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4 h-fit"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900 pb-3 border-b border-slate-200">
              Add Template Stage
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Milestone Name
              </label>
              <input
                type="text"
                required
                value={newTplName}
                onChange={(e) => setNewTplName(e.target.value)}
                placeholder="e.g. Security Audit"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={3}
                required
                value={newTplDesc}
                onChange={(e) => setNewTplDesc(e.target.value)}
                placeholder="Deliverables and acceptance expectations..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Days After Approval
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={newTplDays}
                  onChange={(e) => setNewTplDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newTplCore}
                    onChange={(e) => setNewTplCore(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Core Viva Gate</span>
                </label>
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Milestone Stage</span>
            </button>
          </form>
        </div>
      )}

      {/* SUB-TAB 2: EVALUATION WEIGHTS */}
      {subTab === 'criteria' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Weighted Evaluation Rubric
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure assessment criteria. Total weight must equal exactly 100%.
              </p>
            </div>
            <div className="flex items-center gap-4">
              <span
                className={`font-mono text-sm font-bold tabular-nums ${
                  weightSum === 100 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                }`}
              >
                Total: {weightSum}%
              </span>
              <button
                onClick={handleSaveCriteria}
                disabled={savingCriteria || weightSum !== 100}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingCriteria ? 'Saving...' : 'Save Rubric'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {editableCriteria.map((c, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center p-3 bg-slate-50 border border-slate-200 rounded-md"
              >
                <div className="md:col-span-3">
                  <input
                    type="text"
                    value={c.name}
                    onChange={(e) =>
                      setEditableCriteria((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, name: e.target.value } : item
                        )
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded"
                  />
                </div>
                <div className="md:col-span-6">
                  <input
                    type="text"
                    value={c.description}
                    onChange={(e) =>
                      setEditableCriteria((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, description: e.target.value }
                            : item
                        )
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                  />
                </div>
                <div className="md:col-span-2 flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={c.weightPercent}
                    onChange={(e) =>
                      setEditableCriteria((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, weightPercent: Number(e.target.value) }
                            : item
                        )
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded"
                  />
                  <span className="text-xs text-slate-500">%</span>
                </div>
                <div className="md:col-span-1 text-right">
                  {editableCriteria.length > 1 && (
                    <button
                      onClick={() =>
                        setEditableCriteria((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="p-1.5 text-slate-400 hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button
            onClick={() =>
              setEditableCriteria((prev) => [
                ...prev,
                { name: 'New Criterion', description: 'Assessment rubric', weightPercent: 0 },
              ])
            }
            className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Criterion</span>
          </button>
        </div>
      )}

      {/* SUB-TAB 3: USER DIRECTORY & ROLES */}
      {subTab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Institutional User Directory & RBAC Roles
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Database-level roles enforced across all Express API endpoints.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-5">User</th>
                  <th className="py-2.5 px-4">Academic ID</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-5 text-right">Assigned Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="py-3 px-5">
                      <p className="font-medium text-slate-900">{u.name}</p>
                      <p className="text-[11px] text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {u.academicId || '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{u.department}</td>
                    <td className="py-3 px-5 text-right">
                      <select
                        value={u.role}
                        onChange={(e) =>
                          handleRoleChange(u.id, e.target.value as UserRole)
                        }
                        className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded font-medium"
                      >
                        <option value="student">Student</option>
                        <option value="supervisor">Supervisor</option>
                        <option value="admin">Administrator</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: REPORTS & AUDIT TRAIL */}
      {subTab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Semester Progress & Evaluation Report
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Consolidated academic summary across all {projects.length} project records.
              </p>
            </div>
            <button
              onClick={handleExportCsv}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV Report</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Academic Audit Trail
                </h3>
                <p className="text-xs text-slate-500">
                  Immutable log of proposals, milestone completions, document uploads, and evaluations.
                </p>
              </div>
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter audit log..."
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-56"
              />
            </div>

            {loadingLogs ? (
              <div className="p-6 text-xs text-slate-500">Loading audit logs...</div>
            ) : (
              <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-5">Timestamp</th>
                      <th className="py-2.5 px-4">Actor</th>
                      <th className="py-2.5 px-4">Action</th>
                      <th className="py-2.5 px-5">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredLogs.map((log) => (
                      <tr
                        key={log.id}
                        onClick={() => {
                          if (log.entityType === 'project' && log.entityId) {
                            onSelectProject(log.entityId);
                          }
                        }}
                        className="hover:bg-slate-50"
                      >
                        <td className="py-2.5 px-5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {log.actorEmail}{' '}
                          <span className="text-slate-400">({log.actorRole})</span>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-[#1E3A8A]">
                          {log.action}
                        </td>
                        <td className="py-2.5 px-5 text-slate-800">{log.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
