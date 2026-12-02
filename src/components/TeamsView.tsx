import { useState } from 'react';
import { Crown, Mail, Plus, UserMinus, UserPlus, Users } from 'lucide-react';
import type { SplmsUser, TeamInfo, TeamInvitation } from '../types/splms.ts';
import { apiRequest } from '../lib/api.ts';

interface TeamsViewProps {
  user: SplmsUser;
  teams: TeamInfo[];
  myInvitations: TeamInvitation[];
  directory: SplmsUser[];
  onRefresh: () => Promise<void>;
  onSelectProject: (projectId: number) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function TeamsView({
  user,
  teams,
  myInvitations,
  directory,
  onRefresh,
  onSelectProject,
  onNotify,
}: TeamsViewProps) {
  const [newTeamName, setNewTeamName] = useState('');
  const [newCohort, setNewCohort] = useState('Fall 2026');
  const [creating, setCreating] = useState(false);

  const [inviteEmails, setInviteEmails] = useState<Record<number, string>>({});
  const [adminAddUserId, setAdminAddUserId] = useState<Record<number, number>>({});

  const canCreateTeam = user.role === 'student' || user.role === 'admin';
  const studentDirectory = directory.filter((u) => u.role === 'student');

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    setCreating(true);
    try {
      await apiRequest('/api/teams', {
        method: 'POST',
        body: JSON.stringify({ name: newTeamName, cohort: newCohort }),
      });
      setNewTeamName('');
      await onRefresh();
      onNotify('Team created successfully.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to create team.', true);
    } finally {
      setCreating(false);
    }
  };

