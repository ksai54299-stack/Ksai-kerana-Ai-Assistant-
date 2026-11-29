import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/security.ts';
import { db } from '../db/index.ts';
import { shopMembers, shops, users, type CashierPermissions } from '../db/schema.ts';

export interface AuthenticatedContext {
  userId: number;
  uid: string;
  email: string;
  fullName: string;
  role: 'founder_admin' | 'shop_owner' | 'cashier_assistant';
  shopId: number | null;
  shopName: string | null;
  permissions: CashierPermissions;
  authProvider: 'firebase' | 'session';
}

export interface AuthRequest extends Request {
  auth?: AuthenticatedContext;
}

const FULL_PERMISSIONS: CashierPermissions = {
  canManageInventory: true,
  canCreateSales: true,
  canViewReports: true,
  canManageExpenses: true,
  canManageCustomers: true,
  canUseVoice: true,
  maxDiscountPercent: 100,
};

export async function resolveUserContext(userId: number, authProvider: 'firebase' | 'session'): Promise<AuthenticatedContext | null> {
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow || !userRow.isActive) return null;

  const role = userRow.role as AuthenticatedContext['role'];
  let shopId: number | null = null;
  let shopName: string | null = null;
  let permissions: CashierPermissions = { ...FULL_PERMISSIONS };

  if (role === 'shop_owner' || role === 'founder_admin') {
    const [ownedShop] = await db
      .select()
      .from(shops)
      .where(eq(shops.ownerUserId, userRow.id))
      .limit(1);
    if (ownedShop) {
      shopId = ownedShop.id;
      shopName = ownedShop.name;
    }
  }

  if (!shopId && role === 'cashier_assistant') {
    const [membership] = await db
      .select({
        shopId: shopMembers.shopId,
        permissions: shopMembers.permissions,
        isActive: shopMembers.isActive,
        shopName: shops.name,
        shopActive: shops.isActive,
      })
      .from(shopMembers)
      .innerJoin(shops, eq(shopMembers.shopId, shops.id))
      .where(eq(shopMembers.userId, userRow.id))
      .limit(1);

    if (membership && membership.isActive && membership.shopActive) {
      shopId = membership.shopId;
      shopName = membership.shopName;
      permissions = membership.permissions;
    }
  }

  return {
    userId: userRow.id,
    uid: userRow.uid,
    email: userRow.email,
    fullName: userRow.fullName,
    role,
    shopId,
    shopName,
    permissions,
    authProvider,
  };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();

  // 1. Try server-signed KSAI session token
  if (token.startsWith('ksai.')) {
    const payload = verifySessionToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Unauthorized: Session expired or invalid' });
    }
    const ctx = await resolveUserContext(payload.userId, 'session');
    if (!ctx) {
      return res.status(403).json({ error: 'Account is inactive or not found' });
    }
    req.auth = ctx;
    return next();
  }

  // 2. Try Firebase ID token (Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    const fullName = decoded.name || email.split('@')[0] || 'Shopkeeper';

    // Check if user exists by uid or email
    let [existing] = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    if (!existing && email) {
      [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    }

    if (!existing) {
      const configuredFounderEmail = (process.env.FOUNDER_ADMIN_EMAIL || '').trim().toLowerCase();
      const role = configuredFounderEmail && email === configuredFounderEmail ? 'founder_admin' : 'shop_owner';
      const [created] = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email,
          fullName,
          role,
          lastLoginAt: new Date(),
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email, lastLoginAt: new Date() },
        })
        .returning();
      existing = created;
    } else {
      await db
        .update(users)
        .set({ lastLoginAt: new Date() })
        .where(eq(users.id, existing.id));
    }

    const ctx = await resolveUserContext(existing.id, 'firebase');
    if (!ctx) {
      return res.status(403).json({ error: 'Account is inactive' });
    }
    req.auth = ctx;
    return next();
  } catch (err) {
    console.error('Auth verification error:', err);
    return res.status(401).json({ error: 'Unauthorized: Invalid authentication token' });
  }
};

export const requireShop = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.auth) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (!req.auth.shopId) {
    return res.status(403).json({ error: 'No active shop linked to this account. Please complete shop setup.' });
  }
  return next();
};

export const requirePermission = (perm: keyof Omit<CashierPermissions, 'maxDiscountPercent'>) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (req.auth.role === 'shop_owner' || req.auth.role === 'founder_admin') {
      return next();
    }
    if (!req.auth.permissions[perm]) {
      return res.status(403).json({ error: `Permission denied: ${perm} is disabled for your cashier role.` });
    }
    return next();
  };
};

export const requireFounderAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.auth) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.auth.role !== 'founder_admin') {
    return res.status(403).json({ error: 'Forbidden: Founder Admin privileges required' });
  }
  return next();
};
