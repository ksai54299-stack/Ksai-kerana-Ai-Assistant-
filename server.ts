import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq, gte, lte, ne, or, sql } from 'drizzle-orm';
import * as XLSX from 'xlsx';

import { db } from './src/db/index.ts';
import {
  aiBusinessInsights,
  aiConversations,
  aiRecommendations,
  assistantErrorLogs,
  auditLogs,
  businessAnalysisReports,
  cashierActivity,
  categories,
  conversationHistory,
  customerPayments,
  customers,
  expenses,
  founderProfiles,
  historicalTransactions,
  historicalUploads,
  invoices,
  loginActivity,
  notifications,
  platformSettings,
  platformVoiceSettings,
  productImageRecords,
  products,
  purchases,
  saleItems,
  sales,
  shopBusinessProfiles,
  shopkeeperProfiles,
  shopMembers,
  shops,
  stockMovements,
  suppliers,
  userActivityLogs,
  userBusinessPreferences,
  users,
  voicePreferences,
  type CashierPermissions,
  type PurchaseLineItem,
} from './src/db/schema.ts';
import {
  computeAndStoreSmartRecommendations,
  createSaleTransaction,
  getDashboardData,
  getEffectiveVoiceSettings,
  getHistoricalAnalyticsSummary,
  getOrInitPlatformVoiceSettings,
  getPeriodAnalysis,
  getShopAnalysisOverview,
  getVoiceContextForShop,
  logAssistantError,
  logAudit,
  logLoginActivity,
  logUserActivity,
  recordCustomerPaymentTransaction,
  seedDefaultShopData,
} from './src/db/repository.ts';
import {
  createRateLimiter,
  hashPassword,
  parsePositiveNumber,
  sanitizeText,
  signSessionToken,
  verifyPassword,
} from './src/lib/security.ts';
import {
  requireAuth,
  requireFounderAdmin,
  requirePermission,
  requireShop,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  analyzeProductImage,
  analyzeShopPerformanceChat,
  explainApplicationError,
  extractHistoricalDocumentData,
  generateBusinessAnalytics,
  generateHistoricalBusinessAnalysis,
  generatePeriodAnalysisInsights,
  interpretVoiceCommand,
  type ExtractedHistoricalDocument,
  type ExtractedHistoricalRow,
} from './src/lib/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self)');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.use(express.json({ limit: '15mb' }));

const authLimiter = createRateLimiter(30, 60 * 1000);
const aiLimiter = createRateLimiter(40, 60 * 1000);
const explainErrorLimiter = createRateLimiter(12, 60 * 1000);
const round2 = (n: number) => Math.round(n * 100) / 100;

// Health check (verifies PostgreSQL connectivity for Docker / Cloud Run probes)
app.get('/api/health', async (_req, res) => {
  try {
    await db.execute(sql`SELECT 1`);
    res.json({
      status: 'healthy',
      database: 'connected',
      service: 'KSAI Voice Kirana Shop AI Assistant',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Health check DB probe failed:', err);
    res.status(503).json({
      status: 'unhealthy',
      database: 'disconnected',
      service: 'KSAI Voice Kirana Shop AI Assistant',
      timestamp: new Date().toISOString(),
    });
  }
});

// Check if Founder Admin has been claimed/configured
app.get('/api/auth/founder-status', async (_req, res) => {
  try {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'founder_admin'))
      .limit(1);

    res.json({
      hasFounder: existing.length > 0,
      envPasscodeConfigured: Boolean(process.env.FOUNDER_ADMIN_PASSCODE?.trim()),
    });
  } catch (err) {
    console.error('Founder status error:', err);
    res.status(500).json({ error: 'Unable to check founder status' });
  }
});

// Secure Founder Admin bootstrap / login
app.post('/api/auth/founder-claim', authLimiter, async (req, res) => {
  try {
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const fullName = sanitizeText(req.body?.fullName, 120) || 'Sai Krish (KSAI)';

    if (!email || !email.includes('@') || password.length < 8) {
      return res.status(400).json({ error: 'Valid email and password (min 8 characters) are required.' });
    }

    const envPasscode = process.env.FOUNDER_ADMIN_PASSCODE?.trim();
    const existingFounders = await db
      .select()
      .from(users)
      .where(eq(users.role, 'founder_admin'))
      .limit(1);

    if (envPasscode) {
      if (passcode !== envPasscode) {
        return res.status(403).json({ error: 'Invalid Founder Admin passcode.' });
      }
    } else if (existingFounders.length > 0) {
      return res.status(403).json({
        error: 'Founder Admin account has already been claimed. Please sign in normally.',
      });
    }

    const pwHash = hashPassword(password);
    const [existingByEmail] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    let founderUser;
    if (existingByEmail) {
      const [updated] = await db
        .update(users)
        .set({
          fullName,
          passwordHash: pwHash,
          role: 'founder_admin',
          isActive: true,
          lastLoginAt: new Date(),
        })
        .where(eq(users.id, existingByEmail.id))
        .returning();
      founderUser = updated;
    } else {
      const [created] = await db
        .insert(users)
        .values({
          uid: `founder_${crypto.randomUUID()}`,
          fullName,
          email,
          passwordHash: pwHash,
          role: 'founder_admin',
          preferredLanguage: 'en',
          lastLoginAt: new Date(),
        })
        .returning();
      founderUser = created;
    }

    // Ensure founder also has a demo/personal shop if none exists so dashboard works if visited
    const [existingShop] = await db
      .select()
      .from(shops)
      .where(eq(shops.ownerUserId, founderUser.id))
      .limit(1);

    if (!existingShop) {
      const [newShop] = await db
        .insert(shops)
        .values({
          ownerUserId: founderUser.id,
          name: 'KSAI Flagship Kirana',
          location: 'Hyderabad, Telangana',
          phone: '9000000000',
        })
        .returning();
      await seedDefaultShopData(newShop.id, founderUser.id);
    }

    await logAudit({
      userId: founderUser.id,
      actorEmail: founderUser.email,
      action: 'founder_admin_claimed',
      resourceType: 'users',
      resourceId: String(founderUser.id),
    });

    const token = signSessionToken(
      {
        uid: founderUser.uid,
        userId: founderUser.id,
        email: founderUser.email,
        role: founderUser.role,
      },
      true
    );

    res.json({ token });
  } catch (err) {
    console.error('Founder claim error:', err);
    res.status(500).json({ error: 'Failed to configure Founder Admin account.' });
  }
});

function normalizeMobileDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  return digits;
}

// Registration (Shopkeeper — 12-field zero-fake-sales onboarding)
app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    const fullName = sanitizeText(req.body?.fullName, 120);
    const shopName = sanitizeText(req.body?.shopName, 140);
    const mobile = sanitizeText(req.body?.mobile, 24);
    const normalizedMobile = normalizeMobileDigits(mobile);
    const rawEmail = sanitizeText(req.body?.email, 160).toLowerCase();
    const shopAddress = sanitizeText(req.body?.shopAddress, 220);
    const villageTownCity = sanitizeText(req.body?.villageTownCity, 140);
    const legacyLocation = sanitizeText(req.body?.shopLocation, 180);
    const combinedLocation =
      [shopAddress, villageTownCity].filter(Boolean).join(', ') || legacyLocation;
    const shopCategory =
      sanitizeText(req.body?.shopCategory, 120) || 'General Kirana & Provision Store';
    const openingDate = sanitizeText(req.body?.openingDate, 30);
    const workingHours = sanitizeText(req.body?.workingHours, 80) || '07:00 AM - 10:00 PM';
    const availableCategories: string[] = Array.isArray(req.body?.availableCategories)
      ? Array.from(
          new Set<string>(
            req.body.availableCategories
              .map((c: unknown) => sanitizeText(c, 60))
              .filter(Boolean)
          )
        ).slice(0, 25)
      : [];
    const approxMonthlySales = parsePositiveNumber(req.body?.approxMonthlySales ?? 0, true) ?? 0;
    const rawInventory: unknown[] = Array.isArray(req.body?.initialInventory)
      ? req.body.initialInventory.slice(0, 100)
      : [];
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!fullName || !shopName || normalizedMobile.length < 10 || !combinedLocation) {
      return res.status(400).json({
        error:
          'Shopkeeper full name, shop name, valid 10-digit mobile number, and shop address/location are required.',
      });
    }
    if (rawEmail && !rawEmail.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address or leave email blank.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const storageEmail = rawEmail || `mobile_${normalizedMobile}@phone.ksai.local`;

    // Check email & mobile uniqueness
    const [existingByEmail] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, storageEmail))
      .limit(1);
    if (existingByEmail) {
      return res.status(409).json({
        error: rawEmail
          ? 'An account with this email already exists.'
          : 'An account with this mobile number already exists.',
      });
    }

    const [existingByMobile] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        or(
          eq(users.mobile, normalizedMobile),
          sql`regexp_replace(coalesce(${users.mobile}, ''), '[^0-9]', '', 'g') = ${normalizedMobile}`,
          sql`right(regexp_replace(coalesce(${users.mobile}, ''), '[^0-9]', '', 'g'), 10) = ${normalizedMobile.slice(-10)}`
        )
      )
      .limit(1);
    if (existingByMobile) {
      return res.status(409).json({ error: 'An account with this mobile number already exists.' });
    }

    // Parse submitted initial inventory rows strictly
    const parsedInitialItems: Array<{
      name: string;
      categoryName: string;
      unit: string;
      purchasePrice: number;
      sellingPrice: number;
      quantity: number;
      minStockLevel: number;
    }> = [];
    for (const row of rawInventory) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      const itemName = sanitizeText(r.name, 140);
      if (!itemName) continue;
      const catName =
        sanitizeText(r.categoryName, 80) || availableCategories[0] || 'General';
      const unit = sanitizeText(r.unit, 20) || 'pcs';
      const purchasePrice = parsePositiveNumber(r.purchasePrice ?? 0, true) ?? 0;
      const sellingPrice = parsePositiveNumber(r.sellingPrice ?? purchasePrice, true) ?? 0;
      const quantity = parsePositiveNumber(r.quantity ?? 0, true) ?? 0;
      const minStockLevel = parsePositiveNumber(r.minStockLevel ?? 5, true) ?? 5;
      parsedInitialItems.push({
        name: itemName,
        categoryName: catName,
        unit,
        purchasePrice: round2(purchasePrice),
        sellingPrice: round2(sellingPrice),
        quantity: round2(quantity),
        minStockLevel: round2(minStockLevel),
      });
    }

    const passwordHash = hashPassword(password);
    const uid = `local_${crypto.randomUUID()}`;

    const result = await db.transaction(async (tx) => {
      const [newUser] = await tx
        .insert(users)
        .values({
          uid,
          fullName,
          email: storageEmail,
          mobile: normalizedMobile,
          passwordHash,
          role: 'shop_owner',
          preferredLanguage: 'en',
          lastLoginAt: new Date(),
        })
        .returning();

      const [createdShop] = await tx
        .insert(shops)
        .values({
          ownerUserId: newUser.id,
          name: shopName,
          location: combinedLocation,
          phone: normalizedMobile,
        })
        .returning();

      const shopCode = `KSAI-SHOP-${String(createdShop.id).padStart(4, '0')}`;
      const [newShop] = await tx
        .update(shops)
        .set({ shopCode })
        .where(eq(shops.id, createdShop.id))
        .returning();

      await tx.insert(shopMembers).values({
        shopId: newShop.id,
        userId: newUser.id,
        role: 'shop_owner',
        permissions: {
          canManageInventory: true,
          canCreateSales: true,
          canViewReports: true,
          canManageExpenses: true,
          canManageCustomers: true,
          canUseVoice: true,
          maxDiscountPercent: 100,
        },
      });

      const allCats = Array.from(
        new Set([
          ...availableCategories,
          ...parsedInitialItems.map((i) => i.categoryName),
        ])
      );

      await tx.insert(shopkeeperProfiles).values({
        shopId: newShop.id,
        userId: newUser.id,
        shopCode,
        fullName,
        mobile: normalizedMobile,
        email: rawEmail,
        shopAddress: shopAddress || combinedLocation,
        villageTownCity,
        shopCategory,
        openingDate,
        workingHours,
        availableCategories: allCats,
        approxMonthlySales: round2(approxMonthlySales),
      });

      await tx.insert(shopBusinessProfiles).values({
        shopId: newShop.id,
        shopType: shopCategory,
        businessStartDate: openingDate,
        approxMonthlySales: round2(approxMonthlySales),
        mainProductsSold: allCats.join(', '),
      });

      for (const catName of allCats) {
        await tx.insert(categories).values({
          shopId: newShop.id,
          name: catName,
        });
      }

      for (let idx = 0; idx < parsedInitialItems.length; idx++) {
        const item = parsedInitialItems[idx];
        const sku = `SKU-${newShop.id}-${String(idx + 1).padStart(3, '0')}`;
        const [prod] = await tx
          .insert(products)
          .values({
            shopId: newShop.id,
            categoryName: item.categoryName,
            supplierName: 'Opening Stock',
            name: item.name,
            sku,
            unit: item.unit,
            purchasePrice: item.purchasePrice,
            sellingPrice: item.sellingPrice,
            gstRate: 0,
            quantity: item.quantity,
            minStockLevel: item.minStockLevel,
          })
          .returning();

        await tx.insert(stockMovements).values({
          shopId: newShop.id,
          productId: prod.id,
          userId: newUser.id,
          movementType: 'initial',
          quantityChange: item.quantity,
          previousQuantity: 0,
          newQuantity: item.quantity,
          reason: 'Opening inventory submitted at registration',
        });
      }

      return { newUser, newShop, shopCode };
    });

    await logAudit({
      shopId: result.newShop.id,
      userId: result.newUser.id,
      actorEmail: result.newUser.email,
      action: 'shopkeeper_registered',
      resourceType: 'shops',
      resourceId: String(result.newShop.id),
      details: { shopName, shopCode: result.shopCode, initialProducts: parsedInitialItems.length },
    });
    await logLoginActivity({
      userId: result.newUser.id,
      email: result.newUser.email,
      role: result.newUser.role,
      provider: 'password',
      status: 'success',
      userAgent: req.headers['user-agent'],
    });
    await logUserActivity({
      userId: result.newUser.id,
      shopId: result.newShop.id,
      activityType: 'register',
      summary: `Registered shop "${shopName}" (${result.shopCode}) with ₹0 initial sales and ${parsedInitialItems.length} opening stock items`,
    });

    const token = signSessionToken({
      uid: result.newUser.uid,
      userId: result.newUser.id,
      email: result.newUser.email,
      role: result.newUser.role,
    });

    res.status(201).json({
      token,
      shopId: result.newShop.id,
      shopCode: result.shopCode,
      welcomeMessage: `Welcome to KSAI Kirana AI Assistant, ${fullName}! Your Shop ID is ${result.shopCode}. Your store starts clean at ₹0 sales.`,
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// Email or Mobile & Password Login
app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const rawIdentifier = sanitizeText(req.body?.identifier || req.body?.email, 160);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body?.rememberMe);

    if (!rawIdentifier || !password) {
      return res.status(400).json({ error: 'Mobile number or email and password are required.' });
    }

    let userRow;
    if (rawIdentifier.includes('@')) {
      const [found] = await db
        .select()
        .from(users)
        .where(eq(users.email, rawIdentifier.toLowerCase()))
        .limit(1);
      userRow = found;
    } else {
      const normalized = normalizeMobileDigits(rawIdentifier);
      const syntheticEmail = normalized ? `mobile_${normalized}@phone.ksai.local` : '';
      const candidates = await db
        .select()
        .from(users)
        .where(
          or(
            eq(users.mobile, rawIdentifier),
            eq(users.mobile, normalized),
            ...(normalized.length >= 10
              ? [
                  sql`right(regexp_replace(coalesce(${users.mobile}, ''), '[^0-9]', '', 'g'), 10) = ${normalized.slice(-10)}`,
                ]
              : []),
            ...(syntheticEmail ? [eq(users.email, syntheticEmail)] : [])
          )
        )
        .limit(5);
      userRow =
        candidates.find((u) => u.mobile && normalizeMobileDigits(u.mobile) === normalized) ||
        candidates[0];
    }

    if (!userRow || !userRow.passwordHash) {
      return res.status(401).json({
        error: 'Invalid mobile/email or password. If you signed up with Google, use Continue with Google.',
      });
    }

    if (!verifyPassword(password, userRow.passwordHash)) {
      await logAudit({
        userId: userRow.id,
        actorEmail: userRow.email,
        action: 'login_failed',
        resourceType: 'users',
        resourceId: String(userRow.id),
        status: 'error',
      });
      await logLoginActivity({
        userId: userRow.id,
        email: userRow.email,
        role: userRow.role,
        provider: 'password',
        status: 'failed',
        userAgent: req.headers['user-agent'],
      });
      return res.status(401).json({ error: 'Invalid mobile/email or password.' });
    }

    if (!userRow.isActive) {
      return res.status(403).json({ error: 'This account has been deactivated. Contact your shop owner or admin.' });
    }

    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userRow.id));

    await logAudit({
      userId: userRow.id,
      actorEmail: userRow.email,
      action: 'login_success',
      resourceType: 'users',
      resourceId: String(userRow.id),
    });
    await logLoginActivity({
      userId: userRow.id,
      email: userRow.email,
      role: userRow.role,
      provider: 'password',
      status: 'success',
      userAgent: req.headers['user-agent'],
    });
    await logUserActivity({
      userId: userRow.id,
      activityType: 'login',
      summary: rawIdentifier.includes('@')
        ? 'Signed in with email & password'
        : 'Signed in with mobile number & password',
    });

    const token = signSessionToken(
      {
        uid: userRow.uid,
        userId: userRow.id,
        email: userRow.email,
        role: userRow.role,
      },
      rememberMe
    );

    res.json({ token });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

// Logout Audit Endpoint
app.post('/api/auth/logout', async (req: AuthRequest, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ksai.')) {
      const { verifySessionToken } = await import('./src/lib/security.ts');
      const { resolveUserContext } = await import('./src/middleware/auth.ts');
      const payload = verifySessionToken(authHeader.slice(7).trim());
      if (payload) {
        const ctx = await resolveUserContext(payload.userId, 'session');
        if (ctx) {
          await logAudit({
            shopId: ctx.shopId,
            userId: ctx.userId,
            actorEmail: ctx.email,
            action: 'logout',
            resourceType: 'users',
            resourceId: String(ctx.userId),
          });
          await logUserActivity({
            userId: ctx.userId,
            shopId: ctx.shopId,
            activityType: 'logout',
            summary: 'Signed out cleanly',
          });
        }
      }
    }
    res.json({ ok: true });
  } catch {
    res.json({ ok: true });
  }
});

