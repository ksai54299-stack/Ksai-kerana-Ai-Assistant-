export type UserRole = 'founder_admin' | 'shop_owner' | 'cashier_assistant';

export interface CashierPermissions {
  canManageInventory: boolean;
  canCreateSales: boolean;
  canViewReports: boolean;
  canManageExpenses: boolean;
  canManageCustomers: boolean;
  maxDiscountPercent: number;
}

export interface UserProfile {
  id: number;
  uid: string;
  fullName: string;
  email: string;
  mobile?: string | null;
  role: UserRole;
  preferredLanguage: string;
  preferredVoice: string;
  theme: 'light' | 'dark';
}

export interface ShopProfile {
  id: number;
  ownerUserId: number;
  shopCode?: string | null;
  name: string;
  location: string;
  phone: string;
  gstNumber?: string | null;
  gstEnabled: boolean;
  defaultGstRate: string;
  invoicePrefix: string;
  invoiceFooter: string;
  currency: string;
  lowStockAlertsEnabled: boolean;
  isActive: boolean;
}

export interface ShopkeeperExtendedProfile {
  id: number;
  shopId: number;
  userId: number;
  shopCode: string;
  fullName: string;
  mobile: string;
  email: string | null;
  shopAddress: string;
  villageTownCity: string;
  shopCategory: string;
  openingDate: string | null;
  workingHours: string | null;
  availableCategories: string[];
  approxMonthlySales: number | null;
}

export interface PurchaseLineItem {
  productId?: number | null;
  productName: string;
  quantity: number;
  unit: string;
  purchasePrice: number;
  sellingPrice?: number;
  lineTotal: number;
}

export interface PurchaseRecord {
  id: number;
  shopId: number;
  supplierName: string;
  invoiceRef: string | null;
  totalAmount: number;
  itemsSummary: PurchaseLineItem[];
  notes: string | null;
  purchaseDate: string;
  createdAt: string;
}

export interface HistoricalUploadRecord {
  id: number;
  shopId: number;
  fileName: string;
  fileType: string;
  documentType: string;
  status: 'extracted_pending_review' | 'confirmed' | 'discarded';
  rawRowCount: number;
  confirmedRowCount: number;
  duplicateWarning: string | null;
  extractedSummary: {
    dateRange?: string;
    suppliersDetected?: string[];
    extractionConfidenceNote?: string;
  } | null;
  confirmedAt: string | null;
  createdAt: string;
}

export interface HistoricalTransactionRow {
  id?: number;
  recordType: 'sale' | 'purchase' | 'stock_snapshot';
  txDate: string;
  monthKey: string;
  productName: string;
  categoryName: string;
  supplierName: string;
  purchaseQuantity: number;
  sellingQuantity: number;
  purchasePrice: number;
  sellingPrice: number;
  stockAvailable: number;
  totalAmount: number;
  transactionIdentifier: string;
  notes: string;
}

export interface HistoricalAiInsight {
  id: number;
  shopId: number;
  uploadId: number | null;
  productsToBuy: Array<{
    productName: string;
    reason: string;
    recommendedQuantity: string;
    priority: 'high' | 'medium';
    supportingData: string;
  }>;
  productsNotToBuy: Array<{
    productName: string;
    reason: string;
    riskType: string;
    supportingData: string;
  }>;
  productsToMonitor: Array<{
    productName: string;
    reason: string;
    watchSignal: string;
    supportingData: string;
  }>;
  businessInsights: {
    summary: string;
    previousMonthlySalesSummary: string;
    bestSellingProductsSummary: string;
    slowMovingProductsSummary: string;
    purchaseTrendsSummary: string;
    profitEstimateSummary: string;
    inventoryMovementSummary: string;
    futureStockRequirements: string[];
    verifiedVsEstimatedNote: string;
  };
  createdAt: string;
}

export interface ProductRecord {
  id: number;
  shopId: number;
  categoryName: string;
  supplierName: string | null;
  name: string;
  sku: string;
  unit: string;
  purchasePrice: string;
  sellingPrice: string;
  gstRate: string;
  quantity: string;
  minStockLevel: string;
  expiryDate: string | null;
  updatedAt: string;
}

export interface CustomerRecord {
  id: number;
  shopId: number;
  name: string;
  mobile: string;
  address: string | null;
  totalPurchases: string;
  pendingBalance: string;
  createdAt: string;
}

export interface ExpenseRecord {
  id: number;
  shopId: number;
  category: string;
  amount: string;
  description: string;
  paymentMethod: string;
  expenseDate: string;
}

