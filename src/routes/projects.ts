import { Router } from 'express';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  milestoneTemplates,
  projectMilestones,
  projects,
  proposalRevisions,
  teamMembers,
  teams,
  users,
} from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  enrichProjects,
  getProjectAccessContext,
  getTeamMemberIds,
} from '../lib/project-access.ts';
import { logAudit, notifyUsers } from '../db/audit.ts';

const router = Router();

router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    let rawProjects: Array<typeof projects.$inferSelect> = [];

    if (user.role === 'admin') {
      rawProjects = await db
        .select()
        .from(projects)
        .orderBy(desc(projects.updatedAt));
    } else if (user.role === 'supervisor') {
      rawProjects = await db
        .select()
        .from(projects)
        .where(eq(projects.supervisorId, user.id))
        .orderBy(desc(projects.updatedAt));
    } else {
      const memberships = await db
        .select({ teamId: teamMembers.teamId })
        .from(teamMembers)
        .where(eq(teamMembers.userId, user.id));
      const teamIds = memberships.map((m) => m.teamId);
      if (teamIds.length > 0) {
        rawProjects = await db
          .select()
          .from(projects)
          .where(inArray(projects.teamId, teamIds))
          .orderBy(desc(projects.updatedAt));
      }
    }

    const enriched = await enrichProjects(rawProjects);
    res.json({ projects: enriched });
  } catch (error) {
    console.error('Error in GET /api/projects:', error);
    res.status(500).json({ error: 'Failed to load projects' });
  }
});

router.get('/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.id);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const ctx = await getProjectAccessContext(projectId, req.dbUser!);
    if (!ctx) {
      return res.status(404).json({ error: 'Project not found.' });
    }
    if (!ctx.canView) {
      return res.status(403).json({
        error: 'Forbidden: You do not have access to this project workspace.',
      });
    }

    const enriched = await enrichProjects([ctx.project]);
    res.json({ project: enriched[0] });
  } catch (error) {
    console.error('Error in GET /api/projects/:id:', error);
    res.status(500).json({ error: 'Failed to load project workspace' });
  }
});

router.post(
  '/',
  requireAuth,
  requireRole('student', 'admin'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const teamId = Number(req.body.teamId);
      const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
      const domain =
        typeof req.body.domain === 'string' && req.body.domain.trim()
          ? req.body.domain.trim()
          : 'Software Engineering';
      const abstract =
        typeof req.body.abstract === 'string' ? req.body.abstract.trim() : '';
      const problemStatement =
        typeof req.body.problemStatement === 'string'
          ? req.body.problemStatement.trim()
          : '';
      const objectives =
        typeof req.body.objectives === 'string' ? req.body.objectives.trim() : '';
      const methodology =
        typeof req.body.methodology === 'string' ? req.body.methodology.trim() : '';
      const submitNow = Boolean(req.body.submitNow);

      if (!Number.isInteger(teamId) || teamId <= 0) {
        return res.status(400).json({ error: 'A valid team is required.' });
      }
      if (!title || !abstract || !problemStatement || !objectives || !methodology) {
        return res.status(400).json({
          error: 'Title, abstract, problem statement, objectives, and methodology are required.',
        });
      }

      const memberIds = await getTeamMemberIds(teamId);
      if (user.role !== 'admin' && !memberIds.includes(user.id)) {
        return res.status(403).json({
          error: 'Forbidden: Only team members can create a proposal for this team.',
        });
      }

      const existing = await db
        .select()
        .from(projects)
        .where(eq(projects.teamId, teamId))
        .limit(1);
      if (existing.length > 0) {
        return res.status(400).json({
          error: 'This team already has a project record. Edit and resubmit on the existing record.',
        });
      }

      const status = submitNow ? 'submitted' : 'draft';
      const now = new Date();

      const created = await db.transaction(async (tx) => {
        const [proj] = await tx
          .insert(projects)
          .values({
            teamId,
            title,
            domain,
            abstract,
            problemStatement,
            objectives,
            methodology,
            proposalStatus: status,
            proposalVersion: 1,
            submittedAt: submitNow ? now : null,
          })
          .returning();

        await tx.insert(proposalRevisions).values({
          projectId: proj.id,
          version: 1,
          title,
          abstract,
          statusAtEvent: status,
          actorId: user.id,
        });

        return proj;
      });

      if (submitNow) {
        const admins = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.role, 'admin'));
        await notifyUsers({
          userIds: admins.map((a) => a.id),
          title: 'New Proposal Submitted',
          message: `Proposal "${created.title}" has been submitted for review.`,
          category: 'proposal',
          projectId: created.id,
        });
      }

      await logAudit({
        actor: user,
        action: submitNow ? 'PROPOSAL_SUBMITTED' : 'PROPOSAL_DRAFT_CREATED',
        entityType: 'project',
        entityId: created.id,
        summary: `Created proposal "${created.title}" (${status}).`,
      });

      const enriched = await enrichProjects([created]);
      res.status(201).json({ project: enriched[0] });
    } catch (error) {
      console.error('Error in POST /api/projects:', error);
      res.status(500).json({ error: 'Failed to create proposal' });
    }
  }
);

