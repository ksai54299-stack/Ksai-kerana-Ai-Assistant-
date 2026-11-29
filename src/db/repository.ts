import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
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
} from './schema.ts';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function wrapDbError(message: string, err: unknown): never {
  console.error(message, err);
  throw new Error(message, { cause: err });
}

export async function logAudit(params: {
  shopId?: number | null;
  userId?: number | null;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  details?: Record<string, unknown>;
  status?: 'ok' | 'error';
}) {
  try {
    await db.insert(auditLogs).values({
      shopId: params.shopId ?? null,
      userId: params.userId ?? null,
      actorEmail: params.actorEmail ?? null,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId ?? null,
      details: params.details ?? null,
      status: params.status ?? 'ok',
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export async function seedDefaultShopData(shopId: number, userId: number) {
  try {
    const existingProducts = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.shopId, shopId))
      .limit(1);

    if (existingProducts.length > 0) return;

    const defaultCategories = [
      'Grains & Rice',
      'Biscuits & Snacks',
      'Cooking Oil & Ghee',
      'Spices & Pulses',
      'Beverages & Dairy',
    ];

    const insertedCats = await db
      .insert(categories)
      .values(defaultCategories.map((name) => ({ shopId, name })))
      .returning();

    const catMap = new Map(insertedCats.map((c) => [c.name, c.id]));

    const [defaultSupplier] = await db
      .insert(suppliers)
      .values({
        shopId,
        name: 'Sri Lakshmi Wholesale Distributors',
        phone: '9876543210',
        address: 'APMC Market Yard',
      })
      .returning();

    const starterProducts = [
      {
        name: 'Sona Masoori Rice Bag (25kg)',
        sku: 'RICE-25KG',
        categoryName: 'Grains & Rice',
        unit: 'bag',
        purchasePrice: 1180,
        sellingPrice: 1350,
        gstRate: 0,
        quantity: 18,
        minStockLevel: 5,
      },
      {
        name: 'Parle-G Gold Biscuits Pack',
        sku: 'BISC-PG10',
        categoryName: 'Biscuits & Snacks',
        unit: 'pkt',
        purchasePrice: 8.2,
        sellingPrice: 10,
        gstRate: 18,
        quantity: 45,
        minStockLevel: 15,
      },
      {
        name: 'Freedom Sunflower Oil (1L)',
        sku: 'OIL-SUN1L',
        categoryName: 'Cooking Oil & Ghee',
        unit: 'ltr',
        purchasePrice: 124,
        sellingPrice: 142,
        gstRate: 5,
        quantity: 4,
        minStockLevel: 10,
      },
      {
        name: 'Toor Dal Premium (1kg)',
        sku: 'DAL-TOOR1',
        categoryName: 'Spices & Pulses',
        unit: 'kg',
        purchasePrice: 138,
        sellingPrice: 165,
        gstRate: 0,
        quantity: 24,
        minStockLevel: 8,
      },
      {
        name: 'Tata Tea Gold (250g)',
        sku: 'TEA-TG250',
        categoryName: 'Beverages & Dairy',
        unit: 'pkt',
        purchasePrice: 122,
        sellingPrice: 145,
        gstRate: 5,
        quantity: 3,
        minStockLevel: 8,
      },
    ];

    for (const p of starterProducts) {
      const [created] = await db
        .insert(products)
        .values({
          shopId,
          categoryId: catMap.get(p.categoryName) ?? null,
          supplierId: defaultSupplier?.id ?? null,
          supplierName: defaultSupplier?.name ?? 'Wholesale Distributor',
          ...p,
        })
        .returning();

      await db.insert(stockMovements).values({
        shopId,
        productId: created.id,
        userId,
        movementType: 'initial',
        quantityChange: p.quantity,
        previousQuantity: 0,
        newQuantity: p.quantity,
        reason: 'Starter kirana catalog',
      });

      if (Number(p.quantity) <= Number(p.minStockLevel)) {
        await db.insert(notifications).values({
          shopId,
          type: 'low_stock',
          title: `Low stock: ${p.name}`,
          message: `Only ${p.quantity} ${p.unit} remaining (minimum ${p.minStockLevel}).`,
        });
      }
    }
  } catch (err) {
    console.error('Seed starter catalog error:', err);
  }
}

export async function getDashboardData(shopId: number, fromIso?: string, toIso?: string) {
  try {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOf30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const filterStart = fromIso ? new Date(fromIso) : startOf30d;
    const filterEnd = toIso ? new Date(toIso) : now;

    const [shopRow] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);

    const allSales = await db
      .select()
      .from(sales)
      .where(eq(sales.shopId, shopId))
      .orderBy(desc(sales.saleDate));

    const allSaleItems = await db
      .select()
      .from(saleItems)
      .where(eq(saleItems.shopId, shopId));

    const allExpenses = await db
      .select()
      .from(expenses)
      .where(eq(expenses.shopId, shopId))
      .orderBy(desc(expenses.expenseDate));

    const allProducts = await db
      .select()
      .from(products)
      .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));

    const allCustomers = await db
      .select()
      .from(customers)
      .where(eq(customers.shopId, shopId));

    const recentAlerts = await db
      .select()
      .from(notifications)
      .where(eq(notifications.shopId, shopId))
      .orderBy(desc(notifications.createdAt))
      .limit(10);

    const confirmedUploads = await db
      .select()
      .from(historicalUploads)
      .where(and(eq(historicalUploads.shopId, shopId), eq(historicalUploads.status, 'confirmed')));

    const confirmedHistTx = await db
      .select()
      .from(historicalTransactions)
      .where(
        and(eq(historicalTransactions.shopId, shopId), eq(historicalTransactions.isConfirmed, true))
      );

    const saleItemMap = new Map<number, typeof allSaleItems>();
    const bestSellerMap = new Map<string, { productName: string; unitsSold: number; revenue: number }>();
    for (const item of allSaleItems) {
      const list = saleItemMap.get(item.saleId) || [];
      list.push(item);
      saleItemMap.set(item.saleId, list);

      const curBest = bestSellerMap.get(item.productName) || {
        productName: item.productName,
        unitsSold: 0,
        revenue: 0,
      };
      curBest.unitsSold = round2(curBest.unitsSold + Number(item.quantity));
      curBest.revenue = round2(curBest.revenue + Number(item.lineTotal));
      bestSellerMap.set(item.productName, curBest);
    }

    let todaySales = 0;
    let todayOrders = 0;
    let monthlyRevenue = 0;
    let filteredSalesTotal = 0;
    let filteredCogs = 0;
    let todayCogs = 0;

    for (const s of allSales) {
      const amt = Number(s.totalAmount);
      const dt = new Date(s.saleDate);
      const items = saleItemMap.get(s.id) || [];
      const cogs = items.reduce((acc, it) => acc + Number(it.costPrice) * Number(it.quantity), 0);

      if (dt >= startOfToday) {
        todaySales += amt;
        todayOrders++;
        todayCogs += cogs;
      }
      if (dt >= startOfMonth) {
        monthlyRevenue += amt;
      }
      if (dt >= filterStart && dt <= filterEnd) {
        filteredSalesTotal += amt;
        filteredCogs += cogs;
      }
    }

    let todayExpenses = 0;
    let filteredExpenses = 0;
    for (const e of allExpenses) {
      const amt = Number(e.amount);
      const dt = new Date(e.expenseDate);
      if (dt >= startOfToday) todayExpenses += amt;
      if (dt >= filterStart && dt <= filterEnd) filteredExpenses += amt;
    }

    const totalProfit = filteredSalesTotal - filteredCogs - filteredExpenses;
    const lowStockProductsList = allProducts.filter(
      (p) => Number(p.quantity) <= Number(p.minStockLevel)
    );
    const availableStockUnits = round2(
      allProducts.reduce((acc, p) => acc + Number(p.quantity), 0)
    );
    const pendingPayments = allCustomers.reduce(
      (acc, c) => acc + Number(c.pendingBalance),
      0
    );

    const bestSellingProducts = Array.from(bestSellerMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    let historicalSalesTotal = 0;
    let historicalPurchasesTotal = 0;
    for (const htx of confirmedHistTx) {
      if (htx.recordType === 'sale') {
        const line = Number(htx.totalAmount) || Number(htx.sellingQuantity) * Number(htx.sellingPrice);
        historicalSalesTotal += line;
      } else if (htx.recordType === 'purchase') {
        const line = Number(htx.totalAmount) || Number(htx.purchaseQuantity) * Number(htx.purchasePrice);
        historicalPurchasesTotal += line;
      }
    }

    // Daily chart (last 14 days)
    const dailyMap = new Map<string, { date: string; sales: number; expenses: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      dailyMap.set(key, {
        date: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        sales: 0,
        expenses: 0,
      });
    }
    for (const s of allSales) {
      const key = new Date(s.saleDate).toISOString().slice(0, 10);
      const bucket = dailyMap.get(key);
      if (bucket) bucket.sales += Number(s.totalAmount);
    }
    for (const e of allExpenses) {
      const key = new Date(e.expenseDate).toISOString().slice(0, 10);
      const bucket = dailyMap.get(key);
      if (bucket) bucket.expenses += Number(e.amount);
    }

    // Weekly chart (last 6 weeks)
    const weeklySeries: Array<{ week: string; sales: number; expenses: number }> = [];
    for (let w = 5; w >= 0; w--) {
      const wEnd = new Date(now.getTime() - w * 7 * 24 * 60 * 60 * 1000);
      const wStart = new Date(wEnd.getTime() - 7 * 24 * 60 * 60 * 1000);
      const wSales = allSales
        .filter((s) => {
          const dt = new Date(s.saleDate);
          return dt >= wStart && dt < wEnd;
        })
        .reduce((acc, s) => acc + Number(s.totalAmount), 0);
      const wExp = allExpenses
        .filter((e) => {
          const dt = new Date(e.expenseDate);
          return dt >= wStart && dt < wEnd;
        })
        .reduce((acc, e) => acc + Number(e.amount), 0);
      weeklySeries.push({
        week: `W${6 - w}`,
        sales: Math.round(wSales * 100) / 100,
        expenses: Math.round(wExp * 100) / 100,
      });
    }

    // Monthly chart (last 6 months)
    const monthlySeries: Array<{ month: string; revenue: number; expenses: number }> = [];
    for (let m = 5; m >= 0; m--) {
      const mStart = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const mEnd = new Date(now.getFullYear(), now.getMonth() - m + 1, 1);
      const mSales = allSales
        .filter((s) => {
          const dt = new Date(s.saleDate);
          return dt >= mStart && dt < mEnd;
        })
        .reduce((acc, s) => acc + Number(s.totalAmount), 0);
      const mExp = allExpenses
        .filter((e) => {
          const dt = new Date(e.expenseDate);
          return dt >= mStart && dt < mEnd;
        })
        .reduce((acc, e) => acc + Number(e.amount), 0);
      monthlySeries.push({
        month: mStart.toLocaleDateString('en-IN', { month: 'short' }),
        revenue: Math.round(mSales * 100) / 100,
        expenses: Math.round(mExp * 100) / 100,
      });
    }

    const allTimeSales = allSales.reduce((acc, s) => acc + Number(s.totalAmount), 0);
    const allTimeExpenses = allExpenses.reduce((acc, e) => acc + Number(e.amount), 0);
    const weeklySeriesRecent = weeklySeries[weeklySeries.length - 1]?.sales || 0;

    return {
      shopCode: shopRow?.shopCode || `KSAI-SHOP-${String(shopId).padStart(4, '0')}`,
      stats: {
        todaySales: Math.round(todaySales * 100) / 100,
        todayOrders,
        todayExpenses: Math.round(todayExpenses * 100) / 100,
        todayProfit: Math.round((todaySales - todayCogs - todayExpenses) * 100) / 100,
        totalSales: Math.round(allTimeSales * 100) / 100,
        totalOrders: allSales.length,
        totalExpenses: Math.round(allTimeExpenses * 100) / 100,
        totalProfit: Math.round(totalProfit * 100) / 100,
        totalProducts: allProducts.length,
        availableStockUnits,
        lowStockCount: lowStockProductsList.length,
        totalCustomers: allCustomers.length,
        pendingPayments: Math.round(pendingPayments * 100) / 100,
        monthlyRevenue: Math.round(monthlyRevenue * 100) / 100,
        weeklySales: Math.round(weeklySeriesRecent * 100) / 100,
      },
      bestSellingProducts,
      historicalSummary: {
        confirmedUploadsCount: confirmedUploads.length,
        confirmedRecordsCount: confirmedHistTx.length,
        historicalSalesTotal: round2(historicalSalesTotal),
        historicalPurchasesTotal: round2(historicalPurchasesTotal),
      },
      dailySeries: Array.from(dailyMap.values()),
      weeklySeries,
      monthlySeries,
      recentTransactions: allSales.slice(0, 8),
      lowStockAlerts: lowStockProductsList.slice(0, 8),
      notifications: recentAlerts,
    };
  } catch (err) {
    wrapDbError('Failed to load dashboard metrics.', err);
  }
}

