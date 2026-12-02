import { db } from './index.ts';
import { auditLogs, notifications } from './schema.ts';

export interface AuditActor {
  id?: number | null;
  email: string;
  role: string;
}

export async function logAudit(params: {
  actor: AuditActor;
  action: string;
  entityType: string;
  entityId?: number | null;
  summary: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actorId: params.actor.id ?? null,
      actorEmail: params.actor.email,
      actorRole: params.actor.role,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      summary: params.summary,
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}

export async function notifyUsers(params: {
  userIds: number[];
  title: string;
  message: string;
  category?: string;
  projectId?: number | null;
}) {
  const uniqueIds = Array.from(new Set(params.userIds)).filter((id) => Number.isInteger(id) && id > 0);
  if (uniqueIds.length === 0) return;

  try {
    await db.insert(notifications).values(
      uniqueIds.map((userId) => ({
        userId,
        title: params.title,
        message: params.message,
        category: params.category ?? 'system',
        projectId: params.projectId ?? null,
        isRead: false,
      }))
    );
  } catch (error) {
    console.error('Failed to create notifications:', error);
  }
}
