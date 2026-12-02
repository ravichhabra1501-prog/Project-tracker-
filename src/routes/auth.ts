import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, isNotNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { notifications, teamInvitations, teams, users } from '../db/schema.ts';
import { ensureSeedData } from '../db/seed.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { logAudit } from '../db/audit.ts';
import {
  hashPassword,
  sanitizeUser,
  signSessionToken,
  verifyPassword,
} from '../lib/session.ts';
import { classifyAcademicRoleWithGemini } from '../lib/gemini.ts';

const router = Router();

const VALID_ROLES = ['student', 'supervisor', 'admin'] as const;
const ROLE_LABELS: Record<string, string> = {
  student: 'Student',
  supervisor: 'Supervisor',
  admin: 'Administrator',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.get('/bootstrap-status', async (_req, res) => {
  try {
    await ensureSeedData();
    const claimedAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          or(eq(users.role, 'admin'), eq(users.isWorkspaceOwner, true)),
          isNotNull(users.passwordHash)
        )
      )
      .limit(1);

    res.json({ adminPasswordClaimed: claimedAdmins.length > 0 });
  } catch (error) {
    console.error('Error in GET /api/auth/bootstrap-status:', error);
    res.status(500).json({ error: 'Failed to inspect workspace setup state' });
  }
});

router.post('/recognize-role', async (req, res) => {
  try {
    await ensureSeedData();
    const identifier =
      typeof req.body.identifier === 'string'
        ? req.body.identifier.trim().slice(0, 160)
        : '';
    const name =
      typeof req.body.name === 'string'
        ? req.body.name.trim().slice(0, 100)
        : '';

    if (identifier.length < 3) {
      return res
        .status(400)
        .json({ error: 'Enter at least 3 characters of your Login ID.' });
    }

    const normalized = identifier.toLowerCase();
    const matchedUsers = await db
      .select({ role: users.role })
      .from(users)
      .where(
        or(
          sql`lower(${users.email}) = ${normalized}`,
          sql`lower(coalesce(${users.academicId}, '')) = ${normalized}`
        )
      )
      .limit(1);

    if (matchedUsers.length > 0) {
      const dbRole = matchedUsers[0].role as 'student' | 'supervisor' | 'admin';
      return res.json({
        recognizedRole: dbRole,
        roleLabel: ROLE_LABELS[dbRole] ?? dbRole,
        source: 'directory',
        confidence: 'high',
        reason: `Recognized registered ${ROLE_LABELS[dbRole] ?? dbRole} account in institutional directory.`,
      });
    }

    const aiResult = await classifyAcademicRoleWithGemini(identifier, name);
    return res.json({
      recognizedRole: aiResult.recognizedRole,
      roleLabel: ROLE_LABELS[aiResult.recognizedRole] ?? aiResult.recognizedRole,
      source: 'ai',
      confidence: aiResult.confidence,
      reason: aiResult.reason,
    });
  } catch (error: any) {
    console.error('Error in POST /api/auth/recognize-role:', error);
    const message =
      error?.message || 'Unable to classify Login ID role with Gemini.';
    res.status(502).json({ error: message });
  }
});

