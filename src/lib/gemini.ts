import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export const SUPPORTED_LANGUAGES: Record<string, { label: string; native: string; bcp47: string }> = {
  en: { label: 'English', native: 'English', bcp47: 'en-IN' },
  te: { label: 'Telugu', native: 'తెలుగు', bcp47: 'te-IN' },
  hi: { label: 'Hindi', native: 'हिन्दी', bcp47: 'hi-IN' },
  kn: { label: 'Kannada', native: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
  ta: { label: 'Tamil', native: 'தமிழ்', bcp47: 'ta-IN' },
  ml: { label: 'Malayalam', native: 'മലയാളം', bcp47: 'ml-IN' },
};

export interface VoiceShopContext {
  shopName: string;
  todaySalesTotal: number;
  todaySalesCount: number;
  yesterdaySalesTotal: number;
  monthSalesTotal: number;
  lastMonthSalesTotal: number;
  todayExpensesTotal: number;
  monthExpensesTotal: number;
  todayEstimatedProfit: number;
  monthEstimatedProfit: number;
  products: Array<{
    id: number;
    name: string;
    sku: string;
    unit: string;
    sellingPrice: number;
    quantity: number;
    minStockLevel: number;
  }>;
  customers: Array<{
    id: number;
    name: string;
    mobile: string;
    pendingBalance: number;
  }>;
}

export interface InterpretedVoiceResult {
  intent:
    | 'query_sales'
    | 'create_sale'
    | 'query_inventory'
    | 'restock_product'
    | 'create_expense'
    | 'query_expenses'
    | 'query_profit'
    | 'create_customer'
    | 'query_customers'
    | 'general_analytics'
    | 'clarify';
  requiresConfirmation: boolean;
  confidence: number;
  spokenReply: string;
  actionSummary: string;
  saleAmount?: number;
  paymentMethod?: 'cash' | 'upi' | 'card' | 'credit';
  saleItems?: Array<{
    productId?: number;
    productName: string;
    quantity: number;
    unitPrice?: number;
    lineSubtotal?: number;
  }>;
  productId?: number;
  productName?: string;
  quantity?: number;
  unit?: string;
  expenseAmount?: number;
  expenseCategory?: string;
  expenseDescription?: string;
  customerId?: number;
  customerName?: string;
  customerMobile?: string;
  tokensEstimated: number;
}

function extractCleanGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'AI service error');
  try {
    const parsed = JSON.parse(raw);
    const msg = parsed?.error?.message || parsed?.message;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  } catch {
    // not raw JSON
  }
  return raw;
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  const modelsToTry = [
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite',
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite',
    'gemini-4-hydrogen',
  ];
  const backoffMs = [700, 1200, 2000, 3000];
  let lastError: unknown;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      let config = params.config;
      if (model === 'gemini-3.1-flash-lite' && config) {
        const { thinkingConfig: _omit, ...rest } = config;
        config = rest;
      }
      return await ai.models.generateContent({
        ...params,
        model,
        config,
      });
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || err || '');
      const status = err?.status || err?.code;
      const isTransient =
        status === 503 ||
        status === 429 ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('ECONNRESET');
      if (!isTransient || i === modelsToTry.length - 1) {
        throw new Error(extractCleanGeminiError(err));
      }
      await new Promise((r) => setTimeout(r, backoffMs[i] ?? 1500));
    }
  }
  throw new Error(extractCleanGeminiError(lastError));
}