export async function createSaleTransaction(params: {
  shopId: number;
  userId: number;
  userRole: string;
  maxDiscountPercent: number;
  idempotencyKey: string;
  customerId?: number | null;
  items: Array<{
    productId?: number;
    productName?: string;
    quantity: number;
    unitPrice?: number;
    lineSubtotal?: number;
  }>;
  quickAmount?: number;
  discountPercent?: number;
  applyGst?: boolean;
  paymentMethod: 'cash' | 'upi' | 'card' | 'credit';
  paidAmount?: number;
  notes?: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      // Idempotency guard against duplicate submissions
      const [existingSale] = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.shopId, params.shopId), eq(sales.idempotencyKey, params.idempotencyKey)))
        .limit(1);

      if (existingSale) {
        const [existingInv] = await tx
          .select()
          .from(invoices)
          .where(eq(invoices.saleId, existingSale.id))
          .limit(1);
        return { sale: existingSale, invoice: existingInv, duplicate: true };
      }

      const [shopRow] = await tx.select().from(shops).where(eq(shops.id, params.shopId)).limit(1);
      if (!shopRow) throw new Error('Shop not found');

      const shouldApplyGst = params.applyGst ?? shopRow.gstEnabled;
      let subtotal = 0;
      let totalTax = 0;

      const resolvedItems: Array<{
        productId: number | null;
        productName: string;
        quantity: number;
        unitPrice: number;
        costPrice: number;
        taxAmount: number;
        lineTotal: number;
        prevQty?: number;
        newQty?: number;
        minStockLevel?: number;
        unit?: string;
      }> = [];

      if (params.items.length > 0) {
        for (const reqItem of params.items) {
          if (!reqItem.quantity || reqItem.quantity <= 0) {
            throw new Error('Item quantity must be greater than zero.');
          }

          if (reqItem.productId) {
            const [prod] = await tx
              .select()
              .from(products)
              .where(and(eq(products.id, reqItem.productId), eq(products.shopId, params.shopId)))
              .limit(1);

            if (!prod) {
              throw new Error(`Product ID ${reqItem.productId} not found in this shop.`);
            }

            const currentQty = Number(prod.quantity);
            if (currentQty < reqItem.quantity) {
              throw new Error(
                `Insufficient stock for ${prod.name}. Available: ${currentQty} ${prod.unit}.`
              );
            }

            const explicitLineSub =
              reqItem.lineSubtotal && reqItem.lineSubtotal > 0
                ? reqItem.lineSubtotal
                : params.items.length === 1 && params.quickAmount && params.quickAmount > 0
                ? params.quickAmount
                : null;
            const unitPrice = explicitLineSub
              ? round2(explicitLineSub / reqItem.quantity)
              : reqItem.unitPrice && reqItem.unitPrice > 0
              ? round2(reqItem.unitPrice)
              : Number(prod.sellingPrice);
            const costPrice = Number(prod.purchasePrice);
            const gstRate = shouldApplyGst ? Number(prod.gstRate ?? shopRow.defaultGstRate) : 0;
            const lineSub = explicitLineSub ?? round2(unitPrice * reqItem.quantity);
            const lineTax = (lineSub * gstRate) / 100;

            subtotal += lineSub;
            totalTax += lineTax;

            resolvedItems.push({
              productId: prod.id,
              productName: prod.name,
              quantity: reqItem.quantity,
              unitPrice,
              costPrice,
              taxAmount: Math.round(lineTax * 100) / 100,
              lineTotal: Math.round((lineSub + lineTax) * 100) / 100,
              prevQty: currentQty,
              newQty: Math.round((currentQty - reqItem.quantity) * 100) / 100,
              minStockLevel: Number(prod.minStockLevel),
              unit: prod.unit,
            });
          } else if (reqItem.productName) {
            const lineSub =
              reqItem.lineSubtotal && reqItem.lineSubtotal > 0
                ? reqItem.lineSubtotal
                : params.items.length === 1 && params.quickAmount && params.quickAmount > 0
                ? params.quickAmount
                : reqItem.unitPrice && reqItem.unitPrice > 0
                ? round2(reqItem.unitPrice * reqItem.quantity)
                : 0;
            if (lineSub <= 0) {
              throw new Error(
                `Could not determine price for "${reqItem.productName}". Please state the total price or add the product to inventory first.`
              );
            }
            const unitPrice = round2(lineSub / reqItem.quantity);
            const gstRate = shouldApplyGst ? Number(shopRow.defaultGstRate) : 0;
            const lineTax = (lineSub * gstRate) / 100;
            subtotal += lineSub;
            totalTax += lineTax;

            resolvedItems.push({
              productId: null,
              productName: reqItem.productName,
              quantity: reqItem.quantity,
              unitPrice,
              costPrice: 0,
              taxAmount: Math.round(lineTax * 100) / 100,
              lineTotal: Math.round((lineSub + lineTax) * 100) / 100,
            });
          }
        }
      } else if (params.quickAmount && params.quickAmount > 0) {
        const gstRate = shouldApplyGst ? Number(shopRow.defaultGstRate) : 0;
        const lineTax = (params.quickAmount * gstRate) / 100;
        subtotal = params.quickAmount;
        totalTax = lineTax;
        resolvedItems.push({
          productId: null,
          productName: 'Quick Kirana Counter Sale',
          quantity: 1,
          unitPrice: params.quickAmount,
          costPrice: 0,
          taxAmount: Math.round(lineTax * 100) / 100,
          lineTotal: Math.round((params.quickAmount + lineTax) * 100) / 100,
        });
      } else {
        throw new Error('Add at least one product or a positive quick sale amount.');
      }

      const discountPct = Math.max(0, Math.min(params.discountPercent ?? 0, params.maxDiscountPercent));
      const discountAmount = Math.round(((subtotal * discountPct) / 100) * 100) / 100;
      const totalAmount = Math.max(0, Math.round((subtotal - discountAmount + totalTax) * 100) / 100);

      let paidAmount = totalAmount;
      let paymentStatus: 'paid' | 'partial' | 'pending' = 'paid';

      if (params.paymentMethod === 'credit') {
        if (!params.customerId) {
          throw new Error('Customer selection is required for credit sales.');
        }
        paidAmount = Math.max(0, Math.min(params.paidAmount ?? 0, totalAmount));
        paymentStatus = paidAmount === 0 ? 'pending' : paidAmount < totalAmount ? 'partial' : 'paid';
      }

      const invoiceNumber = `${shopRow.invoicePrefix}-${Date.now().toString().slice(-6)}-${Math.floor(
        10 + Math.random() * 89
      )}`;

      const [insertedSale] = await tx
        .insert(sales)
        .values({
          shopId: params.shopId,
          customerId: params.customerId ?? null,
          cashierUserId: params.userId,
          idempotencyKey: params.idempotencyKey,
          invoiceNumber,
          subtotal: round2(subtotal),
          discountAmount: round2(discountAmount),
          taxAmount: round2(totalTax),
          totalAmount: round2(totalAmount),
          paidAmount: round2(paidAmount),
          paymentMethod: params.paymentMethod,
          paymentStatus,
          notes: params.notes ?? null,
        })
        .returning();

      for (const item of resolvedItems) {
        await tx.insert(saleItems).values({
          shopId: params.shopId,
          saleId: insertedSale.id,
          productId: item.productId,
          productName: item.productName,
          quantity: round2(item.quantity),
          unitPrice: round2(item.unitPrice),
          costPrice: round2(item.costPrice),
          taxAmount: round2(item.taxAmount),
          lineTotal: round2(item.lineTotal),
        });

        if (item.productId !== null && item.newQty !== undefined && item.prevQty !== undefined) {
          await tx
            .update(products)
            .set({ quantity: round2(item.newQty), updatedAt: new Date() })
            .where(and(eq(products.id, item.productId), eq(products.shopId, params.shopId)));

          await tx.insert(stockMovements).values({
            shopId: params.shopId,
            productId: item.productId,
            userId: params.userId,
            movementType: 'sale',
            quantityChange: round2(-item.quantity),
            previousQuantity: round2(item.prevQty),
            newQuantity: round2(item.newQty),
            reason: `Invoice ${invoiceNumber}`,
          });

          if (item.minStockLevel !== undefined && item.newQty <= item.minStockLevel) {
            await tx.insert(notifications).values({
              shopId: params.shopId,
              type: 'low_stock',
              title: `Low stock alert: ${item.productName}`,
              message: `Remaining quantity is ${item.newQty} ${item.unit || 'units'} (min ${item.minStockLevel}).`,
            });
          }
        }
      }

      let customerNameSnapshot: string | null = null;
      if (params.customerId) {
        const [cust] = await tx
          .select()
          .from(customers)
          .where(and(eq(customers.id, params.customerId), eq(customers.shopId, params.shopId)))
          .limit(1);
        if (cust) {
          customerNameSnapshot = cust.name;
          const balanceIncrease = Math.max(0, totalAmount - paidAmount);
          await tx
            .update(customers)
            .set({
              totalPurchases: round2(Number(cust.totalPurchases) + totalAmount),
              pendingBalance: round2(Number(cust.pendingBalance) + balanceIncrease),
            })
            .where(eq(customers.id, cust.id));
        }
      }

      const invoicePayload = {
        invoiceNumber,
        issuedAt: insertedSale.saleDate,
        shop: {
          name: shopRow.name,
          location: shopRow.location,
          phone: shopRow.phone,
          gstNumber: shopRow.gstNumber,
          footer: shopRow.invoiceFooter,
        },
        customerName: customerNameSnapshot || 'Walk-in Customer',
        items: resolvedItems,
        subtotal: round2(subtotal),
        discountAmount: round2(discountAmount),
        taxAmount: round2(totalTax),
        totalAmount: round2(totalAmount),
        paidAmount: round2(paidAmount),
        paymentMethod: params.paymentMethod,
        paymentStatus,
      };

      const [insertedInvoice] = await tx
        .insert(invoices)
        .values({
          shopId: params.shopId,
          saleId: insertedSale.id,
          invoiceNumber,
          shopNameSnapshot: shopRow.name,
          customerNameSnapshot: customerNameSnapshot || 'Walk-in Customer',
          payload: invoicePayload,
        })
        .returning();

      await tx.insert(cashierActivity).values({
        shopId: params.shopId,
        cashierUserId: params.userId,
        actionType: 'sale_created',
        summary: `Completed ${invoiceNumber} (${params.paymentMethod.toUpperCase()})`,
        amount: round2(totalAmount),
      });

      return { sale: insertedSale, invoice: insertedInvoice, duplicate: false };
    });
  } catch (err: any) {
    if (
      err?.message?.includes('Insufficient stock') ||
      err?.message?.includes('not found') ||
      err?.message?.includes('required') ||
      err?.message?.includes('greater than zero')
    ) {
      throw err;
    }
    wrapDbError('Failed to process sale transaction.', err);
  }
}