router.post('/login', async (req, res) => {
  try {
    await ensureSeedData();
    const loginId =
      typeof req.body.loginId === 'string' ? req.body.loginId.trim() : '';
    const password =
      typeof req.body.password === 'string' ? req.body.password : '';
    const requestedRole = req.body.role;

    if (!loginId || !password) {
      return res
        .status(400)
        .json({ error: 'Login ID and password are required.' });
    }
    if (requestedRole !== undefined && !VALID_ROLES.includes(requestedRole)) {
      return res.status(400).json({ error: 'Invalid login role specified.' });
    }

    const normalizedLogin = loginId.toLowerCase();
    const matchedUsers = await db
      .select()
      .from(users)
      .where(
        or(
          sql`lower(${users.email}) = ${normalizedLogin}`,
          sql`lower(coalesce(${users.academicId}, '')) = ${normalizedLogin}`
        )
      )
      .limit(1);

    if (matchedUsers.length === 0) {
      return res.status(401).json({ error: 'Invalid Login ID or password.' });
    }

    const user = matchedUsers[0];
    if (!user.passwordHash) {
      return res.status(401).json({
        error:
          'Password login is not configured for this account. Use Continue with Google, or set a password in Profile after signing in.',
      });
    }

    const passwordValid = await verifyPassword(password, user.passwordHash);
    if (!passwordValid) {
      return res.status(401).json({ error: 'Invalid Login ID or password.' });
    }

    let activeUser = user;
    if (requestedRole) {
      if (user.isWorkspaceOwner && user.role !== requestedRole) {
        const updated = await db
          .update(users)
          .set({ role: requestedRole })
          .where(eq(users.id, user.id))
          .returning();
        activeUser = updated[0];
      } else if (!user.isWorkspaceOwner && user.role !== requestedRole) {
        return res.status(403).json({
          error: `Access denied for the ${ROLE_LABELS[requestedRole]} portal. Your account holds the ${ROLE_LABELS[user.role] ?? user.role} role.`,
        });
      }
    }

    const token = signSessionToken({
      userId: activeUser.id,
      uid: activeUser.uid,
      email: activeUser.email,
    });

    await logAudit({
      actor: {
        id: activeUser.id,
        email: activeUser.email,
        role: activeUser.role,
      },
      action: 'PORTAL_LOGIN',
      entityType: 'user',
      entityId: activeUser.id,
      summary: `Signed in automatically as ${activeUser.role} with Login ID.`,
    });

    res.json({ token, user: sanitizeUser(activeUser) });
  } catch (error) {
    console.error('Error in POST /api/auth/login:', error);
    res.status(500).json({ error: 'Failed to sign in' });
  }
});