export async function interpretVoiceCommand(
  transcript: string,
  languageCode: string,
  shopContext: VoiceShopContext
): Promise<InterpretedVoiceResult> {
  const ai = getGeminiClient();
  const shortLang = (languageCode || 'en').split('-')[0].toLowerCase();
  const langInfo = SUPPORTED_LANGUAGES[shortLang] || SUPPORTED_LANGUAGES.en;

  const systemInstruction = `You are KSAI Voice Kirana Shop AI Assistant, built for Indian kirana store owners.
CRITICAL RULES:
1. Respond in ${langInfo.label} (${langInfo.native}) in the "spokenReply" field, natural and concise for spoken voice playback. Use Indian Rupees (₹ / rupees).
2. NEVER invent, guess, or fabricate sales, stock, profit, or customer balance numbers. Only use the exact numbers provided in the SHOP_DATABASE_CONTEXT JSON below.
3. Understand natural Indian English, Telugu, Hindi, Kannada, Tamil, Malayalam, and code-mixed commands (e.g. "200 rupees transport expense add cheyyi", "aaj kitna sale hua", "add 500 rupees sale").
4. Safety for financial/database writes:
   - Any write operation (create_sale, restock_product, create_expense, create_customer) MUST set requiresConfirmation = true.
   - If a financial command is ambiguous, missing an amount/product, or unclear, set intent = "clarify", requiresConfirmation = false, and ask a short clarifying question in ${langInfo.label}.
5. For "create_sale":
   - If the user mentions specific products (e.g., "I sold 5 kg rice for 300 rupees" or "sell 2 kg rice and 5 biscuit packets"), populate saleItems with matched productId (from SHOP_DATABASE_CONTEXT.products if a match exists, translating Telugu/Hindi words like బియ్యం/chawal -> Rice, బిస్కెట్ -> Biscuits), productName, and quantity.
   - CRITICAL: Whenever the user ALSO states an explicit spoken total amount (e.g., "for 300 rupees", "₹300"), ALWAYS set saleAmount = 300 as well as saleItems, so the exact spoken total is recorded!
   - If the user only states a quick cash/UPI amount (e.g., "add 500 rupees sale"), set saleAmount = 500 and paymentMethod (default "cash").
6. For "restock_product":
   - Understand English, Telugu, Hindi, Kannada, and Tamil kirana item names (e.g., "బియ్యం" / "chawal" -> Rice, "బిస్కెట్" -> Biscuits, "చక్కెర" -> Sugar, "నూనె" -> Oil, "పాలు" -> Milk, "పప్పు" -> Dal).
   - Match the closest product in SHOP_DATABASE_CONTEXT.products and ALWAYS populate productName, unit (e.g. "kg", "pkt", "ltr", "pcs"), and the positive numeric "quantity" field (e.g. 20 or 10). Set productId if matched.
   - If the shop inventory list has no matching product yet (e.g. a brand-new shop), STILL set intent = "restock_product", productName (in clear English or bilingual form, e.g. "Rice" or "Biscuit Packets"), unit ("kg" / "pkt" / "pcs"), numeric quantity, and requiresConfirmation = true so the shopkeeper can add it directly!
7. For "create_expense":
   - Set expenseAmount, expenseCategory (one of: Electricity, Rent, Transportation, Employee Salary, Product Purchasing, Maintenance, Other), and expenseDescription.
8. For "create_customer":
   - Set customerName and customerMobile (if given; otherwise clarify if mobile is missing).
9. Keep "actionSummary" in crisp English for the confirmation UI card.`;

  const prompt = `USER_COMMAND (${langInfo.label}): "${transcript}"

SHOP_DATABASE_CONTEXT:
${JSON.stringify(shopContext)}`;

  const response = await generateWithRetry(ai, {
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          intent: {
            type: Type.STRING,
            description:
              'One of: query_sales, create_sale, query_inventory, restock_product, create_expense, query_expenses, query_profit, create_customer, query_customers, general_analytics, clarify',
          },
          requiresConfirmation: { type: Type.BOOLEAN },
          confidence: { type: Type.NUMBER },
          spokenReply: { type: Type.STRING },
          actionSummary: { type: Type.STRING },
          saleAmount: { type: Type.NUMBER },
          paymentMethod: { type: Type.STRING },
          saleItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                productId: { type: Type.INTEGER },
                productName: { type: Type.STRING },
                quantity: { type: Type.NUMBER },
                unitPrice: { type: Type.NUMBER },
                lineSubtotal: { type: Type.NUMBER },
              },
            },
          },
          productId: { type: Type.INTEGER },
          productName: { type: Type.STRING },
          quantity: {
            type: Type.NUMBER,
            description: 'Mandatory positive numeric quantity to restock when intent is restock_product',
          },
          unit: { type: Type.STRING },
          expenseAmount: { type: Type.NUMBER },
          expenseCategory: { type: Type.STRING },
          expenseDescription: { type: Type.STRING },
          customerId: { type: Type.INTEGER },
          customerName: { type: Type.STRING },
          customerMobile: { type: Type.STRING },
        },
        required: ['intent', 'requiresConfirmation', 'confidence', 'spokenReply', 'actionSummary'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Omit<InterpretedVoiceResult, 'tokensEstimated'>;
  const tokensEstimated = Math.ceil((prompt.length + rawText.length) / 4);

  return {
    ...parsed,
    tokensEstimated,
  };
}

