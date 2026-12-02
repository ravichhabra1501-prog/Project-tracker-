import { useState } from 'react';
import { X } from 'lucide-react';
import type { ProjectDetail, TeamInfo } from '../types/splms.ts';
import { apiRequest } from '../lib/api.ts';

interface CreateProposalModalProps {
  open: boolean;
  teams: TeamInfo[];
  onClose: () => void;
  onCreated: (project: ProjectDetail) => void;
}

export function CreateProposalModal({
  open,
  teams,
  onClose,
  onCreated,
}: CreateProposalModalProps) {
  const availableTeams = teams.filter((t) => !t.project);
  const [teamId, setTeamId] = useState<number>(availableTeams[0]?.id ?? 0);
  const [title, setTitle] = useState('');
  const [domain, setDomain] = useState('Software Engineering');
  const [abstract, setAbstract] = useState('');
  const [problemStatement, setProblemStatement] = useState('');
  const [objectives, setObjectives] = useState('');
  const [methodology, setMethodology] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const selectedTeamId = teamId || availableTeams[0]?.id || 0;

  const handleSave = async (submitNow: boolean) => {
    if (!selectedTeamId) {
      setError('Create or join a team without an active proposal first.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ project: ProjectDetail }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          teamId: selectedTeamId,
          title,
          domain,
          abstract,
          problemStatement,
          objectives,
          methodology,
          submitNow,
        }),
      });
      onCreated(res.project);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create proposal.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl p-6 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              New Project Proposal
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Save as a draft for team review or submit directly to the academic committee.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {error && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          {availableTeams.length === 0 ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600">
              All your teams already have an active proposal record. Visit Teams to create a new team or edit your existing proposal for resubmission.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Project Team
                  </label>
                  <select
                    value={selectedTeamId}
                    onChange={(e) => setTeamId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                  >
                    {availableTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.cohort})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Domain / Track
                  </label>
                  <input
                    type="text"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="e.g. Distributed Systems"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Project Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Concise academic project title"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Abstract
                </label>
                <textarea
                  rows={2}
                  value={abstract}
                  onChange={(e) => setAbstract(e.target.value)}
                  placeholder="Summarize project goals, scope, and expected technical contribution."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Problem Statement
                </label>
                <textarea
                  rows={2}
                  value={problemStatement}
                  onChange={(e) => setProblemStatement(e.target.value)}
                  placeholder="Describe the core problem and limitations of current workflows."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Key Objectives
                  </label>
                  <textarea
                    rows={3}
                    value={objectives}
                    onChange={(e) => setObjectives(e.target.value)}
                    placeholder="List measurable deliverables and success criteria."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Methodology & Stack
                  </label>
                  <textarea
                    rows={3}
                    value={methodology}
                    onChange={(e) => setMethodology(e.target.value)}
                    placeholder="Outline engineering approach, architecture, and verification plan."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
              </div>
            </>
          )}

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            {availableTeams.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSave(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-800 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSave(true)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Submit Proposal'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