// Forgot password request
app.post('/api/auth/forgot-password', authLimiter, async (req, res) => {
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }
  await logAudit({
    actorEmail: email,
    action: 'password_reset_requested',
    resourceType: 'users',
  });
  res.json({
    message:
      'If an account matches this email, recovery instructions have been logged for your administrator. Google Sign-In users recover via Google Account.',
  });
});

// Complete shop onboarding for Google Sign-In users
app.post('/api/auth/complete-google-onboarding', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    if (auth.shopId) {
      return res.json({ shopId: auth.shopId, alreadyConfigured: true });
    }

    const fullName = sanitizeText(req.body?.fullName, 120) || auth.fullName;
    const shopName = sanitizeText(req.body?.shopName, 140);
    const shopLocation = sanitizeText(req.body?.shopLocation, 180);
    const phone = sanitizeText(req.body?.phone, 20);

    if (!shopName || !shopLocation || !phone) {
      return res.status(400).json({ error: 'Shop name, location, and mobile number are required.' });
    }

    const newShop = await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ fullName, mobile: phone })
        .where(eq(users.id, auth.userId));

      const [createdShop] = await tx
        .insert(shops)
        .values({
          ownerUserId: auth.userId,
          name: shopName,
          location: shopLocation,
          phone,
        })
        .returning();

      const shopCode = `KSAI-SHOP-${String(createdShop.id).padStart(4, '0')}`;
      const [shopRow] = await tx
        .update(shops)
        .set({ shopCode })
        .where(eq(shops.id, createdShop.id))
        .returning();

      await tx.insert(shopMembers).values({
        shopId: shopRow.id,
        userId: auth.userId,
        role: 'shop_owner',
        permissions: {
          canManageInventory: true,
          canCreateSales: true,
          canViewReports: true,
          canManageExpenses: true,
          canManageCustomers: true,
          canUseVoice: true,
          maxDiscountPercent: 100,
        },
      });
      return shopRow;
    });

    await seedDefaultShopData(newShop.id, auth.userId);
    res.status(201).json({ shopId: newShop.id, shopCode: newShop.shopCode });
  } catch (err) {
    console.error('Google onboarding error:', err);
    res.status(500).json({ error: 'Failed to create shop profile.' });
  }
});

// Current authenticated user & shop profile
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const [userRow] = await db
      .select({
        id: users.id,
        uid: users.uid,
        fullName: users.fullName,
        email: users.email,
        mobile: users.mobile,
        role: users.role,
        preferredLanguage: users.preferredLanguage,
        preferredVoice: users.preferredVoice,
        theme: users.theme,
      })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1);

    let shopRow = null;
    let shopkeeperProfile = null;
    let unreadNotifications = 0;
    if (auth.shopId) {
      const [s] = await db.select().from(shops).where(eq(shops.id, auth.shopId)).limit(1);
      shopRow = s || null;
      const [skp] = await db
        .select()
        .from(shopkeeperProfiles)
        .where(eq(shopkeeperProfiles.shopId, auth.shopId))
        .limit(1);
      shopkeeperProfile = skp || null;
      const unread = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(and(eq(notifications.shopId, auth.shopId), eq(notifications.isRead, false)));
      unreadNotifications = unread.length;
    }

    res.json({
      user: userRow,
      shop: shopRow,
      shopkeeperProfile,
      permissions: auth.permissions,
      unreadNotifications,
    });
  } catch (err) {
    console.error('Fetch me error:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// Dashboard metrics
app.get('/api/dashboard', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    const data = await getDashboardData(req.auth!.shopId!, from, to);
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load dashboard' });
  }
});

// AI Business Analytics
app.post('/api/ai/analytics', aiLimiter, requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const language = sanitizeText(req.body?.language, 10) || 'en';
    const [shopRow] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOf7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const startOf14d = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    const startOf30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const shopSales = await db.select().from(sales).where(eq(sales.shopId, shopId));
    const shopItems = await db.select().from(saleItems).where(eq(saleItems.shopId, shopId));
    const shopExpenses = await db.select().from(expenses).where(eq(expenses.shopId, shopId));
    const shopProducts = await db
      .select()
      .from(products)
      .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));
    const shopCustomers = await db.select().from(customers).where(eq(customers.shopId, shopId));

    const saleDateMap = new Map<number, Date>();
    let todaySales = 0;
    let weekSales = 0;
    let prevWeekSales = 0;
    let monthSales = 0;

    for (const s of shopSales) {
      const dt = new Date(s.saleDate);
      saleDateMap.set(s.id, dt);
      const amt = Number(s.totalAmount);
      if (dt >= startOfToday) todaySales += amt;
      if (dt >= startOf7d) weekSales += amt;
      else if (dt >= startOf14d && dt < startOf7d) prevWeekSales += amt;
      if (dt >= startOfMonth) monthSales += amt;
    }

    const productSalesAgg = new Map<string, { unitsSold: number; revenue: number }>();
    let monthCogs = 0;
    for (const it of shopItems) {
      const dt = saleDateMap.get(it.saleId);
      if (dt && dt >= startOf30d) {
        const cur = productSalesAgg.get(it.productName) || { unitsSold: 0, revenue: 0 };
        cur.unitsSold += Number(it.quantity);
        cur.revenue += Number(it.lineTotal);
        productSalesAgg.set(it.productName, cur);
      }
      if (dt && dt >= startOfMonth) {
        monthCogs += Number(it.costPrice) * Number(it.quantity);
      }
    }

    const topSellingProducts = Array.from(productSalesAgg.entries())
      .map(([name, val]) => ({ name, ...val }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const slowMovingProducts = shopProducts
      .map((p) => ({
        name: p.name,
        currentStock: Number(p.quantity),
        unitsSold30d: productSalesAgg.get(p.name)?.unitsSold || 0,
      }))
      .sort((a, b) => a.unitsSold30d - b.unitsSold30d)
      .slice(0, 5);

    const lowStockProducts = shopProducts
      .filter((p) => Number(p.quantity) <= Number(p.minStockLevel))
      .map((p) => ({
        name: p.name,
        quantity: Number(p.quantity),
        minStockLevel: Number(p.minStockLevel),
      }));

    const expCatMap = new Map<string, number>();
    let todayExpenses = 0;
    let monthExpenses = 0;
    for (const e of shopExpenses) {
      const dt = new Date(e.expenseDate);
      const amt = Number(e.amount);
      if (dt >= startOfToday) todayExpenses += amt;
      if (dt >= startOfMonth) {
        monthExpenses += amt;
        expCatMap.set(e.category, (expCatMap.get(e.category) || 0) + amt);
      }
    }

    const pendingCredit = shopCustomers.reduce((acc, c) => acc + Number(c.pendingBalance), 0);

    const report = await generateBusinessAnalytics({
      shopName: shopRow?.name || 'Kirana Shop',
      language,
      periodMetrics: {
        todaySales,
        todayExpenses,
        weekSales,
        prevWeekSales,
        monthSales,
        monthExpenses,
        monthProfit: monthSales - monthCogs - monthExpenses,
        pendingCredit,
      },
      topSellingProducts,
      slowMovingProducts,
      lowStockProducts,
      expenseByCategory: Array.from(expCatMap.entries()).map(([category, total]) => ({
        category,
        total,
      })),
    });

    await db.insert(aiConversations).values({
      shopId,
      userId: req.auth!.userId,
      language,
      userInput: 'Generate Business Analytics Report',
      interpretedIntent: 'general_analytics',
      assistantResponse: report.dailySummary,
      executed: true,
      tokensEstimated: report.tokensEstimated,
    });

    res.json(report);
  } catch (err: any) {
    console.error('AI analytics error:', err);
    res.status(500).json({ error: err?.message || 'Failed to generate AI analytics.' });
  }
});

// Voice AI Assistant: Interpret natural language command
app.post('/api/voice/interpret', aiLimiter, requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const transcript = sanitizeText(req.body?.transcript, 600);
    const language = sanitizeText(req.body?.language, 10) || 'en';
    if (!transcript) {
      return res.status(400).json({ error: 'Voice transcript or command text is required.' });
    }

    const shopId = req.auth!.shopId!;
    const context = await getVoiceContextForShop(shopId);
    const result = await interpretVoiceCommand(transcript, language, context);

    if (result.intent === 'restock_product' && (!result.quantity || Number(result.quantity) <= 0)) {
      const fromItems = Array.isArray(result.saleItems) && result.saleItems[0]?.quantity
        ? Number(result.saleItems[0].quantity)
        : 0;
      const numMatch =
        (result.actionSummary || '').match(/(\d+(?:\.\d+)?)/) ||
        transcript.match(/(\d+(?:\.\d+)?)/);
      const parsedQty = fromItems > 0 ? fromItems : numMatch ? Number(numMatch[1]) : 0;
      if (parsedQty > 0) {
        result.quantity = parsedQty;
      }
      if (!result.productName && Array.isArray(result.saleItems) && result.saleItems[0]?.productName) {
        result.productName = result.saleItems[0].productName;
      }
    }

    const [logEntry] = await db
      .insert(aiConversations)
      .values({
        shopId,
        userId: req.auth!.userId,
        language,
        userInput: transcript,
        interpretedIntent: result.intent,
        actionPayload: result as unknown as Record<string, unknown>,
        assistantResponse: result.spokenReply,
        executed: !result.requiresConfirmation && result.intent !== 'clarify',
        tokensEstimated: result.tokensEstimated,
      })
      .returning();

    await db.insert(conversationHistory).values({
      shopId,
      userId: req.auth!.userId,
      channel: 'voice',
      language,
      userPrompt: transcript,
      assistantReply: result.spokenReply,
      intent: result.intent,
      contextSummary: result.actionSummary,
      actionExecuted: !result.requiresConfirmation && result.intent !== 'clarify',
    });

    await logUserActivity({
      userId: req.auth!.userId,
      shopId,
      activityType: 'voice',
      summary: `Voice command (${result.intent}): ${transcript.slice(0, 80)}`,
    });

    res.json({
      conversationId: logEntry.id,
      ...result,
    });
  } catch (err: any) {
    console.error('Voice interpret error:', err);
    res.status(500).json({ error: err?.message || 'Failed to interpret voice command.' });
  }
});

// Voice AI Assistant: Execute confirmed action safely
app.post('/api/voice/execute', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const shopId = auth.shopId!;
    const { conversationId, intent, actionData } = req.body || {};

    if (!intent || !actionData) {
      return res.status(400).json({ error: 'Intent and actionData are required.' });
    }

    let executionResult: Record<string, unknown> = {};

    const resolveShopProductMatch = async (
      rawProductId: unknown,
      rawProductName: unknown
    ) => {
      const shopProds = await db
        .select()
        .from(products)
        .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));

      const numId = Number(rawProductId);
      if (Number.isInteger(numId) && numId > 0) {
        const byId = shopProds.find((p) => p.id === numId);
        if (byId) return byId;
      }

      const rawName = sanitizeText(rawProductName, 140).toLowerCase();
      if (!rawName) return null;

      const synonymGroups: string[][] = [
        ['rice', 'బియ్యం', 'బియ్యాన్ని', 'chawal', 'akki', 'arisi', 'sona masoori'],
        ['biscuit', 'biscuits', 'బిస్కెట్', 'బిస్కెట్లు', 'parle', 'parle-g'],
        ['sugar', 'చక్కెర', 'cheeni', 'shakkar', 'sakkare'],
        ['oil', 'నూనె', 'tel', 'enne', 'sunflower'],
        ['milk', 'పాలు', 'doodh', 'haalu', 'paal'],
        ['dal', 'పప్పు', 'toor', 'pappu', 'bele'],
        ['tea', 'టీ', 'chai', 'tata tea'],
      ];

      const expandedTokens = new Set<string>(
        rawName.split(/[\s,()/-]+/).filter((t) => t.length >= 2)
      );
      for (const group of synonymGroups) {
        if (group.some((syn) => rawName.includes(syn))) {
          for (const syn of group) expandedTokens.add(syn);
        }
      }

      const exact = shopProds.find((p) => p.name.trim().toLowerCase() === rawName);
      if (exact) return exact;

      let bestProd: (typeof shopProds)[number] | null = null;
      let bestScore = 0;
      for (const p of shopProds) {
        const pLower = p.name.trim().toLowerCase();
        if (pLower.includes(rawName) || rawName.includes(pLower)) {
          return p;
        }
        let score = 0;
        for (const tok of expandedTokens) {
          if (pLower.includes(tok)) score += 1;
        }
        if (score > bestScore) {
          bestScore = score;
          bestProd = p;
        }
      }
      return bestScore > 0 ? bestProd : null;
    };

    const inferUnitFromName = (name: string, explicitUnit?: unknown) => {
      const cleanUnit = sanitizeText(explicitUnit, 20);
      if (cleanUnit) return cleanUnit;
      const lower = name.toLowerCase();
      if (lower.includes('rice') || lower.includes('బియ్యం') || lower.includes('dal') || lower.includes('sugar')) return 'kg';
      if (lower.includes('biscuit') || lower.includes('బిస్కెట్') || lower.includes('tea')) return 'pkt';
      if (lower.includes('oil') || lower.includes('milk')) return 'ltr';
      return 'pcs';
    };

    if (intent === 'create_sale') {
      if (auth.role === 'cashier_assistant' && !auth.permissions.canCreateSales) {
        return res.status(403).json({ error: 'Your cashier role does not permit creating sales.' });
      }
      const rawItems = Array.isArray(actionData.saleItems) ? actionData.saleItems : [];
      const quickAmount = parsePositiveNumber(actionData.saleAmount);
      const method = (['cash', 'upi', 'card', 'credit'].includes(actionData.paymentMethod)
        ? actionData.paymentMethod
        : 'cash') as 'cash' | 'upi' | 'card' | 'credit';

      const mappedItems = [];
      for (const it of rawItems) {
        const cleanName = sanitizeText(it?.productName, 120);
        const qty = Number(it?.quantity) || 1;
        const matched = await resolveShopProductMatch(it?.productId, cleanName);
        const itemLineSub = parsePositiveNumber(it?.lineSubtotal);
        const itemUnitPrice = parsePositiveNumber(it?.unitPrice);
        mappedItems.push({
          productId: matched?.id ?? (it?.productId ? Number(it.productId) : undefined),
          productName: matched?.name || cleanName || 'Kirana Item',
          quantity: qty,
          unitPrice: itemUnitPrice ?? undefined,
          lineSubtotal:
            itemLineSub ??
            (rawItems.length === 1 && quickAmount && quickAmount > 0 ? quickAmount : undefined),
        });
      }

      const saleRes = await createSaleTransaction({
        shopId,
        userId: auth.userId,
        userRole: auth.role,
        maxDiscountPercent: auth.permissions.maxDiscountPercent,
        idempotencyKey: `voice_${conversationId || crypto.randomUUID()}`,
        customerId: actionData.customerId ? Number(actionData.customerId) : null,
        items: mappedItems,
        quickAmount: quickAmount ?? undefined,
        applyGst: quickAmount && quickAmount > 0 ? false : undefined,
        paymentMethod: method,
        notes: 'Created via KSAI Voice Assistant',
      });
      executionResult = { type: 'sale', sale: saleRes.sale, invoice: saleRes.invoice };
    } else if (intent === 'restock_product') {
      if (auth.role === 'cashier_assistant' && !auth.permissions.canManageInventory) {
        return res.status(403).json({ error: 'Your cashier role does not permit inventory updates.' });
      }
      const fallbackItemQty =
        Array.isArray(actionData.saleItems) && actionData.saleItems[0]?.quantity
          ? actionData.saleItems[0].quantity
          : undefined;
      const summaryQtyMatch =
        typeof actionData.actionSummary === 'string'
          ? actionData.actionSummary.match(/(\d+(?:\.\d+)?)/)
          : null;
      const qtyToAdd = parsePositiveNumber(
        actionData.quantity ?? fallbackItemQty ?? (summaryQtyMatch ? summaryQtyMatch[1] : undefined)
      );
      if (!qtyToAdd) {
        return res.status(400).json({ error: 'Valid positive quantity is required.' });
      }
      const rawNameCandidate =
        actionData.productName ||
        (Array.isArray(actionData.saleItems) ? actionData.saleItems[0]?.productName : undefined);
      const matched = await resolveShopProductMatch(actionData.productId, rawNameCandidate);
      const fallbackName = sanitizeText(rawNameCandidate, 140);
      if (!matched && !fallbackName) {
        return res.status(400).json({ error: 'Valid product name or ID is required.' });
      }

      const updated = await db.transaction(async (tx) => {
        if (matched) {
          const [prod] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, matched.id), eq(products.shopId, shopId)))
            .limit(1);
          if (!prod) throw new Error('Product not found in shop.');
          const prev = Number(prod.quantity);
          const next = Math.round((prev + qtyToAdd) * 100) / 100;

          const [row] = await tx
            .update(products)
            .set({ quantity: round2(next), updatedAt: new Date() })
            .where(eq(products.id, prod.id))
            .returning();

          await tx.insert(stockMovements).values({
            shopId,
            productId: prod.id,
            userId: auth.userId,
            movementType: 'restock',
            quantityChange: round2(qtyToAdd),
            previousQuantity: round2(prev),
            newQuantity: round2(next),
            reason: 'Restocked via KSAI Voice Assistant',
          });
          return row;
        }

        const inferredUnit = inferUnitFromName(fallbackName, actionData.unit);
        const [created] = await tx
          .insert(products)
          .values({
            shopId,
            name: fallbackName,
            sku: `VOICE-${shopId}-${Date.now().toString().slice(-5)}`,
            categoryName: 'General',
            supplierName: 'Voice Inventory Entry',
            unit: inferredUnit,
            purchasePrice: 0,
            sellingPrice: 0,
            gstRate: 0,
            quantity: round2(qtyToAdd),
            minStockLevel: 5,
          })
          .returning();

        await tx.insert(stockMovements).values({
          shopId,
          productId: created.id,
          userId: auth.userId,
          movementType: 'initial',
          quantityChange: round2(qtyToAdd),
          previousQuantity: 0,
          newQuantity: round2(qtyToAdd),
          reason: 'Added via KSAI Voice Assistant',
        });
        return created;
      });
      executionResult = { type: 'restock', product: updated };
    } else if (intent === 'create_expense') {
      if (auth.role === 'cashier_assistant' && !auth.permissions.canManageExpenses) {
        return res.status(403).json({ error: 'Your cashier role does not permit logging expenses.' });
      }
      const amount = parsePositiveNumber(actionData.expenseAmount);
      if (!amount) {
        return res.status(400).json({ error: 'Valid positive expense amount required.' });
      }
      const category = sanitizeText(actionData.expenseCategory, 60) || 'Other';
      const description = sanitizeText(actionData.expenseDescription, 200) || `${category} expense`;

      const [exp] = await db
        .insert(expenses)
        .values({
          shopId,
          recordedByUserId: auth.userId,
          category,
          amount: round2(amount),
          description,
          paymentMethod: 'cash',
        })
        .returning();

      executionResult = { type: 'expense', expense: exp };
    } else if (intent === 'create_customer') {
      if (auth.role === 'cashier_assistant' && !auth.permissions.canManageCustomers) {
        return res.status(403).json({ error: 'Your cashier role does not permit adding customers.' });
      }
      const name = sanitizeText(actionData.customerName, 120);
      const mobile = sanitizeText(actionData.customerMobile, 20) || 'Not provided';
      if (!name) {
        return res.status(400).json({ error: 'Customer name is required.' });
      }
      const [cust] = await db
        .insert(customers)
        .values({
          shopId,
          name,
          mobile,
          address: '',
        })
        .returning();
      executionResult = { type: 'customer', customer: cust };
    } else {
      return res.status(400).json({ error: 'Unsupported voice execution intent.' });
    }

    if (conversationId) {
      await db
        .update(aiConversations)
        .set({ executed: true })
        .where(and(eq(aiConversations.id, Number(conversationId)), eq(aiConversations.shopId, shopId)));
    }

    await logAudit({
      shopId,
      userId: auth.userId,
      actorEmail: auth.email,
      action: `voice_executed_${intent}`,
      resourceType: 'ai_conversations',
      resourceId: conversationId ? String(conversationId) : null,
      details: executionResult,
    });

    await logUserActivity({
      userId: auth.userId,
      shopId,
      activityType: `voice_${intent}`,
      summary: `Executed voice action: ${intent}`,
      metadata: { conversationId: conversationId || null },
    });

    res.json({ success: true, result: executionResult });
  } catch (err: any) {
    console.error('Voice execute error:', err);
    res.status(400).json({ error: err?.message || 'Failed to execute voice action.' });
  }
});

