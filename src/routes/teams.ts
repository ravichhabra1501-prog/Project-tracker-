import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  projects,
  teamInvitations,
  teamMembers,
  teams,
  users,
} from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { logAudit, notifyUsers } from '../db/audit.ts';

const router = Router();

router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;

    const [allTeams, allMembers, allUsers, allInvitations, allProjects] =
      await Promise.all([
        db.select().from(teams).orderBy(desc(teams.createdAt)),
        db.select().from(teamMembers),
        db.select().from(users),
        db.select().from(teamInvitations).orderBy(desc(teamInvitations.createdAt)),
        db.select().from(projects),
      ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));

    let visibleTeams = allTeams;
    if (user.role === 'student') {
      const myTeamIds = new Set(
        allMembers.filter((m) => m.userId === user.id).map((m) => m.teamId)
      );
      visibleTeams = allTeams.filter((t) => myTeamIds.has(t.id));
    } else if (user.role === 'supervisor') {
      const supervisedTeamIds = new Set(
        allProjects
          .filter((p) => p.supervisorId === user.id)
          .map((p) => p.teamId)
      );
      visibleTeams = allTeams.filter((t) => supervisedTeamIds.has(t.id));
    }

    const enriched = visibleTeams.map((t) => {
      const members = allMembers
        .filter((m) => m.teamId === t.id)
        .map((m) => {
          const u = userMap.get(m.userId);
          return u
            ? {
                id: u.id,
                name: u.name,
                email: u.email,
                department: u.department,
                academicId: u.academicId,
                isLeader: t.leaderId === u.id,
              }
            : null;
        })
        .filter(Boolean);

      const invitations = allInvitations.filter((inv) => inv.teamId === t.id);
      const project = allProjects.find((p) => p.teamId === t.id) ?? null;

      return {
        ...t,
        leaderName: userMap.get(t.leaderId)?.name ?? 'Unknown',
        members,
        invitations,
        project: project
          ? {
              id: project.id,
              title: project.title,
              proposalStatus: project.proposalStatus,
            }
          : null,
      };
    });

    const myInvitations = allInvitations
      .filter(
        (inv) =>
          inv.invitedEmail.toLowerCase() === user.email.toLowerCase() &&
          inv.status === 'pending'
      )
      .map((inv) => {
        const team = allTeams.find((t) => t.id === inv.teamId);
        const inviter = userMap.get(inv.invitedById);
        return {
          ...inv,
          teamName: team?.name ?? 'Team',
          cohort: team?.cohort ?? 'Fall 2026',
          invitedByName: inviter?.name ?? 'Team Leader',
        };
      });

    res.json({ teams: enriched, myInvitations });
  } catch (error) {
    console.error('Error in GET /api/teams:', error);
    res.status(500).json({ error: 'Failed to load teams' });
  }
});

router.post(
  '/',
  requireAuth,
  requireRole('student', 'admin'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      const cohort =
        typeof req.body.cohort === 'string' && req.body.cohort.trim()
          ? req.body.cohort.trim()
          : 'Fall 2026';

      if (name.length < 2 || name.length > 80) {
        return res
          .status(400)
          .json({ error: 'Team name must be between 2 and 80 characters.' });
      }

      const leaderId =
        user.role === 'admin' && Number.isInteger(Number(req.body.leaderId))
          ? Number(req.body.leaderId)
          : user.id;

      const created = await db.transaction(async (tx) => {
        const [newTeam] = await tx
          .insert(teams)
          .values({ name, cohort, leaderId })
          .returning();

        await tx.insert(teamMembers).values({
          teamId: newTeam.id,
          userId: leaderId,
        });

        return newTeam;
      });

      await logAudit({
        actor: user,
        action: 'TEAM_CREATED',
        entityType: 'team',
        entityId: created.id,
        summary: `Created team "${created.name}" (${created.cohort}).`,
      });

      res.status(201).json({ team: created });
    } catch (error) {
      console.error('Error in POST /api/teams:', error);
      res.status(500).json({ error: 'Failed to create team' });
    }
  }
);