export interface SupplierRecord {
  id: number;
  shopId: number;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  createdAt: string;
}

export interface SaleRecord {
  id: number;
  shopId: number;
  customerId: number | null;
  cashierUserId: number;
  invoiceNumber: string;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  paymentMethod: 'cash' | 'upi' | 'card' | 'credit';
  paymentStatus: 'paid' | 'partial' | 'pending';
  notes: string | null;
  saleDate: string;
  invoice?: {
    id: number;
    invoiceNumber: string;
    payload: InvoicePayload;
  } | null;
}

export interface InvoicePayload {
  invoiceNumber: string;
  issuedAt: string;
  shop: {
    name: string;
    location: string;
    phone: string;
    gstNumber?: string | null;
    footer: string;
  };
  customerName: string;
  items: Array<{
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

export interface EffectiveVoiceSettings {
  followPlatformDefault: boolean;
  language: string;
  voiceGender: 'auto' | 'female' | 'male';
  voiceUri: string;
  speechRate: number;
  speechPitch: number;
  volume: number;
  muted: boolean;
  welcomeVoiceEnabled: boolean;
  welcomeMessage: string;
  errorVoiceEnabled: boolean;
  assistantVoiceEnabled: boolean;
  reducedMotion: boolean;
  languageVoices: Record<string, string>;
}

export interface ErrorExplanation {
  errorTitle: string;
  whatHappened: string;
  whyItHappened: string;
  stepsToFix: string[];
  spokenSummary: string;
  severity: 'network' | 'permission' | 'auth' | 'database' | 'media' | 'voice' | 'general';
}

export interface ShopBusinessProfile {
  shopId: number;
  shopName?: string | null;
  shopType?: string | null;
  location?: string | null;
  businessStartDate?: string | null;
  approxMonthlySales?: string | null;
  mainProducts?: string | null;
  employeeCount?: number | null;
  businessGoals?: string | null;
  typicalCustomers?: string | null;
  businessChallenges?: string | null;
  monthlyPurchasingBudget?: string | null;
  updatedAt?: string;
}

export interface AiRecommendation {
  id: number;
  shopId: number;
  category: 'important' | 'attention_required' | 'informational';
  title: string;
  reason: string;
  supportingData: string;
  periodLabel: string;
  isReviewed: boolean;
  reviewedAt: string | null;
  createdAt: string;
}

export interface ConversationHistoryItem {
  id: number;
  shopId: number;
  userId: number;
  topic: string;
  userMessage: string;
  assistantReply: string;
  supportingSummary: string | null;
  language: string;
  correctionNote: string | null;
  createdAt: string;
}

export interface BusinessAnalysisReport {
  id: number;
  shopId: number;
  reportType: 'weekly' | 'monthly';
  periodLabel: string;
  startDate: string;
  endDate: string;
  metricsJson: Record<string, unknown>;
  aiSummary: string;
  createdAt: string;
}

export interface ScannedProductRecord {
  id: number;
  shopId: number;
  userId: number;
  detectedBarcode: string | null;
  extractedName: string | null;
  extractedBrand: string | null;
  extractedCategory: string | null;
  extractedQuantity: string | null;
  extractedUnit: string | null;
  extractedPrice: string | null;
  confidenceNote: string | null;
  confirmedProductId: number | null;
  imageDataUrl?: string;
  createdAt: string;
}

export interface PublicFounderProfile {
  displayName: string;
  title: string;
  tagline: string;
  bio: string;
  contactInfo: string;
  description: string;
  photoDataUrl: string | null;
}

export type AppPage =
  | 'landing'
  | 'login'
  | 'register'
  | 'dashboard'
  | 'voice'
  | 'inventory'
  | 'suppliers'
  | 'scanner'
  | 'sales'
  | 'customers'
  | 'expenses'
  | 'cashiers'
  | 'reports'
  | 'historical'
  | 'analysis'
  | 'weekly'
  | 'monthly'
  | 'recommendations'
  | 'ai_history'
  | 'shop_profile'
  | 'settings'
  | 'founder'
  | 'founder_shopkeepers'
  | 'founder_analytics'
  | 'founder_shops'
  | 'founder_reports'
  | 'founder_historical'
  | 'founder_ai'
  | 'founder_users'
  | 'founder_database'
  | 'founder_activities'
  | 'founder_profile'
  | 'founder_voice'
  | 'founder_settings';
