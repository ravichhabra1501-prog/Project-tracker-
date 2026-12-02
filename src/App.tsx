import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  Award,
  Bell,
  Box,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings2,
  Shield,
  Users,
} from 'lucide-react';
import { auth } from './lib/firebase.ts';
import {
  apiRequest,
  clearSessionToken,
  hasSessionToken,
  setSessionToken,
} from './lib/api.ts';
import type {
  EvaluationCriterion,
  MilestoneTemplate,
  NotificationItem,
  ProjectDetail,
  SplmsUser,
  TeamInfo,
  TeamInvitation,
  UserRole,
} from './types/splms.ts';
import { SignInScreen } from './components/SignInScreen.tsx';
import { OverviewDashboard } from './components/OverviewDashboard.tsx';
import { TeamsView } from './components/TeamsView.tsx';
import { ProjectWorkspace } from './components/ProjectWorkspace.tsx';
import { AdminConsoleView } from './components/AdminConsoleView.tsx';
import { EvaluationsVivasView } from './components/EvaluationsVivasView.tsx';
import { NotificationsDrawer } from './components/NotificationsDrawer.tsx';
import { ProfileModal } from './components/ProfileModal.tsx';
import { CreateProposalModal } from './components/CreateProposalModal.tsx';
import { Project3DExplorer } from './components/Project3DExplorer.tsx';