app.get('/api/voice/history', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(aiConversations)
      .where(eq(aiConversations.shopId, req.auth!.shopId!))
      .orderBy(desc(aiConversations.createdAt))
      .limit(25);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load voice history' });
  }
});

// Inventory routes
app.get('/api/products', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const rows = await db
      .select()
      .from(products)
      .where(and(eq(products.shopId, shopId), eq(products.isActive, true)))
      .orderBy(desc(products.updatedAt));

    const movements = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.shopId, shopId))
      .orderBy(desc(stockMovements.createdAt))
      .limit(40);

    const shopCategories = await db
      .select()
      .from(categories)
      .where(eq(categories.shopId, shopId));

    const shopSuppliers = await db
      .select()
      .from(suppliers)
      .where(eq(suppliers.shopId, shopId));

    res.json({ products: rows, movements, categories: shopCategories, suppliers: shopSuppliers });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load inventory.' });
  }
});

app.post(
  '/api/products',
  requireAuth,
  requireShop,
  requirePermission('canManageInventory'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const name = sanitizeText(req.body?.name, 140);
      const sku = sanitizeText(req.body?.sku, 60) || `SKU-${Date.now().toString().slice(-5)}`;
      const categoryName = sanitizeText(req.body?.categoryName, 80) || 'General';
      const supplierName = sanitizeText(req.body?.supplierName, 120) || 'Wholesale Supplier';
      const unit = sanitizeText(req.body?.unit, 20) || 'pcs';
      const purchasePrice = parsePositiveNumber(req.body?.purchasePrice, true);
      const sellingPrice = parsePositiveNumber(req.body?.sellingPrice, false);
      const gstRate = parsePositiveNumber(req.body?.gstRate ?? 0, true) ?? 0;
      const quantity = parsePositiveNumber(req.body?.quantity ?? 0, true);
      const minStockLevel = parsePositiveNumber(req.body?.minStockLevel ?? 5, true) ?? 5;
      const expiryDate = sanitizeText(req.body?.expiryDate, 30) || null;

      if (!name || purchasePrice === null || sellingPrice === null || quantity === null) {
        return res.status(400).json({ error: 'Valid product name, prices, and non-negative quantity are required.' });
      }

      const created = await db.transaction(async (tx) => {
        const [prod] = await tx
          .insert(products)
          .values({
            shopId,
            name,
            sku,
            categoryName,
            supplierName,
            unit,
            purchasePrice: round2(purchasePrice),
            sellingPrice: round2(sellingPrice),
            gstRate: round2(gstRate),
            quantity: round2(quantity),
            minStockLevel: round2(minStockLevel),
            expiryDate,
          })
          .returning();

        await tx.insert(stockMovements).values({
          shopId,
          productId: prod.id,
          userId: req.auth!.userId,
          movementType: 'initial',
          quantityChange: round2(quantity),
          previousQuantity: 0,
          newQuantity: round2(quantity),
          reason: 'Initial product entry',
        });

        if (quantity <= minStockLevel) {
          await tx.insert(notifications).values({
            shopId,
            type: 'low_stock',
            title: `Low stock: ${name}`,
            message: `Stock is ${quantity} ${unit} (minimum ${minStockLevel}).`,
          });
        }

        return prod;
      });

      await logUserActivity({
        userId: req.auth!.userId,
        shopId,
        activityType: 'product_created',
        summary: `Added product ${created.name} (${created.quantity} ${created.unit})`,
        metadata: { productId: created.id },
      });

      res.status(201).json(created);
    } catch (err) {
      console.error('Create product error:', err);
      res.status(500).json({ error: 'Failed to create product.' });
    }
  }
);

app.put(
  '/api/products/:id',
  requireAuth,
  requireShop,
  requirePermission('canManageInventory'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const id = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(products)
        .where(and(eq(products.id, id), eq(products.shopId, shopId)))
        .limit(1);

      if (!existing) return res.status(404).json({ error: 'Product not found.' });

      const name = sanitizeText(req.body?.name, 140) || existing.name;
      const sku = sanitizeText(req.body?.sku, 60) || existing.sku;
      const categoryName = sanitizeText(req.body?.categoryName, 80) || existing.categoryName;
      const supplierName = sanitizeText(req.body?.supplierName, 120) || existing.supplierName;
      const unit = sanitizeText(req.body?.unit, 20) || existing.unit;
      const purchasePrice = parsePositiveNumber(req.body?.purchasePrice ?? existing.purchasePrice, true);
      const sellingPrice = parsePositiveNumber(req.body?.sellingPrice ?? existing.sellingPrice, false);
      const gstRate = parsePositiveNumber(req.body?.gstRate ?? existing.gstRate, true) ?? 0;
      const quantity = parsePositiveNumber(req.body?.quantity ?? existing.quantity, true);
      const minStockLevel =
        parsePositiveNumber(req.body?.minStockLevel ?? existing.minStockLevel, true) ?? 5;
      const expiryDate =
        req.body?.expiryDate !== undefined
          ? sanitizeText(req.body.expiryDate, 30) || null
          : existing.expiryDate;

      if (purchasePrice === null || sellingPrice === null || quantity === null) {
        return res.status(400).json({ error: 'Prices and stock quantity cannot be negative.' });
      }

      const updated = await db.transaction(async (tx) => {
        const prevQty = Number(existing.quantity);
        const [row] = await tx
          .update(products)
          .set({
            name,
            sku,
            categoryName,
            supplierName,
            unit,
            purchasePrice: round2(purchasePrice),
            sellingPrice: round2(sellingPrice),
            gstRate: round2(gstRate),
            quantity: round2(quantity),
            minStockLevel: round2(minStockLevel),
            expiryDate,
            updatedAt: new Date(),
          })
          .where(and(eq(products.id, id), eq(products.shopId, shopId)))
          .returning();

        if (prevQty !== quantity) {
          await tx.insert(stockMovements).values({
            shopId,
            productId: id,
            userId: req.auth!.userId,
            movementType: 'adjustment',
            quantityChange: round2(quantity - prevQty),
            previousQuantity: round2(prevQty),
            newQuantity: round2(quantity),
            reason: sanitizeText(req.body?.reason, 120) || 'Manual inventory edit',
          });
        }
        return row;
      });

      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Failed to update product.' });
    }
  }
);

app.post(
  '/api/products/:id/adjust',
  requireAuth,
  requireShop,
  requirePermission('canManageInventory'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const id = Number(req.params.id);
      const delta = Number(req.body?.delta);
      const reason = sanitizeText(req.body?.reason, 140) || 'Stock adjustment';

      if (!Number.isFinite(delta) || delta === 0) {
        return res.status(400).json({ error: 'Non-zero adjustment quantity required.' });
      }

      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(products)
          .where(and(eq(products.id, id), eq(products.shopId, shopId)))
          .limit(1);
        if (!existing) throw new Error('Product not found.');

        const prevQty = Number(existing.quantity);
        const newQty = Math.round((prevQty + delta) * 100) / 100;
        if (newQty < 0) {
          throw new Error(`Cannot reduce stock below zero (available: ${prevQty}).`);
        }

        const [row] = await tx
          .update(products)
          .set({ quantity: round2(newQty), updatedAt: new Date() })
          .where(and(eq(products.id, id), eq(products.shopId, shopId)))
          .returning();

        await tx.insert(stockMovements).values({
          shopId,
          productId: id,
          userId: req.auth!.userId,
          movementType: delta > 0 ? 'restock' : 'adjustment',
          quantityChange: round2(delta),
          previousQuantity: round2(prevQty),
          newQuantity: round2(newQty),
          reason,
        });

        return row;
      });

      await logUserActivity({
        userId: req.auth!.userId,
        shopId,
        activityType: 'stock_adjusted',
        summary: `Adjusted ${updated.name} stock by ${delta > 0 ? '+' : ''}${delta}`,
        metadata: { productId: id, delta, reason },
      });

      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Stock adjustment failed.' });
    }
  }
);

app.delete(
  '/api/products/:id',
  requireAuth,
  requireShop,
  requirePermission('canManageInventory'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const id = Number(req.params.id);
      await db
        .update(products)
        .set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(products.id, id), eq(products.shopId, shopId)));
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to remove product.' });
    }
  }
);

// Sales & Invoices
app.get('/api/sales', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const salesRows = await db
      .select()
      .from(sales)
      .where(eq(sales.shopId, shopId))
      .orderBy(desc(sales.saleDate))
      .limit(100);

    const invoiceRows = await db
      .select()
      .from(invoices)
      .where(eq(invoices.shopId, shopId));

    const invoiceBySale = new Map(invoiceRows.map((inv) => [inv.saleId, inv]));

    res.json(
      salesRows.map((s) => ({
        ...s,
        invoice: invoiceBySale.get(s.id) || null,
      }))
    );
  } catch (err) {
    res.status(500).json({ error: 'Failed to load sales records.' });
  }
});

app.post(
  '/api/sales',
  requireAuth,
  requireShop,
  requirePermission('canCreateSales'),
  async (req: AuthRequest, res) => {
    try {
      const auth = req.auth!;
      const idempotencyKey =
        sanitizeText(req.body?.idempotencyKey, 100) || `sale_${crypto.randomUUID()}`;
      const paymentMethod = (['cash', 'upi', 'card', 'credit'].includes(req.body?.paymentMethod)
        ? req.body.paymentMethod
        : 'cash') as 'cash' | 'upi' | 'card' | 'credit';

      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const discountPercent = parsePositiveNumber(req.body?.discountPercent ?? 0, true) ?? 0;
      const quickAmount = parsePositiveNumber(req.body?.quickAmount);
      const paidAmount = parsePositiveNumber(req.body?.paidAmount, true);

      const result = await createSaleTransaction({
        shopId: auth.shopId!,
        userId: auth.userId,
        userRole: auth.role,
        maxDiscountPercent: auth.permissions.maxDiscountPercent,
        idempotencyKey,
        customerId: req.body?.customerId ? Number(req.body.customerId) : null,
        items: items.map((it: any) => ({
          productId: it.productId ? Number(it.productId) : undefined,
          productName: sanitizeText(it.productName, 140),
          quantity: Number(it.quantity),
        })),
        quickAmount: quickAmount ?? undefined,
        discountPercent,
        applyGst: req.body?.applyGst !== undefined ? Boolean(req.body.applyGst) : undefined,
        paymentMethod,
        paidAmount: paidAmount ?? undefined,
        notes: sanitizeText(req.body?.notes, 240),
      });

      await logUserActivity({
        userId: auth.userId,
        shopId: auth.shopId!,
        activityType: 'sale_created',
        summary: `Recorded sale ${result.sale.invoiceNumber} (₹${result.sale.totalAmount})`,
        metadata: { saleId: result.sale.id, totalAmount: result.sale.totalAmount, paymentMethod },
      });

      res.status(result.duplicate ? 200 : 201).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to complete sale.' });
    }
  }
);

// Customers & Credit Payments
app.get('/api/customers', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const custRows = await db
      .select()
      .from(customers)
      .where(eq(customers.shopId, shopId))
      .orderBy(desc(customers.pendingBalance), desc(customers.createdAt));

    const payments = await db
      .select()
      .from(customerPayments)
      .where(eq(customerPayments.shopId, shopId))
      .orderBy(desc(customerPayments.paidAt))
      .limit(100);

    const recentSales = await db
      .select()
      .from(sales)
      .where(eq(sales.shopId, shopId))
      .orderBy(desc(sales.saleDate))
      .limit(150);

    res.json({ customers: custRows, payments, sales: recentSales });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load customers.' });
  }
});

app.post(
  '/api/customers',
  requireAuth,
  requireShop,
  requirePermission('canManageCustomers'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const name = sanitizeText(req.body?.name, 120);
      const mobile = sanitizeText(req.body?.mobile, 20);
      const address = sanitizeText(req.body?.address, 200);
      const pendingBalance = parsePositiveNumber(req.body?.pendingBalance ?? 0, true) ?? 0;

      if (!name || !mobile) {
        return res.status(400).json({ error: 'Customer name and mobile number are required.' });
      }

      const [created] = await db
        .insert(customers)
        .values({
          shopId,
          name,
          mobile,
          address,
          pendingBalance: round2(pendingBalance),
        })
        .returning();

      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: 'Failed to add customer.' });
    }
  }
);

app.put(
  '/api/customers/:id',
  requireAuth,
  requireShop,
  requirePermission('canManageCustomers'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const id = Number(req.params.id);
      const name = sanitizeText(req.body?.name, 120);
      const mobile = sanitizeText(req.body?.mobile, 20);
      const address = sanitizeText(req.body?.address, 200);

      if (!name || !mobile) {
        return res.status(400).json({ error: 'Name and mobile are required.' });
      }

      const [updated] = await db
        .update(customers)
        .set({ name, mobile, address })
        .where(and(eq(customers.id, id), eq(customers.shopId, shopId)))
        .returning();

      if (!updated) return res.status(404).json({ error: 'Customer not found.' });
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Failed to update customer.' });
    }
  }
);

app.post(
  '/api/customers/:id/payments',
  requireAuth,
  requireShop,
  requirePermission('canManageCustomers'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const customerId = Number(req.params.id);
      const amount = parsePositiveNumber(req.body?.amount);
      const paymentMethod = sanitizeText(req.body?.paymentMethod, 30) || 'cash';
      const note = sanitizeText(req.body?.note, 200);

      if (!amount) {
        return res.status(400).json({ error: 'Valid positive payment amount is required.' });
      }

      const result = await recordCustomerPaymentTransaction({
        shopId,
        customerId,
        userId: req.auth!.userId,
        amount,
        paymentMethod,
        note,
      });

      await logUserActivity({
        userId: req.auth!.userId,
        shopId,
        activityType: 'credit_repayment',
        summary: `Recorded credit repayment of ₹${amount}`,
        metadata: { customerId, amount, paymentMethod },
      });

      res.status(201).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to record payment.' });
    }
  }
);

// Expenses
app.get('/api/expenses', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const rows = await db
      .select()
      .from(expenses)
      .where(eq(expenses.shopId, shopId))
      .orderBy(desc(expenses.expenseDate))
      .limit(150);

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load expenses.' });
  }
});

app.post(
  '/api/expenses',
  requireAuth,
  requireShop,
  requirePermission('canManageExpenses'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const category = sanitizeText(req.body?.category, 60) || 'Other';
      const amount = parsePositiveNumber(req.body?.amount);
      const description = sanitizeText(req.body?.description, 220);
      const paymentMethod = sanitizeText(req.body?.paymentMethod, 30) || 'cash';
      const expenseDate = req.body?.expenseDate ? new Date(req.body.expenseDate) : new Date();

      if (!amount || !description) {
        return res.status(400).json({ error: 'Expense amount and description are required.' });
      }

      const [created] = await db
        .insert(expenses)
        .values({
          shopId,
          recordedByUserId: req.auth!.userId,
          category,
          amount: round2(amount),
          description,
          paymentMethod,
          expenseDate,
        })
        .returning();

      await db.insert(cashierActivity).values({
        shopId,
        cashierUserId: req.auth!.userId,
        actionType: 'expense_logged',
        summary: `${category}: ${description}`,
        amount: round2(amount),
      });

      await logUserActivity({
        userId: req.auth!.userId,
        shopId,
        activityType: 'expense_logged',
        summary: `Logged ${category} expense (₹${amount}): ${description}`,
        metadata: { expenseId: created.id, category, amount },
      });

      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: 'Failed to record expense.' });
    }
  }
);

app.put(
  '/api/expenses/:id',
  requireAuth,
  requireShop,
  requirePermission('canManageExpenses'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const id = Number(req.params.id);
      const category = sanitizeText(req.body?.category, 60);
      const amount = parsePositiveNumber(req.body?.amount);
      const description = sanitizeText(req.body?.description, 220);
      const paymentMethod = sanitizeText(req.body?.paymentMethod, 30) || 'cash';

      if (!category || !amount || !description) {
        return res.status(400).json({ error: 'Valid category, amount, and description required.' });
      }

      const [updated] = await db
        .update(expenses)
        .set({ category, amount: round2(amount), description, paymentMethod })
        .where(and(eq(expenses.id, id), eq(expenses.shopId, shopId)))
        .returning();

      if (!updated) return res.status(404).json({ error: 'Expense not found.' });
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Failed to update expense.' });
    }
  }
);