export async function recordCustomerPaymentTransaction(params: {
  shopId: number;
  customerId: number;
  userId: number;
  amount: number;
  paymentMethod: string;
  note?: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const [cust] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.id, params.customerId), eq(customers.shopId, params.shopId)))
        .limit(1);

      if (!cust) throw new Error('Customer not found');

      const currentPending = Number(cust.pendingBalance);
      const nextPending = Math.max(0, Math.round((currentPending - params.amount) * 100) / 100);

      const [payment] = await tx
        .insert(customerPayments)
        .values({
          shopId: params.shopId,
          customerId: params.customerId,
          recordedByUserId: params.userId,
          amount: round2(params.amount),
          paymentMethod: params.paymentMethod,
          note: params.note ?? null,
        })
        .returning();

      const [updatedCustomer] = await tx
        .update(customers)
        .set({ pendingBalance: nextPending })
        .where(eq(customers.id, cust.id))
        .returning();

      await tx.insert(cashierActivity).values({
        shopId: params.shopId,
        cashierUserId: params.userId,
        actionType: 'payment_collected',
        summary: `Collected ₹${params.amount.toFixed(2)} from ${cust.name}`,
        amount: round2(params.amount),
      });

      return { payment, customer: updatedCustomer };
    });
  } catch (err: any) {
    if (err?.message === 'Customer not found') throw err;
    wrapDbError('Failed to record customer payment.', err);
  }
}