router.post('/:id/invite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const teamId = Number(req.params.id);
    const invitedEmail =
      typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!Number.isInteger(teamId) || teamId <= 0) {
      return res.status(400).json({ error: 'Invalid team ID.' });
    }
    if (!invitedEmail || !invitedEmail.includes('@')) {
      return res.status(400).json({ error: 'Valid student email is required.' });
    }

    const teamRows = await db
      .select()
      .from(teams)
      .where(eq(teams.id, teamId))
      .limit(1);
    if (teamRows.length === 0) {
      return res.status(404).json({ error: 'Team not found.' });
    }
    const team = teamRows[0];

    if (user.role !== 'admin' && team.leaderId !== user.id) {
      return res
        .status(403)
        .json({ error: 'Forbidden: Only the team leader or an administrator can send invitations.' });
    }

    const existingInvite = await db
      .select()
      .from(teamInvitations)
      .where(
        and(
          eq(teamInvitations.teamId, teamId),
          eq(teamInvitations.invitedEmail, invitedEmail),
          eq(teamInvitations.status, 'pending')
        )
      )
      .limit(1);

    if (existingInvite.length > 0) {
      return res.status(400).json({ error: 'An active invitation already exists for this email.' });
    }

    const [invitation] = await db
      .insert(teamInvitations)
      .values({
        teamId,
        invitedEmail,
        invitedById: user.id,
        status: 'pending',
      })
      .returning();

    const targetUser = await db
      .select()
      .from(users)
      .where(eq(users.email, invitedEmail))
      .limit(1);

    if (targetUser.length > 0) {
      await notifyUsers({
        userIds: [targetUser[0].id],
        title: `Team Invitation: ${team.name}`,
        message: `${user.name} invited you to join ${team.name} (${team.cohort}).`,
        category: 'team',
      });
    }

    await logAudit({
      actor: user,
      action: 'TEAM_INVITATION_SENT',
      entityType: 'team',
      entityId: teamId,
      summary: `Invited ${invitedEmail} to join ${team.name}.`,
    });

    res.status(201).json({ invitation });
  } catch (error) {
    console.error('Error in POST /api/teams/:id/invite:', error);
    res.status(500).json({ error: 'Failed to send team invitation' });
  }
});

router.post('/invitations/:id/respond', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const invitationId = Number(req.params.id);
    const decision = req.body.decision;

    if (!Number.isInteger(invitationId) || invitationId <= 0) {
      return res.status(400).json({ error: 'Invalid invitation ID.' });
    }
    if (!['accept', 'decline'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be accept or decline.' });
    }

    const invRows = await db
      .select()
      .from(teamInvitations)
      .where(eq(teamInvitations.id, invitationId))
      .limit(1);
    if (invRows.length === 0) {
      return res.status(404).json({ error: 'Invitation not found.' });
    }
    const inv = invRows[0];

    if (
      inv.invitedEmail.toLowerCase() !== user.email.toLowerCase() &&
      user.role !== 'admin'
    ) {
      return res.status(403).json({
        error: 'Forbidden: You can only respond to your own invitations.',
      });
    }

    if (inv.status !== 'pending') {
      return res.status(400).json({ error: 'This invitation has already been processed.' });
    }

    const nextStatus = decision === 'accept' ? 'accepted' : 'declined';

    await db.transaction(async (tx) => {
      await tx
        .update(teamInvitations)
        .set({ status: nextStatus })
        .where(eq(teamInvitations.id, invitationId));

      if (decision === 'accept') {
        const existingMembership = await tx
          .select()
          .from(teamMembers)
          .where(
            and(
              eq(teamMembers.teamId, inv.teamId),
              eq(teamMembers.userId, user.id)
            )
          )
          .limit(1);

        if (existingMembership.length === 0) {
          await tx.insert(teamMembers).values({
            teamId: inv.teamId,
            userId: user.id,
          });
        }
      }
    });

    await logAudit({
      actor: user,
      action: decision === 'accept' ? 'TEAM_INVITE_ACCEPTED' : 'TEAM_INVITE_DECLINED',
      entityType: 'team',
      entityId: inv.teamId,
      summary: `${user.email} ${nextStatus} invitation #${invitationId}.`,
    });

    res.json({ status: nextStatus });
  } catch (error) {
    console.error('Error in POST /api/teams/invitations/:id/respond:', error);
    res.status(500).json({ error: 'Failed to respond to invitation' });
  }
});