app.delete(
  '/api/expenses/:id',
  requireAuth,
  requireShop,
  requirePermission('canManageExpenses'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const id = Number(req.params.id);
      await db.delete(expenses).where(and(eq(expenses.id, id), eq(expenses.shopId, shopId)));
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to delete expense.' });
    }
  }
);

// Cashier Management (Shop Owner & Founder Admin)
app.get('/api/cashiers', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    if (auth.role === 'cashier_assistant') {
      return res.status(403).json({ error: 'Only shop owners can manage cashier accounts.' });
    }
    const shopId = auth.shopId!;

    const members = await db
      .select({
        memberId: shopMembers.id,
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        mobile: users.mobile,
        role: shopMembers.role,
        permissions: shopMembers.permissions,
        isActive: shopMembers.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: shopMembers.createdAt,
      })
      .from(shopMembers)
      .innerJoin(users, eq(shopMembers.userId, users.id))
      .where(eq(shopMembers.shopId, shopId));

    const activity = await db
      .select()
      .from(cashierActivity)
      .where(eq(cashierActivity.shopId, shopId))
      .orderBy(desc(cashierActivity.createdAt))
      .limit(50);

    const salesByCashier = await db
      .select({
        cashierUserId: sales.cashierUserId,
        count: sql<number>`count(*)::int`,
        total: sql<string>`coalesce(sum(${sales.totalAmount}), 0)`,
      })
      .from(sales)
      .where(eq(sales.shopId, shopId))
      .groupBy(sales.cashierUserId);

    res.json({ members, activity, salesByCashier });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load cashiers.' });
  }
});

app.post('/api/cashiers', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    if (auth.role === 'cashier_assistant') {
      return res.status(403).json({ error: 'Only shop owners can add cashiers.' });
    }
    const shopId = auth.shopId!;
    const fullName = sanitizeText(req.body?.fullName, 120);
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const mobile = sanitizeText(req.body?.mobile, 20);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const permissions: CashierPermissions = {
      canManageInventory: Boolean(req.body?.permissions?.canManageInventory),
      canCreateSales: req.body?.permissions?.canCreateSales !== false,
      canViewReports: Boolean(req.body?.permissions?.canViewReports),
      canManageExpenses: Boolean(req.body?.permissions?.canManageExpenses),
      canManageCustomers: req.body?.permissions?.canManageCustomers !== false,
      canUseVoice: req.body?.permissions?.canUseVoice !== false,
      maxDiscountPercent: Math.min(50, Math.max(0, Number(req.body?.permissions?.maxDiscountPercent ?? 10))),
    };

    if (!fullName || !email || !email.includes('@') || password.length < 8) {
      return res.status(400).json({ error: 'Full name, valid email, and password (min 8 chars) are required.' });
    }

    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const pwHash = hashPassword(password);
    const created = await db.transaction(async (tx) => {
      const [newUser] = await tx
        .insert(users)
        .values({
          uid: `cashier_${crypto.randomUUID()}`,
          fullName,
          email,
          mobile,
          passwordHash: pwHash,
          role: 'cashier_assistant',
          preferredLanguage: 'en',
        })
        .returning();

      const [member] = await tx
        .insert(shopMembers)
        .values({
          shopId,
          userId: newUser.id,
          role: 'cashier_assistant',
          permissions,
          isActive: true,
        })
        .returning();

      return { newUser, member };
    });

    await logAudit({
      shopId,
      userId: auth.userId,
      actorEmail: auth.email,
      action: 'cashier_created',
      resourceType: 'shop_members',
      resourceId: String(created.member.id),
      details: { cashierEmail: email },
    });

    res.status(201).json({
      memberId: created.member.id,
      userId: created.newUser.id,
      fullName: created.newUser.fullName,
      email: created.newUser.email,
      permissions: created.member.permissions,
      isActive: created.member.isActive,
    });
  } catch (err) {
    console.error('Create cashier error:', err);
    res.status(500).json({ error: 'Failed to create cashier account.' });
  }
});

app.put('/api/cashiers/:memberId', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    if (auth.role === 'cashier_assistant') {
      return res.status(403).json({ error: 'Only shop owners can update cashier permissions.' });
    }
    const shopId = auth.shopId!;
    const memberId = Number(req.params.memberId);

    const [member] = await db
      .select()
      .from(shopMembers)
      .where(and(eq(shopMembers.id, memberId), eq(shopMembers.shopId, shopId)))
      .limit(1);

    if (!member) return res.status(404).json({ error: 'Cashier not found.' });
    if (member.role === 'shop_owner') {
      return res.status(400).json({ error: 'Cannot restrict shop owner permissions.' });
    }

    const nextActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : member.isActive;
    const nextPermissions = req.body?.permissions
      ? {
          canManageInventory: Boolean(req.body.permissions.canManageInventory),
          canCreateSales: Boolean(req.body.permissions.canCreateSales),
          canViewReports: Boolean(req.body.permissions.canViewReports),
          canManageExpenses: Boolean(req.body.permissions.canManageExpenses),
          canManageCustomers: Boolean(req.body.permissions.canManageCustomers),
          canUseVoice: req.body.permissions.canUseVoice !== false,
          maxDiscountPercent: Math.min(50, Math.max(0, Number(req.body.permissions.maxDiscountPercent ?? 10))),
        }
      : member.permissions;

    const [updated] = await db
      .update(shopMembers)
      .set({ isActive: nextActive, permissions: nextPermissions })
      .where(eq(shopMembers.id, memberId))
      .returning();

    await db.update(users).set({ isActive: nextActive }).where(eq(users.id, member.userId));

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update cashier.' });
  }
});

// Reports & Exports
app.get(
  '/api/reports',
  requireAuth,
  requireShop,
  requirePermission('canViewReports'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const from = req.query.from ? new Date(String(req.query.from)) : new Date(Date.now() - 30 * 86400000);
      const to = req.query.to ? new Date(String(req.query.to)) : new Date();
      to.setHours(23, 59, 59, 999);

      const shopSales = await db
        .select()
        .from(sales)
        .where(and(eq(sales.shopId, shopId), gte(sales.saleDate, from), lte(sales.saleDate, to)))
        .orderBy(desc(sales.saleDate));

      const shopSaleItems = await db.select().from(saleItems).where(eq(saleItems.shopId, shopId));
      const saleIdSet = new Set(shopSales.map((s) => s.id));
      const cogs = shopSaleItems
        .filter((it) => saleIdSet.has(it.saleId))
        .reduce((acc, it) => acc + Number(it.costPrice) * Number(it.quantity), 0);

      const shopExpenses = await db
        .select()
        .from(expenses)
        .where(and(eq(expenses.shopId, shopId), gte(expenses.expenseDate, from), lte(expenses.expenseDate, to)))
        .orderBy(desc(expenses.expenseDate));

      const shopProducts = await db
        .select()
        .from(products)
        .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));

      const shopCustomers = await db.select().from(customers).where(eq(customers.shopId, shopId));

      const totalSales = shopSales.reduce((acc, s) => acc + Number(s.totalAmount), 0);
      const totalTax = shopSales.reduce((acc, s) => acc + Number(s.taxAmount), 0);
      const totalExpenses = shopExpenses.reduce((acc, e) => acc + Number(e.amount), 0);
      const grossProfit = totalSales - cogs;
      const netProfit = grossProfit - totalExpenses;

      res.json({
        range: { from: from.toISOString(), to: to.toISOString() },
        pnl: {
          totalSales: Math.round(totalSales * 100) / 100,
          totalTax: Math.round(totalTax * 100) / 100,
          cogs: Math.round(cogs * 100) / 100,
          grossProfit: Math.round(grossProfit * 100) / 100,
          totalExpenses: Math.round(totalExpenses * 100) / 100,
          netProfit: Math.round(netProfit * 100) / 100,
        },
        sales: shopSales,
        expenses: shopExpenses,
        inventory: shopProducts,
        customers: shopCustomers,
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to generate reports.' });
    }
  }
);

// Settings & Notifications
app.put('/api/settings/shop', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    if (req.auth!.role === 'cashier_assistant') {
      return res.status(403).json({ error: 'Only shop owners can update shop settings.' });
    }
    const shopId = req.auth!.shopId!;
    const name = sanitizeText(req.body?.name, 140);
    const location = sanitizeText(req.body?.location, 180);
    const phone = sanitizeText(req.body?.phone, 20);
    const gstNumber = sanitizeText(req.body?.gstNumber, 30);
    const gstEnabled = Boolean(req.body?.gstEnabled);
    const defaultGstRate = parsePositiveNumber(req.body?.defaultGstRate ?? 5, true) ?? 5;
    const invoicePrefix = sanitizeText(req.body?.invoicePrefix, 12) || 'KSAI';
    const invoiceFooter = sanitizeText(req.body?.invoiceFooter, 200) || 'Thank you!';
    const lowStockAlertsEnabled = req.body?.lowStockAlertsEnabled !== false;

    const [updated] = await db
      .update(shops)
      .set({
        ...(name ? { name } : {}),
        ...(location ? { location } : {}),
        ...(phone ? { phone } : {}),
        gstNumber,
        gstEnabled,
        defaultGstRate: round2(defaultGstRate),
        invoicePrefix,
        invoiceFooter,
        lowStockAlertsEnabled,
      })
      .where(eq(shops.id, shopId))
      .returning();

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update shop settings.' });
  }
});

app.put('/api/settings/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const fullName = sanitizeText(req.body?.fullName, 120);
    const mobile = sanitizeText(req.body?.mobile, 20);
    const preferredLanguage = sanitizeText(req.body?.preferredLanguage, 10) || 'en';
    const preferredVoice = sanitizeText(req.body?.preferredVoice, 80) || 'default';
    const theme = req.body?.theme === 'dark' ? 'dark' : 'light';

    const [updated] = await db
      .update(users)
      .set({
        ...(fullName ? { fullName } : {}),
        ...(mobile ? { mobile } : {}),
        preferredLanguage,
        preferredVoice,
        theme,
      })
      .where(eq(users.id, req.auth!.userId))
      .returning({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        mobile: users.mobile,
        role: users.role,
        preferredLanguage: users.preferredLanguage,
        preferredVoice: users.preferredVoice,
        theme: users.theme,
      });

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update user preferences.' });
  }
});

app.put('/api/settings/password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }
    const [userRow] = await db.select().from(users).where(eq(users.id, req.auth!.userId)).limit(1);
    if (!userRow) return res.status(404).json({ error: 'User not found.' });

    if (userRow.passwordHash && !verifyPassword(currentPassword, userRow.passwordHash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(newPassword) })
      .where(eq(users.id, userRow.id));

    await logAudit({
      shopId: req.auth!.shopId,
      userId: userRow.id,
      actorEmail: userRow.email,
      action: 'password_changed',
      resourceType: 'users',
      resourceId: String(userRow.id),
    });

    res.json({ updated: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

app.post('/api/notifications/mark-read', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.shopId, req.auth!.shopId!));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// Founder Admin Dashboard (Strictly verified role: founder_admin)
app.get('/api/founder/overview', requireAuth, requireFounderAdmin, async (_req: AuthRequest, res) => {
  try {
    const allUsers = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        mobile: users.mobile,
        role: users.role,
        preferredLanguage: users.preferredLanguage,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    const allShops = await db.select().from(shops).orderBy(desc(shops.createdAt));
    const allSales = await db.select().from(sales);
    const allAi = await db.select().from(aiConversations).orderBy(desc(aiConversations.createdAt));
    const recentLogs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(60);

    const shopkeepers = allUsers.filter((u) => u.role === 'shop_owner');
    const cashiers = allUsers.filter((u) => u.role === 'cashier_assistant');
    const activeShops = allShops.filter((s) => s.isActive);
    const totalPlatformGmv = allSales.reduce((acc, s) => acc + Number(s.totalAmount), 0);

    // Registration analytics by day (last 14 days)
    const regSeries: Array<{ date: string; users: number }> = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const count = allUsers.filter(
        (u) => new Date(u.createdAt).toISOString().slice(0, 10) === key
      ).length;
      regSeries.push({
        date: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        users: count,
      });
    }

    // AI usage by language
    const aiLangMap = new Map<string, number>();
    let totalTokens = 0;
    for (const conv of allAi) {
      aiLangMap.set(conv.language, (aiLangMap.get(conv.language) || 0) + 1);
      totalTokens += conv.tokensEstimated || 0;
    }

    const errorLogs = recentLogs.filter((l) => l.status === 'error');

    res.json({
      founder: 'Sai Krish (KSAI)',
      metrics: {
        totalShopkeepers: shopkeepers.length,
        totalShops: allShops.length,
        activeShops: activeShops.length,
        totalCashiers: cashiers.length,
        totalTransactions: allSales.length,
        totalPlatformGmv: Math.round(totalPlatformGmv * 100) / 100,
        totalAiCalls: allAi.length,
        totalEstimatedTokens: totalTokens,
        errorCount: errorLogs.length,
      },
      registrationSeries: regSeries,
      aiLanguageBreakdown: Array.from(aiLangMap.entries()).map(([language, count]) => ({
        language,
        count,
      })),
      shops: allShops,
      users: allUsers,
      auditLogs: recentLogs,
      errorLogs,
      health: {
        database: 'connected',
        geminiModel: 'gemini-4-hydrogen',
        uptimeSeconds: Math.floor(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      },
    });
  } catch (err) {
    console.error('Founder overview error:', err);
    res.status(500).json({ error: 'Failed to load Founder Admin telemetry.' });
  }
});

app.put('/api/founder/shops/:shopId/toggle', requireAuth, requireFounderAdmin, async (req: AuthRequest, res) => {
  try {
    const shopId = Number(req.params.shopId);
    const [existing] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Shop not found.' });

    const [updated] = await db
      .update(shops)
      .set({ isActive: !existing.isActive })
      .where(eq(shops.id, shopId))
      .returning();

    await logAudit({
      shopId,
      userId: req.auth!.userId,
      actorEmail: req.auth!.email,
      action: updated.isActive ? 'founder_shop_activated' : 'founder_shop_suspended',
      resourceType: 'shops',
      resourceId: String(shopId),
    });

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update shop status.' });
  }
});

app.put('/api/founder/users/:userId/toggle', requireAuth, requireFounderAdmin, async (req: AuthRequest, res) => {
  try {
    const targetUserId = Number(req.params.userId);
    if (targetUserId === req.auth!.userId) {
      return res.status(400).json({ error: 'Cannot deactivate your own Founder Admin account.' });
    }
    const [existing] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'User not found.' });

    const [updated] = await db
      .update(users)
      .set({ isActive: !existing.isActive })
      .where(eq(users.id, targetUserId))
      .returning({ id: users.id, isActive: users.isActive });

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update user status.' });
  }
});

// =========================================================================
// KSAI MASTER UPGRADE API ROUTES (PARTS 1–9)
// =========================================================================

// Public Founder Profile (safe public fields only for Landing Page)
app.get('/api/public/founder-profile', async (_req, res) => {
  try {
    const [profile] = await db.select().from(founderProfiles).limit(1);
    const platformVoice = await getOrInitPlatformVoiceSettings();
    const [general] = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.settingKey, 'general'))
      .limit(1);
    res.json({
      displayName: profile?.displayName || 'Sai Krish (KSAI)',
      title: profile?.title || 'Founder & Chief Architect, KSAI',
      biography:
        profile?.biography ||
        'Founder of KSAI Voice Kirana Shop AI Assistant, building multilingual voice-first AI tools for Indian kirana shopkeepers.',
      founderDescription:
        profile?.founderDescription || 'Speak Naturally. Manage Smartly. Grow Your Business.',
      photoDataUrl: profile?.photoDataUrl || '',
      welcomeMessage: platformVoice.welcomeMessage,
      tagline:
        (general?.settingValue as any)?.tagline ||
        'Speak Naturally. Manage Smartly. Grow Your Business.',
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load public profile.' });
  }
});

// Part 1: Voice Preferences & Welcome Config
app.get('/api/voice/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await getEffectiveVoiceSettings(req.auth!.userId);
    const [bizPref] = await db
      .select()
      .from(userBusinessPreferences)
      .where(eq(userBusinessPreferences.userId, req.auth!.userId))
      .limit(1);
    res.json({
      ...data,
      reducedMotion: Boolean(data.effective.reducedMotion || bizPref?.reducedMotion),
    });
  } catch (err) {
    console.error('Load voice settings error:', err);
    res.status(500).json({ error: 'Failed to load voice settings.' });
  }
});

app.put('/api/voice/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const followPlatformDefault = req.body?.followPlatformDefault !== false;
    const preferredLanguage = sanitizeText(req.body?.preferredLanguage, 10) || 'en';
    const voiceGender = ['auto', 'female', 'male'].includes(req.body?.voiceGender)
      ? req.body.voiceGender
      : 'female';
    const voiceUri = sanitizeText(req.body?.voiceUri, 120) || 'default';
    const speechRate = Math.min(2, Math.max(0.5, Number(req.body?.speechRate ?? 1.0) || 1.0));
    const speechPitch = Math.min(2, Math.max(0.5, Number(req.body?.speechPitch ?? 1.05) || 1.05));
    const volume = Math.min(1, Math.max(0, Number(req.body?.volume ?? 0.92)));
    const muted = Boolean(req.body?.muted);
    const welcomeVoiceEnabled = req.body?.welcomeVoiceEnabled !== false;
    const errorVoiceEnabled = req.body?.errorVoiceEnabled !== false;
    const assistantVoiceEnabled = req.body?.assistantVoiceEnabled !== false;
    const reducedMotion = Boolean(req.body?.reducedMotion);
    const languageVoices =
      req.body?.languageVoices && typeof req.body.languageVoices === 'object'
        ? req.body.languageVoices
        : {};

    await db
      .insert(voicePreferences)
      .values({
        userId,
        followPlatformDefault,
        preferredLanguage,
        voiceGender,
        voiceUri,
        speechRate,
        speechPitch,
        volume,
        muted,
        welcomeVoiceEnabled,
        errorVoiceEnabled,
        assistantVoiceEnabled,
        reducedMotion,
        languageVoices,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: voicePreferences.userId,
        set: {
          followPlatformDefault,
          preferredLanguage,
          voiceGender,
          voiceUri,
          speechRate,
          speechPitch,
          volume,
          muted,
          welcomeVoiceEnabled,
          errorVoiceEnabled,
          assistantVoiceEnabled,
          reducedMotion,
          languageVoices,
          updatedAt: new Date(),
        },
      });

    await db
      .update(users)
      .set({ preferredLanguage, preferredVoice: voiceUri })
      .where(eq(users.id, userId));

    await db
      .insert(userBusinessPreferences)
      .values({
        userId,
        shopId: req.auth!.shopId,
        reducedMotion,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userBusinessPreferences.userId,
        set: { reducedMotion, updatedAt: new Date() },
      });

    await logUserActivity({
      userId,
      shopId: req.auth!.shopId,
      activityType: 'voice_settings',
      summary: `Updated personal voice & accessibility preferences (${preferredLanguage}, ${voiceGender})`,
    });

    const data = await getEffectiveVoiceSettings(userId);
    res.json(data);
  } catch (err) {
    console.error('Save voice settings error:', err);
    res.status(500).json({ error: 'Failed to save voice settings.' });
  }
});

