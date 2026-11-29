import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, ScanBarcode, Upload, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useVoice } from '../context/VoiceContext';

interface ScanExtraction {
  productName: string;
  brand: string;
  packagingDetails: string;
  suggestedCategory: string;
  suggestedUnit: string;
  detectedBarcodeText: string;
  notes: string;
}

interface ScannedImageItem {
  id: number;
  detectedBarcode: string | null;
  extractedName: string | null;
  extractedBrand: string | null;
  packagingDetails: string | null;
  suggestedCategory: string | null;
  suggestedUnit: string | null;
  confirmedAdded: boolean;
  imageDataUrl: string;
  createdAt: string;
}

export const CameraScannerPage: React.FC = () => {
  const { reportError, speak, settings: voiceSettings } = useVoice();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [detectedBarcode, setDetectedBarcode] = useState('');
  const [barcodeSupported] = useState(() => typeof window !== 'undefined' && 'BarcodeDetector' in window);
  const [analyzing, setAnalyzing] = useState(false);
  const [scanId, setScanId] = useState<number | null>(null);
  const [extractionNotes, setExtractionNotes] = useState('');
  const [history, setHistory] = useState<ScannedImageItem[]>([]);

  // Editable confirmation form (advisory only until user confirms)
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [categoryName, setCategoryName] = useState('General');
  const [unit, setUnit] = useState('pcs');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [minStockLevel, setMinStockLevel] = useState('5');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const loadHistory = useCallback(async () => {
    try {
      const rows = await apiRequest<ScannedImageItem[]>('/api/products/scanned-images');
      setHistory(rows);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [loadHistory]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not supported in this browser. Please upload a product photo.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err) {
      reportError(err, 'camera_permission', startCamera);
    }
  };

  const detectBarcodeFromCanvas = async (canvas: HTMLCanvasElement): Promise<string> => {
    try {
      const Detector = (window as any).BarcodeDetector;
      if (!Detector) return '';
      const detector = new Detector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'],
      });
      const found = await detector.detect(canvas);
      return found?.[0]?.rawValue || '';
    } catch {
      return '';
    }
  };

  const analyzeImageDataUrl = async (dataUrl: string, barcodeHint = '') => {
    setAnalyzing(true);
    setStatusMsg('');
    try {
      const res = await apiRequest<{ record: { id: number }; extraction: ScanExtraction }>(
        '/api/products/scan-image',
        {
          method: 'POST',
          body: JSON.stringify({ imageDataUrl: dataUrl, barcode: barcodeHint }),
        }
      );
      setScanId(res.record.id);
      const ext = res.extraction;
      const combinedName = [ext.brand, ext.productName, ext.packagingDetails]
        .filter(Boolean)
        .join(' ')
        .trim();
      setName(combinedName || ext.productName || '');
      setSku(barcodeHint || ext.detectedBarcodeText || `SCAN-${Date.now().toString().slice(-5)}`);
      setDetectedBarcode(barcodeHint || ext.detectedBarcodeText || '');
      setCategoryName(ext.suggestedCategory || 'General');
      setUnit(ext.suggestedUnit || 'pcs');
      setExtractionNotes(ext.notes || '');
      await loadHistory();

      if (voiceSettings.assistantVoiceEnabled && !voiceSettings.muted && ext.productName) {
        speak(`Detected ${ext.productName}. Please confirm price and stock quantity before saving.`);
      }
    } catch (err) {
      reportError(err, 'image_upload', () => analyzeImageDataUrl(dataUrl, barcodeHint));
    } finally {
      setAnalyzing(false);
    }
  };

  const captureFromCamera = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    const maxW = 960;
    const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
    canvas.width = Math.round((video.videoWidth || 640) * scale);
    canvas.height = Math.round((video.videoHeight || 480) * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const barcode = await detectBarcodeFromCanvas(canvas);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setPreviewDataUrl(dataUrl);
    stopCamera();
    await analyzeImageDataUrl(dataUrl, barcode);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reportError('Unsupported file format. Please choose a JPEG, PNG, or WebP photo.', 'image_upload');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      reportError('Image is larger than 2 MB. Please upload a smaller product image.', 'image_upload');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setPreviewDataUrl(dataUrl);

      // Run client BarcodeDetector if available via ImageBitmap
      let barcode = '';
      if (barcodeSupported && 'createImageBitmap' in window) {
        try {
          const bmp = await createImageBitmap(file);
          const canvas = document.createElement('canvas');
          canvas.width = bmp.width;
          canvas.height = bmp.height;
          canvas.getContext('2d')?.drawImage(bmp, 0, 0);
          barcode = await detectBarcodeFromCanvas(canvas);
        } catch {
          // fallback to Gemini OCR
        }
      }
      await analyzeImageDataUrl(dataUrl, barcode);
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmAddToInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg('');
    try {
      const created = await apiRequest<{ id: number; name: string }>('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          name,
          sku,
          categoryName,
          unit,
          purchasePrice: Number(purchasePrice) || 0,
          sellingPrice: Number(sellingPrice),
          quantity: Number(quantity),
          minStockLevel: Number(minStockLevel) || 5,
        }),
      });
      if (scanId) {
        await apiRequest(`/api/products/scan-image/${scanId}/confirm`, {
          method: 'POST',
          body: JSON.stringify({ productId: created.id }),
        });
      }
      setStatusMsg(`Confirmed and added "${created.name}" to your shop inventory.`);
      setPreviewDataUrl('');
      setName('');
      setPurchasePrice('');
      setSellingPrice('');
      setScanId(null);
      await loadHistory();
    } catch (err) {
      reportError(err, 'inventory_add');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Camera & Upload Capture */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-sky-600" />
                Product & Barcode Camera Scanner
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scan a product package or barcode; review and confirm prices before saving.
              </p>
            </div>
          </div>

          {!barcodeSupported && (
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <ScanBarcode className="w-4 h-4 text-sky-600 shrink-0" />
              <span>
                Native browser BarcodeDetector is unavailable in this browser; KSAI Vision AI will
                still read printed barcode digits and package labels from your photo.
              </span>
            </div>
          )}

          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-[#F4F8FC] dark:bg-[#071120] overflow-hidden min-h-[260px] flex items-center justify-center relative">
            {cameraActive ? (
              <div className="w-full h-full relative">
                <video ref={videoRef} autoPlay playsInline muted className="w-full max-h-80 object-cover" />
                <div className="p-3 flex justify-center gap-2 bg-slate-950/75">
                  <button
                    type="button"
                    onClick={captureFromCamera}
                    className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Capture & Analyze
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-3 py-2 rounded-lg bg-slate-800 text-white text-xs cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : previewDataUrl ? (
              <img src={previewDataUrl} alt="Captured product" className="max-h-80 object-contain" />
            ) : (
              <div className="text-center p-6 space-y-3">
                <Camera className="w-10 h-10 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Use your device camera or upload a JPEG, PNG, or WebP photo (max 2 MB).
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={cameraActive ? stopCamera : startCamera}
              className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              {cameraActive ? 'Close Camera' : 'Open Camera'}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Product Photo
            </button>
          </div>

          {analyzing && (
            <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-xs text-sky-800 dark:text-sky-200">
              Analyzing product label & barcode with KSAI Vision AI...
            </div>
          )}
        </div>

        {/* Right: Editable Confirmation Form */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Confirm Scanned Product Details
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            AI suggestions never alter inventory automatically. Verify prices & stock below.
          </p>

          {statusMsg && (
            <div className="mt-3 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {extractionNotes && (
            <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
              AI Note: {extractionNotes}
              {detectedBarcode ? ` · Barcode: ${detectedBarcode}` : ''}
            </div>
          )}

          <form onSubmit={handleConfirmAddToInventory} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Product Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Aashirvaad Atta 5kg"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Barcode / SKU</label>
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="EAN/UPC or SKU"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Category</label>
                <input
                  type="text"
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Unit</label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="pcs, kg, pack, litre"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Purchase ₹ *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Selling ₹ *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Stock Qty *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Min Stock</label>
                <input
                  type="number"
                  min="0"
                  value={minStockLevel}
                  onChange={(e) => setMinStockLevel(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="px-4 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Adding...' : 'Confirm & Save to Inventory'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Recent Scanned History */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
          Recent Scanned Products
        </h3>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No product scans recorded yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {history.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-[#F4F8FC] dark:bg-[#071120] text-xs"
              >
                <img
                  src={item.imageDataUrl}
                  alt={item.extractedName || 'Scanned product'}
                  className="w-full h-32 object-cover bg-slate-100 dark:bg-slate-800"
                />
                <div className="p-3 space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {item.extractedName || 'Unidentified item'}
                  </div>
                  <div className="text-slate-500 truncate">
                    {item.suggestedCategory} · {item.detectedBarcode || 'No barcode'}
                  </div>
                  <div className="flex items-center justify-between pt-1 text-[11px]">
                    <span
                      className={
                        item.confirmedAdded
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : 'text-amber-600 dark:text-amber-400'
                      }
                    >
                      {item.confirmedAdded ? 'Added to Stock' : 'Draft Scan'}
                    </span>
                    <span className="text-slate-400">{formatDateTime(item.createdAt)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
