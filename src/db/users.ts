import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export type DbUser = typeof users.$inferSelect;

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
): Promise<DbUser> {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existingByUid = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existingByUid.length > 0) {
      return existingByUid[0];
    }

    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingByEmail.length > 0) {
      const updated = await db
        .update(users)
        .set({
          uid,
          name: displayName?.trim() || existingByEmail[0].name,
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return updated[0];
    }

    // Check if any workspace owner exists yet so only the initial owner becomes admin
    const ownerCheck = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.isWorkspaceOwner, true));

    const hasOwner = (ownerCheck[0]?.count ?? 0) > 0;
    const isOwner = !hasOwner;
    const fallbackName =
      displayName?.trim() ||
      normalizedEmail.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        name: fallbackName,
        role: isOwner ? 'admin' : 'student',
        department: 'Computer Science & Engineering',
        academicId: isOwner ? 'ADM-001' : `STU-${Math.floor(1000 + Math.random() * 9000)}`,
        isWorkspaceOwner: isOwner,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: normalizedEmail },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database error in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function getUserById(id: number): Promise<DbUser | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database error in getUserById:', error);
    throw new Error('Failed to load user record.', { cause: error });
  }
}