// Part 1.2: Intelligent Error Explanation Assistant (works authenticated or unauthenticated for login help)
app.post('/api/ai/explain-error', explainErrorLimiter, async (req: AuthRequest, res) => {
  try {
    const rawMessage = sanitizeText(req.body?.errorMessage, 500);
    const contextArea = sanitizeText(req.body?.contextArea, 80) || 'application';
    const language = sanitizeText(req.body?.language, 10) || 'en';
    const isOffline = Boolean(req.body?.isOffline);

    if (!rawMessage) {
      return res.status(400).json({ error: 'errorMessage is required.' });
    }

    // Optional soft auth inspection without blocking login-screen errors
    let userId: number | null = null;
    let shopId: number | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ksai.')) {
      const { verifySessionToken } = await import('./src/lib/security.ts');
      const { resolveUserContext } = await import('./src/middleware/auth.ts');
      const payload = verifySessionToken(authHeader.slice(7).trim());
      if (payload) {
        const ctx = await resolveUserContext(payload.userId, 'session');
        userId = ctx?.userId ?? null;
        shopId = ctx?.shopId ?? null;
      }
    }

    const explanation = await explainApplicationError({
      errorMessage: rawMessage,
      contextArea,
      language,
      isOffline,
    });

    await logAssistantError({
      userId,
      shopId,
      errorCategory: explanation.category || 'unknown',
      rawMessage,
      simpleExplanation: explanation.simpleExplanation,
      whyItHappened: explanation.whyItHappened,
      fixSteps: explanation.fixSteps || [],
      language,
    });

    res.json(explanation);
  } catch (err: any) {
    console.error('Explain error route failed:', err);
    res.status(502).json({
      error:
        err?.message ||
        'The AI Error Assistant could not reach Gemini right now. Please check your internet connection and retry.',
    });
  }
});

// Suppliers Management (Quick Access + Inventory integration)
app.get('/api/suppliers', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(suppliers)
      .where(eq(suppliers.shopId, req.auth!.shopId!))
      .orderBy(desc(suppliers.createdAt));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load suppliers.' });
  }
});

app.post(
  '/api/suppliers',
  requireAuth,
  requireShop,
  requirePermission('canManageInventory'),
  async (req: AuthRequest, res) => {
    try {
      const name = sanitizeText(req.body?.name, 140);
      const phone = sanitizeText(req.body?.phone, 24);
      const address = sanitizeText(req.body?.address, 220);
      if (!name) return res.status(400).json({ error: 'Supplier name is required.' });
      const [created] = await db
        .insert(suppliers)
        .values({ shopId: req.auth!.shopId!, name, phone, address })
        .returning();
      await logUserActivity({
        userId: req.auth!.userId,
        shopId: req.auth!.shopId,
        activityType: 'supplier',
        summary: `Added supplier ${name}`,
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: 'Failed to create supplier.' });
    }
  }
);

app.put(
  '/api/suppliers/:id',
  requireAuth,
  requireShop,
  requirePermission('canManageInventory'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const name = sanitizeText(req.body?.name, 140);
      const phone = sanitizeText(req.body?.phone, 24);
      const address = sanitizeText(req.body?.address, 220);
      if (!name) return res.status(400).json({ error: 'Supplier name is required.' });
      const [updated] = await db
        .update(suppliers)
        .set({ name, phone, address })
        .where(and(eq(suppliers.id, id), eq(suppliers.shopId, req.auth!.shopId!)))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Supplier not found.' });
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Failed to update supplier.' });
    }
  }
);

app.delete(
  '/api/suppliers/:id',
  requireAuth,
  requireShop,
  requirePermission('canManageInventory'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db
        .delete(suppliers)
        .where(and(eq(suppliers.id, id), eq(suppliers.shopId, req.auth!.shopId!)));
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to delete supplier.' });
    }
  }
);

// Part 4.7: My Shop Profile & Business Background
app.get('/api/shop/business-profile', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const [shopRow] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    const [profile] = await db
      .select()
      .from(shopBusinessProfiles)
      .where(eq(shopBusinessProfiles.shopId, shopId))
      .limit(1);
    res.json({
      shop: shopRow,
      profile: profile || {
        shopId,
        shopType: 'General Kirana & Provision Store',
        businessStartDate: '',
        approxMonthlySales: 0,
        mainProductsSold: '',
        employeeCount: 1,
        businessGoals: '',
        typicalCustomers: '',
        businessChallenges: '',
        monthlyPurchasingBudget: 0,
      },
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load shop business profile.' });
  }
});

app.put('/api/shop/business-profile', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    if (req.auth!.role === 'cashier_assistant') {
      return res.status(403).json({ error: 'Only shop owners can update shop business background.' });
    }
    const shopId = req.auth!.shopId!;
    const shopName = sanitizeText(req.body?.shopName, 140);
    const location = sanitizeText(req.body?.location, 180);
    const shopType = sanitizeText(req.body?.shopType, 120) || 'General Kirana & Provision Store';
    const businessStartDate = sanitizeText(req.body?.businessStartDate, 30);
    const approxMonthlySales = parsePositiveNumber(req.body?.approxMonthlySales ?? 0, true) ?? 0;
    const mainProductsSold = sanitizeText(req.body?.mainProductsSold, 400);
    const employeeCount = Math.max(0, Math.min(500, Math.round(Number(req.body?.employeeCount ?? 1) || 1)));
    const businessGoals = sanitizeText(req.body?.businessGoals, 500);
    const typicalCustomers = sanitizeText(req.body?.typicalCustomers, 400);
    const businessChallenges = sanitizeText(req.body?.businessChallenges, 500);
    const monthlyPurchasingBudget =
      parsePositiveNumber(req.body?.monthlyPurchasingBudget ?? 0, true) ?? 0;

    if (shopName || location !== undefined) {
      await db
        .update(shops)
        .set({
          ...(shopName ? { name: shopName } : {}),
          ...(location !== undefined ? { location } : {}),
        })
        .where(eq(shops.id, shopId));
    }

    const [saved] = await db
      .insert(shopBusinessProfiles)
      .values({
        shopId,
        shopType,
        businessStartDate,
        approxMonthlySales,
        mainProductsSold,
        employeeCount,
        businessGoals,
        typicalCustomers,
        businessChallenges,
        monthlyPurchasingBudget,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: shopBusinessProfiles.shopId,
        set: {
          shopType,
          businessStartDate,
          approxMonthlySales,
          mainProductsSold,
          employeeCount,
          businessGoals,
          typicalCustomers,
          businessChallenges,
          monthlyPurchasingBudget,
          updatedAt: new Date(),
        },
      })
      .returning();

    await logUserActivity({
      userId: req.auth!.userId,
      shopId,
      activityType: 'profile',
      summary: `Updated My Shop Profile & Business Background (${shopType})`,
    });

    res.json(saved);
  } catch (err) {
    console.error('Save shop business profile error:', err);
    res.status(500).json({ error: 'Failed to save shop business profile.' });
  }
});

// Part 4.8: Camera & Product Scanner (Strict MIME/Size Validation + Advisory Preview)
app.get('/api/products/scanned-images', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(productImageRecords)
      .where(eq(productImageRecords.shopId, req.auth!.shopId!))
      .orderBy(desc(productImageRecords.createdAt))
      .limit(20);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load scanned image records.' });
  }
});

app.post(
  '/api/products/scan-image',
  aiLimiter,
  requireAuth,
  requireShop,
  requirePermission('canManageInventory'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
      const clientBarcode = sanitizeText(req.body?.barcode, 80);

      const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(imageDataUrl);
      if (!match) {
        return res.status(400).json({
          error: 'Valid JPEG, PNG, or WebP product image is required.',
        });
      }

      const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
      const base64Data = match[2];
      const approxBytes = Math.ceil((base64Data.length * 3) / 4);
      if (approxBytes > 2.2 * 1024 * 1024) {
        return res.status(400).json({ error: 'Image size must be 2 MB or less.' });
      }

      const existingCats = await db
        .select({ name: categories.name })
        .from(categories)
        .where(eq(categories.shopId, shopId));

      const extraction = await analyzeProductImage({
        base64Data,
        mimeType,
        clientBarcode,
        existingCategories: existingCats.map((c) => c.name),
      });

      const resolvedBarcode = clientBarcode || extraction.detectedBarcodeText || '';

      const [record] = await db
        .insert(productImageRecords)
        .values({
          shopId,
          userId: req.auth!.userId,
          mimeType,
          imageDataUrl,
          detectedBarcode: resolvedBarcode,
          extractedName: extraction.productName,
          extractedBrand: extraction.brand,
          packagingDetails: extraction.packagingDetails,
          suggestedCategory: extraction.suggestedCategory,
          suggestedUnit: extraction.suggestedUnit,
          rawExtraction: extraction as unknown as Record<string, unknown>,
          confirmedAdded: false,
        })
        .returning();

      await logUserActivity({
        userId: req.auth!.userId,
        shopId,
        activityType: 'camera',
        summary: `Scanned product image: ${extraction.productName || 'Unknown package'}`,
      });

      res.json({ record, extraction });
    } catch (err: any) {
      console.error('Scan product image error:', err);
      res.status(500).json({ error: err?.message || 'Unable to analyze product image.' });
    }
  }
);

app.post(
  '/api/products/scan-image/:id/confirm',
  requireAuth,
  requireShop,
  requirePermission('canManageInventory'),
  async (req: AuthRequest, res) => {
    try {
      const scanId = Number(req.params.id);
      const productId = Number(req.body?.productId);
      const [updated] = await db
        .update(productImageRecords)
        .set({
          confirmedAdded: true,
          linkedProductId: Number.isFinite(productId) && productId > 0 ? productId : null,
        })
        .where(
          and(eq(productImageRecords.id, scanId), eq(productImageRecords.shopId, req.auth!.shopId!))
        )
        .returning();
      res.json(updated || { ok: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to mark scan confirmation.' });
    }
  }
);

// Part 3 & Part 5: Shop Analysis, Conversational Business Intelligence, Weekly & Monthly Analysis
app.get('/api/analysis/overview', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const from = typeof req.query.from === 'string' ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to : undefined;
    const data = await getShopAnalysisOverview(req.auth!.shopId!, from, to);
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to compute shop analysis.' });
  }
});

app.post('/api/analysis/chat', aiLimiter, requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const userId = req.auth!.userId;
    const question = sanitizeText(req.body?.question, 800);
    const language = sanitizeText(req.body?.language, 10) || 'en';
    const from = typeof req.body?.from === 'string' ? req.body.from : undefined;
    const to = typeof req.body?.to === 'string' ? req.body.to : undefined;

    if (!question) return res.status(400).json({ error: 'Question is required.' });

    const [shopRow] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    const [bizProfile] = await db
      .select()
      .from(shopBusinessProfiles)
      .where(eq(shopBusinessProfiles.shopId, shopId))
      .limit(1);
    const overview = await getShopAnalysisOverview(shopId, from, to);
    const historicalData = await getHistoricalAnalyticsSummary(shopId);
    const recentMem = await db
      .select()
      .from(conversationHistory)
      .where(and(eq(conversationHistory.shopId, shopId), eq(conversationHistory.userId, userId)))
      .orderBy(desc(conversationHistory.createdAt))
      .limit(8);

    const periodLabel = from && to ? `${from} to ${to}` : 'Last 30 Days';
    const result = await analyzeShopPerformanceChat({
      question,
      language,
      shopName: shopRow?.name || 'Kirana Shop',
      periodLabel,
      verifiedMetrics: {
        ...overview.metrics,
        bestSellingProducts: overview.bestSellingProducts,
        slowMovingProducts: overview.slowMovingProducts,
        lowStockProducts: overview.lowStockProducts,
        expenseByCategory: overview.expenseByCategory,
        historicalBaselineSeparateFromLiveSales: historicalData.summary,
        historicalTopProducts: historicalData.productAggregates.slice(0, 15),
        historicalLatestAiInsight: historicalData.latestInsight || null,
      },
      businessProfile: bizProfile ? (bizProfile as unknown as Record<string, unknown>) : null,
      recentConversations: recentMem.map((m) => ({
        userPrompt: m.userPrompt,
        assistantReply: m.assistantReply,
        userCorrectionNote: m.userCorrectionNote,
      })),
    });

    const [savedConv] = await db
      .insert(conversationHistory)
      .values({
        shopId,
        userId,
        channel: 'analysis',
        language,
        userPrompt: question,
        assistantReply: result.reply,
        intent: 'shop_analysis_chat',
        contextSummary: periodLabel,
        actionExecuted: false,
      })
      .returning();

    await db.insert(aiConversations).values({
      shopId,
      userId,
      language,
      userInput: question,
      interpretedIntent: 'shop_analysis_chat',
      assistantResponse: result.reply,
      executed: true,
      tokensEstimated: result.tokensEstimated,
    });

    await logUserActivity({
      userId,
      shopId,
      activityType: 'analysis',
      summary: `Asked Shop Analysis AI: ${question.slice(0, 80)}`,
    });

    res.json({ conversationId: savedConv.id, ...result });
  } catch (err: any) {
    console.error('Shop analysis chat error:', err);
    res.status(500).json({ error: err?.message || 'Failed to run business analysis.' });
  }
});

app.get('/api/analysis/weekly', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const offset = Math.max(0, Math.min(26, Number(req.query.offset ?? 0) || 0));
    const data = await getPeriodAnalysis(req.auth!.shopId!, 'weekly', offset);
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load weekly analysis.' });
  }
});

app.get('/api/analysis/monthly', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const offset = Math.max(0, Math.min(24, Number(req.query.offset ?? 0) || 0));
    const data = await getPeriodAnalysis(req.auth!.shopId!, 'monthly', offset);
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load monthly analysis.' });
  }
});

app.post('/api/analysis/period-insights', aiLimiter, requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const mode = req.body?.mode === 'monthly' ? 'monthly' : 'weekly';
    const offset = Math.max(0, Math.min(26, Number(req.body?.offset ?? 0) || 0));
    const language = sanitizeText(req.body?.language, 10) || 'en';
    const saveReport = req.body?.saveReport !== false;

    const [shopRow] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    const [bizProfile] = await db
      .select()
      .from(shopBusinessProfiles)
      .where(eq(shopBusinessProfiles.shopId, shopId))
      .limit(1);
    const periodData = await getPeriodAnalysis(shopId, mode, offset);

    const insights = await generatePeriodAnalysisInsights({
      mode,
      language,
      shopName: shopRow?.name || 'Kirana Shop',
      periodLabel: periodData.periodLabel,
      metrics: periodData as unknown as Record<string, unknown>,
      businessProfile: bizProfile ? (bizProfile as unknown as Record<string, unknown>) : null,
    });

    let savedReport = null;
    if (saveReport) {
      const [rep] = await db
        .insert(businessAnalysisReports)
        .values({
          shopId,
          userId: req.auth!.userId,
          reportType: mode,
          periodLabel: periodData.periodLabel,
          periodStart: periodData.periodStart,
          periodEnd: periodData.periodEnd,
          language,
          metricsSnapshot: periodData.current as unknown as Record<string, unknown>,
          summaryText: insights.executiveSummary,
          aiInsights: insights as unknown as Record<string, unknown>,
        })
        .returning();
      savedReport = rep;
    }

    res.json({ insights, savedReport });
  } catch (err: any) {
    console.error('Period analysis AI error:', err);
    res.status(500).json({ error: err?.message || 'Failed to generate AI period insights.' });
  }
});

app.get('/api/analysis/reports', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(businessAnalysisReports)
      .where(
        and(
          eq(businessAnalysisReports.shopId, req.auth!.shopId!),
          eq(businessAnalysisReports.userId, req.auth!.userId)
        )
      )
      .orderBy(desc(businessAnalysisReports.createdAt))
      .limit(40);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load saved reports.' });
  }
});

// Part 5.11: AI Conversation Memory & History (user/shop isolated, searchable, editable, deletable)
app.get('/api/ai/history', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const userId = req.auth!.userId;
    const search = sanitizeText(req.query.q, 100).toLowerCase();
    const channel = sanitizeText(req.query.channel, 30);

    const convRows = await db
      .select()
      .from(conversationHistory)
      .where(and(eq(conversationHistory.shopId, shopId), eq(conversationHistory.userId, userId)))
      .orderBy(desc(conversationHistory.createdAt))
      .limit(100);

    const reports = await db
      .select()
      .from(businessAnalysisReports)
      .where(
        and(
          eq(businessAnalysisReports.shopId, shopId),
          eq(businessAnalysisReports.userId, userId)
        )
      )
      .orderBy(desc(businessAnalysisReports.createdAt))
      .limit(40);

    const activities = await db
      .select()
      .from(userActivityLogs)
      .where(and(eq(userActivityLogs.shopId, shopId), eq(userActivityLogs.userId, userId)))
      .orderBy(desc(userActivityLogs.createdAt))
      .limit(50);

    const filteredConversations = convRows.filter((row) => {
      if (channel && channel !== 'all' && row.channel !== channel) return false;
      if (!search) return true;
      return (
        row.userPrompt.toLowerCase().includes(search) ||
        row.assistantReply.toLowerCase().includes(search) ||
        (row.userCorrectionNote || '').toLowerCase().includes(search)
      );
    });

    res.json({
      conversations: filteredConversations,
      reports,
      activities,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load AI history.' });
  }
});

