import type { NextFunction, Request, Response } from 'express';
import { count, eq } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { db } from '../../src/db/index.ts';
import { users } from '../../src/db/schema.ts';
import type { UserRole } from '../../src/types/cris.ts';
import { verifySessionJwt } from '../auth/localAuth.ts';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  zoneAccess: string;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

export const OWNER_EMAIL = 'niharikasingh11892@gmail.com';

export function toSafeDbUser(row: typeof users.$inferSelect): DbUser {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    displayName: row.displayName,
    role: row.role as UserRole,
    zoneAccess: row.zoneAccess,
    isActive: row.isActive,
  };
}

export async function syncFirebaseUserToDatabase(decoded: DecodedIdToken): Promise<DbUser> {
  const email = (decoded.email ?? `${decoded.uid}@cris.local`).toLowerCase();
  const displayName = decoded.name || email.split('@')[0] || 'Railway User';

  // Check by uid first, then by email (supports users who registered with password earlier)
  const existingByUid = await db
    .select()
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  if (existingByUid.length > 0) {
    const [updated] = await db
      .update(users)
      .set({
        email,
        displayName,
        emailVerified: true,
        lastLoginAt: new Date(),
      })
      .where(eq(users.id, existingByUid[0].id))
      .returning();
    return toSafeDbUser(updated);
  }

  const existingByEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existingByEmail.length > 0) {
    const [updated] = await db
      .update(users)
      .set({
        displayName: existingByEmail[0].displayName || displayName,
        emailVerified: true,
        lastLoginAt: new Date(),
      })
      .where(eq(users.id, existingByEmail[0].id))
      .returning();
    return toSafeDbUser(updated);
  }

  // First user or workspace owner receives ADMIN role automatically
  const [{ totalUsers }] = await db.select({ totalUsers: count() }).from(users);
  const initialRole: UserRole =
    email === OWNER_EMAIL || totalUsers === 0 ? 'ADMIN' : 'VIEWER';

  const [inserted] = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      displayName,
      emailVerified: Boolean(decoded.email_verified),
      role: initialRole,
      zoneAccess: 'ALL',
      isActive: true,
      lastLoginAt: new Date(),
    })
    .returning();

  return toSafeDbUser(inserted);
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res
      .status(401)
      .json({ error: 'Authentication required. Please sign in to continue.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing authentication token.' });
  }

  // 1. Check signed local session JWT (issued after password + email code verification)
  const localClaims = verifySessionJwt(token);
  if (localClaims) {
    try {
      const [row] = await db
        .select()
        .from(users)
        .where(eq(users.uid, localClaims.uid))
        .limit(1);

      if (!row) {
        return res.status(401).json({ error: 'Account not found.' });
      }
      if (!row.isActive) {
        return res
          .status(403)
          .json({ error: 'Account is deactivated. Contact your CRIS Administrator.' });
      }
      req.dbUser = toSafeDbUser(row);
      return next();
    } catch (err) {
      console.error('Local session user lookup failed:', err);
      return res.status(500).json({ error: 'Authentication check failed.' });
    }
  }

  // 2. Fall back to Firebase ID token verification
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const dbUser = await syncFirebaseUserToDatabase(decoded);

    if (!dbUser.isActive) {
      return res
        .status(403)
        .json({ error: 'Account is deactivated. Contact your CRIS Administrator.' });
    }

    req.dbUser = dbUser;
    return next();
  } catch (err) {
    console.error('Token verification or user sync failed:', err);
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const role = req.dbUser?.role;
    if (!role || !allowedRoles.includes(role)) {
      return res.status(403).json({
        error: `Insufficient permissions. Requires one of: ${allowedRoles.join(', ')}.`,
      });
    }
    return next();
  };
}