type NavSection = 'overview' | 'projects' | '3d' | 'teams' | 'evaluations' | 'admin';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [customSessionActive, setCustomSessionActive] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const [dbUser, setDbUser] = useState<SplmsUser | null>(null);
  const [projects, setProjects] = useState<ProjectDetail[]>([]);
  const [teams, setTeams] = useState<TeamInfo[]>([]);
  const [myInvitations, setMyInvitations] = useState<TeamInvitation[]>([]);
  const [directory, setDirectory] = useState<SplmsUser[]>([]);
  const [templates, setTemplates] = useState<MilestoneTemplate[]>([]);
  const [criteria, setCriteria] = useState<EvaluationCriterion[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [loadingData, setLoadingData] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [focused3DProjectId, setFocused3DProjectId] = useState<number | null>(null);

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [newProposalOpen, setNewProposalOpen] = useState(false);

  const [toast, setToast] = useState<{ msg: string; isError: boolean } | null>(
    null
  );

  const showToast = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4500);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    try {
      const meRes = await apiRequest<{ user: SplmsUser }>('/api/auth/me');
      setDbUser(meRes.user);

      const [
        projectsRes,
        teamsRes,
        usersRes,
        templatesRes,
        criteriaRes,
        notifRes,
      ] = await Promise.all([
        apiRequest<{ projects: ProjectDetail[] }>('/api/projects'),
        apiRequest<{ teams: TeamInfo[]; myInvitations: TeamInvitation[] }>(
          '/api/teams'
        ),
        apiRequest<{ users: SplmsUser[] }>('/api/users'),
        apiRequest<{ templates: MilestoneTemplate[] }>(
          '/api/milestones/templates'
        ),
        apiRequest<{ criteria: EvaluationCriterion[] }>(
          '/api/evaluations/criteria'
        ),
        apiRequest<{ notifications: NotificationItem[] }>(
          '/api/reports/notifications'
        ),
      ]);

      setProjects(projectsRes.projects);
      setTeams(teamsRes.teams);
      setMyInvitations(teamsRes.myInvitations);
      setDirectory(usersRes.users);
      setTemplates(templatesRes.templates);
      setCriteria(criteriaRes.criteria);
      setNotifications(notifRes.notifications);
    } catch (err: any) {
      setAuthError(err.message || 'Failed to synchronize workspace.');
      showToast(err.message || 'Failed to load workspace data.', true);
    } finally {
      setLoadingData(false);
    }
  }, [showToast]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        clearSessionToken();
        setCustomSessionActive(false);
        setAuthError(null);
        await loadWorkspaceData();
      } else if (!hasSessionToken()) {
        setDbUser(null);
        setProjects([]);
        setTeams([]);
      }
    });
    return () => unsub();
  }, [loadWorkspaceData]);

  const handleCustomAuthSuccess = useCallback(
    async (token: string, user: SplmsUser) => {
      setSessionToken(token);
      setCustomSessionActive(true);
      setAuthError(null);
      setDbUser(user);
      await loadWorkspaceData();
    },
    [loadWorkspaceData]
  );

  const handleSignOut = async () => {
    clearSessionToken();
    setCustomSessionActive(false);
    setDbUser(null);
    setProjects([]);
    setTeams([]);
    await signOut(auth);
    setSelectedProjectId(null);
    setActiveNav('overview');
  };

  const handleSwitchRole = async (role: UserRole) => {
    try {
      await apiRequest('/api/auth/switch-role', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setSelectedProjectId(null);
      if (role !== 'admin' && activeNav === 'admin') {
        setActiveNav('overview');
      }
      await loadWorkspaceData();
      showToast(`Active role switched to ${role}.`);
    } catch (err: any) {
      showToast(err.message || 'Failed to switch role.', true);
    }
  };

  const handleRespondInvitation = async (
    invitationId: number,
    decision: 'accept' | 'decline'
  ) => {
    try {
      await apiRequest(`/api/teams/invitations/${invitationId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await loadWorkspaceData();
      showToast(
        decision === 'accept' ? 'Team invitation accepted.' : 'Invitation declined.'
      );
    } catch (err: any) {
      showToast(err.message || 'Failed to process invitation.', true);
    }
  };

  const handleMarkNotificationRead = async (id: number) => {
    try {
      await apiRequest(`/api/reports/notifications/${id}/read`, {
        method: 'PATCH',
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
    } catch {
      // silent
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/api/reports/notifications/read-all', {
        method: 'POST',
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // silent
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <p className="text-sm text-slate-500">Loading ProjTrack workspace...</p>
      </div>
    );
  }

  if (!firebaseUser && !customSessionActive) {
    return (
      <SignInScreen
        initialError={authError}
        onGoogleSignInStart={() => {
          setAuthError(null);
        }}
        onCustomAuthSuccess={handleCustomAuthSuccess}
      />
    );
  }

  if (!dbUser) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-md w-full text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            {authError ? 'Unable to verify session' : 'Synchronizing account...'}
          </p>
          {authError && (
            <>
              <p className="text-xs text-red-600">{authError}</p>
              <button
                onClick={handleSignOut}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
              >
                Sign Out
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  const selectedProject =
    selectedProjectId !== null
      ? projects.find((p) => p.id === selectedProjectId) ?? null
      : null;

  const supervisors = directory.filter((u) => u.role === 'supervisor');
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: typeof LayoutDashboard;
    adminOnly?: boolean;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects & Proposals', icon: FolderKanban },
    { id: '3d', label: '3D Architecture', icon: Box },
    { id: 'teams', label: 'Teams', icon: Users },
    { id: 'evaluations', label: 'Vivas & Evaluations', icon: Award },
    { id: 'admin', label: 'Admin Console', icon: Shield, adminOnly: true },
  ];

  const breadcrumbLabel = selectedProject
    ? `Projects / ${selectedProject.title}`
    : navItems.find((n) => n.id === activeNav)?.label ?? 'Overview';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col justify-between shrink-0 hidden md:flex">
        <div>
          <div className="h-16 px-6 flex items-center border-b border-slate-200">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              ProjTrack
            </span>
          </div>

          <nav className="p-3 space-y-1">
            {navItems
              .filter((item) => !item.adminOnly || dbUser.role === 'admin')
              .map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id && !selectedProject;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveNav(item.id);
                      setSelectedProjectId(null);
                    }}
                    className={`w-full px-3 py-2 text-xs font-medium rounded-md flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#1E3A8A] text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </nav>

          {/* Workspace Owner Role Switcher for Testing Full Lifecycle RBAC */}
          {(dbUser.isWorkspaceOwner || dbUser.role === 'admin') && (
            <div className="mx-3 mt-4 p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
              <p className="text-[11px] font-semibold text-slate-600">
                Active Role View
              </p>
              <div className="grid grid-cols-3 gap-1 bg-slate-200/70 p-0.5 rounded">
                {(['student', 'supervisor', 'admin'] as UserRole[]).map(
                  (role) => (
                    <button
                      key={role}
                      onClick={() => handleSwitchRole(role)}
                      className={`py-1 text-[11px] font-medium rounded capitalize transition-colors cursor-pointer ${
                        dbUser.role === role
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {role === 'admin' ? 'Admin' : role}
                    </button>
                  )
                )}
              </div>
            </div>
          )}
        </div>

        {/* Account Footer */}
        <div className="p-4 border-t border-slate-200 space-y-3">
          <div>
            <p className="text-xs font-semibold text-slate-900 truncate">
              {dbUser.name}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{dbUser.email}</p>
            <p className="text-[11px] font-medium text-[#1E3A8A] capitalize mt-0.5">
              {dbUser.role} · {dbUser.academicId || 'Staff'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setProfileOpen(true)}
              className="flex-1 py-1.5 px-2.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Profile</span>
            </button>
            <button
              onClick={handleSignOut}
              className="py-1.5 px-2.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center justify-center cursor-pointer"
              title="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Breadcrumb Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="md:hidden font-display text-base font-bold text-slate-900">
              ProjTrack
            </span>
            <span className="text-xs text-slate-400 hidden md:inline">
              ProjTrack
            </span>
            <span className="text-xs text-slate-300 hidden md:inline">/</span>
            <span className="text-sm font-semibold text-slate-900 truncate">
              {breadcrumbLabel}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Mobile nav switcher */}
            <select
              value={activeNav}
              onChange={(e) => {
                setActiveNav(e.target.value as NavSection);
                setSelectedProjectId(null);
              }}
              className="md:hidden px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              {navItems
                .filter((item) => !item.adminOnly || dbUser.role === 'admin')
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
            </select>

            <button
              onClick={() => setNotificationsOpen(true)}
              className="relative px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Notifications</span>
              {unreadCount > 0 && (
                <span className="font-mono text-[11px] font-bold text-[#1E3A8A] tabular-nums">
                  ({unreadCount})
                </span>
              )}
            </button>

            {(dbUser.role === 'student' || dbUser.role === 'admin') && (
              <button
                onClick={() => setNewProposalOpen(true)}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Proposal</span>
              </button>
            )}
          </div>
        </header>

        {/* Toast Banner */}
        {toast && (
          <div className="px-6 pt-4">
            <div
              className={`px-4 py-2.5 rounded-md border text-xs font-medium ${
                toast.isError
                  ? 'bg-red-50 border-red-200 text-[#DC2626]'
                  : 'bg-emerald-50 border-emerald-200 text-[#15803D]'
              }`}
            >
              {toast.msg}
            </div>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {selectedProject ? (
            <ProjectWorkspace
              project={selectedProject}
              projects={projects}
              user={dbUser}
              supervisors={supervisors}
              criteria={criteria}
              onBack={() => setSelectedProjectId(null)}
              onSelectProject={(id) => setSelectedProjectId(id)}
              onOpenNewProposal={() => setNewProposalOpen(true)}
              onOpen3D={(id) => {
                setFocused3DProjectId(id);
                setSelectedProjectId(null);
                setActiveNav('3d');
              }}
              onRefresh={loadWorkspaceData}
              onNotify={showToast}
            />
          ) : activeNav === 'projects' ? (
            <ProjectWorkspace
              project={null}
              projects={projects}
              user={dbUser}
              supervisors={supervisors}
              criteria={criteria}
              onBack={() => setSelectedProjectId(null)}
              onSelectProject={(id) => setSelectedProjectId(id)}
              onOpenNewProposal={() => setNewProposalOpen(true)}
              onOpen3D={(id) => {
                setFocused3DProjectId(id);
                setSelectedProjectId(null);
                setActiveNav('3d');
              }}
              onRefresh={loadWorkspaceData}
              onNotify={showToast}
            />
          ) : activeNav === '3d' ? (
            <Project3DExplorer
              projects={projects}
              initialProjectId={focused3DProjectId}
              onSelectProject={(id) => setSelectedProjectId(id)}
            />
          ) : activeNav === 'overview' ? (
            <OverviewDashboard
              user={dbUser}
              projects={projects}
              myInvitations={myInvitations}
              loading={loadingData}
              onSelectProject={(id) => setSelectedProjectId(id)}
              onRespondInvitation={handleRespondInvitation}
              onOpenNewProposal={() => setNewProposalOpen(true)}
              onGoToTeams={() => setActiveNav('teams')}
            />
          ) : activeNav === 'teams' ? (
            <TeamsView
              user={dbUser}
              teams={teams}
              myInvitations={myInvitations}
              directory={directory}
              onRefresh={loadWorkspaceData}
              onSelectProject={(id) => setSelectedProjectId(id)}
              onNotify={showToast}
            />
          ) : activeNav === 'evaluations' ? (
            <EvaluationsVivasView
              projects={projects}
              criteria={criteria}
              onSelectProject={(id) => setSelectedProjectId(id)}
            />
          ) : activeNav === 'admin' && dbUser.role === 'admin' ? (
            <AdminConsoleView
              users={directory}
              templates={templates}
              criteria={criteria}
              projects={projects}
              onRefresh={loadWorkspaceData}
              onSelectProject={(id) => setSelectedProjectId(id)}
              onNotify={showToast}
            />
          ) : null}
        </main>
      </div>

      {/* Drawers & Modals */}
      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        notifications={notifications}
        onMarkRead={handleMarkNotificationRead}
        onMarkAllRead={handleMarkAllRead}
        onOpenProject={(id) => setSelectedProjectId(id)}
      />

      <ProfileModal
        open={profileOpen}
        user={dbUser}
        onClose={() => setProfileOpen(false)}
        onUpdated={(updated) => {
          setDbUser(updated);
          showToast('Profile updated.');
        }}
      />

      <CreateProposalModal
        open={newProposalOpen}
        teams={teams}
        onClose={() => setNewProposalOpen(false)}
        onCreated={async (proj) => {
          await loadWorkspaceData();
          setSelectedProjectId(proj.id);
          showToast('Proposal record created.');
        }}
      />
    </div>
  );
}
