import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { projectMilestones, vivas } from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { getProjectAccessContext } from '../lib/project-access.ts';
import { logAudit, notifyUsers } from '../db/audit.ts';

const router = Router();

router.post(
  '/project/:projectId',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const projectId = Number(req.params.projectId);
      const user = req.dbUser!;
      const scheduledAt = new Date(req.body.scheduledAt);
      const room = typeof req.body.room === 'string' ? req.body.room.trim() : '';
      const evaluators =
        typeof req.body.evaluators === 'string' ? req.body.evaluators.trim() : '';
      const notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : '';

      if (!Number.isInteger(projectId) || Number.isNaN(scheduledAt.getTime()) || !room || !evaluators) {
        return res.status(400).json({
          error: 'Valid date/time, room, and evaluators list are required.',
        });
      }

      const ctx = await getProjectAccessContext(projectId, user);
      if (!ctx) {
        return res.status(404).json({ error: 'Project not found.' });
      }

      const milestones = await db
        .select()
        .from(projectMilestones)
        .where(eq(projectMilestones.projectId, projectId));

      const coreMilestones = milestones.filter((m) => m.isCore);
      const incompleteCore = coreMilestones.filter((m) => m.status !== 'completed');

      // Business Rule: A viva can only be scheduled once all core milestones are Complete
      if (coreMilestones.length === 0 || incompleteCore.length > 0) {
        return res.status(400).json({
          error:
            incompleteCore.length > 0
              ? `Business rule violation: All core milestones must be completed before scheduling a viva. Incomplete: ${incompleteCore
                  .map((m) => m.name)
                  .join(', ')}.`
              : 'Business rule violation: Core milestones have not been initialized for this project.',
        });
      }

      const [viva] = await db
        .insert(vivas)
        .values({
          projectId,
          scheduledAt,
          room,
          evaluators,
          notes: notes || null,
          status: 'scheduled',
          scheduledById: user.id,
        })
        .onConflictDoUpdate({
          target: vivas.projectId,
          set: {
            scheduledAt,
            room,
            evaluators,
            notes: notes || null,
            status: 'rescheduled',
            scheduledById: user.id,
          },
        })
        .returning();

      const recipientIds = [...ctx.memberIds];
      if (ctx.project.supervisorId) recipientIds.push(ctx.project.supervisorId);

      await notifyUsers({
        userIds: recipientIds,
        title: `Viva Defense Scheduled: ${ctx.project.title}`,
        message: `Scheduled for ${scheduledAt.toLocaleString('en-US', {
          dateStyle: 'medium',
          timeStyle: 'short',
        })} in ${room}. Panel: ${evaluators}.`,
        category: 'viva',
        projectId,
      });

      await logAudit({
        actor: user,
        action: 'VIVA_SCHEDULED',
        entityType: 'viva',
        entityId: viva.id,
        summary: `Scheduled viva for "${ctx.project.title}" in ${room} (${evaluators}).`,
      });

      res.status(201).json({ viva });
    } catch (error) {
      console.error('Error in POST /api/vivas/project/:projectId:', error);
      res.status(500).json({ error: 'Failed to schedule viva' });
    }
  }
);

export default router;