router.put(
  '/:id',
  requireAuth,
  requireRole('student', 'admin'),
  async (req: AuthRequest, res) => {
    try {
      const projectId = Number(req.params.id);
      const user = req.dbUser!;

      const ctx = await getProjectAccessContext(projectId, user);
      if (!ctx) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      if (!ctx.isAdmin && !ctx.isMember) {
        return res.status(403).json({
          error: 'Forbidden: Only team members or an administrator can edit this proposal.',
        });
      }

      if (ctx.project.proposalStatus === 'approved') {
        return res.status(400).json({
          error: 'Approved proposals are locked to preserve academic audit history.',
        });
      }
      if (
        ctx.project.proposalStatus === 'submitted' ||
        ctx.project.proposalStatus === 'under_review'
      ) {
        return res.status(400).json({
          error: 'Proposals currently under review cannot be edited until reviewed.',
        });
      }

      const title =
        typeof req.body.title === 'string' && req.body.title.trim()
          ? req.body.title.trim()
          : ctx.project.title;
      const domain =
        typeof req.body.domain === 'string' && req.body.domain.trim()
          ? req.body.domain.trim()
          : ctx.project.domain;
      const abstract =
        typeof req.body.abstract === 'string' && req.body.abstract.trim()
          ? req.body.abstract.trim()
          : ctx.project.abstract;
      const problemStatement =
        typeof req.body.problemStatement === 'string' &&
        req.body.problemStatement.trim()
          ? req.body.problemStatement.trim()
          : ctx.project.problemStatement;
      const objectives =
        typeof req.body.objectives === 'string' && req.body.objectives.trim()
          ? req.body.objectives.trim()
          : ctx.project.objectives;
      const methodology =
        typeof req.body.methodology === 'string' && req.body.methodology.trim()
          ? req.body.methodology.trim()
          : ctx.project.methodology;
      const resubmit = Boolean(req.body.submitNow);

      const wasRejected = ctx.project.proposalStatus === 'rejected';
      const nextVersion =
        resubmit && wasRejected
          ? ctx.project.proposalVersion + 1
          : ctx.project.proposalVersion;
      const nextStatus = resubmit ? 'submitted' : ctx.project.proposalStatus;
      const now = new Date();

      const updated = await db.transaction(async (tx) => {
        const [proj] = await tx
          .update(projects)
          .set({
            title,
            domain,
            abstract,
            problemStatement,
            objectives,
            methodology,
            proposalStatus: nextStatus,
            proposalVersion: nextVersion,
            submittedAt: resubmit ? now : ctx.project.submittedAt,
            updatedAt: now,
          })
          .where(eq(projects.id, projectId))
          .returning();

        if (resubmit) {
          await tx.insert(proposalRevisions).values({
            projectId,
            version: nextVersion,
            title,
            abstract,
            statusAtEvent: 'submitted',
            actorId: user.id,
          });
        }

        return proj;
      });

      if (resubmit) {
        const admins = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.role, 'admin'));
        await notifyUsers({
          userIds: admins.map((a) => a.id),
          title: wasRejected ? 'Proposal Resubmitted' : 'Proposal Submitted',
          message: `Proposal "${updated.title}" (v${nextVersion}) is ready for review.`,
          category: 'proposal',
          projectId,
        });
      }

      await logAudit({
        actor: user,
        action: resubmit ? 'PROPOSAL_RESUBMITTED' : 'PROPOSAL_UPDATED',
        entityType: 'project',
        entityId: projectId,
        summary: `Updated proposal "${updated.title}" (v${nextVersion}, status: ${nextStatus}).`,
      });

      const enriched = await enrichProjects([updated]);
      res.json({ project: enriched[0] });
    } catch (error) {
      console.error('Error in PUT /api/projects/:id:', error);
      res.status(500).json({ error: 'Failed to update proposal' });
    }
  }
);

