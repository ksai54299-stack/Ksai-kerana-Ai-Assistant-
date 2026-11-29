import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface CashierPermissions {
  canManageInventory: boolean;
  canCreateSales: boolean;
  canManageCustomers: boolean;
  canManageExpenses: boolean;
  canViewReports: boolean;
  canUseVoice?: boolean;
  maxDiscountPercent: number;
}

export const DEFAULT_CASHIER_PERMISSIONS: CashierPermissions = {
  canManageInventory: false,
  canCreateSales: true,
  canManageCustomers: true,
  canManageExpenses: false,
  canViewReports: false,
  canUseVoice: true,
  maxDiscountPercent: 10,
};

export const OWNER_PERMISSIONS: CashierPermissions = {
  canManageInventory: true,
  canCreateSales: true,
  canManageCustomers: true,
  canManageExpenses: true,
  canViewReports: true,
  canUseVoice: true,
  maxDiscountPercent: 100,
};

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    mobile: text('mobile').default(''),
    passwordHash: text('password_hash'),
    role: text('role').notNull().default('shop_owner'), // 'founder_admin' | 'shop_owner' | 'cashier_assistant'
    preferredLanguage: text('preferred_language').notNull().default('en-IN'),
    preferredVoice: text('preferred_voice').notNull().default('default'),
    theme: text('theme').notNull().default('light'),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at'),
    resetTokenHash: text('reset_token_hash'),
    resetTokenExpiresAt: timestamp('reset_token_expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('users_role_idx').on(table.role)]
);

export const shops = pgTable(
  'shops',
  {
    id: serial('id').primaryKey(),
    ownerUserId: integer('owner_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    shopCode: text('shop_code'),
    location: text('location').notNull().default(''),
    phone: text('phone').notNull().default(''),
    gstNumber: text('gst_number').default(''),
    gstEnabled: boolean('gst_enabled').notNull().default(true),
    defaultGstRate: numeric('default_gst_rate', { mode: 'number' }).notNull().default(5),
    invoicePrefix: text('invoice_prefix').notNull().default('KSAI'),
    invoiceFooter: text('invoice_footer')
      .notNull()
      .default('Thank you for shopping with us!'),
    currency: text('currency').notNull().default('INR'),
    lowStockAlertsEnabled: boolean('low_stock_alerts_enabled').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('shops_owner_idx').on(table.ownerUserId)]
);

export const shopMembers = pgTable(
  'shop_members',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('cashier_assistant'),
    permissions: jsonb('permissions').$type<CashierPermissions>().notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('shop_members_shop_user_uidx').on(table.shopId, table.userId),
    index('shop_members_user_idx').on(table.userId),
  ]
);

export const categories = pgTable(
  'categories',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('categories_shop_idx').on(table.shopId)]
);

export const suppliers = pgTable(
  'suppliers',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    phone: text('phone').default(''),
    address: text('address').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('suppliers_shop_idx').on(table.shopId)]
);

export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    supplierId: integer('supplier_id').references(() => suppliers.id, {
      onDelete: 'set null',
    }),
    categoryName: text('category_name').notNull().default('General'),
    supplierName: text('supplier_name').default(''),
    name: text('name').notNull(),
    sku: text('sku').notNull().default(''),
    barcode: text('barcode').default(''),
    unit: text('unit').notNull().default('pcs'),
    purchasePrice: numeric('purchase_price', { mode: 'number' }).notNull().default(0),
    sellingPrice: numeric('selling_price', { mode: 'number' }).notNull().default(0),
    gstRate: numeric('gst_rate', { mode: 'number' }).notNull().default(0),
    quantity: numeric('quantity', { mode: 'number' }).notNull().default(0),
    minStockLevel: numeric('min_stock_level', { mode: 'number' }).notNull().default(5),
    expiryDate: text('expiry_date').default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('products_shop_idx').on(table.shopId),
    index('products_shop_name_idx').on(table.shopId, table.name),
  ]
);

export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    mobile: text('mobile').notNull().default(''),
    address: text('address').default(''),
    totalPurchases: numeric('total_purchases', { mode: 'number' }).notNull().default(0),
    pendingBalance: numeric('pending_balance', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('customers_shop_idx').on(table.shopId)]
);