export async function getVoiceContextForShop(shopId: number) {
  try {
    const [shopRow] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const shopSales = await db.select().from(sales).where(eq(sales.shopId, shopId));
    const shopItems = await db.select().from(saleItems).where(eq(saleItems.shopId, shopId));
    const shopExpenses = await db.select().from(expenses).where(eq(expenses.shopId, shopId));
    const shopProducts = await db
      .select()
      .from(products)
      .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));
    const shopCustomers = await db.select().from(customers).where(eq(customers.shopId, shopId));

    const itemMap = new Map<number, typeof shopItems>();
    for (const it of shopItems) {
      const arr = itemMap.get(it.saleId) || [];
      arr.push(it);
      itemMap.set(it.saleId, arr);
    }

    let todaySalesTotal = 0;
    let todaySalesCount = 0;
    let yesterdaySalesTotal = 0;
    let monthSalesTotal = 0;
    let lastMonthSalesTotal = 0;
    let todayCogs = 0;
    let monthCogs = 0;

    for (const s of shopSales) {
      const dt = new Date(s.saleDate);
      const amt = Number(s.totalAmount);
      const cogs = (itemMap.get(s.id) || []).reduce(
        (acc, it) => acc + Number(it.costPrice) * Number(it.quantity),
        0
      );
      if (dt >= startOfToday) {
        todaySalesTotal += amt;
        todaySalesCount++;
        todayCogs += cogs;
      } else if (dt >= startOfYesterday && dt < startOfToday) {
        yesterdaySalesTotal += amt;
      }
      if (dt >= startOfMonth) {
        monthSalesTotal += amt;
        monthCogs += cogs;
      } else if (dt >= startOfLastMonth && dt < startOfMonth) {
        lastMonthSalesTotal += amt;
      }
    }

    const todayExpensesTotal = shopExpenses
      .filter((e) => new Date(e.expenseDate) >= startOfToday)
      .reduce((acc, e) => acc + Number(e.amount), 0);
    const monthExpensesTotal = shopExpenses
      .filter((e) => new Date(e.expenseDate) >= startOfMonth)
      .reduce((acc, e) => acc + Number(e.amount), 0);

    return {
      shopName: shopRow?.name || 'My Kirana Shop',
      todaySalesTotal: Math.round(todaySalesTotal * 100) / 100,
      todaySalesCount,
      yesterdaySalesTotal: Math.round(yesterdaySalesTotal * 100) / 100,
      monthSalesTotal: Math.round(monthSalesTotal * 100) / 100,
      lastMonthSalesTotal: Math.round(lastMonthSalesTotal * 100) / 100,
      todayExpensesTotal: Math.round(todayExpensesTotal * 100) / 100,
      monthExpensesTotal: Math.round(monthExpensesTotal * 100) / 100,
      todayEstimatedProfit: Math.round((todaySalesTotal - todayCogs - todayExpensesTotal) * 100) / 100,
      monthEstimatedProfit: Math.round((monthSalesTotal - monthCogs - monthExpensesTotal) * 100) / 100,
      products: shopProducts.slice(0, 60).map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        unit: p.unit,
        sellingPrice: Number(p.sellingPrice),
        quantity: Number(p.quantity),
        minStockLevel: Number(p.minStockLevel),
      })),
      customers: shopCustomers.slice(0, 50).map((c) => ({
        id: c.id,
        name: c.name,
        mobile: c.mobile,
        pendingBalance: Number(c.pendingBalance),
      })),
    };
  } catch (err) {
    wrapDbError('Failed to assemble voice assistant context.', err);
  }
}

// === KSAI MASTER UPGRADE REPOSITORY HELPERS ===

export async function logUserActivity(params: {
  userId: number;
  shopId?: number | null;
  activityType: string;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await db.insert(userActivityLogs).values({
      userId: params.userId,
      shopId: params.shopId ?? null,
      activityType: params.activityType,
      summary: params.summary,
      metadata: params.metadata ?? {},
    });
  } catch (err) {
    console.error('User activity log failed:', err);
  }
}

export async function logLoginActivity(params: {
  userId?: number | null;
  email: string;
  role: string;
  provider: 'password' | 'firebase';
  status: 'success' | 'failed';
  userAgent?: string;
}) {
  try {
    await db.insert(loginActivity).values({
      userId: params.userId ?? null,
      email: params.email,
      role: params.role,
      provider: params.provider,
      status: params.status,
      userAgent: (params.userAgent || '').slice(0, 240),
    });
  } catch (err) {
    console.error('Login activity log failed:', err);
  }
}

export async function logAssistantError(params: {
  userId?: number | null;
  shopId?: number | null;
  errorCategory: string;
  rawMessage: string;
  simpleExplanation: string;
  whyItHappened: string;
  fixSteps: string[];
  language: string;
}) {
  try {
    await db.insert(assistantErrorLogs).values({
      userId: params.userId ?? null,
      shopId: params.shopId ?? null,
      errorCategory: params.errorCategory,
      rawMessage: params.rawMessage.slice(0, 400),
      simpleExplanation: params.simpleExplanation,
      whyItHappened: params.whyItHappened,
      fixSteps: params.fixSteps,
      language: params.language,
    });
  } catch (err) {
    console.error('Assistant error log failed:', err);
  }
}

export async function getOrInitPlatformVoiceSettings() {
  const [existing] = await db.select().from(platformVoiceSettings).limit(1);
  if (existing) return existing;
  const [created] = await db.insert(platformVoiceSettings).values({}).returning();
  return created;
}