app.patch('/api/ai/history/:id', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const userCorrectionNote = sanitizeText(req.body?.userCorrectionNote, 500);
    const [updated] = await db
      .update(conversationHistory)
      .set({ userCorrectionNote, updatedAt: new Date() })
      .where(
        and(
          eq(conversationHistory.id, id),
          eq(conversationHistory.shopId, req.auth!.shopId!),
          eq(conversationHistory.userId, req.auth!.userId)
        )
      )
      .returning();
    if (!updated) return res.status(404).json({ error: 'Conversation record not found.' });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update conversation note.' });
  }
});

app.delete('/api/ai/history/:id', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db
      .delete(conversationHistory)
      .where(
        and(
          eq(conversationHistory.id, id),
          eq(conversationHistory.shopId, req.auth!.shopId!),
          eq(conversationHistory.userId, req.auth!.userId)
        )
      );
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete conversation record.' });
  }
});

// Part 6.12: Smart Business Recommendations
app.get('/api/recommendations', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    let rows = await db
      .select()
      .from(aiRecommendations)
      .where(eq(aiRecommendations.shopId, shopId))
      .orderBy(aiRecommendations.isReviewed, desc(aiRecommendations.createdAt));

    if (rows.length === 0) {
      rows = await computeAndStoreSmartRecommendations(shopId);
    }
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load smart recommendations.' });
  }
});

app.post('/api/recommendations/refresh', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const rows = await computeAndStoreSmartRecommendations(req.auth!.shopId!);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to refresh recommendations.' });
  }
});

app.put('/api/recommendations/:id/review', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const isReviewed = req.body?.isReviewed !== false;
    const [updated] = await db
      .update(aiRecommendations)
      .set({
        isReviewed,
        reviewedAt: isReviewed ? new Date() : null,
        reviewedByUserId: isReviewed ? req.auth!.userId : null,
      })
      .where(and(eq(aiRecommendations.id, id), eq(aiRecommendations.shopId, req.auth!.shopId!)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Recommendation not found.' });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update recommendation status.' });
  }
});

// Part 7 & 8: Founder Admin Control Center (Strictly verified founder_admin)
app.get('/api/founder/users/:userId/activities', requireAuth, requireFounderAdmin, async (req: AuthRequest, res) => {
  try {
    const targetUserId = Number(req.params.userId);
    const activityType = sanitizeText(req.query.type, 40);
    const from = typeof req.query.from === 'string' && req.query.from ? new Date(req.query.from) : null;
    const to = typeof req.query.to === 'string' && req.query.to ? new Date(req.query.to) : null;
    if (to) to.setHours(23, 59, 59, 999);

    const [targetUser] = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        mobile: users.mobile,
        role: users.role,
        preferredLanguage: users.preferredLanguage,
        preferredVoice: users.preferredVoice,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    const [ownedShop] = await db.select().from(shops).where(eq(shops.ownerUserId, targetUserId)).limit(1);
    const [memberRow] = !ownedShop
      ? await db.select().from(shopMembers).where(eq(shopMembers.userId, targetUserId)).limit(1)
      : [null];
    const shopId = ownedShop?.id || memberRow?.shopId || null;
    const [targetShop] = shopId ? await db.select().from(shops).where(eq(shops.id, shopId)).limit(1) : [ownedShop];

    const logins = await db
      .select()
      .from(loginActivity)
      .where(eq(loginActivity.userId, targetUserId))
      .orderBy(desc(loginActivity.createdAt))
      .limit(30);

    const allActivities = await db
      .select()
      .from(userActivityLogs)
      .where(eq(userActivityLogs.userId, targetUserId))
      .orderBy(desc(userActivityLogs.createdAt))
      .limit(100);

    const filteredActivities = allActivities.filter((a) => {
      if (activityType && activityType !== 'all' && a.activityType !== activityType) return false;
      const dt = new Date(a.createdAt);
      if (from && dt < from) return false;
      if (to && dt > to) return false;
      return true;
    });

    const userErrors = await db
      .select()
      .from(assistantErrorLogs)
      .where(eq(assistantErrorLogs.userId, targetUserId))
      .orderBy(desc(assistantErrorLogs.createdAt))
      .limit(25);

    const voiceUsageCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(aiConversations)
      .where(eq(aiConversations.userId, targetUserId));

    let shopCounts = { sales: 0, products: 0, customers: 0, expenses: 0 };
    if (shopId) {
      const [sCnt] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(sales)
        .where(eq(sales.shopId, shopId));
      const [pCnt] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(products)
        .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));
      const [cCnt] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(customers)
        .where(eq(customers.shopId, shopId));
      const [eCnt] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(expenses)
        .where(eq(expenses.shopId, shopId));
      shopCounts = {
        sales: sCnt?.count || 0,
        products: pCnt?.count || 0,
        customers: cCnt?.count || 0,
        expenses: eCnt?.count || 0,
      };
    }

    await logAudit({
      userId: req.auth!.userId,
      actorEmail: req.auth!.email,
      action: 'founder_viewed_user_activities',
      resourceType: 'users',
      resourceId: String(targetUserId),
    });

    res.json({
      user: targetUser,
      shop: targetShop || null,
      counts: {
        ...shopCounts,
        voiceCommands: voiceUsageCount[0]?.count || 0,
        errorsLogged: userErrors.length,
      },
      loginHistory: logins,
      activities: filteredActivities,
      errorLogs: userErrors,
    });
  } catch (err) {
    console.error('Founder user activities error:', err);
    res.status(500).json({ error: 'Failed to load user activity logs.' });
  }
});

app.get('/api/founder/profile', requireAuth, requireFounderAdmin, async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(founderProfiles)
      .where(eq(founderProfiles.userId, req.auth!.userId))
      .limit(1);
    res.json(
      existing || {
        userId: req.auth!.userId,
        displayName: req.auth!.fullName || 'Sai Krish (KSAI)',
        title: 'Founder & Chief Architect, KSAI',
        biography:
          'Founder of KSAI Voice Kirana Shop AI Assistant, building multilingual voice-first AI tools for Indian kirana shopkeepers.',
        contactEmail: req.auth!.email,
        contactPhone: '',
        founderDescription: 'Speak Naturally. Manage Smartly. Grow Your Business.',
        photoDataUrl: '',
      }
    );
  } catch (err) {
    res.status(500).json({ error: 'Failed to load founder profile.' });
  }
});