export const sales = pgTable(
  'sales',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id').references(() => customers.id, {
      onDelete: 'set null',
    }),
    cashierUserId: integer('cashier_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    idempotencyKey: text('idempotency_key').notNull(),
    invoiceNumber: text('invoice_number').notNull(),
    subtotal: numeric('subtotal', { mode: 'number' }).notNull(),
    discountAmount: numeric('discount_amount', { mode: 'number' }).notNull().default(0),
    taxAmount: numeric('tax_amount', { mode: 'number' }).notNull().default(0),
    totalAmount: numeric('total_amount', { mode: 'number' }).notNull(),
    paidAmount: numeric('paid_amount', { mode: 'number' }).notNull().default(0),
    paymentMethod: text('payment_method').notNull().default('cash'),
    paymentStatus: text('payment_status').notNull().default('paid'),
    notes: text('notes').default(''),
    saleDate: timestamp('sale_date').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('sales_shop_date_idx').on(table.shopId, table.saleDate),
    uniqueIndex('sales_shop_idempotency_uidx').on(table.shopId, table.idempotencyKey),
  ]
);

export const saleItems = pgTable(
  'sale_items',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    saleId: integer('sale_id')
      .references(() => sales.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id').references(() => products.id, {
      onDelete: 'set null',
    }),
    productName: text('product_name').notNull(),
    quantity: numeric('quantity', { mode: 'number' }).notNull(),
    unitPrice: numeric('unit_price', { mode: 'number' }).notNull(),
    costPrice: numeric('cost_price', { mode: 'number' }).notNull().default(0),
    taxAmount: numeric('tax_amount', { mode: 'number' }).notNull().default(0),
    lineTotal: numeric('line_total', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('sale_items_sale_idx').on(table.saleId),
    index('sale_items_shop_idx').on(table.shopId),
  ]
);

export const customerPayments = pgTable(
  'customer_payments',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id, { onDelete: 'cascade' })
      .notNull(),
    saleId: integer('sale_id').references(() => sales.id, {
      onDelete: 'set null',
    }),
    recordedByUserId: integer('recorded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    amount: numeric('amount', { mode: 'number' }).notNull(),
    paymentMethod: text('payment_method').notNull().default('cash'),
    note: text('note').default(''),
    paidAt: timestamp('paid_at').defaultNow().notNull(),
  },
  (table) => [
    index('customer_payments_shop_idx').on(table.shopId),
    index('customer_payments_customer_idx').on(table.customerId),
  ]
);

export const expenses = pgTable(
  'expenses',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    recordedByUserId: integer('recorded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    category: text('category').notNull(),
    amount: numeric('amount', { mode: 'number' }).notNull(),
    description: text('description').default(''),
    paymentMethod: text('payment_method').notNull().default('cash'),
    expenseDate: timestamp('expense_date').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('expenses_shop_date_idx').on(table.shopId, table.expenseDate)]
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    movementType: text('movement_type').notNull(),
    quantityChange: numeric('quantity_change', { mode: 'number' }).notNull(),
    previousQuantity: numeric('previous_quantity', { mode: 'number' }).notNull(),
    newQuantity: numeric('new_quantity', { mode: 'number' }).notNull(),
    reason: text('reason').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('stock_movements_shop_idx').on(table.shopId),
    index('stock_movements_product_idx').on(table.productId),
  ]
);

export interface InvoicePayload {
  invoiceNumber: string;
  issuedAt: string | Date;
  shop: {
    name: string;
    location: string;
    phone: string;
    gstNumber?: string | null;
    footer: string;
  };
  customerName: string;
  items: Array<{
    productId: number | null;
    productName: string;
    quantity: number;
    unitPrice: number;
    taxAmount: number;
    lineTotal: number;
  }>;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  paymentMethod: string;
  paymentStatus: string;
}

export const invoices = pgTable(
  'invoices',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    saleId: integer('sale_id')
      .references(() => sales.id, { onDelete: 'cascade' })
      .notNull(),
    invoiceNumber: text('invoice_number').notNull(),
    shopNameSnapshot: text('shop_name_snapshot').notNull(),
    customerNameSnapshot: text('customer_name_snapshot').default('Walk-in Customer'),
    payload: jsonb('payload').$type<InvoicePayload>().notNull(),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
  },
  (table) => [
    index('invoices_shop_idx').on(table.shopId),
    index('invoices_sale_idx').on(table.saleId),
  ]
);