export async function getEffectiveVoiceSettings(userId: number) {
  const platform = await getOrInitPlatformVoiceSettings();
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const [prefs] = await db
    .select()
    .from(voicePreferences)
    .where(eq(voicePreferences.userId, userId))
    .limit(1);

  const followPlatformDefault = prefs ? prefs.followPlatformDefault : true;
  const personal = prefs || {
    followPlatformDefault: true,
    preferredLanguage: (userRow?.preferredLanguage || 'en').split('-')[0],
    voiceGender: 'female',
    voiceUri: userRow?.preferredVoice || 'default',
    speechRate: 1.0,
    speechPitch: 1.05,
    volume: 0.92,
    muted: false,
    welcomeVoiceEnabled: true,
    errorVoiceEnabled: true,
    assistantVoiceEnabled: true,
    reducedMotion: false,
    languageVoices: {},
  };

  const effectiveLanguage = followPlatformDefault
    ? (userRow?.preferredLanguage || platform.defaultLanguage || 'en').split('-')[0]
    : (personal.preferredLanguage || userRow?.preferredLanguage || 'en').split('-')[0];

  const effective = {
    followPlatformDefault,
    language: effectiveLanguage,
    voiceGender: followPlatformDefault ? platform.defaultVoiceGender : personal.voiceGender,
    voiceUri: followPlatformDefault ? platform.defaultVoiceUri : personal.voiceUri,
    speechRate: Number(followPlatformDefault ? platform.defaultSpeechRate : personal.speechRate),
    speechPitch: Number(followPlatformDefault ? platform.defaultSpeechPitch : personal.speechPitch),
    volume: Number(followPlatformDefault ? platform.defaultVolume : personal.volume),
    muted: Boolean(personal.muted),
    welcomeVoiceEnabled: followPlatformDefault
      ? platform.welcomeVoiceEnabled
      : personal.welcomeVoiceEnabled,
    welcomeMessage: platform.welcomeMessage,
    errorVoiceEnabled: followPlatformDefault
      ? platform.errorExplanationVoiceEnabled
      : personal.errorVoiceEnabled,
    assistantVoiceEnabled: followPlatformDefault
      ? platform.assistantResponseVoiceEnabled
      : personal.assistantVoiceEnabled,
    reducedMotion: Boolean(personal.reducedMotion),
    languageVoices: followPlatformDefault
      ? platform.languageVoiceDefaults || {}
      : personal.languageVoices || {},
  };

  return { personal, platform, effective };
}