router.patch('/:id/leader', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const teamId = Number(req.params.id);
    const newLeaderId = Number(req.body.leaderId);

    if (!Number.isInteger(teamId) || !Number.isInteger(newLeaderId)) {
      return res.status(400).json({ error: 'Invalid team or leader ID.' });
    }

    const teamRows = await db
      .select()
      .from(teams)
      .where(eq(teams.id, teamId))
      .limit(1);
    if (teamRows.length === 0) {
      return res.status(404).json({ error: 'Team not found.' });
    }
    const team = teamRows[0];

    if (user.role !== 'admin' && team.leaderId !== user.id) {
      return res.status(403).json({
        error: 'Forbidden: Only the current team leader or an administrator can reassign leadership.',
      });
    }

    const membership = await db
      .select()
      .from(teamMembers)
      .where(
        and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, newLeaderId))
      )
      .limit(1);

    if (membership.length === 0) {
      return res
        .status(400)
        .json({ error: 'Selected leader must be an active member of the team.' });
    }

    const [updated] = await db
      .update(teams)
      .set({ leaderId: newLeaderId })
      .where(eq(teams.id, teamId))
      .returning();

    await logAudit({
      actor: user,
      action: 'TEAM_LEADER_CHANGED',
      entityType: 'team',
      entityId: teamId,
      summary: `Transferred leadership of ${team.name} to user #${newLeaderId}.`,
    });

    res.json({ team: updated });
  } catch (error) {
    console.error('Error in PATCH /api/teams/:id/leader:', error);
    res.status(500).json({ error: 'Failed to reassign team leader' });
  }
});

router.post(
  '/:id/members',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const teamId = Number(req.params.id);
      const userId = Number(req.body.userId);
      if (!Number.isInteger(teamId) || !Number.isInteger(userId)) {
        return res.status(400).json({ error: 'Invalid team or user ID.' });
      }

      const existing = await db
        .select()
        .from(teamMembers)
        .where(
          and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId))
        )
        .limit(1);

      if (existing.length > 0) {
        return res.status(400).json({ error: 'User is already a member of this team.' });
      }

      await db.insert(teamMembers).values({ teamId, userId });

      await logAudit({
        actor: req.dbUser!,
        action: 'ADMIN_MEMBER_ADDED',
        entityType: 'team',
        entityId: teamId,
        summary: `Administrator added user #${userId} to team #${teamId}.`,
      });

      res.status(201).json({ success: true });
    } catch (error) {
      console.error('Error in POST /api/teams/:id/members:', error);
      res.status(500).json({ error: 'Failed to add member to team' });
    }
  }
);

router.delete(
  '/:id/members/:userId',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const teamId = Number(req.params.id);
      const userId = Number(req.params.userId);

      const teamRows = await db
        .select()
        .from(teams)
        .where(eq(teams.id, teamId))
        .limit(1);
      if (teamRows.length === 0) {
        return res.status(404).json({ error: 'Team not found.' });
      }
      if (teamRows[0].leaderId === userId) {
        return res.status(400).json({
          error: 'Transfer team leadership before removing the current team leader.',
        });
      }

      await db
        .delete(teamMembers)
        .where(
          and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId))
        );

      await logAudit({
        actor: req.dbUser!,
        action: 'ADMIN_MEMBER_REMOVED',
        entityType: 'team',
        entityId: teamId,
        summary: `Administrator removed user #${userId} from team #${teamId}.`,
      });

      res.json({ success: true });
    } catch (error) {
      console.error('Error in DELETE /api/teams/:id/members/:userId:', error);
      res.status(500).json({ error: 'Failed to remove team member' });
    }
  }
);

export default router;