export interface BusinessAnalyticsPayload {
  shopName: string;
  language: string;
  periodMetrics: {
    todaySales: number;
    todayExpenses: number;
    weekSales: number;
    prevWeekSales: number;
    monthSales: number;
    monthExpenses: number;
    monthProfit: number;
    pendingCredit: number;
  };
  topSellingProducts: Array<{ name: string; unitsSold: number; revenue: number }>;
  slowMovingProducts: Array<{ name: string; currentStock: number; unitsSold30d: number }>;
  lowStockProducts: Array<{ name: string; quantity: number; minStockLevel: number }>;
  expenseByCategory: Array<{ category: string; total: number }>;
}

export interface GeneratedAnalyticsReport {
  dailySummary: string;
  weeklyComparison: string;
  inventoryRecommendations: string[];
  expenseInsights: string[];
  businessImprovements: string[];
  predictionsDisclaimer: string;
  tokensEstimated: number;
}

export async function generateBusinessAnalytics(
  payload: BusinessAnalyticsPayload
): Promise<GeneratedAnalyticsReport> {
  const ai = getGeminiClient();
  const shortLang = (payload.language || 'en').split('-')[0].toLowerCase();
  const langInfo = SUPPORTED_LANGUAGES[shortLang] || SUPPORTED_LANGUAGES.en;

  const systemInstruction = `You are the KSAI Business Analyst for an Indian kirana store.
RULES:
1. Write all insights in ${langInfo.label}.
2. Distinguish strictly between VERIFIED DATABASE FACTS (quote exact INR figures from the input) and PREDICTIONS/RECOMMENDATIONS (use careful advisory wording like "Consider checking...", "Based on this week's trend...").
3. NEVER fabricate numbers, percentages not derivable from input, or guarantee future profits.
4. Keep advice practical for Indian kirana store owners (working capital, fast-moving staples, credit recovery, supplier restocking).`;

  const prompt = `Analyze this real kirana store dataset and return structured JSON insights:\n${JSON.stringify(payload)}`;

  const response = await generateWithRetry(ai, {
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          dailySummary: { type: Type.STRING },
          weeklyComparison: { type: Type.STRING },
          inventoryRecommendations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          expenseInsights: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          businessImprovements: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          predictionsDisclaimer: { type: Type.STRING },
        },
        required: [
          'dailySummary',
          'weeklyComparison',
          'inventoryRecommendations',
          'expenseInsights',
          'businessImprovements',
          'predictionsDisclaimer',
        ],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Omit<GeneratedAnalyticsReport, 'tokensEstimated'>;
  return {
    ...parsed,
    tokensEstimated: Math.ceil((prompt.length + rawText.length) / 4),
  };
}

export interface ErrorExplanationResult {
  category: string;
  simpleExplanation: string;
  whyItHappened: string;
  fixSteps: string[];
  spokenMessage: string;
}

export async function explainApplicationError(params: {
  errorMessage: string;
  contextArea: string;
  language: string;
  isOffline?: boolean;
}): Promise<ErrorExplanationResult> {
  const ai = getGeminiClient();
  const shortLang = (params.language || 'en').split('-')[0].toLowerCase();
  const langInfo = SUPPORTED_LANGUAGES[shortLang] || SUPPORTED_LANGUAGES.en;

  const systemInstruction = `You are the KSAI Intelligent Error Assistant for an Indian kirana store application.
RULES:
1. Respond in ${langInfo.label} (${langInfo.native}) in simple, reassuring, non-technical language that a neighborhood shopkeeper can easily follow.
2. Identify what happened, why it likely happened, and provide 2 to 4 concrete step-by-step instructions to fix it.
3. Categorize into one of: network, microphone, auth, database, upload, voice_recognition, ai, unknown.
4. NEVER mention passwords, API keys, SQL strings, stack traces, or internal system secrets.
5. NEVER claim an operation succeeded when it failed.
6. Provide "spokenMessage" as a concise 2-3 sentence friendly voice explanation in ${langInfo.label}.`;

  const prompt = `CONTEXT_AREA: ${params.contextArea}
BROWSER_OFFLINE: ${Boolean(params.isOffline)}
ERROR_MESSAGE: ${params.errorMessage}`;

  const response = await generateWithRetry(ai, {
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING },
          simpleExplanation: { type: Type.STRING },
          whyItHappened: { type: Type.STRING },
          fixSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
          spokenMessage: { type: Type.STRING },
        },
        required: ['category', 'simpleExplanation', 'whyItHappened', 'fixSteps', 'spokenMessage'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  return JSON.parse(rawText) as ErrorExplanationResult;
}

export interface ShopAnalysisChatResult {
  reply: string;
  verifiedFactsCited: string[];
  recommendations: Array<{
    title: string;
    reason: string;
    supportingData: string;
  }>;
  followUpSuggestions: string[];
  tokensEstimated: number;
}

export async function analyzeShopPerformanceChat(params: {
  question: string;
  language: string;
  shopName: string;
  periodLabel: string;
  verifiedMetrics: Record<string, unknown>;
  businessProfile: Record<string, unknown> | null;
  recentConversations: Array<{ userPrompt: string; assistantReply: string; userCorrectionNote?: string | null }>;
}): Promise<ShopAnalysisChatResult> {
  const ai = getGeminiClient();
  const shortLang = (params.language || 'en').split('-')[0].toLowerCase();
  const langInfo = SUPPORTED_LANGUAGES[shortLang] || SUPPORTED_LANGUAGES.en;

  const systemInstruction = `You are the KSAI Shop Analysis Business Intelligence Assistant for Indian kirana store owners.
STRICT GROUNDING & HONESTY RULES:
1. Respond in ${langInfo.label} (${langInfo.native}). Use Indian Rupees (₹).
2. Always distinguish clearly between:
   - VERIFIED CURRENT LIVE DATABASE METRICS (live SQL sales, items, expenses, stock movements, customer ledger)
   - VERIFIED CONFIRMED HISTORICAL DATA (confirmed uploaded historical records, kept strictly separate from Today's Sales and Current Orders)
   - SHOPKEEPER PROFILE CONTEXT (user-provided business goals, budget, typical customers, challenges)
3. NEVER confuse total revenue/sales with net profit. Clearly mention COGS (cost of goods sold) and operating expenses when discussing profit. If cost price data is missing for quick sales or historical rows, state clearly that profit is estimated only where cost and selling prices are available.
4. NEVER fabricate figures, sales, products, or percentages not present in VERIFIED_METRICS. If data is empty or missing for a question, clearly say so and guide the user on adding sales/purchases or uploading historical bills.
5. Every recommendation (what to buy, what not to buy, what to monitor, slow-movers, low-stock) MUST include its reason and supporting data.
6. If the user asks how to use KSAI features, explain relevant screens accurately: Dashboard, Voice AI, Sales & Billing, Inventory, Suppliers, Customers & Udhaar, Expenses, Historical Data & Business Analysis, Shop Analysis, Weekly Analysis, Monthly Analysis, Camera Scanner, My Shop Profile, AI History, Smart Recommendations, and Settings.`;

  const prompt = `SHOP_NAME: ${params.shopName}
REPORTING_PERIOD: ${params.periodLabel}
USER_QUESTION: ${params.question}

VERIFIED_METRICS_JSON:
${JSON.stringify(params.verifiedMetrics)}

SHOPKEEPER_BUSINESS_PROFILE_JSON:
${JSON.stringify(params.businessProfile || {})}

RECENT_CONVERSATION_MEMORY:
${JSON.stringify(params.recentConversations.slice(0, 6))}`;

  const response = await generateWithRetry(ai, {
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          verifiedFactsCited: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                reason: { type: Type.STRING },
                supportingData: { type: Type.STRING },
              },
              required: ['title', 'reason', 'supportingData'],
            },
          },
          followUpSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['reply', 'verifiedFactsCited', 'recommendations', 'followUpSuggestions'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Omit<ShopAnalysisChatResult, 'tokensEstimated'>;
  return {
    ...parsed,
    tokensEstimated: Math.ceil((prompt.length + rawText.length) / 4),
  };
}

export interface PeriodAnalysisAiInsights {
  executiveSummary: string;
  comparisonNarrative: string;
  observations: string[];
  recommendations: Array<{ title: string; reason: string; supportingData: string }>;
}

export async function generatePeriodAnalysisInsights(params: {
  mode: 'weekly' | 'monthly';
  language: string;
  shopName: string;
  periodLabel: string;
  metrics: Record<string, unknown>;
  businessProfile?: Record<string, unknown> | null;
}): Promise<PeriodAnalysisAiInsights> {
  const ai = getGeminiClient();
  const shortLang = (params.language || 'en').split('-')[0].toLowerCase();
  const langInfo = SUPPORTED_LANGUAGES[shortLang] || SUPPORTED_LANGUAGES.en;

  const systemInstruction = `You are the KSAI ${params.mode === 'weekly' ? 'Weekly' : 'Monthly'} Business Analyst for an Indian kirana shop.
1. Write strictly in ${langInfo.label} (${langInfo.native}).
2. Quote ONLY verified numbers from VERIFIED_PERIOD_DATA. Never invent numbers or confuse sales revenue with profit.
3. Explain period-over-period comparison clearly and give practical kirana store recommendations backed by supporting data.`;

  const prompt = `SHOP: ${params.shopName}
PERIOD: ${params.periodLabel} (${params.mode})
VERIFIED_PERIOD_DATA:
${JSON.stringify(params.metrics)}
SHOP_PROFILE:
${JSON.stringify(params.businessProfile || {})}`;

  const response = await generateWithRetry(ai, {
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSummary: { type: Type.STRING },
          comparisonNarrative: { type: Type.STRING },
          observations: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                reason: { type: Type.STRING },
                supportingData: { type: Type.STRING },
              },
              required: ['title', 'reason', 'supportingData'],
            },
          },
        },
        required: ['executiveSummary', 'comparisonNarrative', 'observations', 'recommendations'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  return JSON.parse(rawText) as PeriodAnalysisAiInsights;
}

export interface ProductImageExtraction {
  productName: string;
  brand: string;
  packagingDetails: string;
  suggestedCategory: string;
  suggestedUnit: string;
  detectedBarcodeText: string;
  readableText: string;
  confidenceNote: string;
}

export async function analyzeProductImage(params: {
  base64Data: string;
  mimeType: string;
  clientBarcode?: string;
  existingCategories: string[];
}): Promise<ProductImageExtraction> {
  const ai = getGeminiClient();

  const systemInstruction = `You inspect photos of Indian kirana / grocery product packages for inventory entry.
RULES:
1. Extract only what is clearly visible on the packaging (product name, brand, weight/volume packaging details, visible barcode digits).
2. Choose suggestedCategory from EXISTING_CATEGORIES if a close match exists, otherwise suggest a clear kirana category (e.g. Biscuits & Snacks, Grains & Rice, Cooking Oil & Ghee, Spices & Pulses, Beverages & Dairy, Personal Care, Household).
3. Choose suggestedUnit from: pcs, pkt, kg, g, ltr, ml, bag, box, bottle.
4. Do NOT guess prices unless an MRP is clearly printed, and do NOT invent illegible text; note uncertainty in confidenceNote.`;

  const promptText = `EXISTING_CATEGORIES: ${JSON.stringify(params.existingCategories)}
CLIENT_DETECTED_BARCODE: ${params.clientBarcode || 'None'}
Extract product details from this package image as structured JSON.`;

  const response = await generateWithRetry(ai, {
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.base64Data,
          },
        },
        { text: promptText },
      ],
    },
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          productName: { type: Type.STRING },
          brand: { type: Type.STRING },
          packagingDetails: { type: Type.STRING },
          suggestedCategory: { type: Type.STRING },
          suggestedUnit: { type: Type.STRING },
          detectedBarcodeText: { type: Type.STRING },
          readableText: { type: Type.STRING },
          confidenceNote: { type: Type.STRING },
        },
        required: [
          'productName',
          'brand',
          'packagingDetails',
          'suggestedCategory',
          'suggestedUnit',
          'detectedBarcodeText',
          'readableText',
          'confidenceNote',
        ],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  return JSON.parse(rawText) as ProductImageExtraction;
}