export async function getShopAnalysisOverview(shopId: number, fromIso?: string, toIso?: string) {
  const now = new Date();
  const filterStart = fromIso ? new Date(fromIso) : new Date(now.getTime() - 30 * 86400000);
  const filterEnd = toIso ? new Date(toIso) : now;
  filterEnd.setHours(23, 59, 59, 999);

  const allSales = await db.select().from(sales).where(eq(sales.shopId, shopId)).orderBy(desc(sales.saleDate));
  const allSaleItems = await db.select().from(saleItems).where(eq(saleItems.shopId, shopId));
  const allExpenses = await db.select().from(expenses).where(eq(expenses.shopId, shopId));
  const allProducts = await db
    .select()
    .from(products)
    .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));
  const allCustomers = await db.select().from(customers).where(eq(customers.shopId, shopId));
  const allPayments = await db.select().from(customerPayments).where(eq(customerPayments.shopId, shopId));
  const allPurchases = await db.select().from(purchases).where(eq(purchases.shopId, shopId));
  const allMovements = await db
    .select()
    .from(stockMovements)
    .where(eq(stockMovements.shopId, shopId))
    .orderBy(desc(stockMovements.createdAt));

  const productMap = new Map(allProducts.map((p) => [p.id, p]));
  const itemsBySale = new Map<number, typeof allSaleItems>();
  for (const it of allSaleItems) {
    const list = itemsBySale.get(it.saleId) || [];
    list.push(it);
    itemsBySale.set(it.saleId, list);
  }

  let totalSales = 0;
  let totalCogs = 0;
  let missingCostCount = 0;
  let totalItemsSold = 0;
  const prodAgg = new Map<string, { productId: number | null; name: string; unitsSold: number; revenue: number; cogs: number }>();

  for (const s of allSales) {
    const dt = new Date(s.saleDate);
    if (dt >= filterStart && dt <= filterEnd) {
      totalSales += Number(s.totalAmount);
      const sItems = itemsBySale.get(s.id) || [];
      for (const it of sItems) {
        const qty = Number(it.quantity);
        const cp = Number(it.costPrice);
        if (cp <= 0) missingCostCount++;
        const itemCost = cp * qty;
        totalCogs += itemCost;
        totalItemsSold += qty;

        const key = it.productName;
        const cur = prodAgg.get(key) || {
          productId: it.productId,
          name: it.productName,
          unitsSold: 0,
          revenue: 0,
          cogs: 0,
        };
        cur.unitsSold = round2(cur.unitsSold + qty);
        cur.revenue = round2(cur.revenue + Number(it.lineTotal));
        cur.cogs = round2(cur.cogs + itemCost);
        prodAgg.set(key, cur);
      }
    }
  }

  const totalExpenses = allExpenses
    .filter((e) => {
      const dt = new Date(e.expenseDate);
      return dt >= filterStart && dt <= filterEnd;
    })
    .reduce((acc, e) => acc + Number(e.amount), 0);

  let totalPurchases = 0;
  for (const pu of allPurchases) {
    const dt = new Date(pu.purchaseDate);
    if (dt >= filterStart && dt <= filterEnd) {
      totalPurchases += Number(pu.totalAmount);
    }
  }
  let restockUnits = 0;
  for (const m of allMovements) {
    const dt = new Date(m.createdAt);
    if (
      dt >= filterStart &&
      dt <= filterEnd &&
      (m.movementType === 'restock' || m.movementType === 'initial') &&
      Number(m.quantityChange) > 0
    ) {
      restockUnits += Number(m.quantityChange);
      const rsn = (m.reason || '').toLowerCase();
      if (!rsn.includes('supplier purchase')) {
        const prod = productMap.get(m.productId);
        const unitCost = prod ? Number(prod.purchasePrice) : 0;
        totalPurchases += Number(m.quantityChange) * unitCost;
      }
    }
  }

  const repaymentsCollected = allPayments
    .filter((p) => {
      const dt = new Date(p.paidAt);
      return dt >= filterStart && dt <= filterEnd;
    })
    .reduce((acc, p) => acc + Number(p.amount), 0);

  const outstandingCredit = allCustomers.reduce((acc, c) => acc + Number(c.pendingBalance), 0);
  const estimatedGrossProfit = totalSales - totalCogs;
  const estimatedNetProfit = estimatedGrossProfit - totalExpenses;

  const bestSellingProducts = Array.from(prodAgg.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  const slowMovingProducts = allProducts
    .map((p) => {
      const stats = prodAgg.get(p.name);
      return {
        id: p.id,
        name: p.name,
        categoryName: p.categoryName,
        currentStock: Number(p.quantity),
        unit: p.unit,
        unitsSold: stats?.unitsSold || 0,
        revenue: stats?.revenue || 0,
      };
    })
    .sort((a, b) => a.unitsSold - b.unitsSold)
    .slice(0, 8);

  const lowStockProducts = allProducts
    .filter((p) => Number(p.quantity) <= Number(p.minStockLevel))
    .map((p) => ({
      id: p.id,
      name: p.name,
      categoryName: p.categoryName,
      quantity: Number(p.quantity),
      minStockLevel: Number(p.minStockLevel),
      unit: p.unit,
    }));

  // Monthly & Weekly KPIs
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOf7d = new Date(now.getTime() - 7 * 86400000);
  const monthlyRevenue = allSales
    .filter((s) => new Date(s.saleDate) >= startOfMonth)
    .reduce((acc, s) => acc + Number(s.totalAmount), 0);
  const weeklySales = allSales
    .filter((s) => new Date(s.saleDate) >= startOf7d)
    .reduce((acc, s) => acc + Number(s.totalAmount), 0);

  const expenseCategoriesMap = new Map<string, number>();
  for (const e of allExpenses) {
    const dt = new Date(e.expenseDate);
    if (dt >= filterStart && dt <= filterEnd) {
      expenseCategoriesMap.set(e.category, round2((expenseCategoriesMap.get(e.category) || 0) + Number(e.amount)));
    }
  }

  // Daily series over filtered range (capped to 31 buckets for readability)
  const dailyBuckets = new Map<string, { label: string; sales: number; expenses: number; repayments: number }>();
  const diffDays = Math.max(1, Math.min(31, Math.ceil((filterEnd.getTime() - filterStart.getTime()) / 86400000) + 1));
  for (let i = diffDays - 1; i >= 0; i--) {
    const d = new Date(filterEnd.getFullYear(), filterEnd.getMonth(), filterEnd.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    dailyBuckets.set(key, {
      label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      sales: 0,
      expenses: 0,
      repayments: 0,
    });
  }
  for (const s of allSales) {
    const key = new Date(s.saleDate).toISOString().slice(0, 10);
    const b = dailyBuckets.get(key);
    if (b) b.sales = round2(b.sales + Number(s.totalAmount));
  }
  for (const e of allExpenses) {
    const key = new Date(e.expenseDate).toISOString().slice(0, 10);
    const b = dailyBuckets.get(key);
    if (b) b.expenses = round2(b.expenses + Number(e.amount));
  }
  for (const p of allPayments) {
    const key = new Date(p.paidAt).toISOString().slice(0, 10);
    const b = dailyBuckets.get(key);
    if (b) b.repayments = round2(b.repayments + Number(p.amount));
  }

  return {
    range: { from: filterStart.toISOString(), to: filterEnd.toISOString() },
    metrics: {
      totalSales: round2(totalSales),
      totalPurchases: round2(totalPurchases),
      restockUnits: round2(restockUnits),
      totalExpenses: round2(totalExpenses),
      cogs: round2(totalCogs),
      estimatedGrossProfit: round2(estimatedGrossProfit),
      estimatedNetProfit: round2(estimatedNetProfit),
      profitDataComplete: missingCostCount === 0,
      monthlyRevenue: round2(monthlyRevenue),
      weeklySales: round2(weeklySales),
      totalItemsSold: round2(totalItemsSold),
      outstandingCredit: round2(outstandingCredit),
      customerRepayments: round2(repaymentsCollected),
      totalProductsCount: allProducts.length,
      lowStockCount: lowStockProducts.length,
    },
    bestSellingProducts,
    slowMovingProducts,
    lowStockProducts,
    expenseByCategory: Array.from(expenseCategoriesMap.entries()).map(([category, total]) => ({
      category,
      total,
    })),
    stockTrends: allMovements.slice(0, 20).map((m) => ({
      id: m.id,
      productName: productMap.get(m.productId)?.name || `Product #${m.productId}`,
      movementType: m.movementType,
      quantityChange: Number(m.quantityChange),
      newQuantity: Number(m.newQuantity),
      reason: m.reason || '',
      createdAt: m.createdAt,
    })),
    dailySeries: Array.from(dailyBuckets.values()),
  };
}

export async function getPeriodAnalysis(
  shopId: number,
  mode: 'weekly' | 'monthly',
  offset = 0
) {
  const now = new Date();
  let curStart: Date;
  let curEnd: Date;
  let prevStart: Date;
  let prevEnd: Date;
  let periodLabel: string;

  if (mode === 'weekly') {
    const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0
    const thisMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
    curStart = new Date(thisMonday.getTime() - offset * 7 * 86400000);
    curEnd = new Date(curStart.getTime() + 7 * 86400000 - 1);
    prevStart = new Date(curStart.getTime() - 7 * 86400000);
    prevEnd = new Date(curStart.getTime() - 1);
    periodLabel = `${curStart.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} – ${curEnd.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`;
  } else {
    curStart = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    curEnd = new Date(curStart.getFullYear(), curStart.getMonth() + 1, 0, 23, 59, 59, 999);
    prevStart = new Date(curStart.getFullYear(), curStart.getMonth() - 1, 1);
    prevEnd = new Date(curStart.getFullYear(), curStart.getMonth(), 0, 23, 59, 59, 999);
    periodLabel = curStart.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }

  const allSales = await db.select().from(sales).where(eq(sales.shopId, shopId));
  const allSaleItems = await db.select().from(saleItems).where(eq(saleItems.shopId, shopId));
  const allExpenses = await db.select().from(expenses).where(eq(expenses.shopId, shopId));
  const allProducts = await db
    .select()
    .from(products)
    .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));
  const allCustomers = await db.select().from(customers).where(eq(customers.shopId, shopId));
  const allPayments = await db.select().from(customerPayments).where(eq(customerPayments.shopId, shopId));
  const allPurchases = await db.select().from(purchases).where(eq(purchases.shopId, shopId));
  const allMovements = await db.select().from(stockMovements).where(eq(stockMovements.shopId, shopId));

  const productMap = new Map(allProducts.map((p) => [p.id, p]));
  const itemsBySale = new Map<number, typeof allSaleItems>();
  for (const it of allSaleItems) {
    const arr = itemsBySale.get(it.saleId) || [];
    arr.push(it);
    itemsBySale.set(it.saleId, arr);
  }

  const computeWindow = (start: Date, end: Date) => {
    let salesTotal = 0;
    let cogsTotal = 0;
    let unitsSold = 0;
    let creditAdded = 0;
    let billCount = 0;
    const prodMap = new Map<string, { name: string; unitsSold: number; revenue: number }>();

    for (const s of allSales) {
      const dt = new Date(s.saleDate);
      if (dt >= start && dt <= end) {
        billCount++;
        const tot = Number(s.totalAmount);
        const paid = Number(s.paidAmount);
        salesTotal += tot;
        if (s.paymentMethod === 'credit' && tot > paid) {
          creditAdded += tot - paid;
        }
        for (const it of itemsBySale.get(s.id) || []) {
          const q = Number(it.quantity);
          unitsSold += q;
          cogsTotal += Number(it.costPrice) * q;
          const prev = prodMap.get(it.productName) || { name: it.productName, unitsSold: 0, revenue: 0 };
          prev.unitsSold = round2(prev.unitsSold + q);
          prev.revenue = round2(prev.revenue + Number(it.lineTotal));
          prodMap.set(it.productName, prev);
        }
      }
    }

    const expensesTotal = allExpenses
      .filter((e) => {
        const dt = new Date(e.expenseDate);
        return dt >= start && dt <= end;
      })
      .reduce((acc, e) => acc + Number(e.amount), 0);

    const repaymentsTotal = allPayments
      .filter((p) => {
        const dt = new Date(p.paidAt);
        return dt >= start && dt <= end;
      })
      .reduce((acc, p) => acc + Number(p.amount), 0);

    let purchasesTotal = 0;
    for (const pu of allPurchases) {
      const dt = new Date(pu.purchaseDate);
      if (dt >= start && dt <= end) {
        purchasesTotal += Number(pu.totalAmount);
      }
    }
    for (const m of allMovements) {
      const dt = new Date(m.createdAt);
      if (
        dt >= start &&
        dt <= end &&
        (m.movementType === 'restock' || m.movementType === 'initial') &&
        Number(m.quantityChange) > 0
      ) {
        const rsn = (m.reason || '').toLowerCase();
        if (!rsn.includes('supplier purchase')) {
          const p = productMap.get(m.productId);
          purchasesTotal += Number(m.quantityChange) * (p ? Number(p.purchasePrice) : 0);
        }
      }
    }

    const grossProfit = salesTotal - cogsTotal;
    const netProfit = grossProfit - expensesTotal;

    return {
      salesTotal: round2(salesTotal),
      billCount,
      unitsSold: round2(unitsSold),
      purchasesTotal: round2(purchasesTotal),
      expensesTotal: round2(expensesTotal),
      cogsTotal: round2(cogsTotal),
      estimatedGrossProfit: round2(grossProfit),
      estimatedNetProfit: round2(netProfit),
      creditAdded: round2(creditAdded),
      repaymentsTotal: round2(repaymentsTotal),
      prodMap,
    };
  };

  const current = computeWindow(curStart, curEnd);
  const previous = computeWindow(prevStart, prevEnd);

  const deltaPct = (curVal: number, prevVal: number) => {
    if (prevVal === 0) return curVal > 0 ? 100 : 0;
    return round2(((curVal - prevVal) / prevVal) * 100);
  };

  const bestSelling = Array.from(current.prodMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const slowMoving = allProducts
    .map((p) => ({
      name: p.name,
      currentStock: Number(p.quantity),
      unit: p.unit,
      unitsSold: current.prodMap.get(p.name)?.unitsSold || 0,
    }))
    .sort((a, b) => a.unitsSold - b.unitsSold)
    .slice(0, 6);

  // Daily chart inside period
  const totalDays = Math.min(31, Math.max(1, Math.round((curEnd.getTime() - curStart.getTime()) / 86400000) + 1));
  const chartSeries: Array<{ label: string; sales: number; expenses: number }> = [];
  for (let i = 0; i < totalDays; i++) {
    const d = new Date(curStart.getFullYear(), curStart.getMonth(), curStart.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    const dSales = allSales
      .filter((s) => new Date(s.saleDate).toISOString().slice(0, 10) === key)
      .reduce((acc, s) => acc + Number(s.totalAmount), 0);
    const dExp = allExpenses
      .filter((e) => new Date(e.expenseDate).toISOString().slice(0, 10) === key)
      .reduce((acc, e) => acc + Number(e.amount), 0);
    chartSeries.push({
      label:
        mode === 'weekly'
          ? d.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit' })
          : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      sales: round2(dSales),
      expenses: round2(dExp),
    });
  }

  const outstandingCredit = allCustomers.reduce((acc, c) => acc + Number(c.pendingBalance), 0);
  const stockMovementsInWindow = allMovements
    .filter((m) => {
      const dt = new Date(m.createdAt);
      return dt >= curStart && dt <= curEnd;
    })
    .slice(0, 15)
    .map((m) => ({
      id: m.id,
      productName: productMap.get(m.productId)?.name || `Product #${m.productId}`,
      movementType: m.movementType,
      quantityChange: Number(m.quantityChange),
      newQuantity: Number(m.newQuantity),
      reason: m.reason || '',
      createdAt: m.createdAt,
    }));

  return {
    mode,
    offset,
    periodLabel,
    periodStart: curStart.toISOString().slice(0, 10),
    periodEnd: curEnd.toISOString().slice(0, 10),
    current: {
      salesTotal: current.salesTotal,
      billCount: current.billCount,
      unitsSold: current.unitsSold,
      purchasesTotal: current.purchasesTotal,
      expensesTotal: current.expensesTotal,
      cogsTotal: current.cogsTotal,
      estimatedGrossProfit: current.estimatedGrossProfit,
      estimatedNetProfit: current.estimatedNetProfit,
      creditAdded: current.creditAdded,
      repaymentsTotal: current.repaymentsTotal,
      outstandingCredit: round2(outstandingCredit),
    },
    previous: {
      salesTotal: previous.salesTotal,
      expensesTotal: previous.expensesTotal,
      estimatedNetProfit: previous.estimatedNetProfit,
      unitsSold: previous.unitsSold,
    },
    comparison: {
      salesDeltaPct: deltaPct(current.salesTotal, previous.salesTotal),
      expensesDeltaPct: deltaPct(current.expensesTotal, previous.expensesTotal),
      profitDeltaPct: deltaPct(current.estimatedNetProfit, previous.estimatedNetProfit),
    },
    bestSelling,
    slowMoving,
    stockChanges: stockMovementsInWindow,
    chartSeries,
  };
}

export async function computeAndStoreSmartRecommendations(shopId: number) {
  const overview = await getShopAnalysisOverview(shopId);
  const existing = await db
    .select()
    .from(aiRecommendations)
    .where(eq(aiRecommendations.shopId, shopId))
    .orderBy(desc(aiRecommendations.createdAt));

  const reviewedTitles = new Set(existing.filter((r) => r.isReviewed).map((r) => r.title));

  const candidates: Array<{
    severity: 'important' | 'attention_required' | 'informational';
    category: string;
    title: string;
    description: string;
    reason: string;
    supportingData: string;
    reportingPeriod: string;
  }> = [];

  if (overview.lowStockProducts.length > 0) {
    const names = overview.lowStockProducts.slice(0, 4).map((p) => `${p.name} (${p.quantity} ${p.unit})`).join(', ');
    candidates.push({
      severity: 'important',
      category: 'inventory',
      title: `Restock ${overview.lowStockProducts.length} Low-Stock Products`,
      description: `Critical items are at or below minimum threshold: ${names}. Review supplier quotes and reorder before stockouts reduce daily counter sales.`,
      reason: 'Current stock quantities fell to or below configured min_stock_level thresholds.',
      supportingData: `${overview.lowStockProducts.length} active SKUs low on stock out of ${overview.metrics.totalProductsCount} total SKUs.`,
      reportingPeriod: 'Live Inventory Snapshot',
    });
  }

  if (overview.metrics.outstandingCredit > 0) {
    candidates.push({
      severity: overview.metrics.outstandingCredit > 3000 ? 'important' : 'attention_required',
      category: 'credit',
      title: 'Follow Up on Pending Customer Udhaar Balances',
      description: `Total customer credit receivable stands at ₹${overview.metrics.outstandingCredit.toLocaleString('en-IN')}. Send polite payment reminders to top overdue accounts to improve working capital.`,
      reason: 'High outstanding credit reduces cash available for weekly supplier restocking.',
      supportingData: `Outstanding udhaar: ₹${overview.metrics.outstandingCredit.toLocaleString('en-IN')}; repayments collected in last 30 days: ₹${overview.metrics.customerRepayments.toLocaleString('en-IN')}.`,
      reportingPeriod: 'Last 30 Days & Current Ledger',
    });
  }

  if (overview.bestSellingProducts.length > 0) {
    const top = overview.bestSellingProducts[0];
    candidates.push({
      severity: 'informational',
      category: 'sales',
      title: `Keep Fast-Moving Leader Stocked: ${top.name}`,
      description: `${top.name} generated the highest recent revenue (₹${top.revenue.toLocaleString('en-IN')} across ${top.unitsSold} units). Prioritize shelf visibility and buffer stock for weekend rush.`,
      reason: 'High turnover items drive repeat customer footfall in kirana stores.',
      supportingData: `Top SKU revenue: ₹${top.revenue.toLocaleString('en-IN')}, Units sold: ${top.unitsSold}.`,
      reportingPeriod: 'Last 30 Days',
    });
  }

  if (overview.slowMovingProducts.filter((s) => s.unitsSold === 0 && s.currentStock > 0).length > 0) {
    const zeroSold = overview.slowMovingProducts.filter((s) => s.unitsSold === 0 && s.currentStock > 0);
    candidates.push({
      severity: 'attention_required',
      category: 'inventory',
      title: `Review ${zeroSold.length} Slow-Moving Items With Zero Recent Sales`,
      description: `Products such as ${zeroSold.slice(0, 3).map((z) => z.name).join(', ')} have stock on shelf but recorded zero sales in the past 30 days. Avoid over-ordering and consider bundle offers.`,
      reason: 'Slow-moving stock ties up cash and risks expiry for packaged groceries.',
      supportingData: `${zeroSold.length} active SKUs had 0 units sold in the 30-day window.`,
      reportingPeriod: 'Last 30 Days',
    });
  }

  if (overview.metrics.totalExpenses > 0 && overview.metrics.totalSales > 0) {
    const expRatio = round2((overview.metrics.totalExpenses / overview.metrics.totalSales) * 100);
    if (expRatio >= 25) {
      candidates.push({
        severity: 'attention_required',
        category: 'expenses',
        title: `Operating Expenses Are ${expRatio}% of Recent Sales`,
        description: `Operating expenses (₹${overview.metrics.totalExpenses.toLocaleString('en-IN')}) represent a high share of total sales (₹${overview.metrics.totalSales.toLocaleString('en-IN')}). Inspect top expense categories in Expenses & Reports.`,
        reason: 'High operating expense ratios compress net shop margins even when sales look healthy.',
        supportingData: `30-day Expenses: ₹${overview.metrics.totalExpenses.toLocaleString('en-IN')} vs Sales: ₹${overview.metrics.totalSales.toLocaleString('en-IN')}.`,
        reportingPeriod: 'Last 30 Days',
      });
    }
  }

  if (candidates.length === 0) {
    candidates.push({
      severity: 'informational',
      category: 'sales',
      title: 'Log Daily Bills & Expenses to Unlock Deeper Recommendations',
      description: 'Your inventory levels and credit balances look balanced. Continue recording daily counter sales, supplier purchases, and expenses via POS or Voice AI for trend alerts.',
      reason: 'Consistent transaction history enables accurate weekly and monthly profit comparisons.',
      supportingData: `${overview.metrics.totalProductsCount} active SKUs tracked.`,
      reportingPeriod: 'Last 30 Days',
    });
  }

  // Replace unreviewed recommendations cleanly while retaining reviewed records
  const unreviewedIds = existing.filter((r) => !r.isReviewed).map((r) => r.id);
  for (const uid of unreviewedIds) {
    await db.delete(aiRecommendations).where(eq(aiRecommendations.id, uid));
  }

  for (const c of candidates) {
    if (!reviewedTitles.has(c.title)) {
      await db.insert(aiRecommendations).values({
        shopId,
        ...c,
      });
    }
  }

  return db
    .select()
    .from(aiRecommendations)
    .where(eq(aiRecommendations.shopId, shopId))
    .orderBy(aiRecommendations.isReviewed, desc(aiRecommendations.createdAt));
}

export async function getHistoricalAnalyticsSummary(shopId: number) {
  const uploads = await db
    .select()
    .from(historicalUploads)
    .where(eq(historicalUploads.shopId, shopId))
    .orderBy(desc(historicalUploads.createdAt));

  const confirmedRows = await db
    .select()
    .from(historicalTransactions)
    .where(
      and(eq(historicalTransactions.shopId, shopId), eq(historicalTransactions.isConfirmed, true))
    )
    .orderBy(desc(historicalTransactions.createdAt));

  const currentProducts = await db
    .select()
    .from(products)
    .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));

  const productStockMap = new Map(
    currentProducts.map((p) => [p.name.trim().toLowerCase(), p])
  );

  const monthMap = new Map<
    string,
    { monthKey: string; salesTotal: number; purchasesTotal: number; unitsSold: number; unitsPurchased: number }
  >();

  const productMap = new Map<
    string,
    {
      productName: string;
      categoryName: string;
      totalSoldQty: number;
      totalPurchasedQty: number;
      salesRevenue: number;
      purchaseSpend: number;
      avgPurchasePrice: number;
      avgSellingPrice: number;
      priceSamplesCost: number[];
      priceSamplesSell: number[];
      lastStockAvailable: number;
      currentLiveStock: number | null;
      minStockLevel: number | null;
    }
  >();

  let totalSalesAmount = 0;
  let totalPurchasesAmount = 0;
  let totalUnitsSold = 0;
  let totalUnitsPurchased = 0;
  let rowsWithBothPrices = 0;
  let verifiedEstimatedProfit = 0;

  for (const row of confirmedRows) {
    const mk = row.monthKey || (row.txDate ? row.txDate.slice(0, 7) : '') || 'Unspecified';
    const mEntry = monthMap.get(mk) || {
      monthKey: mk,
      salesTotal: 0,
      purchasesTotal: 0,
      unitsSold: 0,
      unitsPurchased: 0,
    };

    const pKey = row.productName.trim().toLowerCase();
    const liveProd = productStockMap.get(pKey);
    const pEntry = productMap.get(pKey) || {
      productName: row.productName.trim(),
      categoryName: row.categoryName || liveProd?.categoryName || 'General',
      totalSoldQty: 0,
      totalPurchasedQty: 0,
      salesRevenue: 0,
      purchaseSpend: 0,
      avgPurchasePrice: 0,
      avgSellingPrice: 0,
      priceSamplesCost: [],
      priceSamplesSell: [],
      lastStockAvailable: 0,
      currentLiveStock: liveProd ? Number(liveProd.quantity) : null,
      minStockLevel: liveProd ? Number(liveProd.minStockLevel) : null,
    };

    const sellQty = Number(row.sellingQuantity || 0);
    const buyQty = Number(row.purchaseQuantity || 0);
    const sellPrice = Number(row.sellingPrice || 0);
    const buyPrice = Number(row.purchasePrice || 0);
    const totAmt = Number(row.totalAmount || 0);

    if (buyPrice > 0) pEntry.priceSamplesCost.push(buyPrice);
    if (sellPrice > 0) pEntry.priceSamplesSell.push(sellPrice);
    if (Number(row.stockAvailable || 0) > 0) {
      pEntry.lastStockAvailable = Number(row.stockAvailable);
    }

    if (row.recordType === 'sale' || sellQty > 0) {
      const lineSales = totAmt > 0 ? totAmt : round2(sellQty * sellPrice);
      mEntry.salesTotal = round2(mEntry.salesTotal + lineSales);
      mEntry.unitsSold = round2(mEntry.unitsSold + sellQty);
      pEntry.totalSoldQty = round2(pEntry.totalSoldQty + sellQty);
      pEntry.salesRevenue = round2(pEntry.salesRevenue + lineSales);
      totalSalesAmount = round2(totalSalesAmount + lineSales);
      totalUnitsSold = round2(totalUnitsSold + sellQty);

      if (buyPrice > 0 && sellPrice > 0 && sellQty > 0) {
        rowsWithBothPrices++;
        verifiedEstimatedProfit = round2(
          verifiedEstimatedProfit + (sellPrice - buyPrice) * sellQty
        );
      }
    }

    if (row.recordType === 'purchase' || buyQty > 0) {
      const linePurch =
        row.recordType === 'purchase' && totAmt > 0 ? totAmt : round2(buyQty * buyPrice);
      mEntry.purchasesTotal = round2(mEntry.purchasesTotal + linePurch);
      mEntry.unitsPurchased = round2(mEntry.unitsPurchased + buyQty);
      pEntry.totalPurchasedQty = round2(pEntry.totalPurchasedQty + buyQty);
      pEntry.purchaseSpend = round2(pEntry.purchaseSpend + linePurch);
      totalPurchasesAmount = round2(totalPurchasesAmount + linePurch);
      totalUnitsPurchased = round2(totalUnitsPurchased + buyQty);
    }

    monthMap.set(mk, mEntry);
    productMap.set(pKey, pEntry);
  }

  const productAggregates = Array.from(productMap.values())
    .map((p) => {
      const avgCost = p.priceSamplesCost.length
        ? round2(p.priceSamplesCost.reduce((a, b) => a + b, 0) / p.priceSamplesCost.length)
        : 0;
      const avgSell = p.priceSamplesSell.length
        ? round2(p.priceSamplesSell.reduce((a, b) => a + b, 0) / p.priceSamplesSell.length)
        : 0;
      return {
        productName: p.productName,
        categoryName: p.categoryName,
        totalSoldQty: p.totalSoldQty,
        totalPurchasedQty: p.totalPurchasedQty,
        salesRevenue: p.salesRevenue,
        purchaseSpend: p.purchaseSpend,
        avgPurchasePrice: avgCost,
        avgSellingPrice: avgSell,
        lastStockAvailable: p.lastStockAvailable,
        currentLiveStock: p.currentLiveStock,
        minStockLevel: p.minStockLevel,
      };
    })
    .sort((a, b) => b.totalSoldQty - a.totalSoldQty || b.salesRevenue - a.salesRevenue);

  const monthlyTotals = Array.from(monthMap.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );

  const [latestInsight] = await db
    .select()
    .from(aiBusinessInsights)
    .where(eq(aiBusinessInsights.shopId, shopId))
    .orderBy(desc(aiBusinessInsights.createdAt))
    .limit(1);

  return {
    uploads,
    confirmedRowCount: confirmedRows.length,
    summary: {
      confirmedUploadsCount: uploads.filter((u) => u.status === 'confirmed').length,
      confirmedRowCount: confirmedRows.length,
      totalSalesAmount,
      totalPurchasesAmount,
      totalUnitsSold,
      totalUnitsPurchased,
      rowsWithCostAndSellPrice: rowsWithBothPrices,
      verifiedEstimatedProfit: rowsWithBothPrices > 0 ? verifiedEstimatedProfit : null,
    },
    monthlyTotals,
    productAggregates,
    currentInventorySnapshot: currentProducts.map((p) => ({
      id: p.id,
      name: p.name,
      categoryName: p.categoryName,
      quantity: Number(p.quantity),
      minStockLevel: Number(p.minStockLevel),
      purchasePrice: Number(p.purchasePrice),
      sellingPrice: Number(p.sellingPrice),
      unit: p.unit,
    })),
    latestInsight: latestInsight || null,
  };
}