app.put('/api/founder/profile', requireAuth, requireFounderAdmin, async (req: AuthRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const displayName = sanitizeText(req.body?.displayName, 120) || 'Sai Krish (KSAI)';
    const title = sanitizeText(req.body?.title, 140) || 'Founder & Chief Architect, KSAI';
    const biography = sanitizeText(req.body?.biography, 1200);
    const contactEmail = sanitizeText(req.body?.contactEmail, 160) || req.auth!.email;
    const contactPhone = sanitizeText(req.body?.contactPhone, 30);
    const founderDescription = sanitizeText(req.body?.founderDescription, 400);

    let photoDataUrl: string | undefined;
    if (typeof req.body?.photoDataUrl === 'string' && req.body.photoDataUrl.trim()) {
      const raw = req.body.photoDataUrl.trim();
      const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(raw);
      if (!match) {
        return res.status(400).json({ error: 'Founder photo must be a valid JPEG, PNG, or WebP image.' });
      }
      const approxBytes = Math.ceil((match[2].length * 3) / 4);
      if (approxBytes > 1.5 * 1024 * 1024) {
        return res.status(400).json({ error: 'Founder photo must be 1.5 MB or smaller.' });
      }
      photoDataUrl = raw;
    } else if (req.body?.photoDataUrl === '') {
      photoDataUrl = '';
    }

    const [saved] = await db
      .insert(founderProfiles)
      .values({
        userId,
        displayName,
        title,
        biography,
        contactEmail,
        contactPhone,
        founderDescription,
        photoDataUrl: photoDataUrl ?? '',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: founderProfiles.userId,
        set: {
          displayName,
          title,
          biography,
          contactEmail,
          contactPhone,
          founderDescription,
          ...(photoDataUrl !== undefined ? { photoDataUrl } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    await logAudit({
      userId,
      actorEmail: req.auth!.email,
      action: 'founder_profile_updated',
      resourceType: 'founder_profiles',
      resourceId: String(saved.id),
    });

    res.json(saved);
  } catch (err) {
    console.error('Save founder profile error:', err);
    res.status(500).json({ error: 'Failed to save founder profile.' });
  }
});

app.get('/api/founder/voice-settings', requireAuth, requireFounderAdmin, async (req: AuthRequest, res) => {
  try {
    const data = await getEffectiveVoiceSettings(req.auth!.userId);
    res.json({
      founderPersonal: data.personal,
      platformDefaults: data.platform,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load Founder Voice Control Center.' });
  }
});

app.put('/api/founder/voice-settings', requireAuth, requireFounderAdmin, async (req: AuthRequest, res) => {
  try {
    const scope = req.body?.scope === 'platform' ? 'platform' : 'personal';
    const userId = req.auth!.userId;

    if (scope === 'platform') {
      const existing = await getOrInitPlatformVoiceSettings();
      const defaultLanguage = sanitizeText(req.body?.defaultLanguage, 10) || 'en';
      const defaultVoiceGender = ['auto', 'female', 'male'].includes(req.body?.defaultVoiceGender)
        ? req.body.defaultVoiceGender
        : 'female';
      const defaultVoiceUri = sanitizeText(req.body?.defaultVoiceUri, 120) || 'default';
      const defaultSpeechRate = Math.min(2, Math.max(0.5, Number(req.body?.defaultSpeechRate ?? 1.0)));
      const defaultSpeechPitch = Math.min(2, Math.max(0.5, Number(req.body?.defaultSpeechPitch ?? 1.05)));
      const defaultVolume = Math.min(1, Math.max(0, Number(req.body?.defaultVolume ?? 0.92)));
      const welcomeVoiceEnabled = req.body?.welcomeVoiceEnabled !== false;
      const welcomeMessage =
        sanitizeText(req.body?.welcomeMessage, 600) || existing.welcomeMessage;
      const errorExplanationVoiceEnabled = req.body?.errorExplanationVoiceEnabled !== false;
      const assistantResponseVoiceEnabled = req.body?.assistantResponseVoiceEnabled !== false;
      const supportedLanguages = Array.isArray(req.body?.supportedLanguages)
        ? req.body.supportedLanguages.map((s: unknown) => sanitizeText(s, 10)).filter(Boolean)
        : existing.supportedLanguages;
      const languageVoiceDefaults =
        req.body?.languageVoiceDefaults && typeof req.body.languageVoiceDefaults === 'object'
          ? req.body.languageVoiceDefaults
          : existing.languageVoiceDefaults;

      const [updatedPlatform] = await db
        .update(platformVoiceSettings)
        .set({
          defaultLanguage,
          defaultVoiceGender,
          defaultVoiceUri,
          defaultSpeechRate,
          defaultSpeechPitch,
          defaultVolume,
          welcomeVoiceEnabled,
          welcomeMessage,
          errorExplanationVoiceEnabled,
          assistantResponseVoiceEnabled,
          supportedLanguages,
          languageVoiceDefaults,
          updatedByUserId: userId,
          updatedAt: new Date(),
        })
        .where(eq(platformVoiceSettings.id, existing.id))
        .returning();

      await logAudit({
        userId,
        actorEmail: req.auth!.email,
        action: 'founder_platform_voice_updated',
        resourceType: 'platform_voice_settings',
        resourceId: String(existing.id),
      });

      const refreshed = await getEffectiveVoiceSettings(userId);
      return res.json({
        founderPersonal: refreshed.personal,
        platformDefaults: updatedPlatform,
      });
    } else {
      const preferredLanguage = sanitizeText(req.body?.preferredLanguage, 10) || 'en';
      const voiceGender = ['auto', 'female', 'male'].includes(req.body?.voiceGender)
        ? req.body.voiceGender
        : 'female';
      const voiceUri = sanitizeText(req.body?.voiceUri, 120) || 'default';
      const speechRate = Math.min(2, Math.max(0.5, Number(req.body?.speechRate ?? 1.0)));
      const speechPitch = Math.min(2, Math.max(0.5, Number(req.body?.speechPitch ?? 1.05)));
      const volume = Math.min(1, Math.max(0, Number(req.body?.volume ?? 0.92)));
      const muted = Boolean(req.body?.muted);
      const welcomeVoiceEnabled = req.body?.welcomeVoiceEnabled !== false;
      const errorVoiceEnabled = req.body?.errorVoiceEnabled !== false;
      const assistantVoiceEnabled = req.body?.assistantVoiceEnabled !== false;
      const followPlatformDefault = Boolean(req.body?.followPlatformDefault);
      const languageVoices =
        req.body?.languageVoices && typeof req.body.languageVoices === 'object'
          ? req.body.languageVoices
          : {};

      await db
        .insert(voicePreferences)
        .values({
          userId,
          followPlatformDefault,
          preferredLanguage,
          voiceGender,
          voiceUri,
          speechRate,
          speechPitch,
          volume,
          muted,
          welcomeVoiceEnabled,
          errorVoiceEnabled,
          assistantVoiceEnabled,
          languageVoices,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: voicePreferences.userId,
          set: {
            followPlatformDefault,
            preferredLanguage,
            voiceGender,
            voiceUri,
            speechRate,
            speechPitch,
            volume,
            muted,
            welcomeVoiceEnabled,
            errorVoiceEnabled,
            assistantVoiceEnabled,
            languageVoices,
            updatedAt: new Date(),
          },
        });

      const refreshed = await getEffectiveVoiceSettings(userId);
      return res.json({
        founderPersonal: refreshed.personal,
        platformDefaults: refreshed.platform,
      });
    }
  } catch (err) {
    console.error('Save founder voice settings error:', err);
    res.status(500).json({ error: 'Failed to update founder voice settings.' });
  }
});

app.get('/api/founder/platform-settings', requireAuth, requireFounderAdmin, async (_req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(platformSettings);
    const errorRows = await db
      .select()
      .from(assistantErrorLogs)
      .orderBy(desc(assistantErrorLogs.createdAt))
      .limit(50);

    const generalRow = rows.find((r) => r.settingKey === 'general');
    res.json({
      general: generalRow?.settingValue || {
        platformName: 'KSAI Voice Kirana Shop AI Assistant',
        tagline: 'Speak Naturally. Manage Smartly. Grow Your Business.',
        supportEmail: 'ksai54299@gmail.com',
        enableWelcomeVoiceGlobal: true,
        enableErrorAssistantGlobal: true,
        enableCameraScannerGlobal: true,
        defaultLanguage: 'en',
      },
      assistantErrorLogs: errorRows,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load platform settings.' });
  }
});

app.put('/api/founder/platform-settings', requireAuth, requireFounderAdmin, async (req: AuthRequest, res) => {
  try {
    const settingValue = {
      platformName:
        sanitizeText(req.body?.platformName, 140) || 'KSAI Voice Kirana Shop AI Assistant',
      tagline:
        sanitizeText(req.body?.tagline, 200) ||
        'Speak Naturally. Manage Smartly. Grow Your Business.',
      supportEmail: sanitizeText(req.body?.supportEmail, 160) || 'ksai54299@gmail.com',
      enableWelcomeVoiceGlobal: req.body?.enableWelcomeVoiceGlobal !== false,
      enableErrorAssistantGlobal: req.body?.enableErrorAssistantGlobal !== false,
      enableCameraScannerGlobal: req.body?.enableCameraScannerGlobal !== false,
      defaultLanguage: sanitizeText(req.body?.defaultLanguage, 10) || 'en',
    };

    const [saved] = await db
      .insert(platformSettings)
      .values({
        settingKey: 'general',
        settingValue,
        updatedByUserId: req.auth!.userId,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: platformSettings.settingKey,
        set: {
          settingValue,
          updatedByUserId: req.auth!.userId,
          updatedAt: new Date(),
        },
      })
      .returning();

    await logAudit({
      userId: req.auth!.userId,
      actorEmail: req.auth!.email,
      action: 'founder_platform_settings_updated',
      resourceType: 'platform_settings',
      resourceId: String(saved.id),
    });

    res.json(saved.settingValue);
  } catch (err) {
    res.status(500).json({ error: 'Failed to save platform settings.' });
  }
});

// =========================================================================
// KSAI COMPLETE UPDATE: PURCHASES, SHOP BACKUP, HISTORICAL DATA & BI, FOUNDER WORKSPACE
// =========================================================================

// Supplier Purchases (automatically creates/restocks inventory + refreshes recommendations)
app.get('/api/purchases', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(purchases)
      .where(eq(purchases.shopId, req.auth!.shopId!))
      .orderBy(desc(purchases.purchaseDate))
      .limit(60);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load purchases.' });
  }
});

app.post(
  '/api/purchases',
  requireAuth,
  requireShop,
  requirePermission('canManageInventory'),
  async (req: AuthRequest, res) => {
    try {
      const shopId = req.auth!.shopId!;
      const supplierName = sanitizeText(req.body?.supplierName, 140) || 'Wholesale Supplier';
      const invoiceRef = sanitizeText(req.body?.invoiceRef, 80);
      const notes = sanitizeText(req.body?.notes, 300);
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0) {
        return res.status(400).json({ error: 'Add at least one purchased item.' });
      }

      const itemsSummary: PurchaseLineItem[] = [];
      let totalAmount = 0;

      const created = await db.transaction(async (tx) => {
        for (const raw of rawItems) {
          if (!raw || typeof raw !== 'object') continue;
          const r = raw as Record<string, unknown>;
          const productName = sanitizeText(r.productName, 140);
          const quantity = parsePositiveNumber(r.quantity);
          const purchasePrice = parsePositiveNumber(r.purchasePrice ?? 0, true) ?? 0;
          const sellingPrice = parsePositiveNumber(r.sellingPrice ?? 0, true) ?? 0;
          const unit = sanitizeText(r.unit, 20) || 'pcs';
          const categoryName = sanitizeText(r.categoryName, 80) || 'General';
          if (!productName || !quantity) continue;

          const lineTotal = round2(quantity * purchasePrice);
          totalAmount = round2(totalAmount + lineTotal);

          let matchedProd = null;
          if (r.productId) {
            const [byId] = await tx
              .select()
              .from(products)
              .where(and(eq(products.id, Number(r.productId)), eq(products.shopId, shopId)))
              .limit(1);
            matchedProd = byId || null;
          }
          if (!matchedProd) {
            const shopProds = await tx
              .select()
              .from(products)
              .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));
            matchedProd =
              shopProds.find(
                (p) => p.name.trim().toLowerCase() === productName.trim().toLowerCase()
              ) || null;
          }

          let productId: number;
          if (matchedProd) {
            const prevQty = Number(matchedProd.quantity);
            const nextQty = round2(prevQty + quantity);
            await tx
              .update(products)
              .set({
                quantity: nextQty,
                purchasePrice: purchasePrice > 0 ? round2(purchasePrice) : matchedProd.purchasePrice,
                sellingPrice: sellingPrice > 0 ? round2(sellingPrice) : matchedProd.sellingPrice,
                supplierName,
                updatedAt: new Date(),
              })
              .where(eq(products.id, matchedProd.id));
            await tx.insert(stockMovements).values({
              shopId,
              productId: matchedProd.id,
              userId: req.auth!.userId,
              movementType: 'restock',
              quantityChange: round2(quantity),
              previousQuantity: round2(prevQty),
              newQuantity: nextQty,
              reason: `Supplier purchase (${supplierName})${invoiceRef ? ` #${invoiceRef}` : ''}`,
            });
            productId = matchedProd.id;
          } else {
            const [newProd] = await tx
              .insert(products)
              .values({
                shopId,
                name: productName,
                sku: `SKU-${shopId}-${Date.now().toString().slice(-4)}`,
                categoryName,
                supplierName,
                unit,
                purchasePrice: round2(purchasePrice),
                sellingPrice: round2(sellingPrice > 0 ? sellingPrice : purchasePrice * 1.15),
                gstRate: 0,
                quantity: round2(quantity),
                minStockLevel: 5,
              })
              .returning();
            await tx.insert(stockMovements).values({
              shopId,
              productId: newProd.id,
              userId: req.auth!.userId,
              movementType: 'restock',
              quantityChange: round2(quantity),
              previousQuantity: 0,
              newQuantity: round2(quantity),
              reason: `Initial supplier purchase (${supplierName})`,
            });
            productId = newProd.id;
          }

          itemsSummary.push({
            productId,
            productName,
            quantity: round2(quantity),
            unit,
            purchasePrice: round2(purchasePrice),
            sellingPrice: sellingPrice > 0 ? round2(sellingPrice) : undefined,
            lineTotal,
          });
        }

        if (itemsSummary.length === 0) {
          throw new Error('Provide valid product name and positive purchase quantity.');
        }

        const [purchaseRow] = await tx
          .insert(purchases)
          .values({
            shopId,
            userId: req.auth!.userId,
            supplierName,
            invoiceRef,
            totalAmount,
            itemsSummary,
            notes,
          })
          .returning();

        return purchaseRow;
      });

      await logUserActivity({
        userId: req.auth!.userId,
        shopId,
        activityType: 'purchase_recorded',
        summary: `Recorded purchase from ${supplierName} (₹${totalAmount.toFixed(2)}, ${itemsSummary.length} item(s))`,
        metadata: { purchaseId: created.id },
      });

      computeAndStoreSmartRecommendations(shopId).catch(() => {});
      res.status(201).json(created);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to record purchase.' });
    }
  }
);

// Permanent Shopkeeper Data Export / Backup
app.get('/api/shop/backup', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const [shopRow] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    const [skProfile] = await db
      .select()
      .from(shopkeeperProfiles)
      .where(eq(shopkeeperProfiles.shopId, shopId))
      .limit(1);
    const [bizProfile] = await db
      .select()
      .from(shopBusinessProfiles)
      .where(eq(shopBusinessProfiles.shopId, shopId))
      .limit(1);
    const shopProducts = await db.select().from(products).where(eq(products.shopId, shopId));
    const shopPurchases = await db.select().from(purchases).where(eq(purchases.shopId, shopId));
    const shopSales = await db.select().from(sales).where(eq(sales.shopId, shopId));
    const shopCustomers = await db.select().from(customers).where(eq(customers.shopId, shopId));
    const shopExpenses = await db.select().from(expenses).where(eq(expenses.shopId, shopId));
    const shopHistoricalUploads = await db
      .select()
      .from(historicalUploads)
      .where(eq(historicalUploads.shopId, shopId));
    const shopHistoricalTx = await db
      .select()
      .from(historicalTransactions)
      .where(eq(historicalTransactions.shopId, shopId));
    const shopInsights = await db
      .select()
      .from(aiBusinessInsights)
      .where(eq(aiBusinessInsights.shopId, shopId));

    res.json({
      exportedAt: new Date().toISOString(),
      shop: shopRow,
      shopkeeperProfile: skProfile || null,
      businessProfile: bizProfile || null,
      products: shopProducts,
      purchases: shopPurchases,
      sales: shopSales,
      customers: shopCustomers,
      expenses: shopExpenses,
      historicalUploads: shopHistoricalUploads,
      historicalTransactions: shopHistoricalTx,
      aiBusinessInsights: shopInsights,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to export shop backup.' });
  }
});

// Helper for deterministic CSV/XLSX extraction when columns match standard kirana headers
function parseCsvLineSafe(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function tryDeterministicTabularExtraction(
  csvText: string,
  documentTypeHint: string
): ExtractedHistoricalDocument | null {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('--- SHEET'));
  if (lines.length < 2) return null;

  const headers = parseCsvLineSafe(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  const findCol = (...candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const idxProduct = findCol('product_name', 'product', 'item_name', 'item', 'sku_name');
  if (idxProduct === -1) return null;

  const idxType = findCol('record_type', 'type', 'tx_type');
  const idxDate = findCol('tx_date', 'date', 'bill_date', 'invoice_date');
  const idxMonth = findCol('month_key', 'month');
  const idxCat = findCol('category', 'category_name');
  const idxSupplier = findCol('supplier', 'supplier_name', 'vendor');
  const idxBuyQty = findCol('purchase_qty', 'purchase_quantity', 'buy_qty', 'purchased');
  const idxSellQty = findCol('selling_qty', 'selling_quantity', 'sold_qty', 'sale_qty', 'qty', 'quantity');
  const idxBuyPrice = findCol('purchase_price', 'cost_price', 'cost', 'buy_price');
  const idxSellPrice = findCol('selling_price', 'sale_price', 'mrp', 'rate', 'unit_price', 'price');
  const idxStock = findCol('stock_available', 'stock', 'closing_stock', 'available_stock');
  const idxTotal = findCol('total_amount', 'total', 'amount', 'line_total');
  const idxTxId = findCol('transaction_id', 'transaction_identifier', 'invoice_no', 'bill_no', 'ref');

  const rows: ExtractedHistoricalRow[] = [];
  const suppliersSet = new Set<string>();
  const monthTotals = new Map<string, number>();

  for (let i = 1; i < Math.min(lines.length, 401); i++) {
    const cols = parseCsvLineSafe(lines[i]);
    const productName = sanitizeText(cols[idxProduct] || '', 140);
    if (!productName) continue;

    const rawType = idxType >= 0 ? (cols[idxType] || '').toLowerCase() : '';
    const txDate = idxDate >= 0 ? sanitizeText(cols[idxDate], 30) : '';
    let monthKey = idxMonth >= 0 ? sanitizeText(cols[idxMonth], 16) : '';
    if (!monthKey && /^\d{4}-\d{2}/.test(txDate)) {
      monthKey = txDate.slice(0, 7);
    }

    const buyQty = idxBuyQty >= 0 ? Math.max(0, Number(cols[idxBuyQty]) || 0) : 0;
    const sellQtyRaw = idxSellQty >= 0 ? Math.max(0, Number(cols[idxSellQty]) || 0) : 0;
    const buyPrice = idxBuyPrice >= 0 ? Math.max(0, Number(cols[idxBuyPrice]) || 0) : 0;
    const sellPrice = idxSellPrice >= 0 ? Math.max(0, Number(cols[idxSellPrice]) || 0) : 0;
    const stockAvailable = idxStock >= 0 ? Math.max(0, Number(cols[idxStock]) || 0) : 0;
    const supplierName = idxSupplier >= 0 ? sanitizeText(cols[idxSupplier], 120) : '';
    if (supplierName) suppliersSet.add(supplierName);

    let recordType: 'sale' | 'purchase' | 'stock_snapshot' = 'sale';
    if (rawType.includes('purch') || rawType.includes('buy') || (buyQty > 0 && sellQtyRaw === 0)) {
      recordType = 'purchase';
    } else if (rawType.includes('stock') || (buyQty === 0 && sellQtyRaw === 0 && stockAvailable > 0)) {
      recordType = 'stock_snapshot';
    } else if (documentTypeHint === 'purchase_invoice' && idxBuyQty === -1) {
      recordType = 'purchase';
    }

    const purchaseQuantity =
      recordType === 'purchase' ? (buyQty > 0 ? buyQty : sellQtyRaw) : buyQty;
    const sellingQuantity = recordType === 'sale' ? sellQtyRaw : 0;
    const rawTotal = idxTotal >= 0 ? Math.max(0, Number(cols[idxTotal]) || 0) : 0;
    const totalAmount =
      rawTotal > 0
        ? round2(rawTotal)
        : recordType === 'purchase'
        ? round2(purchaseQuantity * buyPrice)
        : round2(sellingQuantity * sellPrice);

    if (recordType === 'sale' && monthKey) {
      monthTotals.set(monthKey, round2((monthTotals.get(monthKey) || 0) + totalAmount));
    }

    rows.push({
      recordType,
      txDate,
      monthKey,
      productName,
      categoryName: (idxCat >= 0 ? sanitizeText(cols[idxCat], 80) : '') || 'General',
      supplierName,
      purchaseQuantity: round2(purchaseQuantity),
      sellingQuantity: round2(sellingQuantity),
      purchasePrice: round2(buyPrice),
      sellingPrice: round2(sellPrice),
      stockAvailable: round2(stockAvailable),
      totalAmount,
      transactionIdentifier:
        (idxTxId >= 0 ? sanitizeText(cols[idxTxId], 80) : '') || `ROW-${i}`,
      notes: '',
    });
  }

  if (rows.length === 0) return null;

  const dates = rows.map((r) => r.txDate).filter(Boolean).sort();
  return {
    documentType: documentTypeHint || 'tabular_upload',
    dateRange: dates.length > 0 ? `${dates[0]} to ${dates[dates.length - 1]}` : 'Parsed from tabular columns',
    suppliersDetected: Array.from(suppliersSet),
    monthlySalesPatterns: Array.from(monthTotals.entries()).map(([monthKey, estimatedTotal]) => ({
      monthKey,
      estimatedTotal,
      note: 'Direct tabular sum',
    })),
    extractionConfidenceNote: 'Parsed directly from structured spreadsheet/CSV columns. Please review before confirming.',
    rows,
  };
}

// Historical Data & Business Analysis Endpoints
app.get('/api/historical/summary', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const data = await getHistoricalAnalyticsSummary(req.auth!.shopId!);
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load historical business data.' });
  }
});

app.get('/api/historical/:uploadId', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const uploadId = Number(req.params.uploadId);
    const [upload] = await db
      .select()
      .from(historicalUploads)
      .where(and(eq(historicalUploads.id, uploadId), eq(historicalUploads.shopId, shopId)))
      .limit(1);
    if (!upload) return res.status(404).json({ error: 'Historical upload not found.' });

    const rows = await db
      .select()
      .from(historicalTransactions)
      .where(and(eq(historicalTransactions.uploadId, uploadId), eq(historicalTransactions.shopId, shopId)));

    res.json({ upload, rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load historical upload details.' });
  }
});

app.post('/api/historical/upload', aiLimiter, requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const fileName = sanitizeText(req.body?.fileName, 180) || 'historical_document';
    const mimeType = sanitizeText(req.body?.mimeType, 100).toLowerCase() || 'application/octet-stream';
    const documentTypeHint = sanitizeText(req.body?.documentTypeHint, 40) || 'sales_report';
    const fileBase64 = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64.trim() : '';
    const rawTextContent = typeof req.body?.textContent === 'string' ? req.body.textContent : '';

    if (!fileBase64 && !rawTextContent) {
      return res.status(400).json({ error: 'Please upload a PDF, Excel, CSV, or image file.' });
    }

    const lowerName = fileName.toLowerCase();
    const isExcel =
      lowerName.endsWith('.xlsx') ||
      lowerName.endsWith('.xls') ||
      mimeType.includes('spreadsheet') ||
      mimeType.includes('excel');
    const isCsv =
      lowerName.endsWith('.csv') ||
      lowerName.endsWith('.txt') ||
      mimeType.includes('csv') ||
      mimeType === 'text/plain';
    const isPdf = lowerName.endsWith('.pdf') || mimeType === 'application/pdf';
    const isImage =
      mimeType.startsWith('image/') ||
      /\.(png|jpe?g|webp)$/i.test(lowerName);

    if (!isExcel && !isCsv && !isPdf && !isImage) {
      return res.status(400).json({
        error: 'Unsupported file format. Upload PDF, Excel (.xlsx/.xls), CSV, or image (PNG/JPG/WebP).',
      });
    }

    const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',').pop() || '' : fileBase64;
    const buf = cleanBase64 ? Buffer.from(cleanBase64, 'base64') : Buffer.from(rawTextContent, 'utf8');
    const maxBytes = isExcel || isCsv ? 5 * 1024 * 1024 : 8 * 1024 * 1024;
    if (buf.length > maxBytes) {
      return res.status(400).json({
        error: `File exceeds maximum allowed size (${isExcel || isCsv ? '5 MB' : '8 MB'}).`,
      });
    }

    const fileHash = crypto.createHash('sha256').update(buf).digest('hex');
    const existingDup = await db
      .select()
      .from(historicalUploads)
      .where(
        and(
          eq(historicalUploads.shopId, shopId),
          eq(historicalUploads.fileHash, fileHash),
          ne(historicalUploads.status, 'discarded')
        )
      )
      .limit(1);

    const duplicateWarning = existingDup.length
      ? `Notice: An identical file ("${existingDup[0].fileName}") was already uploaded on ${new Date(
          existingDup[0].createdAt
        ).toLocaleDateString('en-IN')}. Review carefully to avoid duplicate records.`
      : '';

    const shopCats = await db
      .select({ name: categories.name })
      .from(categories)
      .where(eq(categories.shopId, shopId));

    let extraction: ExtractedHistoricalDocument;
    if (isExcel) {
      const workbook = XLSX.read(buf, {
        type: 'buffer',
        cellFormula: false,
        cellHTML: false,
        cellNF: false,
        raw: true,
        dense: false,
      });
      const safeSheetNames = (Array.isArray(workbook.SheetNames) ? workbook.SheetNames : [])
        .filter((s) => typeof s === 'string' && !['__proto__', 'constructor', 'prototype'].includes(s))
        .slice(0, 8);
      const sheetCsvParts: string[] = [];
      for (const sName of safeSheetNames) {
        if (!Object.prototype.hasOwnProperty.call(workbook.Sheets, sName)) continue;
        const sheet = workbook.Sheets[sName];
        if (!sheet) continue;
        const rowsAoA = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          defval: '',
        });
        const limitedRows = rowsAoA.slice(0, 1500);
        const csvLines = limitedRows.map((r) =>
          (Array.isArray(r) ? r.slice(0, 40) : [])
            .map((cell) => {
              let str = String(cell ?? '').replace(/[\r\0]/g, '');
              if (/^[=+\-@]/.test(str) && !/^-\d+(\.\d+)?$/.test(str)) {
                str = str.slice(1);
              }
              str = str.replace(/"/g, '""');
              return /[",\n]/.test(str) ? `"${str}"` : str;
            })
            .join(',')
        );
        sheetCsvParts.push(`--- SHEET: ${sName.slice(0, 60)} ---\n${csvLines.join('\n')}`);
      }
      const tabularText = sheetCsvParts.join('\n\n');
      const deterministic = tryDeterministicTabularExtraction(tabularText, documentTypeHint);
      extraction =
        deterministic ||
        (await extractHistoricalDocumentData({
          fileName,
          mimeType: 'text/csv',
          textContent: tabularText,
          documentTypeHint,
          existingCategories: shopCats.map((c) => c.name),
        }));
    } else if (isCsv) {
      const csvText = rawTextContent || buf.toString('utf8');
      const deterministic = tryDeterministicTabularExtraction(csvText, documentTypeHint);
      extraction =
        deterministic ||
        (await extractHistoricalDocumentData({
          fileName,
          mimeType: 'text/csv',
          textContent: csvText,
          documentTypeHint,
          existingCategories: shopCats.map((c) => c.name),
        }));
    } else {
      const resolvedMime = isPdf
        ? 'application/pdf'
        : lowerName.endsWith('.png')
        ? 'image/png'
        : lowerName.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
      extraction = await extractHistoricalDocumentData({
        fileName,
        mimeType: resolvedMime,
        base64Data: cleanBase64,
        documentTypeHint,
        existingCategories: shopCats.map((c) => c.name),
      });
    }

    const [uploadRecord] = await db
      .insert(historicalUploads)
      .values({
        shopId,
        userId: req.auth!.userId,
        fileName,
        fileType: isExcel ? 'excel' : isCsv ? 'csv' : isPdf ? 'pdf' : 'image',
        documentType: extraction.documentType || documentTypeHint,
        fileHash,
        fileSizeBytes: buf.length,
        status: 'extracted_pending_review',
        extractedSummary: {
          dateRange: extraction.dateRange,
          suppliersDetected: extraction.suppliersDetected,
          monthlySalesPatterns: extraction.monthlySalesPatterns,
          extractionConfidenceNote: extraction.extractionConfidenceNote,
        },
        rawRowCount: extraction.rows.length,
        confirmedRowCount: 0,
        duplicateWarning,
      })
      .returning();

    const insertedRows = [];
    for (const row of extraction.rows) {
      const [inserted] = await db
        .insert(historicalTransactions)
        .values({
          shopId,
          userId: req.auth!.userId,
          uploadId: uploadRecord.id,
          recordType: ['sale', 'purchase', 'stock_snapshot'].includes(row.recordType)
            ? row.recordType
            : 'sale',
          txDate: sanitizeText(row.txDate, 30),
          monthKey: sanitizeText(row.monthKey, 16),
          productName: sanitizeText(row.productName, 140) || 'Unnamed Item',
          categoryName: sanitizeText(row.categoryName, 80) || 'General',
          supplierName: sanitizeText(row.supplierName, 120),
          purchaseQuantity: round2(Math.max(0, Number(row.purchaseQuantity) || 0)),
          sellingQuantity: round2(Math.max(0, Number(row.sellingQuantity) || 0)),
          purchasePrice: round2(Math.max(0, Number(row.purchasePrice) || 0)),
          sellingPrice: round2(Math.max(0, Number(row.sellingPrice) || 0)),
          stockAvailable: round2(Math.max(0, Number(row.stockAvailable) || 0)),
          totalAmount: round2(Math.max(0, Number(row.totalAmount) || 0)),
          transactionIdentifier: sanitizeText(row.transactionIdentifier, 80),
          isConfirmed: false,
          importedToInventory: false,
          notes: sanitizeText(row.notes, 240),
        })
        .returning();
      insertedRows.push(inserted);
    }

    await logUserActivity({
      userId: req.auth!.userId,
      shopId,
      activityType: 'historical_upload',
      summary: `Uploaded historical file "${fileName}" (${insertedRows.length} extracted rows awaiting review)`,
      metadata: { uploadId: uploadRecord.id },
    });

    res.status(201).json({
      upload: uploadRecord,
      extraction,
      rows: insertedRows,
      duplicateWarning,
    });
  } catch (err: any) {
    console.error('Historical upload error:', err);
    res.status(500).json({ error: err?.message || 'Failed to parse uploaded historical document.' });
  }
});