export interface ExtractedHistoricalRow {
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

export interface ExtractedHistoricalDocument {
  documentType: string;
  dateRange: string;
  suppliersDetected: string[];
  monthlySalesPatterns: Array<{ monthKey: string; estimatedTotal: number; note: string }>;
  extractionConfidenceNote: string;
  rows: ExtractedHistoricalRow[];
}

export async function extractHistoricalDocumentData(params: {
  fileName: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
  documentTypeHint?: string;
  existingCategories: string[];
}): Promise<ExtractedHistoricalDocument> {
  const ai = getGeminiClient();

  const systemInstruction = `You are the KSAI Historical Kirana Document & OCR Extractor.
You inspect uploaded Indian kirana business records: PDF bills, handwritten/printed bills, supplier purchase invoices, sales reports, stock registers, CSV exports, and Excel tables.
STRICT EXTRACTION RULES:
1. Extract ONLY records actually present in the file. NEVER invent or fabricate products, prices, dates, or totals.
2. Map each item/line into a row with:
   - recordType: "sale" | "purchase" | "stock_snapshot"
   - txDate: YYYY-MM-DD if visible/derivable, otherwise ""
   - monthKey: YYYY-MM if visible/derivable (e.g. "2025-02"), otherwise ""
   - productName: clear product name
   - categoryName: match from EXISTING_CATEGORIES if close, else standard kirana category (Grains & Rice, Biscuits & Snacks, Cooking Oil & Ghee, Spices & Pulses, Beverages & Dairy, Personal Care, Household, General)
   - supplierName: supplier/vendor name if present, else ""
   - purchaseQuantity: numeric (0 if not a purchase)
   - sellingQuantity: numeric (0 if not a sale)
   - purchasePrice: numeric unit cost (0 if not shown)
   - sellingPrice: numeric unit selling price (0 if not shown)
   - stockAvailable: numeric closing/available stock if shown, else 0
   - totalAmount: numeric line total (0 if not shown)
   - transactionIdentifier: invoice/bill/receipt number + line index if visible, else ""
   - notes: any unit, pack size, GST, or uncertainty note
3. If a handwritten or scanned bill is partially illegible, extract legible lines accurately and state uncertainties in extractionConfidenceNote.`;

  const promptText = `FILE_NAME: ${params.fileName}
DOCUMENT_HINT: ${params.documentTypeHint || 'auto-detect'}
EXISTING_CATEGORIES: ${JSON.stringify(params.existingCategories)}
${params.textContent ? `\nTABULAR_OR_TEXT_CONTENT:\n${params.textContent.slice(0, 60000)}` : '\nInspect the attached document/image carefully using OCR.'}`;

  const contents = params.base64Data
    ? {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.base64Data,
            },
          },
          { text: promptText },
        ],
      }
    : promptText;

  const response = await generateWithRetry(ai, {
    contents,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          documentType: { type: Type.STRING },
          dateRange: { type: Type.STRING },
          suppliersDetected: { type: Type.ARRAY, items: { type: Type.STRING } },
          monthlySalesPatterns: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                monthKey: { type: Type.STRING },
                estimatedTotal: { type: Type.NUMBER },
                note: { type: Type.STRING },
              },
              required: ['monthKey', 'estimatedTotal', 'note'],
            },
          },
          extractionConfidenceNote: { type: Type.STRING },
          rows: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                recordType: { type: Type.STRING },
                txDate: { type: Type.STRING },
                monthKey: { type: Type.STRING },
                productName: { type: Type.STRING },
                categoryName: { type: Type.STRING },
                supplierName: { type: Type.STRING },
                purchaseQuantity: { type: Type.NUMBER },
                sellingQuantity: { type: Type.NUMBER },
                purchasePrice: { type: Type.NUMBER },
                sellingPrice: { type: Type.NUMBER },
                stockAvailable: { type: Type.NUMBER },
                totalAmount: { type: Type.NUMBER },
                transactionIdentifier: { type: Type.STRING },
                notes: { type: Type.STRING },
              },
              required: [
                'recordType',
                'txDate',
                'monthKey',
                'productName',
                'categoryName',
                'supplierName',
                'purchaseQuantity',
                'sellingQuantity',
                'purchasePrice',
                'sellingPrice',
                'stockAvailable',
                'totalAmount',
                'transactionIdentifier',
                'notes',
              ],
            },
          },
        },
        required: [
          'documentType',
          'dateRange',
          'suppliersDetected',
          'monthlySalesPatterns',
          'extractionConfidenceNote',
          'rows',
        ],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as ExtractedHistoricalDocument;
  return {
    documentType: parsed.documentType || params.documentTypeHint || 'sales_report',
    dateRange: parsed.dateRange || 'Unspecified',
    suppliersDetected: Array.isArray(parsed.suppliersDetected) ? parsed.suppliersDetected : [],
    monthlySalesPatterns: Array.isArray(parsed.monthlySalesPatterns) ? parsed.monthlySalesPatterns : [],
    extractionConfidenceNote: parsed.extractionConfidenceNote || '',
    rows: Array.isArray(parsed.rows) ? parsed.rows.slice(0, 400) : [],
  };
}

