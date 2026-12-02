import { Router } from 'express';
import { asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { logAudit } from '../db/audit.ts';
import { sanitizeUser } from '../lib/session.ts';

const router = Router();

router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const allUsers = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        department: users.department,
        academicId: users.academicId,
        isWorkspaceOwner: users.isWorkspaceOwner,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.name));

    res.json({ users: allUsers });
  } catch (error) {
    console.error('Error in GET /api/users:', error);
    res.status(500).json({ error: 'Failed to fetch user directory' });
  }
});

router.patch(
  '/:id/role',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const targetId = Number(req.params.id);
      const nextRole = req.body.role;

      if (!Number.isInteger(targetId) || targetId <= 0) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }
      if (!['student', 'supervisor', 'admin'].includes(nextRole)) {
        return res.status(400).json({ error: 'Role must be student, supervisor, or admin.' });
      }

      const existing = await db
        .select()
        .from(users)
        .where(eq(users.id, targetId))
        .limit(1);

      if (existing.length === 0) {
        return res.status(404).json({ error: 'User not found.' });
      }

      const updated = await db
        .update(users)
        .set({ role: nextRole })
        .where(eq(users.id, targetId))
        .returning();

      await logAudit({
        actor: req.dbUser!,
        action: 'USER_ROLE_UPDATED',
        entityType: 'user',
        entityId: targetId,
        summary: `Changed role for ${existing[0].email} from ${existing[0].role} to ${nextRole}.`,
      });

      res.json({ user: sanitizeUser(updated[0]) });
    } catch (error) {
      console.error('Error in PATCH /api/users/:id/role:', error);
      res.status(500).json({ error: 'Failed to update user role' });
    }
  }
);

export default router;
