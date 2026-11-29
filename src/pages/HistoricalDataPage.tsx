import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatINR } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';
import type {
  HistoricalAiInsight,
  HistoricalTransactionRow,
  HistoricalUploadRecord,
} from '../types';

interface HistoricalSummaryResponse {
  uploads: HistoricalUploadRecord[];
  confirmedRowCount: number;
  summary: {
    confirmedUploadsCount: number;
    confirmedRowCount: number;
    totalSalesAmount: number;
    totalPurchasesAmount: number;
    totalUnitsSold: number;
    totalUnitsPurchased: number;
    rowsWithCostAndSellPrice: number;
    verifiedEstimatedProfit: number | null;
  };
  monthlyTotals: Array<{
    monthKey: string;
    salesTotal: number;
    purchasesTotal: number;
    unitsSold: number;
    unitsPurchased: number;
  }>;
  productAggregates: Array<{
    productName: string;
    categoryName: string;
    totalSoldQty: number;
    totalPurchasedQty: number;
    salesRevenue: number;
    purchaseSpend: number;
    avgPurchasePrice: number;
    avgSellingPrice: number;
    lastStockAvailable: number;
    currentLiveStock: number | null;
    minStockLevel: number | null;
  }>;
  latestInsight: HistoricalAiInsight | null;
}