export interface HistoricalAiAnalysisResult {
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
}

export async function generateHistoricalBusinessAnalysis(params: {
  shopName: string;
  language: string;
  verifiedHistoricalSummary: Record<string, unknown>;
  monthlyTotals: Array<Record<string, unknown>>;
  productAggregates: Array<Record<string, unknown>>;
  currentInventory: Array<Record<string, unknown>>;
}): Promise<HistoricalAiAnalysisResult> {
  const ai = getGeminiClient();
  const shortLang = (params.language || 'en').split('-')[0].toLowerCase();
  const langInfo = SUPPORTED_LANGUAGES[shortLang] || SUPPORTED_LANGUAGES.en;

  const systemInstruction = `You are the KSAI Historical Retail Business Analyst for Indian kirana stores.
CRITICAL GROUNDING RULES:
1. Write all explanations in ${langInfo.label} (${langInfo.native}). Use Indian Rupees (₹).
2. Analyze ONLY the verified confirmed historical aggregates and current inventory provided below. NEVER fabricate sales, products, or profit figures.
3. Explicitly separate VERIFIED values (directly summed from confirmed historical bills/reports & live stock) from ESTIMATED values (recommended reorder quantities, estimated profit where partial cost data exists, or seasonal watch signals).
4. Categorize actionable SKU decisions into:
   - productsToBuy: frequently sold, low current stock, strong historical demand, or restocking needed with practical recommendedQuantity
   - productsNotToBuy: very low sales, excessive stock on hand, declining demand, or high expiry/damage risk
   - productsToMonitor: seasonal items, purchase/selling price fluctuations, or irregular/unpredictable demand
5. In businessInsights.profitEstimateSummary, only compute profit estimates where both purchase/cost and selling prices exist; otherwise explicitly state what cost/price fields are missing.`;

  const prompt = `SHOP_NAME: ${params.shopName}
VERIFIED_HISTORICAL_SUMMARY: ${JSON.stringify(params.verifiedHistoricalSummary)}
MONTHLY_HISTORY_TOTALS: ${JSON.stringify(params.monthlyTotals)}
PRODUCT_AGGREGATES: ${JSON.stringify(params.productAggregates.slice(0, 120))}
CURRENT_LIVE_INVENTORY: ${JSON.stringify(params.currentInventory.slice(0, 120))}`;

  const response = await generateWithRetry(ai, {
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          productsToBuy: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                productName: { type: Type.STRING },
                reason: { type: Type.STRING },
                recommendedQuantity: { type: Type.STRING },
                priority: { type: Type.STRING },
                supportingData: { type: Type.STRING },
              },
              required: ['productName', 'reason', 'recommendedQuantity', 'priority', 'supportingData'],
            },
          },
          productsNotToBuy: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                productName: { type: Type.STRING },
                reason: { type: Type.STRING },
                riskType: { type: Type.STRING },
                supportingData: { type: Type.STRING },
              },
              required: ['productName', 'reason', 'riskType', 'supportingData'],
            },
          },
          productsToMonitor: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                productName: { type: Type.STRING },
                reason: { type: Type.STRING },
                watchSignal: { type: Type.STRING },
                supportingData: { type: Type.STRING },
              },
              required: ['productName', 'reason', 'watchSignal', 'supportingData'],
            },
          },
          businessInsights: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              previousMonthlySalesSummary: { type: Type.STRING },
              bestSellingProductsSummary: { type: Type.STRING },
              slowMovingProductsSummary: { type: Type.STRING },
              purchaseTrendsSummary: { type: Type.STRING },
              profitEstimateSummary: { type: Type.STRING },
              inventoryMovementSummary: { type: Type.STRING },
              futureStockRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
              verifiedVsEstimatedNote: { type: Type.STRING },
            },
            required: [
              'summary',
              'previousMonthlySalesSummary',
              'bestSellingProductsSummary',
              'slowMovingProductsSummary',
              'purchaseTrendsSummary',
              'profitEstimateSummary',
              'inventoryMovementSummary',
              'futureStockRequirements',
              'verifiedVsEstimatedNote',
            ],
          },
        },
        required: ['productsToBuy', 'productsNotToBuy', 'productsToMonitor', 'businessInsights'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  return JSON.parse(rawText) as HistoricalAiAnalysisResult;
}


