import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { feedback, projectMilestones } from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { getProjectAccessContext } from '../lib/project-access.ts';
import { logAudit, notifyUsers } from '../db/audit.ts';

const router = Router();

router.post('/project/:projectId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const user = req.dbUser!;
    const milestoneId = req.body.milestoneId ? Number(req.body.milestoneId) : null;
    const decision =
      typeof req.body.decision === 'string' ? req.body.decision : 'comment';
    const comment =
      typeof req.body.comment === 'string' ? req.body.comment.trim() : '';

    if (!Number.isInteger(projectId) || !comment) {
      return res.status(400).json({ error: 'Project ID and feedback comment are required.' });
    }
    if (!['comment', 'approved', 'revision_requested', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Invalid feedback decision type.' });
    }

    const ctx = await getProjectAccessContext(projectId, user);
    if (!ctx) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    if (!ctx.canReviewOrComplete) {
      return res.status(403).json({
        error: 'Forbidden: Only the assigned supervisor or an administrator can issue review feedback.',
      });
    }

    const [entry] = await db
      .insert(feedback)
      .values({
        projectId,
        milestoneId: milestoneId && Number.isInteger(milestoneId) ? milestoneId : null,
        authorId: user.id,
        decision,
        comment,
      })
      .returning();

    if (milestoneId && Number.isInteger(milestoneId)) {
      if (decision === 'approved') {
        await db
          .update(projectMilestones)
          .set({
            status: 'completed',
            completedAt: new Date(),
            completedById: user.id,
          })
          .where(eq(projectMilestones.id, milestoneId));
      } else if (decision === 'revision_requested') {
        await db
          .update(projectMilestones)
          .set({ status: 'revision_requested', completedAt: null, completedById: null })
          .where(eq(projectMilestones.id, milestoneId));
      }
    }

    await notifyUsers({
      userIds: ctx.memberIds,
      title: `Supervisor Feedback (${decision.replace('_', ' ')})`,
      message: `${user.name}: ${comment.slice(0, 140)}`,
      category: 'feedback',
      projectId,
    });

    await logAudit({
      actor: user,
      action: 'FEEDBACK_POSTED',
      entityType: 'feedback',
      entityId: entry.id,
      summary: `Posted ${decision} feedback on project #${projectId}.`,
    });

    res.status(201).json({ feedback: entry });
  } catch (error) {
    console.error('Error in POST /api/feedback/project/:projectId:', error);
    res.status(500).json({ error: 'Failed to post feedback' });
  }
});

export default router;
