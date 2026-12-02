import { Router } from 'express';
import { asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { milestoneTemplates, projectMilestones } from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { getProjectAccessContext } from '../lib/project-access.ts';
import { logAudit, notifyUsers } from '../db/audit.ts';

const router = Router();

router.get('/templates', requireAuth, async (_req, res) => {
  try {
    const templates = await db
      .select()
      .from(milestoneTemplates)
      .orderBy(asc(milestoneTemplates.orderIndex));
    res.json({ templates });
  } catch (error) {
    console.error('Error in GET /api/milestones/templates:', error);
    res.status(500).json({ error: 'Failed to load milestone templates' });
  }
});

router.post(
  '/templates',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      const description =
        typeof req.body.description === 'string' ? req.body.description.trim() : '';
      const defaultDueDays = Number(req.body.defaultDueDays ?? 14);
      const orderIndex = Number(req.body.orderIndex ?? 1);
      const isCore = req.body.isCore !== false;

      if (!name || !description || !Number.isInteger(defaultDueDays) || defaultDueDays <= 0) {
        return res.status(400).json({
          error: 'Template name, description, and positive due days are required.',
        });
      }

      const [created] = await db
        .insert(milestoneTemplates)
        .values({ name, description, defaultDueDays, orderIndex, isCore })
        .returning();

      await logAudit({
        actor: req.dbUser!,
        action: 'MILESTONE_TEMPLATE_CREATED',
        entityType: 'milestone_template',
        entityId: created.id,
        summary: `Added milestone template "${created.name}".`,
      });

      res.status(201).json({ template: created });
    } catch (error) {
      console.error('Error in POST /api/milestones/templates:', error);
      res.status(500).json({ error: 'Failed to create milestone template' });
    }
  }
);

router.put(
  '/templates/:id',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      const description =
        typeof req.body.description === 'string' ? req.body.description.trim() : '';
      const defaultDueDays = Number(req.body.defaultDueDays);
      const orderIndex = Number(req.body.orderIndex);
      const isCore = Boolean(req.body.isCore);

      if (!Number.isInteger(id) || !name || !description || !Number.isInteger(defaultDueDays)) {
        return res.status(400).json({ error: 'Invalid milestone template payload.' });
      }

      const [updated] = await db
        .update(milestoneTemplates)
        .set({ name, description, defaultDueDays, orderIndex, isCore })
        .where(eq(milestoneTemplates.id, id))
        .returning();

      if (!updated) {
        return res.status(404).json({ error: 'Milestone template not found.' });
      }

      await logAudit({
        actor: req.dbUser!,
        action: 'MILESTONE_TEMPLATE_UPDATED',
        entityType: 'milestone_template',
        entityId: id,
        summary: `Updated milestone template "${updated.name}".`,
      });

      res.json({ template: updated });
    } catch (error) {
      console.error('Error in PUT /api/milestones/templates/:id:', error);
      res.status(500).json({ error: 'Failed to update milestone template' });
    }
  }
);

router.delete(
  '/templates/:id',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        return res.status(400).json({ error: 'Invalid template ID.' });
      }

      await db.delete(milestoneTemplates).where(eq(milestoneTemplates.id, id));

      await logAudit({
        actor: req.dbUser!,
        action: 'MILESTONE_TEMPLATE_DELETED',
        entityType: 'milestone_template',
        entityId: id,
        summary: `Removed milestone template #${id}.`,
      });

      res.json({ success: true });
    } catch (error) {
      console.error('Error in DELETE /api/milestones/templates/:id:', error);
      res.status(500).json({ error: 'Failed to delete milestone template' });
    }
  }
);

