import React from 'react';
import { Boxes, FileSpreadsheet, ShoppingBag, Store } from 'lucide-react';
import { formatINR } from '../lib/format';

interface KiranaShop3DShowcaseProps {
  shopName: string;
  shopCode?: string | null;
  ownerName?: string | null;
  todaySales: number;
  totalOrders: number;
  totalProducts: number;
  reducedMotion?: boolean;
  onOpenPos: () => void;
  onOpenInventory: () => void;
  onOpenHistorical: () => void;
}

export const KiranaShop3DShowcase: React.FC<KiranaShop3DShowcaseProps> = ({
  shopName,
  shopCode,
  ownerName,
  todaySales,
  totalOrders,
  totalProducts,
  reducedMotion = false,
  onOpenPos,
  onOpenInventory,
  onOpenHistorical,
}) => {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-[#0B1F3A] via-[#122D54] to-[#1A3F6E] text-white p-5 sm:p-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left: Storefront Identity & Actions */}
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-medium text-sky-300">
            <Store className="w-4 h-4 shrink-0" />
            <span>Interactive 3D Kirana Storefront</span>
            {shopCode && (
              <span className="font-mono text-sky-200 bg-slate-900/50 border border-sky-400/30 px-2 py-0.5 rounded">
                {shopCode}
              </span>
            )}
          </div>

          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white font-display">
              {shopName || 'KSAI Smart Kirana'}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-300">
              {ownerName ? `Managed by ${ownerName} · ` : ''}
              Live counter, verified stock tracking, and historical ledger insights in one workspace.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5">
              <div className="text-[11px] text-sky-200">Today&apos;s Sales</div>
              <div className="mt-0.5 text-base sm:text-lg font-bold tabular-nums text-white">
                {formatINR(todaySales)}
              </div>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5">
              <div className="text-[11px] text-sky-200">Total Orders</div>
              <div className="mt-0.5 text-base sm:text-lg font-bold tabular-nums text-white">
                {totalOrders}
              </div>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2.5">
              <div className="text-[11px] text-sky-200">Total Products</div>
              <div className="mt-0.5 text-base sm:text-lg font-bold tabular-nums text-white">
                {totalProducts}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenPos}
              className="px-3.5 py-2 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              New POS Bill
            </button>
            <button
              type="button"
              onClick={onOpenInventory}
              className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Boxes className="w-3.5 h-3.5" />
              Inventory & Purchases
            </button>
            <button
              type="button"
              onClick={onOpenHistorical}
              className="px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Historical Data
            </button>
          </div>
        </div>

        {/* Right: 3D Perspective Kirana Storefront & Animated Shopkeeper Scene */}
        <div className="lg:col-span-6 flex justify-center">
          <div className="relative w-full max-w-md rounded-2xl border border-sky-300/25 bg-gradient-to-b from-sky-950/60 to-slate-950/80 p-4 shadow-xl">
            {/* Backlit Overhead Shop Signboard */}
            <div className="mx-auto max-w-[300px] rounded-lg bg-amber-400 text-slate-950 px-3 py-1.5 text-center shadow-md border-2 border-amber-200">
              <div className="text-[11px] font-extrabold tracking-wide uppercase truncate">
                {shopName || 'KSAI KIRANA STORE'}
              </div>
              <div className="text-[9px] font-mono font-semibold text-slate-800">
                {shopCode || 'KSAI-SHOP'} · FRESH GROCERIES &amp; DAILY NEEDS
              </div>
            </div>

            {/* 3D Striped Awning */}
            <div
              className={`mx-auto mt-1.5 h-6 max-w-[340px] rounded-t-md shadow-md ${
                !reducedMotion ? 'ksai-awning-float' : ''
              }`}
              style={{
                backgroundImage:
                  'repeating-linear-gradient(90deg, #ef4444 0px, #ef4444 22px, #ffffff 22px, #ffffff 44px)',
                borderBottom: '3px solid #991b1b',
              }}
            />

            {/* Interior 3D Shelves, Products & Animated Waving Shopkeeper SVG */}
            <div className="relative mt-1 rounded-b-xl bg-gradient-to-b from-slate-800/95 to-slate-900 border border-slate-700/80 px-3 pt-3 pb-2 overflow-hidden">
              <svg
                viewBox="0 0 380 185"
                className="w-full h-auto block"
                role="img"
                aria-label="Animated 3D Kirana shopkeeper standing behind counter with stocked shelves"
              >
                {/* Left Shelf Unit */}
                <rect x="10" y="14" width="112" height="108" rx="4" fill="#1e293b" stroke="#475569" strokeWidth="2" />
                <line x1="12" y1="50" x2="120" y2="50" stroke="#92400e" strokeWidth="4" />
                <line x1="12" y1="86" x2="120" y2="86" stroke="#92400e" strokeWidth="4" />
                {/* Oil Tins & Spice Jars */}
                <rect x="20" y="24" width="18" height="24" rx="2" fill="#f59e0b" />
                <rect x="43" y="24" width="18" height="24" rx="2" fill="#eab308" />
                <circle cx="76" cy="36" r="9" fill="#ef4444" />
                <circle cx="99" cy="36" r="9" fill="#22c55e" />
                {/* Biscuit Packs & Dal Bags */}
                <rect x="18" y="60" width="24" height="24" rx="2" fill="#dc2626" />
                <rect x="48" y="60" width="24" height="24" rx="2" fill="#2563eb" />
                <rect x="78" y="60" width="32" height="24" rx="3" fill="#f97316" />
                {/* Rice Sacks Bottom */}
                <ellipse cx="38" cy="106" rx="18" ry="12" fill="#f8fafc" stroke="#cbd5e1" />
                <ellipse cx="82" cy="106" rx="20" ry="12" fill="#e2e8f0" stroke="#94a3b8" />

                {/* Right Shelf Unit */}
                <rect x="258" y="14" width="112" height="108" rx="4" fill="#1e293b" stroke="#475569" strokeWidth="2" />
                <line x1="260" y1="50" x2="368" y2="50" stroke="#92400e" strokeWidth="4" />
                <line x1="260" y1="86" x2="368" y2="86" stroke="#92400e" strokeWidth="4" />
                <rect x="268" y="22" width="16" height="26" rx="2" fill="#38bdf8" />
                <rect x="290" y="22" width="16" height="26" rx="2" fill="#0ea5e9" />
                <rect x="312" y="26" width="20" height="22" rx="2" fill="#a855f7" />
                <rect x="338" y="24" width="22" height="24" rx="2" fill="#10b981" />
                <rect x="268" y="62" width="28" height="22" rx="2" fill="#facc15" />
                <rect x="302" y="62" width="26" height="22" rx="2" fill="#fb7185" />
                <rect x="334" y="62" width="26" height="22" rx="2" fill="#34d399" />
                <ellipse cx="290" cy="106" rx="18" ry="12" fill="#fef3c7" stroke="#f59e0b" />
                <ellipse cx="336" cy="106" rx="19" ry="12" fill="#f8fafc" stroke="#cbd5e1" />

                {/* Friendly Waving Kirana Shopkeeper Behind Counter */}
                <g className={!reducedMotion ? 'ksai-shopkeeper-bob' : ''}>
                  {/* Waving Left/Right Arm */}
                  <g className={!reducedMotion ? 'ksai-shopkeeper-wave' : ''}>
                    <path
                      d="M214 96 L236 72"
                      stroke="#f59e0b"
                      strokeWidth="11"
                      strokeLinecap="round"
                    />
                    <circle cx="239" cy="68" r="7" fill="#d99b66" />
                  </g>
                  {/* Torso & Kirana Apron */}
                  <rect x="166" y="84" width="48" height="44" rx="10" fill="#0ea5e9" />
                  <rect x="174" y="90" width="32" height="36" rx="4" fill="#f8fafc" />
                  {/* Other Arm on Counter */}
                  <path
                    d="M166 96 L150 116"
                    stroke="#0284c7"
                    strokeWidth="10"
                    strokeLinecap="round"
                  />
                  {/* Head, Smile & Hair */}
                  <circle cx="190" cy="62" r="20" fill="#d99b66" />
                  <path d="M170 58 C170 40, 210 40, 210 58 Z" fill="#1e293b" />
                  <circle cx="183" cy="61" r="2.3" fill="#0f172a" />
                  <circle cx="197" cy="61" r="2.3" fill="#0f172a" />
                  <path
                    d="M182 69 Q190 76 198 69"
                    fill="none"
                    stroke="#7c2d12"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </g>

                {/* Front Wooden & Granite Counter */}
                <rect x="64" y="122" width="252" height="10" rx="3" fill="#334155" />
                <rect x="70" y="132" width="240" height="46" rx="4" fill="#7c4a2d" stroke="#92400e" strokeWidth="2" />
                {/* Counter POS Terminal */}
                <rect x="108" y="98" width="36" height="24" rx="3" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
                <rect x="113" y="102" width="26" height="14" rx="1.5" fill="#38bdf8" opacity="0.85" />
                {/* Brass Scale */}
                <line x1="258" y1="122" x2="258" y2="98" stroke="#f59e0b" strokeWidth="3" />
                <line x1="242" y1="100" x2="274" y2="100" stroke="#f59e0b" strokeWidth="2.5" />
                <path d="M237 110 Q242 116 247 110 Z" fill="#fbbf24" />
                <path d="M269 110 Q274 116 279 110 Z" fill="#fbbf24" />

                {/* Floor Shadow */}
                <rect x="18" y="176" width="344" height="6" rx="3" fill="#020617" opacity="0.6" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
