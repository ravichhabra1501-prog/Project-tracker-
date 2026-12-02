import { eq, inArray, asc, desc } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  documents,
  evaluations,
  feedback,
  projectMilestones,
  projects,
  proposalRevisions,
  teamMembers,
  teams,
  users,
  vivas,
} from '../db/schema.ts';
import type { DbUser } from '../db/users.ts';

export async function getTeamMemberIds(teamId: number): Promise<number[]> {
  const rows = await db
    .select({ userId: teamMembers.userId })
    .from(teamMembers)
    .where(eq(teamMembers.teamId, teamId));
  return rows.map((r) => r.userId);
}

export async function getProjectAccessContext(projectId: number, user: DbUser) {
  const projectRows = await db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  if (projectRows.length === 0) {
    return null;
  }

  const project = projectRows[0];
  const memberIds = await getTeamMemberIds(project.teamId);
  const isMember = memberIds.includes(user.id);
  const isAssignedSupervisor =
    user.role === 'supervisor' && project.supervisorId === user.id;
  const isAdmin = user.role === 'admin';

  return {
    project,
    memberIds,
    isMember,
    isAssignedSupervisor,
    isAdmin,
    canView: isAdmin || isAssignedSupervisor || isMember,
    canReviewOrComplete: isAdmin || isAssignedSupervisor,
  };
}

export async function enrichProjects(projectRows: Array<typeof projects.$inferSelect>) {
  if (projectRows.length === 0) return [];

  const projectIds = projectRows.map((p) => p.id);
  const teamIds = projectRows.map((p) => p.teamId);

  const [
    allTeams,
    allMembers,
    allUsers,
    allMilestones,
    allDocuments,
    allFeedback,
    allVivas,
    allEvaluations,
    allRevisions,
  ] = await Promise.all([
    db.select().from(teams).where(inArray(teams.id, teamIds)),
    db.select().from(teamMembers).where(inArray(teamMembers.teamId, teamIds)),
    db.select().from(users),
    db
      .select()
      .from(projectMilestones)
      .where(inArray(projectMilestones.projectId, projectIds))
      .orderBy(asc(projectMilestones.orderIndex)),
    db
      .select()
      .from(documents)
      .where(inArray(documents.projectId, projectIds))
      .orderBy(desc(documents.versionNumber), desc(documents.createdAt)),
    db
      .select()
      .from(feedback)
      .where(inArray(feedback.projectId, projectIds))
      .orderBy(desc(feedback.createdAt)),
    db.select().from(vivas).where(inArray(vivas.projectId, projectIds)),
    db.select().from(evaluations).where(inArray(evaluations.projectId, projectIds)),
    db
      .select()
      .from(proposalRevisions)
      .where(inArray(proposalRevisions.projectId, projectIds))
      .orderBy(desc(proposalRevisions.version), desc(proposalRevisions.createdAt)),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const teamMap = new Map(allTeams.map((t) => [t.id, t]));
  const now = Date.now();

  return projectRows.map((p) => {
    const team = teamMap.get(p.teamId) ?? null;
    const members = allMembers
      .filter((m) => m.teamId === p.teamId)
      .map((m) => {
        const u = userMap.get(m.userId);
        return u
          ? {
              id: u.id,
              name: u.name,
              email: u.email,
              academicId: u.academicId,
              department: u.department,
              isLeader: team?.leaderId === u.id,
            }
          : null;
      })
      .filter(Boolean);

    const supervisor = p.supervisorId ? userMap.get(p.supervisorId) ?? null : null;

    const milestones = allMilestones
      .filter((m) => m.projectId === p.id)
      .map((m) => {
        const isOverdue =
          m.status !== 'completed' && new Date(m.dueDate).getTime() < now;
        const milestoneDocs = allDocuments
          .filter((d) => d.milestoneId === m.id)
          .map((d) => ({
            ...d,
            uploadedByName: userMap.get(d.uploadedById)?.name ?? 'Unknown',
          }));
        return {
          ...m,
          isOverdue,
          documents: milestoneDocs,
        };
      });

    const totalMilestones = milestones.length;
    const completedMilestones = milestones.filter(
      (m) => m.status === 'completed'
    ).length;
    const weightedProgressSum = milestones.reduce((sum, m) => {
      switch (m.status) {
        case 'completed':
          return sum + 1;
        case 'submitted':
          return sum + 0.75;
        case 'revision_requested':
          return sum + 0.5;
        case 'in_progress':
          return sum + 0.35;
        default:
          return sum;
      }
    }, 0);
    const completionPercent =
      totalMilestones > 0
        ? Math.round((weightedProgressSum / totalMilestones) * 100)
        : 0;
    const overdueCount = milestones.filter((m) => m.isOverdue).length;
    const coreMilestones = milestones.filter((m) => m.isCore);
    const allCoreCompleted =
      coreMilestones.length > 0 &&
      coreMilestones.every((m) => m.status === 'completed');

    const projectFeedback = allFeedback
      .filter((f) => f.projectId === p.id)
      .map((f) => ({
        ...f,
        authorName: userMap.get(f.authorId)?.name ?? 'Reviewer',
        authorRole: userMap.get(f.authorId)?.role ?? 'supervisor',
      }));

    const viva = allVivas.find((v) => v.projectId === p.id) ?? null;
    const evaluationRaw = allEvaluations.find((e) => e.projectId === p.id) ?? null;
    const evaluation = evaluationRaw
      ? {
          ...evaluationRaw,
          evaluatorName: userMap.get(evaluationRaw.evaluatorId)?.name ?? 'Evaluator',
          scores: JSON.parse(evaluationRaw.scoresJson),
        }
      : null;

    const revisions = allRevisions
      .filter((r) => r.projectId === p.id)
      .map((r) => ({
        ...r,
        actorName: userMap.get(r.actorId)?.name ?? 'User',
      }));

    return {
      ...p,
      team: team
        ? {
            id: team.id,
            name: team.name,
            cohort: team.cohort,
            leaderId: team.leaderId,
            members,
          }
        : null,
      supervisor: supervisor
        ? {
            id: supervisor.id,
            name: supervisor.name,
            email: supervisor.email,
            department: supervisor.department,
            academicId: supervisor.academicId,
          }
        : null,
      milestones,
      progress: {
        completedMilestones,
        totalMilestones,
        completionPercent,
        overdueCount,
        allCoreCompleted,
      },
      feedback: projectFeedback,
      viva,
      evaluation,
      revisions,
    };
  });
}