router.post(
  '/:id/review',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const projectId = Number(req.params.id);
      const user = req.dbUser!;
      const action = req.body.action; // 'start_review' | 'approve' | 'reject'
      const reviewNotes =
        typeof req.body.reviewNotes === 'string' ? req.body.reviewNotes.trim() : '';

      if (!['start_review', 'approve', 'reject'].includes(action)) {
        return res.status(400).json({ error: 'Invalid review action.' });
      }

      const ctx = await getProjectAccessContext(projectId, user);
      if (!ctx) {
        return res.status(404).json({ error: 'Project not found.' });
      }

      if (action === 'reject' && !reviewNotes) {
        return res.status(400).json({
          error: 'Review notes explaining required revisions are mandatory when rejecting a proposal.',
        });
      }

      const statusMap: Record<string, string> = {
        start_review: 'under_review',
        approve: 'approved',
        reject: 'rejected',
      };
      const nextStatus = statusMap[action];
      const now = new Date();

      const updated = await db.transaction(async (tx) => {
        const [proj] = await tx
          .update(projects)
          .set({
            proposalStatus: nextStatus,
            reviewNotes: reviewNotes || ctx.project.reviewNotes,
            approvedAt: action === 'approve' ? now : ctx.project.approvedAt,
            updatedAt: now,
          })
          .where(eq(projects.id, projectId))
          .returning();

        await tx.insert(proposalRevisions).values({
          projectId,
          version: proj.proposalVersion,
          title: proj.title,
          abstract: proj.abstract,
          statusAtEvent: nextStatus,
          reviewNotes: reviewNotes || null,
          actorId: user.id,
        });

        if (action === 'approve') {
          const existingMilestones = await tx
            .select({ id: projectMilestones.id })
            .from(projectMilestones)
            .where(eq(projectMilestones.projectId, projectId))
            .limit(1);

          if (existingMilestones.length === 0) {
            const templates = await tx
              .select()
              .from(milestoneTemplates)
              .orderBy(asc(milestoneTemplates.orderIndex));

            if (templates.length > 0) {
              const dayMs = 24 * 60 * 60 * 1000;
              await tx.insert(projectMilestones).values(
                templates.map((t) => ({
                  projectId,
                  templateId: t.id,
                  name: t.name,
                  description: t.description,
                  orderIndex: t.orderIndex,
                  isCore: t.isCore,
                  status: 'pending',
                  dueDate: new Date(now.getTime() + t.defaultDueDays * dayMs),
                }))
              );
            }
          }
        }

        return proj;
      });

      await notifyUsers({
        userIds: ctx.memberIds,
        title:
          action === 'approve'
            ? 'Proposal Approved'
            : action === 'reject'
            ? 'Proposal Revisions Requested'
            : 'Proposal Under Review',
        message:
          action === 'approve'
            ? `Your proposal "${updated.title}" has been approved and milestone schedule initialized.`
            : action === 'reject'
            ? `Your proposal "${updated.title}" requires revisions: ${reviewNotes}`
            : `Your proposal "${updated.title}" is now under committee review.`,
        category: 'proposal',
        projectId,
      });

      await logAudit({
        actor: user,
        action: `PROPOSAL_${nextStatus.toUpperCase()}`,
        entityType: 'project',
        entityId: projectId,
        summary: `Administrator set proposal "${updated.title}" (v${updated.proposalVersion}) to ${nextStatus}.`,
      });

      const enriched = await enrichProjects([updated]);
      res.json({ project: enriched[0] });
    } catch (error) {
      console.error('Error in POST /api/projects/:id/review:', error);
      res.status(500).json({ error: 'Failed to review proposal' });
    }
  }
);

router.post(
  '/:id/assign-supervisor',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const projectId = Number(req.params.id);
      const supervisorId = Number(req.body.supervisorId);
      const user = req.dbUser!;

      if (!Number.isInteger(projectId) || !Number.isInteger(supervisorId)) {
        return res.status(400).json({ error: 'Invalid project or supervisor ID.' });
      }

      const ctx = await getProjectAccessContext(projectId, user);
      if (!ctx) {
        return res.status(404).json({ error: 'Project not found.' });
      }

      // Business Rule: Supervisor can only be assigned after the proposal is Approved
      if (ctx.project.proposalStatus !== 'approved') {
        return res.status(400).json({
          error: 'Business rule violation: A supervisor can only be assigned after the proposal is Approved.',
        });
      }

      const supervisorRows = await db
        .select()
        .from(users)
        .where(eq(users.id, supervisorId))
        .limit(1);

      if (supervisorRows.length === 0 || supervisorRows[0].role !== 'supervisor') {
        return res.status(400).json({
          error: 'Selected user must hold the supervisor role.',
        });
      }

      const [updated] = await db
        .update(projects)
        .set({
          supervisorId,
          updatedAt: new Date(),
        })
        .where(eq(projects.id, projectId))
        .returning();

      await notifyUsers({
        userIds: [...ctx.memberIds, supervisorId],
        title: 'Supervisor Assigned',
        message: `${supervisorRows[0].name} has been assigned as supervisor for "${updated.title}".`,
        category: 'supervisor',
        projectId,
      });

      await logAudit({
        actor: user,
        action: 'SUPERVISOR_ASSIGNED',
        entityType: 'project',
        entityId: projectId,
        summary: `Assigned ${supervisorRows[0].name} to "${updated.title}".`,
      });

      const enriched = await enrichProjects([updated]);
      res.json({ project: enriched[0] });
    } catch (error) {
      console.error('Error in POST /api/projects/:id/assign-supervisor:', error);
      res.status(500).json({ error: 'Failed to assign supervisor' });
    }
  }
);

export default router;