router.patch('/:id/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const milestoneId = Number(req.params.id);
    const nextStatus = req.body.status;
    const user = req.dbUser!;

    if (
      !Number.isInteger(milestoneId) ||
      !['pending', 'in_progress', 'submitted', 'revision_requested', 'completed'].includes(
        nextStatus
      )
    ) {
      return res.status(400).json({ error: 'Invalid milestone ID or status.' });
    }

    const rows = await db
      .select()
      .from(projectMilestones)
      .where(eq(projectMilestones.id, milestoneId))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Milestone not found.' });
    }
    const milestone = rows[0];

    const ctx = await getProjectAccessContext(milestone.projectId, user);
    if (!ctx || !ctx.canView) {
      return res.status(403).json({ error: 'Forbidden: No access to this project.' });
    }

    // Business Rule: Only the assigned supervisor or an admin can complete milestones or request revisions
    if (nextStatus === 'completed' || nextStatus === 'revision_requested') {
      if (!ctx.canReviewOrComplete) {
        return res.status(403).json({
          error:
            'Forbidden: Only the assigned supervisor or an administrator can complete milestones or request revisions.',
        });
      }
    } else if (!ctx.isMember && !ctx.canReviewOrComplete) {
      return res.status(403).json({ error: 'Forbidden: Insufficient permissions.' });
    }

    const now = new Date();
    const [updated] = await db
      .update(projectMilestones)
      .set({
        status: nextStatus,
        completedAt: nextStatus === 'completed' ? now : null,
        completedById: nextStatus === 'completed' ? user.id : null,
      })
      .where(eq(projectMilestones.id, milestoneId))
      .returning();

    if (nextStatus === 'completed' || nextStatus === 'revision_requested') {
      await notifyUsers({
        userIds: ctx.memberIds,
        title:
          nextStatus === 'completed'
            ? `Milestone Completed: ${milestone.name}`
            : `Revision Requested: ${milestone.name}`,
        message: `${user.name} marked "${milestone.name}" as ${nextStatus.replace('_', ' ')}.`,
        category: 'milestone',
        projectId: milestone.projectId,
      });
    }

    await logAudit({
      actor: user,
      action: `MILESTONE_${nextStatus.toUpperCase()}`,
      entityType: 'milestone',
      entityId: milestoneId,
      summary: `Milestone "${milestone.name}" on project #${milestone.projectId} set to ${nextStatus}.`,
    });

    res.json({ milestone: updated });
  } catch (error) {
    console.error('Error in PATCH /api/milestones/:id/status:', error);
    res.status(500).json({ error: 'Failed to update milestone status' });
  }
});

router.patch('/:id/due-date', requireAuth, async (req: AuthRequest, res) => {
  try {
    const milestoneId = Number(req.params.id);
    const dueDateStr = req.body.dueDate;
    const user = req.dbUser!;

    const parsedDate = new Date(dueDateStr);
    if (!Number.isInteger(milestoneId) || Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: 'Valid milestone ID and due date are required.' });
    }

    const rows = await db
      .select()
      .from(projectMilestones)
      .where(eq(projectMilestones.id, milestoneId))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Milestone not found.' });
    }
    const milestone = rows[0];

    const ctx = await getProjectAccessContext(milestone.projectId, user);
    if (!ctx || !ctx.canReviewOrComplete) {
      return res.status(403).json({
        error: 'Forbidden: Only the assigned supervisor or an administrator can update deadlines.',
      });
    }

    const [updated] = await db
      .update(projectMilestones)
      .set({ dueDate: parsedDate })
      .where(eq(projectMilestones.id, milestoneId))
      .returning();

    await logAudit({
      actor: user,
      action: 'MILESTONE_DEADLINE_UPDATED',
      entityType: 'milestone',
      entityId: milestoneId,
      summary: `Updated deadline for "${milestone.name}" to ${parsedDate.toISOString().slice(0, 10)}.`,
    });

    res.json({ milestone: updated });
  } catch (error) {
    console.error('Error in PATCH /api/milestones/:id/due-date:', error);
    res.status(500).json({ error: 'Failed to update milestone deadline' });
  }
});

export default router;
