import { Router } from 'express';
import { asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { evaluationCriteria, evaluations } from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { getProjectAccessContext } from '../lib/project-access.ts';
import { logAudit, notifyUsers } from '../db/audit.ts';

const router = Router();

router.get('/criteria', requireAuth, async (_req, res) => {
  try {
    const criteria = await db
      .select()
      .from(evaluationCriteria)
      .orderBy(asc(evaluationCriteria.orderIndex));
    res.json({ criteria });
  } catch (error) {
    console.error('Error in GET /api/evaluations/criteria:', error);
    res.status(500).json({ error: 'Failed to load evaluation criteria' });
  }
});

router.put(
  '/criteria',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const items = Array.isArray(req.body.criteria) ? req.body.criteria : [];
      if (items.length === 0) {
        return res.status(400).json({ error: 'At least one evaluation criterion is required.' });
      }

      interface CriterionInput {
        name: string;
        description: string;
        weightPercent: number;
        orderIndex: number;
      }

      const normalized: CriterionInput[] = items.map(
        (item: Record<string, unknown>, idx: number) => ({
          name: typeof item.name === 'string' ? item.name.trim() : '',
          description:
            typeof item.description === 'string' ? item.description.trim() : '',
          weightPercent: Number(item.weightPercent),
          orderIndex: idx + 1,
        })
      );

      for (const c of normalized) {
        if (!c.name || !Number.isInteger(c.weightPercent) || c.weightPercent <= 0) {
          return res.status(400).json({
            error: 'Each criterion requires a name and a positive integer weight percentage.',
          });
        }
      }

      // Business Rule: Evaluation weights must sum to exactly 100%
      const totalWeight = normalized.reduce((acc, c) => acc + c.weightPercent, 0);
      if (totalWeight !== 100) {
        return res.status(400).json({
          error: `Business rule violation: Evaluation criteria weights must sum to exactly 100% (currently ${totalWeight}%).`,
        });
      }

      const updated = await db.transaction(async (tx) => {
        await tx.delete(evaluationCriteria);
        return tx.insert(evaluationCriteria).values(normalized).returning();
      });

      await logAudit({
        actor: req.dbUser!,
        action: 'EVALUATION_CRITERIA_UPDATED',
        entityType: 'evaluation_criteria',
        summary: `Reconfigured evaluation rubric (${normalized
          .map((c) => `${c.name} ${c.weightPercent}%`)
          .join(', ')}).`,
      });

      res.json({ criteria: updated });
    } catch (error) {
      console.error('Error in PUT /api/evaluations/criteria:', error);
      res.status(500).json({ error: 'Failed to update evaluation criteria' });
    }
  }
);

router.post('/project/:projectId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params.projectId);
    const user = req.dbUser!;
    const rawScoresInput = Array.isArray(req.body.scores) ? req.body.scores : [];
    const overallRemarks =
      typeof req.body.overallRemarks === 'string'
        ? req.body.overallRemarks.trim()
        : '';

    if (!Number.isInteger(projectId) || !overallRemarks) {
      return res.status(400).json({
        error: 'Project ID, criterion scores, and overall remarks are required.',
      });
    }

    const ctx = await getProjectAccessContext(projectId, user);
    if (!ctx) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    // Business Rule: Only the assigned supervisor or an admin can submit evaluations
    if (!ctx.canReviewOrComplete) {
      return res.status(403).json({
        error:
          'Forbidden: Only the assigned supervisor or an administrator can submit project evaluations.',
      });
    }

    const criteria = await db
      .select()
      .from(evaluationCriteria)
      .orderBy(asc(evaluationCriteria.orderIndex));

    const scoreMap = new Map<number, { rawScore: number; comment: string }>();
    for (const entry of rawScoresInput) {
      const criterionId = Number(entry.criterionId);
      const rawScore = Number(entry.rawScore);
      if (
        !Number.isInteger(criterionId) ||
        Number.isNaN(rawScore) ||
        rawScore < 0 ||
        rawScore > 100
      ) {
        return res.status(400).json({
          error: 'Each criterion score must be a number between 0 and 100.',
        });
      }
      scoreMap.set(criterionId, {
        rawScore,
        comment: typeof entry.comment === 'string' ? entry.comment.trim() : '',
      });
    }

    const breakdown = criteria.map((c) => {
      const submitted = scoreMap.get(c.id);
      const rawScore = submitted ? submitted.rawScore : 0;
      const weightedPoints = Number(((rawScore * c.weightPercent) / 100).toFixed(2));
      return {
        criterionId: c.id,
        name: c.name,
        weightPercent: c.weightPercent,
        rawScore,
        weightedPoints,
        comment: submitted?.comment || '',
      };
    });

    const totalWeightedScore = Number(
      breakdown.reduce((acc, item) => acc + item.weightedPoints, 0).toFixed(2)
    );

    const [evaluation] = await db
      .insert(evaluations)
      .values({
        projectId,
        evaluatorId: user.id,
        totalWeightedScore,
        overallRemarks,
        scoresJson: JSON.stringify(breakdown),
        submittedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: evaluations.projectId,
        set: {
          evaluatorId: user.id,
          totalWeightedScore,
          overallRemarks,
          scoresJson: JSON.stringify(breakdown),
          submittedAt: new Date(),
        },
      })
      .returning();

    await notifyUsers({
      userIds: ctx.memberIds,
      title: `Project Evaluated: ${totalWeightedScore}%`,
      message: `${user.name} submitted the weighted evaluation for "${ctx.project.title}" (Final Score: ${totalWeightedScore}/100).`,
      category: 'evaluation',
      projectId,
    });

    await logAudit({
      actor: user,
      action: 'EVALUATION_SUBMITTED',
      entityType: 'evaluation',
      entityId: evaluation.id,
      summary: `Submitted weighted evaluation (${totalWeightedScore}%) for "${ctx.project.title}".`,
    });

    res.status(201).json({
      evaluation: {
        ...evaluation,
        scores: breakdown,
      },
    });
  } catch (error) {
    console.error('Error in POST /api/evaluations/project/:projectId:', error);
    res.status(500).json({ error: 'Failed to submit evaluation' });
  }
});

export default router;