export const cashierActivity = pgTable(
  'cashier_activity',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    cashierUserId: integer('cashier_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    actionType: text('action_type').notNull(),
    summary: text('summary').notNull().default(''),
    amount: numeric('amount', { mode: 'number' }).default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('cashier_activity_shop_idx').on(table.shopId),
    index('cashier_activity_user_idx').on(table.cashierUserId),
  ]
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    type: text('type').notNull().default('info'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_shop_idx').on(table.shopId)]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id').references(() => shops.id, {
      onDelete: 'set null',
    }),
    userId: integer('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    actorEmail: text('actor_email').default(''),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').default(''),
    details: jsonb('details').$type<Record<string, unknown>>().default({}),
    status: text('status').notNull().default('success'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_shop_idx').on(table.shopId),
    index('audit_logs_created_idx').on(table.createdAt),
  ]
);

export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    language: text('language').notNull().default('en-IN'),
    userInput: text('user_input').notNull(),
    interpretedIntent: text('interpreted_intent').notNull(),
    actionPayload: jsonb('action_payload')
      .$type<Record<string, unknown>>()
      .default({}),
    assistantResponse: text('assistant_response').notNull(),
    executed: boolean('executed').notNull().default(false),
    tokensEstimated: integer('tokens_estimated').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('ai_conversations_shop_idx').on(table.shopId),
    index('ai_conversations_user_idx').on(table.userId),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  ownedShops: many(shops),
  memberships: many(shopMembers),
}));

export const shopsRelations = relations(shops, ({ one, many }) => ({
  owner: one(users, { fields: [shops.ownerUserId], references: [users.id] }),
  members: many(shopMembers),
  products: many(products),
  sales: many(sales),
  customers: many(customers),
  expenses: many(expenses),
}));

export const salesRelations = relations(sales, ({ one, many }) => ({
  shop: one(shops, { fields: [sales.shopId], references: [shops.id] }),
  customer: one(customers, {
    fields: [sales.customerId],
    references: [customers.id],
  }),
  items: many(saleItems),
}));

export const saleItemsRelations = relations(saleItems, ({ one }) => ({
  sale: one(sales, { fields: [saleItems.saleId], references: [sales.id] }),
  product: one(products, {
    fields: [saleItems.productId],
    references: [products.id],
  }),
}));

// === KSAI MASTER UPGRADE TABLES (PARTS 1–9) ===

export const founderProfiles = pgTable('founder_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  displayName: text('display_name').notNull().default('Sai Krish (KSAI)'),
  title: text('title').notNull().default('Founder & Chief Architect, KSAI'),
  biography: text('biography')
    .notNull()
    .default(
      'Founder of KSAI Voice Kirana Shop AI Assistant, building multilingual voice-first AI tools for Indian kirana shopkeepers.'
    ),
  contactEmail: text('contact_email').notNull().default('ksai54299@gmail.com'),
  contactPhone: text('contact_phone').notNull().default(''),
  founderDescription: text('founder_description')
    .notNull()
    .default('Speak Naturally. Manage Smartly. Grow Your Business.'),
  photoDataUrl: text('photo_data_url').default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userActivityLogs = pgTable(
  'user_activity_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    shopId: integer('shop_id').references(() => shops.id, { onDelete: 'set null' }),
    activityType: text('activity_type').notNull(),
    summary: text('summary').notNull().default(''),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('user_activity_logs_user_idx').on(table.userId),
    index('user_activity_logs_shop_idx').on(table.shopId),
    index('user_activity_logs_created_idx').on(table.createdAt),
  ]
);

export const loginActivity = pgTable(
  'login_activity',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    email: text('email').notNull().default(''),
    role: text('role').notNull().default(''),
    provider: text('provider').notNull().default('password'),
    status: text('status').notNull().default('success'),
    userAgent: text('user_agent').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('login_activity_user_idx').on(table.userId),
    index('login_activity_created_idx').on(table.createdAt),
  ]
);