  const handleInvite = async (teamId: number) => {
    const email = (inviteEmails[teamId] || '').trim();
    if (!email) return;
    try {
      await apiRequest(`/api/teams/${teamId}/invite`, {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setInviteEmails((prev) => ({ ...prev, [teamId]: '' }));
      await onRefresh();
      onNotify(`Invitation sent to ${email}.`);
    } catch (err: any) {
      onNotify(err.message || 'Failed to send invitation.', true);
    }
  };

  const handleRespond = async (invitationId: number, decision: 'accept' | 'decline') => {
    try {
      await apiRequest(`/api/teams/invitations/${invitationId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await onRefresh();
      onNotify(
        decision === 'accept' ? 'Joined team successfully.' : 'Invitation declined.'
      );
    } catch (err: any) {
      onNotify(err.message || 'Failed to respond to invitation.', true);
    }
  };

  const handleTransferLeader = async (teamId: number, leaderId: number) => {
    try {
      await apiRequest(`/api/teams/${teamId}/leader`, {
        method: 'PATCH',
        body: JSON.stringify({ leaderId }),
      });
      await onRefresh();
      onNotify('Team leadership updated.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to reassign team leader.', true);
    }
  };

  const handleAdminAddMember = async (teamId: number) => {
    const userId = adminAddUserId[teamId] || studentDirectory[0]?.id;
    if (!userId) return;
    try {
      await apiRequest(`/api/teams/${teamId}/members`, {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      await onRefresh();
      onNotify('Member added by administrator.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to add member.', true);
    }
  };

  const handleAdminRemoveMember = async (teamId: number, userId: number) => {
    try {
      await apiRequest(`/api/teams/${teamId}/members/${userId}`, {
        method: 'DELETE',
      });
      await onRefresh();
      onNotify('Member removed from team.');
    } catch (err: any) {
      onNotify(err.message || 'Failed to remove member.', true);
    }
  };

  return (
    <div className="space-y-8">
      {/* Pending Invitations */}
      {myInvitations.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
            Your Pending Team Invitations
          </h2>
          <div className="divide-y divide-slate-200">
            {myInvitations.map((inv) => (
              <div
                key={inv.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{inv.teamName}</p>
                  <p className="text-xs text-slate-500">
                    {inv.cohort} · Invited by {inv.invitedByName}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleRespond(inv.id, 'decline')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Decline
                  </button>
                  <button
                    onClick={() => handleRespond(inv.id, 'accept')}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
                  >
                    Accept
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create Team Bar */}
      {canCreateTeam && (
        <form
          onSubmit={handleCreateTeam}
          className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col md:flex-row md:items-end gap-4"
        >
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              New Team Name
            </label>
            <input
              type="text"
              required
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              placeholder="e.g. Team Horizon"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
          <div className="w-full md:w-44">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Academic Cohort
            </label>
            <input
              type="text"
              value={newCohort}
              onChange={(e) => setNewCohort(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 h-[38px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{creating ? 'Creating...' : 'Create Team'}</span>
          </button>
        </form>
      )}

      {/* Teams Grid */}
      {teams.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <Users className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-800">No teams available</p>
          <p className="text-xs text-slate-500 mt-1">
            {user.role === 'supervisor'
              ? 'Teams appear here once you are assigned as supervisor to an approved project.'
              : 'Create a team above or accept an invitation from a classmate.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {teams.map((team) => {
            const isLeaderOrAdmin =
              user.role === 'admin' || team.leaderId === user.id;

            return (
              <div
                key={team.id}
                className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {team.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {team.cohort} · {team.members.length} member(s) · Leader:{' '}
                        {team.leaderName}
                      </p>
                    </div>
                    {team.project && (
                      <button
                        onClick={() => onSelectProject(team.project!.id)}
                        className="text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open Project
                      </button>
                    )}
                  </div>

                  {/* Member Roster */}
                  <div className="mt-4 divide-y divide-slate-100">
                    {team.members.map((member) => (
                      <div
                        key={member.id}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {member.name}
                            </p>
                            {member.isLeader && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A]">
                                <Crown className="w-3 h-3" />
                                <span>Leader</span>
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate">
                            {member.email} · {member.academicId || 'No ID'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isLeaderOrAdmin && !member.isLeader && (
                            <button
                              onClick={() =>
                                handleTransferLeader(team.id, member.id)
                              }
                              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                            >
                              Make Leader
                            </button>
                          )}
                          {user.role === 'admin' && !member.isLeader && (
                            <button
                              onClick={() =>
                                handleAdminRemoveMember(team.id, member.id)
                              }
                              title="Admin override: Remove member"
                              className="p-1.5 text-slate-400 hover:text-[#DC2626] rounded hover:bg-red-50 cursor-pointer"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Invitations List */}
                  {team.invitations && team.invitations.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-slate-100">
                      <p className="text-[11px] font-semibold text-slate-500 mb-2">
                        Sent Invitations
                      </p>
                      <div className="space-y-1.5">
                        {team.invitations.slice(0, 4).map((inv) => (
                          <div
                            key={inv.id}
                            className="flex items-center justify-between text-xs text-slate-600"
                          >
                            <span className="truncate">{inv.invitedEmail}</span>
                            <span className="capitalize font-medium text-slate-500">
                              {inv.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Invite / Admin Override Actions */}
                {isLeaderOrAdmin && (
                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          value={inviteEmails[team.id] || ''}
                          onChange={(e) =>
                            setInviteEmails((prev) => ({
                              ...prev,
                              [team.id]: e.target.value,
                            }))
                          }
                          placeholder="Invite student by email..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A8A]"
                        />
                      </div>
                      <button
                        onClick={() => handleInvite(team.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md whitespace-nowrap cursor-pointer"
                      >
                        Send Invite
                      </button>
                    </div>

                    {user.role === 'admin' && studentDirectory.length > 0 && (
                      <div className="flex items-center gap-2">
                        <select
                          value={
                            adminAddUserId[team.id] || studentDirectory[0]?.id || ''
                          }
                          onChange={(e) =>
                            setAdminAddUserId((prev) => ({
                              ...prev,
                              [team.id]: Number(e.target.value),
                            }))
                          }
                          className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
                        >
                          {studentDirectory.map((stu) => (
                            <option key={stu.id} value={stu.id}>
                              Admin Override: Add {stu.name} ({stu.email})
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => handleAdminAddMember(team.id)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
