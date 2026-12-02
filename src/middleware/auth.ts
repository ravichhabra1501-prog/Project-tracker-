import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/session.ts';
import { getOrCreateUser, getUserById, type DbUser } from '../db/users.ts';
import { ensureSeedData } from '../db/seed.ts';

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const session = verifySessionToken(token);
    if (session) {
      await ensureSeedData();
      const dbUser = await getUserById(session.userId);
      if (
        !dbUser ||
        dbUser.uid !== session.uid ||
        dbUser.email.toLowerCase() !== session.email.toLowerCase()
      ) {
        return res.status(401).json({ error: 'Unauthorized: Session is no longer valid' });
      }
      req.dbUser = dbUser;
      return next();
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    if (!decodedToken.email) {
      return res.status(401).json({ error: 'Unauthorized: Account email is required' });
    }

    await ensureSeedData();
    const dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email,
      decodedToken.name
    );

    req.firebaseUser = decodedToken;
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};

export const requireRole = (...allowedRoles: Array<'student' | 'supervisor' | 'admin'>) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required' });
    }
    if (!allowedRoles.includes(req.dbUser.role as 'student' | 'supervisor' | 'admin')) {
      return res.status(403).json({
        error: `Forbidden: Access restricted to ${allowedRoles.join(' or ')} role(s).`,
      });
    }
    next();
  };
};