app.post('/api/historical/:uploadId/confirm', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const uploadId = Number(req.params.uploadId);
    const syncStockToInventory = Boolean(req.body?.syncStockToInventory);
    const incomingRows = Array.isArray(req.body?.rows) ? req.body.rows : [];

    const [upload] = await db
      .select()
      .from(historicalUploads)
      .where(and(eq(historicalUploads.id, uploadId), eq(historicalUploads.shopId, shopId)))
      .limit(1);
    if (!upload) return res.status(404).json({ error: 'Historical upload not found.' });
    if (upload.status === 'discarded') {
      return res.status(400).json({ error: 'Discarded upload cannot be confirmed.' });
    }
    if (incomingRows.length === 0) {
      return res.status(400).json({ error: 'At least one reviewed row is required to confirm.' });
    }

    // Check existing confirmed transaction identifiers to prevent duplicate imports
    const existingConfirmed = await db
      .select()
      .from(historicalTransactions)
      .where(
        and(
          eq(historicalTransactions.shopId, shopId),
          eq(historicalTransactions.isConfirmed, true),
          ne(historicalTransactions.uploadId, uploadId)
        )
      );

    const existingSigSet = new Set(
      existingConfirmed
        .filter((r) => Boolean(r.transactionIdentifier))
        .map(
          (r) =>
            `${String(r.transactionIdentifier || '').toLowerCase()}::${r.productName.toLowerCase()}::${r.txDate}::${r.totalAmount}`
        )
    );

    let skippedDuplicates = 0;
    const confirmedRowsToInsert: Array<typeof historicalTransactions.$inferInsert> = [];
    for (const r of incomingRows) {
      if (!r || typeof r !== 'object') continue;
      const row = r as Record<string, unknown>;
      const productName = sanitizeText(row.productName, 140);
      if (!productName) continue;
      const txDate = sanitizeText(row.txDate, 30);
      const monthKey =
        sanitizeText(row.monthKey, 16) ||
        (/^\d{4}-\d{2}/.test(txDate) ? txDate.slice(0, 7) : '');
      const recordType = ['sale', 'purchase', 'stock_snapshot'].includes(String(row.recordType))
        ? String(row.recordType)
        : 'sale';
      const purchaseQuantity = round2(Math.max(0, Number(row.purchaseQuantity) || 0));
      const sellingQuantity = round2(Math.max(0, Number(row.sellingQuantity) || 0));
      const purchasePrice = round2(Math.max(0, Number(row.purchasePrice) || 0));
      const sellingPrice = round2(Math.max(0, Number(row.sellingPrice) || 0));
      const stockAvailable = round2(Math.max(0, Number(row.stockAvailable) || 0));
      const totalAmount = round2(Math.max(0, Number(row.totalAmount) || 0));
      const transactionIdentifier = sanitizeText(row.transactionIdentifier, 80);

      if (transactionIdentifier) {
        const sig = `${transactionIdentifier.toLowerCase()}::${productName.toLowerCase()}::${txDate}::${totalAmount}`;
        if (existingSigSet.has(sig)) {
          skippedDuplicates++;
          continue;
        }
        existingSigSet.add(sig);
      }

      confirmedRowsToInsert.push({
        shopId,
        userId: req.auth!.userId,
        uploadId,
        recordType,
        txDate,
        monthKey,
        productName,
        categoryName: sanitizeText(row.categoryName, 80) || 'General',
        supplierName: sanitizeText(row.supplierName, 120),
        purchaseQuantity,
        sellingQuantity,
        purchasePrice,
        sellingPrice,
        stockAvailable,
        totalAmount,
        transactionIdentifier,
        isConfirmed: true,
        importedToInventory: syncStockToInventory && stockAvailable > 0,
        notes: sanitizeText(row.notes, 240),
      });
    }

    if (confirmedRowsToInsert.length === 0) {
      return res.status(409).json({
        error: 'All rows in this upload match already confirmed historical records.',
      });
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(historicalTransactions)
        .where(
          and(eq(historicalTransactions.uploadId, uploadId), eq(historicalTransactions.shopId, shopId))
        );
      await tx.insert(historicalTransactions).values(confirmedRowsToInsert);
      await tx
        .update(historicalUploads)
        .set({
          status: 'confirmed',
          confirmedRowCount: confirmedRowsToInsert.length,
          confirmedAt: new Date(),
        })
        .where(eq(historicalUploads.id, uploadId));

      if (syncStockToInventory) {
        const liveProds = await tx
          .select()
          .from(products)
          .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));
        const prodMap = new Map(liveProds.map((p) => [p.name.trim().toLowerCase(), p]));

        for (const item of confirmedRowsToInsert) {
          if ((item.stockAvailable || 0) <= 0) continue;
          const existingProd = prodMap.get(item.productName.trim().toLowerCase());
          if (existingProd) {
            const prevQty = Number(existingProd.quantity);
            const nextQty = Number(item.stockAvailable);
            await tx
              .update(products)
              .set({ quantity: round2(nextQty), updatedAt: new Date() })
              .where(eq(products.id, existingProd.id));
            await tx.insert(stockMovements).values({
              shopId,
              productId: existingProd.id,
              userId: req.auth!.userId,
              movementType: 'adjustment',
              quantityChange: round2(nextQty - prevQty),
              previousQuantity: round2(prevQty),
              newQuantity: round2(nextQty),
              reason: `Synced from verified historical upload #${uploadId}`,
            });
          } else {
            const [createdProd] = await tx
              .insert(products)
              .values({
                shopId,
                name: item.productName,
                sku: `HIST-${uploadId}-${Math.floor(100 + Math.random() * 899)}`,
                categoryName: item.categoryName || 'General',
                supplierName: item.supplierName || 'Historical Supplier',
                unit: 'pcs',
                purchasePrice: Number(item.purchasePrice || 0),
                sellingPrice: Number(item.sellingPrice || item.purchasePrice || 1),
                gstRate: 0,
                quantity: Number(item.stockAvailable),
                minStockLevel: 5,
              })
              .returning();
            prodMap.set(item.productName.trim().toLowerCase(), createdProd);
            await tx.insert(stockMovements).values({
              shopId,
              productId: createdProd.id,
              userId: req.auth!.userId,
              movementType: 'initial',
              quantityChange: Number(item.stockAvailable),
              previousQuantity: 0,
              newQuantity: Number(item.stockAvailable),
              reason: `Added from verified historical upload #${uploadId}`,
            });
          }
        }
      }
    });

    // Automatically generate & store AI Business Insights after confirmed historical upload
    const summaryData = await getHistoricalAnalyticsSummary(shopId);
    const [shopRow] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    const [userRow] = await db
      .select({ preferredLanguage: users.preferredLanguage })
      .from(users)
      .where(eq(users.id, req.auth!.userId))
      .limit(1);

    let aiInsightRecord = null;
    try {
      const aiResult = await generateHistoricalBusinessAnalysis({
        shopName: shopRow?.name || 'Kirana Shop',
        language: userRow?.preferredLanguage || 'en',
        verifiedHistoricalSummary: summaryData.summary,
        monthlyTotals: summaryData.monthlyTotals,
        productAggregates: summaryData.productAggregates,
        currentInventory: summaryData.currentInventorySnapshot,
      });

      const [savedInsight] = await db
        .insert(aiBusinessInsights)
        .values({
          shopId,
          userId: req.auth!.userId,
          uploadId,
          insightScope: 'historical_analysis',
          productsToBuy: aiResult.productsToBuy as unknown as Array<Record<string, unknown>>,
          productsNotToBuy: aiResult.productsNotToBuy as unknown as Array<Record<string, unknown>>,
          productsToMonitor: aiResult.productsToMonitor as unknown as Array<Record<string, unknown>>,
          businessInsights: aiResult.businessInsights as unknown as Record<string, unknown>,
        })
        .returning();
      aiInsightRecord = savedInsight;
    } catch (aiErr) {
      console.error('Auto historical AI analysis skipped/failed:', aiErr);
    }

    await logAudit({
      shopId,
      userId: req.auth!.userId,
      actorEmail: req.auth!.email,
      action: 'historical_data_confirmed',
      resourceType: 'historical_uploads',
      resourceId: String(uploadId),
      details: {
        confirmedRows: confirmedRowsToInsert.length,
        skippedDuplicates,
        syncStockToInventory,
      },
    });
    await logUserActivity({
      userId: req.auth!.userId,
      shopId,
      activityType: 'historical_confirmed',
      summary: `Confirmed ${confirmedRowsToInsert.length} historical rows from "${upload.fileName}"`,
      metadata: { uploadId, skippedDuplicates },
    });

    const refreshed = await getHistoricalAnalyticsSummary(shopId);
    res.json({
      upload: refreshed.uploads.find((u) => u.id === uploadId) || upload,
      summary: refreshed.summary,
      monthlyTotals: refreshed.monthlyTotals,
      productAggregates: refreshed.productAggregates,
      aiInsight: aiInsightRecord || refreshed.latestInsight,
      skippedDuplicates,
    });
  } catch (err: any) {
    console.error('Confirm historical upload error:', err);
    res.status(500).json({ error: err?.message || 'Failed to confirm historical data.' });
  }
});

app.post('/api/historical/:uploadId/discard', requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const uploadId = Number(req.params.uploadId);
    await db
      .delete(historicalTransactions)
      .where(
        and(
          eq(historicalTransactions.uploadId, uploadId),
          eq(historicalTransactions.shopId, shopId),
          eq(historicalTransactions.isConfirmed, false)
        )
      );
    await db
      .update(historicalUploads)
      .set({ status: 'discarded' })
      .where(and(eq(historicalUploads.id, uploadId), eq(historicalUploads.shopId, shopId)));
    res.json({ discarded: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to discard upload.' });
  }
});

app.post('/api/historical/analyze', aiLimiter, requireAuth, requireShop, async (req: AuthRequest, res) => {
  try {
    const shopId = req.auth!.shopId!;
    const language = sanitizeText(req.body?.language, 10) || 'en';
    const summaryData = await getHistoricalAnalyticsSummary(shopId);
    if (summaryData.confirmedRowCount === 0) {
      return res.status(400).json({
        error: 'Upload and confirm at least one historical record before running historical AI analysis.',
      });
    }
    const [shopRow] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);

    const aiResult = await generateHistoricalBusinessAnalysis({
      shopName: shopRow?.name || 'Kirana Shop',
      language,
      verifiedHistoricalSummary: summaryData.summary,
      monthlyTotals: summaryData.monthlyTotals,
      productAggregates: summaryData.productAggregates,
      currentInventory: summaryData.currentInventorySnapshot,
    });

    const [savedInsight] = await db
      .insert(aiBusinessInsights)
      .values({
        shopId,
        userId: req.auth!.userId,
        uploadId: null,
        insightScope: 'historical_analysis',
        productsToBuy: aiResult.productsToBuy as unknown as Array<Record<string, unknown>>,
        productsNotToBuy: aiResult.productsNotToBuy as unknown as Array<Record<string, unknown>>,
        productsToMonitor: aiResult.productsToMonitor as unknown as Array<Record<string, unknown>>,
        businessInsights: aiResult.businessInsights as unknown as Record<string, unknown>,
      })
      .returning();

    res.json(savedInsight);
  } catch (err: any) {
    console.error('Historical AI analyze error:', err);
    res.status(500).json({ error: err?.message || 'Failed to analyze historical data.' });
  }
});

// Founder Workspace Extended Data (Shopkeepers, Per-Shop Analytics, Historical Overview, AI Reports, Database Summary)
app.get('/api/founder/workspace-data', requireAuth, requireFounderAdmin, async (_req: AuthRequest, res) => {
  try {
    const allShops = await db.select().from(shops).orderBy(desc(shops.createdAt));
    const profiles = await db
      .select()
      .from(shopkeeperProfiles)
      .orderBy(desc(shopkeeperProfiles.createdAt));
    const allSales = await db.select().from(sales);
    const allPurchases = await db.select().from(purchases);
    const allProducts = await db.select().from(products).where(eq(products.isActive, true));
    const allExpenses = await db.select().from(expenses);
    const allHistUploads = await db
      .select()
      .from(historicalUploads)
      .orderBy(desc(historicalUploads.createdAt))
      .limit(80);
    const allInsights = await db
      .select()
      .from(aiBusinessInsights)
      .orderBy(desc(aiBusinessInsights.createdAt))
      .limit(50);
    const allReports = await db
      .select()
      .from(businessAnalysisReports)
      .orderBy(desc(businessAnalysisReports.createdAt))
      .limit(50);
    const recentLogins = await db
      .select()
      .from(loginActivity)
      .orderBy(desc(loginActivity.createdAt))
      .limit(60);

    const perShopAnalytics = allShops.map((shopRow) => {
      const sSales = allSales.filter((s) => s.shopId === shopRow.id);
      const sPurchases = allPurchases.filter((p) => p.shopId === shopRow.id);
      const sProducts = allProducts.filter((p) => p.shopId === shopRow.id);
      const sExpenses = allExpenses.filter((e) => e.shopId === shopRow.id);
      const sHist = allHistUploads.filter(
        (h) => h.shopId === shopRow.id && h.status === 'confirmed'
      );
      const profile = profiles.find((p) => p.shopId === shopRow.id);
      return {
        shopId: shopRow.id,
        shopCode: shopRow.shopCode || `KSAI-SHOP-${String(shopRow.id).padStart(4, '0')}`,
        shopName: shopRow.name,
        location: shopRow.location,
        ownerName: profile?.fullName || 'Owner',
        mobile: profile?.mobile || shopRow.phone,
        isActive: shopRow.isActive,
        totalSales: round2(sSales.reduce((a, b) => a + Number(b.totalAmount), 0)),
        ordersCount: sSales.length,
        totalPurchases: round2(sPurchases.reduce((a, b) => a + Number(b.totalAmount), 0)),
        totalExpenses: round2(sExpenses.reduce((a, b) => a + Number(b.amount), 0)),
        productsCount: sProducts.length,
        lowStockCount: sProducts.filter((p) => Number(p.quantity) <= Number(p.minStockLevel)).length,
        confirmedHistoricalUploads: sHist.length,
      };
    });

    const [
      uCnt,
      shCnt,
      skCnt,
      prCnt,
      saCnt,
      puCnt,
      cuCnt,
      exCnt,
      huCnt,
      htCnt,
      aiCnt,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(users),
      db.select({ count: sql<number>`count(*)::int` }).from(shops),
      db.select({ count: sql<number>`count(*)::int` }).from(shopkeeperProfiles),
      db.select({ count: sql<number>`count(*)::int` }).from(products),
      db.select({ count: sql<number>`count(*)::int` }).from(sales),
      db.select({ count: sql<number>`count(*)::int` }).from(purchases),
      db.select({ count: sql<number>`count(*)::int` }).from(customers),
      db.select({ count: sql<number>`count(*)::int` }).from(expenses),
      db.select({ count: sql<number>`count(*)::int` }).from(historicalUploads),
      db.select({ count: sql<number>`count(*)::int` }).from(historicalTransactions),
      db.select({ count: sql<number>`count(*)::int` }).from(aiBusinessInsights),
    ]);

    res.json({
      shopkeeperProfiles: profiles,
      perShopAnalytics,
      historicalUploads: allHistUploads,
      aiBusinessInsights: allInsights,
      businessAnalysisReports: allReports,
      loginActivity: recentLogins,
      databaseSummary: {
        users: uCnt[0]?.count || 0,
        shops: shCnt[0]?.count || 0,
        shopkeeperProfiles: skCnt[0]?.count || 0,
        products: prCnt[0]?.count || 0,
        sales: saCnt[0]?.count || 0,
        purchases: puCnt[0]?.count || 0,
        customers: cuCnt[0]?.count || 0,
        expenses: exCnt[0]?.count || 0,
        historicalUploads: huCnt[0]?.count || 0,
        historicalTransactions: htCnt[0]?.count || 0,
        aiBusinessInsights: aiCnt[0]?.count || 0,
      },
    });
  } catch (err) {
    console.error('Founder workspace error:', err);
    res.status(500).json({ error: 'Failed to load Founder workspace details.' });
  }
});

app.get('/api/founder/backup', requireAuth, requireFounderAdmin, async (req: AuthRequest, res) => {
  try {
    const safeUsers = await db
      .select({
        id: users.id,
        uid: users.uid,
        fullName: users.fullName,
        email: users.email,
        mobile: users.mobile,
        role: users.role,
        preferredLanguage: users.preferredLanguage,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users);
    const allShops = await db.select().from(shops);
    const allProfiles = await db.select().from(shopkeeperProfiles);
    const allProducts = await db.select().from(products);
    const allPurchases = await db.select().from(purchases);
    const allSales = await db.select().from(sales);
    const allHistoricalUploads = await db.select().from(historicalUploads);
    const allInsights = await db.select().from(aiBusinessInsights);

    await logAudit({
      userId: req.auth!.userId,
      actorEmail: req.auth!.email,
      action: 'founder_database_backup_exported',
      resourceType: 'platform',
    });

    res.json({
      exportedAt: new Date().toISOString(),
      users: safeUsers,
      shops: allShops,
      shopkeeperProfiles: allProfiles,
      products: allProducts,
      purchases: allPurchases,
      sales: allSales,
      historicalUploads: allHistoricalUploads,
      aiBusinessInsights: allInsights,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to export platform backup.' });
  }
});

app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ error: 'Malformed JSON request body.' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload exceeds maximum allowed size.' });
  }
  next(err);
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KSAI Voice Kirana Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
