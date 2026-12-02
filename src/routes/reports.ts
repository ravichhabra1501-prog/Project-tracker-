import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditLogs, notifications, projects } from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { enrichProjects } from '../lib/project-access.ts';

const router = Router();

router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.dbUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    res.json({ notifications: items });
  } catch (error) {
    console.error('Error in GET /api/reports/notifications:', error);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

router.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(eq(notifications.id, id), eq(notifications.userId, req.dbUser!.id))
      );

    res.json({ success: true });
  } catch (error) {
    console.error('Error marking notification read:', error);
    res.status(500).json({ error: 'Failed to mark notification as read' });
  }
});

router.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.dbUser!.id));

    res.json({ success: true });
  } catch (error) {
    console.error('Error marking all notifications read:', error);
    res.status(500).json({ error: 'Failed to mark notifications as read' });
  }
});

router.get(
  '/overview',
  requireAuth,
  requireRole('admin', 'supervisor'),
  async (_req: AuthRequest, res) => {
    try {
      const allProjects = await db.select().from(projects);
      const enriched = await enrichProjects(allProjects);

      const totalProjects = enriched.length;
      const approvedCount = enriched.filter(
        (p) => p.proposalStatus === 'approved'
      ).length;
      const pendingReviewCount = enriched.filter((p) =>
        ['submitted', 'under_review'].includes(p.proposalStatus)
      ).length;
      const overdueMilestonesTotal = enriched.reduce(
        (sum, p) => sum + p.progress.overdueCount,
        0
      );
      const evaluatedProjects = enriched.filter((p) => p.evaluation !== null);
      const averageScore =
        evaluatedProjects.length > 0
          ? Number(
              (
                evaluatedProjects.reduce(
                  (sum, p) => sum + (p.evaluation?.totalWeightedScore ?? 0),
                  0
                ) / evaluatedProjects.length
              ).toFixed(2)
            )
          : null;
      const vivasScheduledCount = enriched.filter((p) => p.viva !== null).length;

      res.json({
        summary: {
          totalProjects,
          approvedCount,
          pendingReviewCount,
          overdueMilestonesTotal,
          evaluatedCount: evaluatedProjects.length,
          averageScore,
          vivasScheduledCount,
        },
        projects: enriched,
      });
    } catch (error) {
      console.error('Error in GET /api/reports/overview:', error);
      res.status(500).json({ error: 'Failed to generate institutional overview' });
    }
  }
);

router.get(
  '/audit-logs',
  requireAuth,
  requireRole('admin'),
  async (_req: AuthRequest, res) => {
    try {
      const logs = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(150);
      res.json({ logs });
    } catch (error) {
      console.error('Error in GET /api/reports/audit-logs:', error);
      res.status(500).json({ error: 'Failed to load audit logs' });
    }
  }
);

export default router;