export const voicePreferences = pgTable('voice_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  followPlatformDefault: boolean('follow_platform_default').notNull().default(true),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  voiceGender: text('voice_gender').notNull().default('female'), // 'auto' | 'female' | 'male'
  voiceUri: text('voice_uri').notNull().default('default'),
  speechRate: numeric('speech_rate', { mode: 'number' }).notNull().default(1.0),
  speechPitch: numeric('speech_pitch', { mode: 'number' }).notNull().default(1.05),
  volume: numeric('volume', { mode: 'number' }).notNull().default(0.92),
  muted: boolean('muted').notNull().default(false),
  welcomeVoiceEnabled: boolean('welcome_voice_enabled').notNull().default(true),
  errorVoiceEnabled: boolean('error_voice_enabled').notNull().default(true),
  assistantVoiceEnabled: boolean('assistant_voice_enabled').notNull().default(true),
  reducedMotion: boolean('reduced_motion').notNull().default(false),
  languageVoices: jsonb('language_voices').$type<Record<string, string>>().default({}),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const platformVoiceSettings = pgTable('platform_voice_settings', {
  id: serial('id').primaryKey(),
  defaultLanguage: text('default_language').notNull().default('en'),
  defaultVoiceGender: text('default_voice_gender').notNull().default('female'),
  defaultVoiceUri: text('default_voice_uri').notNull().default('default'),
  defaultSpeechRate: numeric('default_speech_rate', { mode: 'number' }).notNull().default(1.0),
  defaultSpeechPitch: numeric('default_speech_pitch', { mode: 'number' }).notNull().default(1.05),
  defaultVolume: numeric('default_volume', { mode: 'number' }).notNull().default(0.92),
  welcomeVoiceEnabled: boolean('welcome_voice_enabled').notNull().default(true),
  welcomeMessage: text('welcome_message')
    .notNull()
    .default(
      'Welcome to KSAI Kirana AI Assistant! I am happy to help you manage your shop. Speak naturally in your preferred language, and I will help you manage your sales, inventory, customers, expenses, and business.'
    ),
  errorExplanationVoiceEnabled: boolean('error_explanation_voice_enabled').notNull().default(true),
  assistantResponseVoiceEnabled: boolean('assistant_response_voice_enabled').notNull().default(true),
  supportedLanguages: jsonb('supported_languages')
    .$type<string[]>()
    .notNull()
    .default(['en', 'te', 'hi', 'kn', 'ta', 'ml']),
  languageVoiceDefaults: jsonb('language_voice_defaults')
    .$type<Record<string, string>>()
    .notNull()
    .default({}),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const assistantErrorLogs = pgTable(
  'assistant_error_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    shopId: integer('shop_id').references(() => shops.id, { onDelete: 'set null' }),
    errorCategory: text('error_category').notNull().default('unknown'),
    rawMessage: text('raw_message').notNull().default(''),
    simpleExplanation: text('simple_explanation').notNull().default(''),
    whyItHappened: text('why_it_happened').notNull().default(''),
    fixSteps: jsonb('fix_steps').$type<string[]>().notNull().default([]),
    language: text('language').notNull().default('en'),
    resolved: boolean('resolved').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('assistant_error_logs_user_idx').on(table.userId),
    index('assistant_error_logs_created_idx').on(table.createdAt),
  ]
);

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  settingKey: text('setting_key').notNull().unique(),
  settingValue: jsonb('setting_value').$type<Record<string, unknown>>().notNull().default({}),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const shopBusinessProfiles = pgTable('shop_business_profiles', {
  id: serial('id').primaryKey(),
  shopId: integer('shop_id')
    .references(() => shops.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  shopType: text('shop_type').notNull().default('General Kirana & Provision Store'),
  businessStartDate: text('business_start_date').default(''),
  approxMonthlySales: numeric('approx_monthly_sales', { mode: 'number' }).default(0),
  mainProductsSold: text('main_products_sold').default(''),
  employeeCount: integer('employee_count').default(1),
  businessGoals: text('business_goals').default(''),
  typicalCustomers: text('typical_customers').default(''),
  businessChallenges: text('business_challenges').default(''),
  monthlyPurchasingBudget: numeric('monthly_purchasing_budget', { mode: 'number' }).default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const businessAnalysisReports = pgTable(
  'business_analysis_reports',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reportType: text('report_type').notNull().default('overview'), // 'overview' | 'weekly' | 'monthly' | 'chat'
    periodLabel: text('period_label').notNull().default(''),
    periodStart: text('period_start').default(''),
    periodEnd: text('period_end').default(''),
    language: text('language').notNull().default('en'),
    metricsSnapshot: jsonb('metrics_snapshot').$type<Record<string, unknown>>().default({}),
    summaryText: text('summary_text').notNull().default(''),
    aiInsights: jsonb('ai_insights').$type<Record<string, unknown>>().default({}),
    userNotes: text('user_notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('business_analysis_reports_shop_idx').on(table.shopId),
    index('business_analysis_reports_user_idx').on(table.userId),
  ]
);

export const conversationHistory = pgTable(
  'conversation_history',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    channel: text('channel').notNull().default('voice'), // 'voice' | 'analysis' | 'error_help'
    language: text('language').notNull().default('en'),
    userPrompt: text('user_prompt').notNull(),
    assistantReply: text('assistant_reply').notNull(),
    intent: text('intent').notNull().default('general'),
    contextSummary: text('context_summary').default(''),
    userCorrectionNote: text('user_correction_note').default(''),
    actionExecuted: boolean('action_executed').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('conversation_history_shop_idx').on(table.shopId),
    index('conversation_history_user_idx').on(table.userId),
    index('conversation_history_created_idx').on(table.createdAt),
  ]
);

export const userBusinessPreferences = pgTable('user_business_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  shopId: integer('shop_id').references(() => shops.id, { onDelete: 'cascade' }),
  reducedMotion: boolean('reduced_motion').notNull().default(false),
  defaultAnalysisPeriod: text('default_analysis_period').notNull().default('weekly'),
  dashboardQuickTools: jsonb('dashboard_quick_tools').$type<string[]>().default([]),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const productImageRecords = pgTable(
  'product_image_records',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    linkedProductId: integer('linked_product_id').references(() => products.id, {
      onDelete: 'set null',
    }),
    mimeType: text('mime_type').notNull().default('image/jpeg'),
    imageDataUrl: text('image_data_url').notNull(),
    detectedBarcode: text('detected_barcode').default(''),
    extractedName: text('extracted_name').default(''),
    extractedBrand: text('extracted_brand').default(''),
    packagingDetails: text('packaging_details').default(''),
    suggestedCategory: text('suggested_category').default('General'),
    suggestedUnit: text('suggested_unit').default('pcs'),
    rawExtraction: jsonb('raw_extraction').$type<Record<string, unknown>>().default({}),
    confirmedAdded: boolean('confirmed_added').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('product_image_records_shop_idx').on(table.shopId)]
);

export const aiRecommendations = pgTable(
  'ai_recommendations',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    severity: text('severity').notNull().default('informational'), // 'important' | 'attention_required' | 'informational'
    category: text('category').notNull().default('inventory'), // 'inventory' | 'sales' | 'credit' | 'expenses' | 'purchasing'
    title: text('title').notNull(),
    description: text('description').notNull(),
    reason: text('reason').notNull(),
    supportingData: text('supporting_data').notNull(),
    reportingPeriod: text('reporting_period').notNull().default('Last 30 Days'),
    isReviewed: boolean('is_reviewed').notNull().default(false),
    reviewedAt: timestamp('reviewed_at'),
    reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('ai_recommendations_shop_idx').on(table.shopId),
    index('ai_recommendations_severity_idx').on(table.severity),
  ]
);

// === KSAI COMPLETE UPDATE TABLES (12-FIELD REGISTRATION, PURCHASES, HISTORICAL DATA & BI) ===

export const shopkeeperProfiles = pgTable(
  'shopkeeper_profiles',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    shopCode: text('shop_code').notNull().unique(),
    fullName: text('full_name').notNull(),
    mobile: text('mobile').notNull(),
    email: text('email').default(''),
    shopAddress: text('shop_address').notNull().default(''),
    villageTownCity: text('village_town_city').notNull().default(''),
    shopCategory: text('shop_category').notNull().default('General Kirana & Provision Store'),
    openingDate: text('opening_date').default(''),
    workingHours: text('working_hours').default('07:00 AM - 10:00 PM'),
    availableCategories: jsonb('available_categories').$type<string[]>().notNull().default([]),
    approxMonthlySales: numeric('approx_monthly_sales', { mode: 'number' }).default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('shopkeeper_profiles_user_idx').on(table.userId),
    index('shopkeeper_profiles_mobile_idx').on(table.mobile),
  ]
);

export interface PurchaseLineItem {
  productId?: number | null;
  productName: string;
  quantity: number;
  unit: string;
  purchasePrice: number;
  sellingPrice?: number;
  lineTotal: number;
}

export const purchases = pgTable(
  'purchases',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    supplierName: text('supplier_name').notNull().default('Wholesale Supplier'),
    invoiceRef: text('invoice_ref').default(''),
    totalAmount: numeric('total_amount', { mode: 'number' }).notNull().default(0),
    itemsSummary: jsonb('items_summary').$type<PurchaseLineItem[]>().notNull().default([]),
    notes: text('notes').default(''),
    purchaseDate: timestamp('purchase_date').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('purchases_shop_date_idx').on(table.shopId, table.purchaseDate)]
);

export const historicalUploads = pgTable(
  'historical_uploads',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    fileName: text('file_name').notNull(),
    fileType: text('file_type').notNull(),
    documentType: text('document_type').notNull().default('sales_report'),
    fileHash: text('file_hash').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull().default(0),
    status: text('status').notNull().default('extracted_pending_review'), // 'extracted_pending_review' | 'confirmed' | 'discarded'
    extractedSummary: jsonb('extracted_summary').$type<Record<string, unknown>>().default({}),
    rawRowCount: integer('raw_row_count').notNull().default(0),
    confirmedRowCount: integer('confirmed_row_count').notNull().default(0),
    duplicateWarning: text('duplicate_warning').default(''),
    confirmedAt: timestamp('confirmed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('historical_uploads_shop_idx').on(table.shopId),
    index('historical_uploads_hash_idx').on(table.shopId, table.fileHash),
  ]
);

export const historicalTransactions = pgTable(
  'historical_transactions',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    uploadId: integer('upload_id')
      .references(() => historicalUploads.id, { onDelete: 'cascade' })
      .notNull(),
    recordType: text('record_type').notNull().default('sale'), // 'sale' | 'purchase' | 'stock_snapshot'
    txDate: text('tx_date').default(''),
    monthKey: text('month_key').default(''),
    productName: text('product_name').notNull(),
    categoryName: text('category_name').default('General'),
    supplierName: text('supplier_name').default(''),
    purchaseQuantity: numeric('purchase_quantity', { mode: 'number' }).notNull().default(0),
    sellingQuantity: numeric('selling_quantity', { mode: 'number' }).notNull().default(0),
    purchasePrice: numeric('purchase_price', { mode: 'number' }).notNull().default(0),
    sellingPrice: numeric('selling_price', { mode: 'number' }).notNull().default(0),
    stockAvailable: numeric('stock_available', { mode: 'number' }).notNull().default(0),
    totalAmount: numeric('total_amount', { mode: 'number' }).notNull().default(0),
    transactionIdentifier: text('transaction_identifier').default(''),
    isConfirmed: boolean('is_confirmed').notNull().default(false),
    importedToInventory: boolean('imported_to_inventory').notNull().default(false),
    notes: text('notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('historical_tx_shop_idx').on(table.shopId),
    index('historical_tx_upload_idx').on(table.uploadId),
    index('historical_tx_month_idx').on(table.shopId, table.monthKey),
  ]
);

export const aiBusinessInsights = pgTable(
  'ai_business_insights',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    uploadId: integer('upload_id').references(() => historicalUploads.id, { onDelete: 'set null' }),
    insightScope: text('insight_scope').notNull().default('historical_analysis'),
    productsToBuy: jsonb('products_to_buy').$type<Array<Record<string, unknown>>>().notNull().default([]),
    productsNotToBuy: jsonb('products_not_to_buy').$type<Array<Record<string, unknown>>>().notNull().default([]),
    productsToMonitor: jsonb('products_to_monitor').$type<Array<Record<string, unknown>>>().notNull().default([]),
    businessInsights: jsonb('business_insights').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('ai_business_insights_shop_idx').on(table.shopId)]
);