export const HistoricalDataPage: React.FC = () => {
  const { user } = useAuth();
  const { reducedMotion, reportError } = useVoice();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [summaryData, setSummaryData] = useState<HistoricalSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Upload & pending extraction review state
  const [documentTypeHint, setDocumentTypeHint] = useState('sales_report');
  const [uploading, setUploading] = useState(false);
  const [pendingUpload, setPendingUpload] = useState<HistoricalUploadRecord | null>(null);
  const [pendingNote, setPendingNote] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState('');
  const [reviewRows, setReviewRows] = useState<HistoricalTransactionRow[]>([]);
  const [syncStockToInventory, setSyncStockToInventory] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Inspect an existing confirmed upload
  const [inspectedUpload, setInspectedUpload] = useState<{
    upload: HistoricalUploadRecord;
    rows: HistoricalTransactionRow[];
  } | null>(null);

  // AI Historical Analysis re-run
  const [analyzing, setAnalyzing] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<HistoricalSummaryResponse>('/api/historical/summary');
      setSummaryData(res);
    } catch (err: any) {
      const msg = err?.message || 'Unable to load historical data summary.';
      setError(msg);
      reportError(err, 'historical_summary', loadSummary);
    } finally {
      setLoading(false);
    }
  }, [reportError]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setStatusMsg('');
    setUploading(true);
    setInspectedUpload(null);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(file);
      });

      const res = await apiRequest<{
        upload: HistoricalUploadRecord;
        extraction: {
          extractionConfidenceNote?: string;
          dateRange?: string;
        };
        rows: HistoricalTransactionRow[];
        duplicateWarning?: string;
      }>('/api/historical/upload', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileBase64: base64,
          documentTypeHint,
        }),
      });

      setPendingUpload(res.upload);
      setReviewRows(res.rows || []);
      setDuplicateWarning(res.duplicateWarning || res.upload.duplicateWarning || '');
      setPendingNote(
        res.extraction?.extractionConfidenceNote ||
          'Review extracted rows below. Edit any numbers or remove rows before confirming.'
      );
      setSyncStockToInventory(false);
    } catch (err: any) {
      const msg = err?.message || 'Failed to upload and extract file.';
      setError(msg);
      reportError(err, 'historical_upload');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateRowField = (
    idx: number,
    field: keyof HistoricalTransactionRow,
    value: string | number
  ) => {
    setReviewRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, [field]: value };
        if (
          field === 'sellingQuantity' ||
          field === 'sellingPrice' ||
          field === 'purchaseQuantity' ||
          field === 'purchasePrice' ||
          field === 'recordType'
        ) {
          if (next.recordType === 'purchase') {
            next.totalAmount =
              Math.round(Number(next.purchaseQuantity || 0) * Number(next.purchasePrice || 0) * 100) /
              100;
          } else if (next.recordType === 'sale') {
            next.totalAmount =
              Math.round(Number(next.sellingQuantity || 0) * Number(next.sellingPrice || 0) * 100) /
              100;
          }
        }
        return next;
      })
    );
  };

  const addManualRow = () => {
    setReviewRows((prev) => [
      ...prev,
      {
        recordType: 'sale',
        txDate: new Date().toISOString().slice(0, 10),
        monthKey: new Date().toISOString().slice(0, 7),
        productName: '',
        categoryName: 'General',
        supplierName: '',
        purchaseQuantity: 0,
        sellingQuantity: 1,
        purchasePrice: 0,
        sellingPrice: 0,
        stockAvailable: 0,
        totalAmount: 0,
        transactionIdentifier: `MANUAL-${prev.length + 1}`,
        notes: '',
      },
    ]);
  };

  const removeRow = (idx: number) => {
    setReviewRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleConfirmUpload = async () => {
    if (!pendingUpload) return;
    setError('');
    setStatusMsg('');
    setConfirming(true);
    try {
      const validRows = reviewRows.filter((r) => r.productName.trim().length > 0);
      if (validRows.length === 0) {
        setError('At least one row with a product name is required to confirm.');
        setConfirming(false);
        return;
      }
      const res = await apiRequest<{ skippedDuplicates?: number }>(`/api/historical/${pendingUpload.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({
          rows: validRows,
          syncStockToInventory,
        }),
      });
      setPendingUpload(null);
      setReviewRows([]);
      setDuplicateWarning('');
      setStatusMsg(
        `Verified historical data saved and AI business analysis updated.${
          res.skippedDuplicates ? ` (${res.skippedDuplicates} duplicate rows skipped)` : ''
        }`
      );
      await loadSummary();
    } catch (err: any) {
      const msg = err?.message || 'Failed to confirm historical upload.';
      setError(msg);
      reportError(err, 'historical_confirm');
    } finally {
      setConfirming(false);
    }
  };

  const handleDiscardUpload = async () => {
    if (!pendingUpload) return;
    try {
      await apiRequest(`/api/historical/${pendingUpload.id}/discard`, { method: 'POST' });
    } catch {
      // ignore discard error
    }
    setPendingUpload(null);
    setReviewRows([]);
    setDuplicateWarning('');
    await loadSummary();
  };

  const handleInspectUpload = async (uploadId: number) => {
    try {
      const res = await apiRequest<{
        upload: HistoricalUploadRecord;
        rows: HistoricalTransactionRow[];
      }>(`/api/historical/${uploadId}`);
      setInspectedUpload(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to inspect upload.');
    }
  };

  const handleReanalyze = async () => {
    setAnalyzing(true);
    setError('');
    setStatusMsg('');
    try {
      await apiRequest('/api/historical/analyze', {
        method: 'POST',
        body: JSON.stringify({ language: user?.preferredLanguage || 'en' }),
      });
      setStatusMsg('Historical AI Business Report refreshed from verified records.');
      await loadSummary();
    } catch (err: any) {
      const msg = err?.message || 'Failed to run historical AI analysis.';
      setError(msg);
      reportError(err, 'historical_analyze', handleReanalyze);
    } finally {
      setAnalyzing(false);
    }
  };

  const insight = summaryData?.latestInsight || null;
  const s = summaryData?.summary;

  return (
    <div className="space-y-6">
      {/* Header & Strict Separation Notice */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-[#7C3AED]" />
            <span>Historical Data &amp; Business Analysis</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Upload previous bills, purchase invoices, stock registers, or monthly reports (PDF,
            Excel, CSV, or images). Historical records are stored separately from Today&apos;s Sales
            and Live Orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={documentTypeHint}
            onChange={(e) => setDocumentTypeHint(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="sales_report">Previous Monthly Sales Report</option>
            <option value="purchase_invoice">Wholesale Purchase Invoice</option>
            <option value="stock_register">Stock Register / Closing Stock</option>
            <option value="combined_ledger">Combined Sales &amp; Purchases Ledger</option>
          </select>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.xlsx,.xls,.csv,.txt,.png,.jpg,.jpeg,.webp"
            onChange={handleFileSelected}
            className="hidden"
          />

          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileUp className="w-4 h-4" />
            {uploading ? 'Extracting Data...' : 'Upload Historical File'}
          </button>

          <button
            type="button"
            onClick={loadSummary}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Pending Review & Verification Table */}
      {pendingUpload && (
        <section className="bg-white dark:bg-slate-900 border-2 border-[#7C3AED]/40 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#7C3AED]">
                Step 2: Review &amp; Verify Extracted Data ({pendingUpload.fileName})
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{pendingNote}</p>
            </div>
            <button
              type="button"
              onClick={addManualRow}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Row
            </button>
          </div>

          {duplicateWarning && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{duplicateWarning}</span>
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="p-2 font-medium">Type</th>
                  <th className="p-2 font-medium">Date</th>
                  <th className="p-2 font-medium">Month</th>
                  <th className="p-2 font-medium">Product Name</th>
                  <th className="p-2 font-medium">Category</th>
                  <th className="p-2 font-medium">Supplier</th>
                  <th className="p-2 font-medium text-right">Buy Qty</th>
                  <th className="p-2 font-medium text-right">Sell Qty</th>
                  <th className="p-2 font-medium text-right">Buy ₹</th>
                  <th className="p-2 font-medium text-right">Sell ₹</th>
                  <th className="p-2 font-medium text-right">Closing Stock</th>
                  <th className="p-2 font-medium text-right">Total ₹</th>
                  <th className="p-2 font-medium text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {reviewRows.map((row, idx) => (
                  <tr key={idx}>
                    <td className="p-1.5">
                      <select
                        value={row.recordType}
                        onChange={(e) =>
                          updateRowField(idx, 'recordType', e.target.value as any)
                        }
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="sale">Sale</option>
                        <option value="purchase">Purchase</option>
                        <option value="stock_snapshot">Stock</option>
                      </select>
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={row.txDate || ''}
                        onChange={(e) => updateRowField(idx, 'txDate', e.target.value)}
                        placeholder="YYYY-MM-DD"
                        className="w-24 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={row.monthKey || ''}
                        onChange={(e) => updateRowField(idx, 'monthKey', e.target.value)}
                        placeholder="YYYY-MM"
                        className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={row.productName}
                        onChange={(e) => updateRowField(idx, 'productName', e.target.value)}
                        className="w-40 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={row.categoryName || ''}
                        onChange={(e) => updateRowField(idx, 'categoryName', e.target.value)}
                        className="w-28 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        value={row.supplierName || ''}
                        onChange={(e) => updateRowField(idx, 'supplierName', e.target.value)}
                        className="w-28 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.purchaseQuantity}
                        onChange={(e) =>
                          updateRowField(idx, 'purchaseQuantity', Number(e.target.value))
                        }
                        className="w-16 px-2 py-1 text-right rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.sellingQuantity}
                        onChange={(e) =>
                          updateRowField(idx, 'sellingQuantity', Number(e.target.value))
                        }
                        className="w-16 px-2 py-1 text-right rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.purchasePrice}
                        onChange={(e) =>
                          updateRowField(idx, 'purchasePrice', Number(e.target.value))
                        }
                        className="w-20 px-2 py-1 text-right rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.sellingPrice}
                        onChange={(e) =>
                          updateRowField(idx, 'sellingPrice', Number(e.target.value))
                        }
                        className="w-20 px-2 py-1 text-right rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.stockAvailable}
                        onChange={(e) =>
                          updateRowField(idx, 'stockAvailable', Number(e.target.value))
                        }
                        className="w-16 px-2 py-1 text-right rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.totalAmount}
                        onChange={(e) =>
                          updateRowField(idx, 'totalAmount', Number(e.target.value))
                        }
                        className="w-24 px-2 py-1 text-right rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums font-semibold"
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                        title="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={syncStockToInventory}
                onChange={(e) => setSyncStockToInventory(e.target.checked)}
                className="rounded border-slate-300"
              />
              Also update live inventory stock counts from closing stock column (off by default)
            </label>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleDiscardUpload}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                Discard Upload
              </button>
              <button
                type="button"
                disabled={confirming}
                onClick={handleConfirmUpload}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {confirming ? 'Saving & Analyzing...' : 'Confirm & Save Verified Data'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Separated Historical Business KPIs */}
      {loading && !summaryData ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-24 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : s ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Historical Sales (Verified Separate)</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatINR(s.totalSalesAmount)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {s.totalUnitsSold} units sold across {s.confirmedUploadsCount} uploads
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Historical Purchases</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatINR(s.totalPurchasesAmount)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {s.totalUnitsPurchased} units purchased
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Verified Profit Estimate</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {s.verifiedEstimatedProfit !== null ? formatINR(s.verifiedEstimatedProfit) : 'Needs cost data'}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              Based on {s.rowsWithCostAndSellPrice} rows with both cost &amp; sell price
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Confirmed Historical Rows</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-[#7C3AED] dark:text-violet-400">
              {s.confirmedRowCount}
            </div>
            <div className="mt-1 text-xs text-slate-500">Strictly separated from live POS</div>
          </div>
        </div>
      ) : null}

      {/* Monthly Historical Chart + AI Business Recommendations */}
      {summaryData && summaryData.confirmedRowCount > 0 ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                Monthly Historical Sales vs. Purchases
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Aggregated strictly from confirmed uploaded bills and reports
              </p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summaryData.monthlyTotals}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="monthKey" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar
                      dataKey="salesTotal"
                      name="Historical Sales (INR)"
                      fill="#0EA5E9"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reducedMotion}
                    />
                    <Bar
                      dataKey="purchasesTotal"
                      name="Historical Purchases (INR)"
                      fill="#7C3AED"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reducedMotion}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Top Historical Products ({summaryData.productAggregates.length})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-64 overflow-y-auto tabular-nums">
                {summaryData.productAggregates.slice(0, 12).map((p) => (
                  <div key={p.productName} className="py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-white truncate">
                        {p.productName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Sold: {p.totalSoldQty} · Bought: {p.totalPurchasedQty} · Live Stock:{' '}
                        {p.currentLiveStock ?? 'Not tracked'}
                      </div>
                    </div>
                    <div className="text-right font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      {formatINR(p.salesRevenue)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Persisted AI Historical Business Report */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#7C3AED]" />
                  <span>AI Historical Business Analysis &amp; Restocking Plan</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Generated from your confirmed historical uploads and current live inventory levels.
                </p>
              </div>
              <button
                type="button"
                disabled={analyzing}
                onClick={handleReanalyze}
                className="px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {analyzing ? 'Analyzing...' : insight ? 'Re-run AI Analysis' : 'Run AI Analysis'}
              </button>
            </div>

            {insight ? (
              <div className="space-y-5 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* A. Products to Buy */}
                  <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 space-y-2.5">
                    <div className="font-bold text-emerald-800 dark:text-emerald-300">
                      A. Products to Buy
                    </div>
                    {insight.productsToBuy.length === 0 ? (
                      <p className="text-slate-500">No urgent restock items flagged.</p>
                    ) : (
                      insight.productsToBuy.map((item, idx) => (
                        <div key={idx} className="pt-2 border-t border-emerald-200/70 dark:border-emerald-900/50 first:border-t-0 first:pt-0">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {item.productName} · <span className="uppercase">{item.priority}</span>
                          </div>
                          <div className="text-emerald-700 dark:text-emerald-400 font-medium">
                            Recommended: {item.recommendedQuantity}
                          </div>
                          <p className="text-slate-600 dark:text-slate-300 mt-0.5">{item.reason}</p>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Data: {item.supportingData}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* B. Products Not to Buy */}
                  <div className="p-4 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 space-y-2.5">
                    <div className="font-bold text-rose-800 dark:text-rose-300">
                      B. Products Not to Buy
                    </div>
                    {insight.productsNotToBuy.length === 0 ? (
                      <p className="text-slate-500">No overstocked or unprofitable items detected.</p>
                    ) : (
                      insight.productsNotToBuy.map((item, idx) => (
                        <div key={idx} className="pt-2 border-t border-rose-200/70 dark:border-rose-900/50 first:border-t-0 first:pt-0">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {item.productName} ({item.riskType})
                          </div>
                          <p className="text-slate-600 dark:text-slate-300 mt-0.5">{item.reason}</p>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Data: {item.supportingData}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* C. Products to Monitor */}
                  <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 space-y-2.5">
                    <div className="font-bold text-amber-800 dark:text-amber-300">
                      C. Products to Monitor
                    </div>
                    {insight.productsToMonitor.length === 0 ? (
                      <p className="text-slate-500">No borderline items flagged for watch.</p>
                    ) : (
                      insight.productsToMonitor.map((item, idx) => (
                        <div key={idx} className="pt-2 border-t border-amber-200/70 dark:border-amber-900/50 first:border-t-0 first:pt-0">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {item.productName}
                          </div>
                          <div className="text-amber-700 dark:text-amber-400 font-medium">
                            Signal: {item.watchSignal}
                          </div>
                          <p className="text-slate-600 dark:text-slate-300 mt-0.5">{item.reason}</p>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Data: {item.supportingData}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* D. Business Insights */}
                <div className="p-4 rounded-xl bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="font-bold text-slate-900 dark:text-white">D. Business Insights</div>
                  <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                    {insight.businessInsights.summary}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Previous Monthly Sales
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">
                        {insight.businessInsights.previousMonthlySalesSummary}
                      </p>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Best-Selling Products
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">
                        {insight.businessInsights.bestSellingProductsSummary}
                      </p>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Slow-Moving Products
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">
                        {insight.businessInsights.slowMovingProductsSummary}
                      </p>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Purchase Trends &amp; Inventory Movement
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">
                        {insight.businessInsights.purchaseTrendsSummary}{' '}
                        {insight.businessInsights.inventoryMovementSummary}
                      </p>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Profit Estimates
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">
                        {insight.businessInsights.profitEstimateSummary}
                      </p>
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Future Stock Requirements
                      </div>
                      <ul className="list-disc pl-4 text-slate-600 dark:text-slate-300 space-y-0.5">
                        {insight.businessInsights.futureStockRequirements.map((req, i) => (
                          <li key={i}>{req}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {insight.businessInsights.verifiedVsEstimatedNote}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Click &ldquo;Run AI Analysis&rdquo; to generate buying, avoidance, and monitoring
                recommendations from your confirmed historical data.
              </p>
            )}
          </section>
        </>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            No Confirmed Historical Uploads Yet
          </div>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Upload previous bills, Excel/CSV spreadsheets, purchase invoices, or stock registers above.
            You will be able to review and verify every extracted row before saving.
          </p>
        </div>
      )}

      {/* Upload History Table */}
      {summaryData && summaryData.uploads.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Historical Upload Ledger ({summaryData.uploads.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">File Name</th>
                  <th className="px-4 py-3 font-medium">Format / Type</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Rows</th>
                  <th className="px-4 py-3 font-medium">Uploaded</th>
                  <th className="px-4 py-3 font-medium text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {summaryData.uploads.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                      {u.fileName}
                    </td>
                    <td className="px-4 py-2.5 uppercase">
                      {u.fileType} · {u.documentType}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`font-semibold ${
                          u.status === 'confirmed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : u.status === 'discarded'
                            ? 'text-slate-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {u.confirmedRowCount || u.rawRowCount}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">{formatDateTime(u.createdAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleInspectUpload(u.id)}
                        className="text-sky-700 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                      >
                        View Rows
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Inspected Upload Rows Modal */}
      {inspectedUpload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {inspectedUpload.upload.fileName} ({inspectedUpload.rows.length} rows)
                </h3>
                <p className="text-xs text-slate-500">
                  Status: {inspectedUpload.upload.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedUpload(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="overflow-auto flex-1 border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="p-2">Type</th>
                    <th className="p-2">Date</th>
                    <th className="p-2">Product</th>
                    <th className="p-2 text-right">Buy Qty</th>
                    <th className="p-2 text-right">Sell Qty</th>
                    <th className="p-2 text-right">Total ₹</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                  {inspectedUpload.rows.map((r, i) => (
                    <tr key={i}>
                      <td className="p-2 capitalize">{r.recordType}</td>
                      <td className="p-2">{r.txDate || r.monthKey || '—'}</td>
                      <td className="p-2 font-medium">{r.productName}</td>
                      <td className="p-2 text-right">{r.purchaseQuantity}</td>
                      <td className="p-2 text-right">{r.sellingQuantity}</td>
                      <td className="p-2 text-right font-semibold">{formatINR(r.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
