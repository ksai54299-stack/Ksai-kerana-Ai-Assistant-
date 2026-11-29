import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Box, Edit2, Plus, Search, Trash2, ArrowUpDown, Truck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import { ThreeKiranaScene } from '../components/ThreeKiranaScene';
import { useAuth } from '../context/AuthContext';
import type { ProductRecord, PurchaseRecord } from '../types';

interface StockMovement {
  id: number;
  productId: number;
  movementType: string;
  quantityChange: string;
  previousQuantity: string;
  newQuantity: string;
  reason: string | null;
  createdAt: string;
}

export const InventoryPage: React.FC = () => {
  const { shop } = useAuth();
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [purchasesList, setPurchasesList] = useState<PurchaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<'catalog' | 'purchases' | 'movements' | '3d'>('catalog');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ProductRecord | null>(null);
  const [form, setForm] = useState({
    name: '',
    sku: '',
    categoryName: 'Grains & Rice',
    supplierName: '',
    unit: 'pcs',
    purchasePrice: '',
    sellingPrice: '',
    gstRate: '0',
    quantity: '',
    minStockLevel: '5',
    expiryDate: '',
  });

  const [adjustTarget, setAdjustTarget] = useState<ProductRecord | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustReason, setAdjustReason] = useState('Supplier restock');

  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [purchaseSupplier, setPurchaseSupplier] = useState('');
  const [purchaseInvoiceRef, setPurchaseInvoiceRef] = useState('');
  const [purchaseNotes, setPurchaseNotes] = useState('');
  const [purchaseItems, setPurchaseItems] = useState<
    Array<{
      productId?: number;
      productName: string;
      categoryName: string;
      unit: string;
      quantity: string;
      purchasePrice: string;
      sellingPrice: string;
    }>
  >([
    {
      productName: '',
      categoryName: 'General',
      unit: 'pcs',
      quantity: '10',
      purchasePrice: '',
      sellingPrice: '',
    },
  ]);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, purchRes] = await Promise.all([
        apiRequest<{ products: ProductRecord[]; movements: StockMovement[] }>('/api/products'),
        apiRequest<PurchaseRecord[]>('/api/purchases').catch(() => [] as PurchaseRecord[]),
      ]);
      setProducts(res.products || []);
      setMovements(res.movements || []);
      setPurchasesList(Array.isArray(purchRes) ? purchRes : []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load inventory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const categories = Array.from(new Set(products.map((p) => p.categoryName)));
  const filtered = products.filter((p) => {
    const matchCat = categoryFilter === 'all' || p.categoryName === categoryFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      (p.supplierName || '').toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  // Automatic Inventory Valuations
  const stockValue = products.reduce(
    (acc, p) => acc + Number(p.purchasePrice) * Number(p.quantity),
    0
  );
  const potentialRevenue = products.reduce(
    (acc, p) => acc + Number(p.sellingPrice) * Number(p.quantity),
    0
  );
  const estimatedGrossProfit = potentialRevenue - stockValue;
  const lowStockCount = products.filter(
    (p) => Number(p.quantity) <= Number(p.minStockLevel)
  ).length;

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      sku: '',
      categoryName: 'Grains & Rice',
      supplierName: '',
      unit: 'pcs',
      purchasePrice: '',
      sellingPrice: '',
      gstRate: '0',
      quantity: '10',
      minStockLevel: '5',
      expiryDate: '',
    });
    setShowModal(true);
  };

  const openEdit = (p: ProductRecord) => {
    setEditing(p);
    setForm({
      name: p.name,
      sku: p.sku,
      categoryName: p.categoryName,
      supplierName: p.supplierName || '',
      unit: p.unit,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      gstRate: p.gstRate,
      quantity: p.quantity,
      minStockLevel: p.minStockLevel,
      expiryDate: p.expiryDate || '',
    });
    setShowModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await apiRequest(`/api/products/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setShowModal(false);
      await loadInventory();
    } catch (err: any) {
      setError(err?.message || 'Unable to save product.');
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setError('');
    try {
      await apiRequest(`/api/products/${adjustTarget.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          delta: Number(adjustDelta),
          reason: adjustReason,
        }),
      });
      setAdjustTarget(null);
      setAdjustDelta('');
      await loadInventory();
    } catch (err: any) {
      setError(err?.message || 'Stock adjustment failed.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/products/${id}`, { method: 'DELETE' });
      await loadInventory();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete product.');
    }
  };

  const handleRecordPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const validItems = purchaseItems
        .filter((it) => it.productName.trim() && Number(it.quantity) > 0)
        .map((it) => ({
          productId: it.productId,
          productName: it.productName.trim(),
          categoryName: it.categoryName.trim() || 'General',
          unit: it.unit.trim() || 'pcs',
          quantity: Number(it.quantity),
          purchasePrice: Number(it.purchasePrice) || 0,
          sellingPrice: it.sellingPrice ? Number(it.sellingPrice) : undefined,
        }));
      if (!validItems.length) {
        setError('Add at least one purchased item with positive quantity.');
        return;
      }
      await apiRequest('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierName: purchaseSupplier.trim() || 'Wholesale Supplier',
          invoiceRef: purchaseInvoiceRef.trim(),
          notes: purchaseNotes.trim(),
          items: validItems,
        }),
      });
      setShowPurchaseModal(false);
      setPurchaseSupplier('');
      setPurchaseInvoiceRef('');
      setPurchaseNotes('');
      setPurchaseItems([
        {
          productName: '',
          categoryName: 'General',
          unit: 'pcs',
          quantity: '10',
          purchasePrice: '',
          sellingPrice: '',
        },
      ]);
      await loadInventory();
    } catch (err: any) {
      setError(err?.message || 'Failed to record supplier purchase.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Valuation Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Stock Cost Value</div>
          <div className="mt-1.5 text-xl font-bold tabular-nums">{formatINR(stockValue)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Potential Revenue</div>
          <div className="mt-1.5 text-xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
            {formatINR(potentialRevenue)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Estimated Gross Profit</div>
          <div className="mt-1.5 text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatINR(estimatedGrossProfit)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Low-Stock Alerts</div>
          <div className="mt-1.5 text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 flex items-center gap-2">
            {lowStockCount}
            {lowStockCount > 0 && <AlertTriangle className="w-4 h-4" />}
          </div>
        </div>
      </div>

      {/* Controls & Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                activeTab === 'catalog'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Products ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('purchases')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                activeTab === 'purchases'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Purchases ({purchasesList.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('movements')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                activeTab === 'movements'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Stock Movements
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('3d')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md flex items-center gap-1 cursor-pointer ${
                activeTab === '3d'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              3D Shelf Twin
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, SKU, supplier..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPurchaseModal(true)}
            className="px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Truck className="w-3.5 h-3.5" />
            Record Purchase
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Product
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {activeTab === '3d' ? (
        <ThreeKiranaScene mode="studio" shopName={shop?.name || 'Kirana'} products={products} />
      ) : activeTab === 'purchases' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {purchasesList.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No supplier purchases recorded yet. Click &ldquo;Record Purchase&rdquo; to restock
              inventory directly from wholesale bills.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Supplier</th>
                    <th className="py-3 px-4 font-medium">Invoice Ref</th>
                    <th className="py-3 px-4 font-medium">Items</th>
                    <th className="py-3 px-4 font-medium text-right">Total Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                  {purchasesList.map((pr) => (
                    <tr key={pr.id}>
                      <td className="py-2.5 px-4 text-slate-500">{formatDateTime(pr.purchaseDate)}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">
                        {pr.supplierName}
                      </td>
                      <td className="py-2.5 px-4 font-mono">{pr.invoiceRef || '—'}</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                        {(pr.itemsSummary || [])
                          .map((it) => `${it.productName} (${it.quantity} ${it.unit})`)
                          .join(', ')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-slate-900 dark:text-white">
                        {formatINR(pr.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeTab === 'movements' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Product</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium text-right">Change</th>
                  <th className="py-3 px-4 font-medium text-right">Previous</th>
                  <th className="py-3 px-4 font-medium text-right">New Qty</th>
                  <th className="py-3 px-4 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {movements.map((m) => {
                  const prod = products.find((p) => p.id === m.productId);
                  return (
                    <tr key={m.id}>
                      <td className="py-2.5 px-4 text-slate-500">{formatDateTime(m.createdAt)}</td>
                      <td className="py-2.5 px-4 font-medium">{prod?.name || `#${m.productId}`}</td>
                      <td className="py-2.5 px-4 capitalize">{m.movementType}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold ${
                          Number(m.quantityChange) >= 0 ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                      >
                        {Number(m.quantityChange) > 0 ? `+${m.quantityChange}` : m.quantityChange}
                      </td>
                      <td className="py-2.5 px-4 text-right">{m.previousQuantity}</td>
                      <td className="py-2.5 px-4 text-right font-medium">{m.newQuantity}</td>
                      <td className="py-2.5 px-4 text-slate-500">{m.reason}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-xs text-slate-500">Loading inventory...</div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No matching products found. Add your first kirana item above.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 font-medium">Product / SKU</th>
                    <th className="py-3 px-4 font-medium">Category & Supplier</th>
                    <th className="py-3 px-4 font-medium text-right">Purchase</th>
                    <th className="py-3 px-4 font-medium text-right">Selling</th>
                    <th className="py-3 px-4 font-medium text-right">GST</th>
                    <th className="py-3 px-4 font-medium text-right">Stock</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                  {filtered.map((p) => {
                    const isLow = Number(p.quantity) <= Number(p.minStockLevel);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {p.sku}
                            {p.expiryDate ? ` · Exp: ${p.expiryDate}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          <div>{p.categoryName}</div>
                          <div className="text-[11px] text-slate-400">
                            {p.supplierName || 'Direct'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">{formatINR(p.purchasePrice)}</td>
                        <td className="py-3 px-4 text-right font-semibold">
                          {formatINR(p.sellingPrice)}
                        </td>
                        <td className="py-3 px-4 text-right">{p.gstRate}%</td>
                        <td className="py-3 px-4 text-right">
                          <span
                            className={`font-semibold ${
                              isLow
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {p.quantity} {p.unit}
                          </span>
                          <div className="text-[11px] text-slate-400">
                            Min {p.minStockLevel} {isLow ? '· Low Stock' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setAdjustTarget(p)}
                              title="Adjust stock"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <ArrowUpDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              title="Edit product"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(p.id)}
                              title="Remove product"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {editing ? 'Edit Product' : 'Add Kirana Product'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Product Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Barcode / SKU</label>
                <input
                  type="text"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  placeholder="Auto if empty"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Category</label>
                <input
                  type="text"
                  required
                  value={form.categoryName}
                  onChange={(e) => setForm({ ...form, categoryName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Purchase Price (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.purchasePrice}
                  onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Selling Price (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={form.sellingPrice}
                  onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Available Quantity</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Unit (kg, pkt, bag, ltr)</label>
                <input
                  type="text"
                  required
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Min Stock Alert Level</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.minStockLevel}
                  onChange={(e) => setForm({ ...form, minStockLevel: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">GST Rate (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="28"
                  value={form.gstRate}
                  onChange={(e) => setForm({ ...form, gstRate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Supplier Name</label>
                <input
                  type="text"
                  value={form.supplierName}
                  onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Expiry Date (Optional)</label>
                <input
                  type="date"
                  value={form.expiryDate}
                  onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B1F3A] text-white cursor-pointer"
              >
                {editing ? 'Update Product' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleAdjustStock}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 text-xs"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Adjust Stock: {adjustTarget.name}
            </h3>
            <p className="text-slate-500">
              Current stock: <strong>{adjustTarget.quantity} {adjustTarget.unit}</strong>. Enter
              positive number to restock or negative to deduct.
            </p>
            <div>
              <label className="block font-medium mb-1">Quantity Change (+/-)</label>
              <input
                type="number"
                step="0.01"
                required
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                placeholder="e.g. 20 or -2"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Reason</label>
              <input
                type="text"
                required
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold cursor-pointer"
              >
                Apply Adjustment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Supplier Purchase Modal */}
      {showPurchaseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleRecordPurchase}
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto text-xs"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#7C3AED]" />
              <span>Record Wholesale Supplier Purchase</span>
            </h3>
            <p className="text-slate-500">
              Automatically updates stock counts, logs stock movements, and refreshes smart purchase
              recommendations.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium mb-1">Supplier Name *</label>
                <input
                  type="text"
                  required
                  value={purchaseSupplier}
                  onChange={(e) => setPurchaseSupplier(e.target.value)}
                  placeholder="Sri Lakshmi Distributors"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Invoice Ref (Optional)</label>
                <input
                  type="text"
                  value={purchaseInvoiceRef}
                  onChange={(e) => setPurchaseInvoiceRef(e.target.value)}
                  placeholder="INV-2026-88"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Notes</label>
                <input
                  type="text"
                  value={purchaseNotes}
                  onChange={(e) => setPurchaseNotes(e.target.value)}
                  placeholder="Paid cash / credit"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Purchased Items</span>
                <button
                  type="button"
                  onClick={() =>
                    setPurchaseItems((prev) => [
                      ...prev,
                      {
                        productName: '',
                        categoryName: 'General',
                        unit: 'pcs',
                        quantity: '10',
                        purchasePrice: '',
                        sellingPrice: '',
                      },
                    ])
                  }
                  className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 font-semibold cursor-pointer"
                >
                  + Add Row
                </button>
              </div>

              {purchaseItems.map((it, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center p-2 rounded-lg border border-slate-200 dark:border-slate-800"
                >
                  <input
                    type="text"
                    required
                    list="ksai-inv-prods"
                    value={it.productName}
                    onChange={(e) => {
                      const val = e.target.value;
                      const match = products.find(
                        (p) => p.name.toLowerCase() === val.trim().toLowerCase()
                      );
                      setPurchaseItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                productId: match?.id,
                                productName: val,
                                categoryName: match?.categoryName || row.categoryName,
                                unit: match?.unit || row.unit,
                                purchasePrice: match?.purchasePrice || row.purchasePrice,
                                sellingPrice: match?.sellingPrice || row.sellingPrice,
                              }
                            : row
                        )
                      );
                    }}
                    placeholder="Product name"
                    className="col-span-2 sm:col-span-4 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={it.quantity}
                    onChange={(e) =>
                      setPurchaseItems((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                      )
                    }
                    placeholder="Qty"
                    className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                  />
                  <input
                    type="text"
                    value={it.unit}
                    onChange={(e) =>
                      setPurchaseItems((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r))
                      )
                    }
                    placeholder="Unit"
                    className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={it.purchasePrice}
                    onChange={(e) =>
                      setPurchaseItems((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, purchasePrice: e.target.value } : r
                        )
                      )
                    }
                    placeholder="Buy ₹"
                    className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPurchaseItems((prev) =>
                        prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
                      )
                    }
                    className="sm:col-span-2 text-red-600 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
              <datalist id="ksai-inv-prods">
                {products.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPurchaseModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-semibold cursor-pointer"
              >
                Save Purchase &amp; Update Stock
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