router.post('/register', async (req, res) => {
  try {
    await ensureSeedData();
    const email =
      typeof req.body.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    const name =
      typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const password =
      typeof req.body.password === 'string' ? req.body.password : '';
    const department =
      typeof req.body.department === 'string' && req.body.department.trim()
        ? req.body.department.trim()
        : 'Computer Science & Engineering';
    const academicIdInput =
      typeof req.body.academicId === 'string'
        ? req.body.academicId.trim()
        : '';

    if (!EMAIL_PATTERN.test(email)) {
      return res
        .status(400)
        .json({ error: 'Please enter a valid institutional email address.' });
    }
    if (name.length < 2 || name.length > 100) {
      return res
        .status(400)
        .json({ error: 'Full name must be between 2 and 100 characters.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res
        .status(400)
        .json({ error: 'Password must be between 8 and 128 characters.' });
    }

    const existingEmail = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);

    if (existingEmail.length > 0) {
      return res.status(409).json({
        error:
          'An account with this email already exists. Sign in with your password or Continue with Google.',
      });
    }

    if (academicIdInput) {
      const existingAcademic = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(coalesce(${users.academicId}, '')) = ${academicIdInput.toLowerCase()}`)
        .limit(1);
      if (existingAcademic.length > 0) {
        return res.status(409).json({
          error: 'This Academic ID is already registered to another user.',
        });
      }
    }

    const passwordHash = await hashPassword(password);
    const academicId =
      academicIdInput || `STU-${Math.floor(1000 + Math.random() * 9000)}`;

    const inserted = await db
      .insert(users)
      .values({
        uid: `local:${crypto.randomUUID()}`,
        email,
        name,
        role: 'student',
        department,
        academicId,
        passwordHash,
        isWorkspaceOwner: false,
      })
      .returning();

    const newUser = inserted[0];
    const token = signSessionToken({
      userId: newUser.id,
      uid: newUser.uid,
      email: newUser.email,
    });

    await logAudit({
      actor: newUser,
      action: 'USER_REGISTERED',
      entityType: 'user',
      entityId: newUser.id,
      summary: `Student account registered for ${newUser.email}.`,
    });

    res.status(201).json({ token, user: sanitizeUser(newUser) });
  } catch (error) {
    console.error('Error in POST /api/auth/register:', error);
    res.status(500).json({ error: 'Failed to register student account' });
  }
});

router.post('/claim-admin', async (req, res) => {
  try {
    await ensureSeedData();
    const email =
      typeof req.body.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    const name =
      typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const password =
      typeof req.body.password === 'string' ? req.body.password : '';

    if (!EMAIL_PATTERN.test(email)) {
      return res
        .status(400)
        .json({ error: 'Please enter a valid administrator email address.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res
        .status(400)
        .json({ error: 'Password must be between 8 and 128 characters.' });
    }

    const passwordHash = await hashPassword(password);

    const claimedUser = await db.transaction(async (tx) => {
      const alreadyClaimed = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            or(eq(users.role, 'admin'), eq(users.isWorkspaceOwner, true)),
            isNotNull(users.passwordHash)
          )
        )
        .limit(1);

      if (alreadyClaimed.length > 0) {
        return { conflict: true as const };
      }

      const existing = await tx
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1);

      if (existing.length > 0) {
        const updated = await tx
          .update(users)
          .set({
            passwordHash,
            role: 'admin',
            isWorkspaceOwner: true,
            name: name.length >= 2 ? name : existing[0].name,
          })
          .where(eq(users.id, existing[0].id))
          .returning();
        return { conflict: false as const, user: updated[0] };
      }

      const fallbackName =
        name.length >= 2
          ? name
          : email
              .split('@')[0]
              .replace(/[._-]+/g, ' ')
              .replace(/\b\w/g, (c: string) => c.toUpperCase());

      const inserted = await tx
        .insert(users)
        .values({
          uid: `local:${crypto.randomUUID()}`,
          email,
          name: fallbackName,
          role: 'admin',
          department: 'Computer Science & Engineering',
          academicId: 'ADM-001',
          passwordHash,
          isWorkspaceOwner: true,
        })
        .returning();

      return { conflict: false as const, user: inserted[0] };
    });

    if (claimedUser.conflict) {
      return res.status(403).json({
        error:
          'Administrator password setup has already been completed. Sign in with your Login ID and password or Google.',
      });
    }

    const token = signSessionToken({
      userId: claimedUser.user.id,
      uid: claimedUser.user.uid,
      email: claimedUser.user.email,
    });

    await logAudit({
      actor: claimedUser.user,
      action: 'ADMIN_PASSWORD_CLAIMED',
      entityType: 'user',
      entityId: claimedUser.user.id,
      summary: `Initial administrator password configured for ${claimedUser.user.email}.`,
    });

    res.status(201).json({ token, user: sanitizeUser(claimedUser.user) });
  } catch (error) {
    console.error('Error in POST /api/auth/claim-admin:', error);
    res.status(500).json({ error: 'Failed to configure administrator password' });
  }
});

router.post('/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const currentPassword =
      typeof req.body.currentPassword === 'string'
        ? req.body.currentPassword
        : '';
    const newPassword =
      typeof req.body.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 8 || newPassword.length > 128) {
      return res
        .status(400)
        .json({ error: 'New password must be between 8 and 128 characters.' });
    }

    if (user.passwordHash) {
      if (!currentPassword) {
        return res
          .status(400)
          .json({ error: 'Current password is required to set a new password.' });
      }
      const matches = await verifyPassword(currentPassword, user.passwordHash);
      if (!matches) {
        return res
          .status(401)
          .json({ error: 'Current password is incorrect.' });
      }
    }

    const nextHash = await hashPassword(newPassword);
    await db
      .update(users)
      .set({ passwordHash: nextHash })
      .where(eq(users.id, user.id));

    await logAudit({
      actor: user,
      action: 'PASSWORD_UPDATED',
      entityType: 'user',
      entityId: user.id,
      summary: `${user.email} updated account password credentials.`,
    });

    res.json({ success: true, hasPassword: true });
  } catch (error) {
    console.error('Error in POST /api/auth/change-password:', error);
    res.status(500).json({ error: 'Failed to update password' });
  }
});

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;

    const [unreadNotifications, pendingInvites] = await Promise.all([
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, user.id))
        .orderBy(desc(notifications.createdAt)),
      db
        .select({
          id: teamInvitations.id,
          teamId: teamInvitations.teamId,
          teamName: teams.name,
          invitedEmail: teamInvitations.invitedEmail,
          status: teamInvitations.status,
          createdAt: teamInvitations.createdAt,
        })
        .from(teamInvitations)
        .innerJoin(teams, eq(teamInvitations.teamId, teams.id))
        .where(eq(teamInvitations.invitedEmail, user.email.toLowerCase())),
    ]);

    res.json({
      user: sanitizeUser(user),
      unreadCount: unreadNotifications.filter((n) => !n.isRead).length,
      pendingInvitations: pendingInvites.filter((i) => i.status === 'pending'),
    });
  } catch (error) {
    console.error('Error in GET /api/auth/me:', error);
    res.status(500).json({ error: 'Failed to load authenticated profile' });
  }
});

router.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const department =
      typeof req.body.department === 'string' ? req.body.department.trim() : '';
    const academicId =
      typeof req.body.academicId === 'string' ? req.body.academicId.trim() : '';

    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({ error: 'Name must be between 2 and 100 characters.' });
    }

    const updated = await db
      .update(users)
      .set({
        name,
        department: department || user.department,
        academicId: academicId || user.academicId,
      })
      .where(eq(users.id, user.id))
      .returning();

    await logAudit({
      actor: user,
      action: 'PROFILE_UPDATED',
      entityType: 'user',
      entityId: user.id,
      summary: `${user.email} updated profile metadata.`,
    });

    res.json({ user: sanitizeUser(updated[0]) });
  } catch (error) {
    console.error('Error in PATCH /api/auth/profile:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Allows verified workspace owner or admin to evaluate different role perspectives while maintaining strict backend RBAC
router.post('/switch-role', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    if (!user.isWorkspaceOwner && user.role !== 'admin') {
      return res.status(403).json({
        error: 'Forbidden: Only workspace administrators can switch evaluation roles.',
      });
    }

    const targetRole = req.body.role;
    if (!VALID_ROLES.includes(targetRole)) {
      return res.status(400).json({ error: 'Invalid role specified.' });
    }

    const updated = await db
      .update(users)
      .set({ role: targetRole })
      .where(eq(users.id, user.id))
      .returning();

    await logAudit({
      actor: { id: user.id, email: user.email, role: targetRole },
      action: 'ROLE_SWITCHED',
      entityType: 'user',
      entityId: user.id,
      summary: `Workspace owner ${user.email} switched active role to ${targetRole}.`,
    });

    res.json({ user: sanitizeUser(updated[0]) });
  } catch (error) {
    console.error('Error in POST /api/auth/switch-role:', error);
    res.status(500).json({ error: 'Failed to switch role' });
  }
});

// Enforces role portal authorization upon login; verified workspace owners can sign into any of the 3 portals
router.post('/verify-portal', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const requestedRole = req.body.role;

    if (!VALID_ROLES.includes(requestedRole)) {
      return res.status(400).json({ error: 'Invalid login role portal selected.' });
    }

    if (user.isWorkspaceOwner) {
      if (user.role !== requestedRole) {
        const updated = await db
          .update(users)
          .set({ role: requestedRole })
          .where(eq(users.id, user.id))
          .returning();

        await logAudit({
          actor: { id: user.id, email: user.email, role: requestedRole },
          action: 'PORTAL_LOGIN',
          entityType: 'user',
          entityId: user.id,
          summary: `Signed into ${requestedRole} portal.`,
        });

        return res.json({ user: sanitizeUser(updated[0]) });
      }
      return res.json({ user: sanitizeUser(user) });
    }

    if (user.role !== requestedRole) {
      return res.status(403).json({
        error: `Access denied for the ${ROLE_LABELS[requestedRole]} portal. Your account holds the ${ROLE_LABELS[user.role] ?? user.role} role.`,
      });
    }

    res.json({ user: sanitizeUser(user) });
  } catch (error) {
    console.error('Error in POST /api/auth/verify-portal:', error);
    res.status(500).json({ error: 'Failed to verify portal access' });
  }
});

export default router;
