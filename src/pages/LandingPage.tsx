import React, { useEffect, useState } from 'react';
import { ArrowRight, Mic, ShieldCheck, Store, TrendingUp } from 'lucide-react';
import { ThreeKiranaScene } from '../components/ThreeKiranaScene';

interface LandingPageProps {
  onNavigateLogin: () => void;
  onNavigateRegister: () => void;
}

interface PublicProfileResponse {
  displayName: string;
  title: string;
  biography: string;
  founderDescription: string;
  photoDataUrl: string;
  tagline: string;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigateLogin,
  onNavigateRegister,
}) => {
  const [founderInfo, setFounderInfo] = useState<PublicProfileResponse | null>(null);

  useEffect(() => {
    fetch('/api/public/founder-profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setFounderInfo(d);
      })
      .catch(() => {});
  }, []);

  const tagline = founderInfo?.tagline || 'Speak Naturally. Manage Smartly. Grow Your Business.';
  const founderName = founderInfo?.displayName || 'Sai Krish (KSAI)';
  const founderTitle = founderInfo?.title || 'Founder & Chief Architect, KSAI';
  const founderBio =
    founderInfo?.biography ||
    '“Shopkeepers shouldn’t have to struggle with complex accounting software after a 14-hour workday. With KSAI, speaking a single sentence updates inventory, logs GST invoices, tracks customer credit, and surfaces real profit numbers instantly.”';
  const founderPhoto =
    founderInfo?.photoDataUrl || '/src/assets/images/founder_sai_krish_1795530868622.jpg';

  return (
    <div className="min-h-screen bg-[#F4F8FC] dark:bg-[#071120] text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0B172A]/95 border-b border-slate-200 dark:border-slate-800 px-6 py-3.5 flex items-center justify-between gap-8">
        <a
          href="#top"
          className="text-lg font-bold tracking-tight text-[#0B1F3A] dark:text-white whitespace-nowrap shrink-0 font-display"
        >
          KSAI Voice Kirana
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          <a
            href="#capabilities"
            className="hover:text-[#0B1F3A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Capabilities
          </a>
          <a
            href="#languages"
            className="hover:text-[#0B1F3A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Languages
          </a>
          <a
            href="#founder"
            className="hover:text-[#0B1F3A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Founder
          </a>
          <button
            type="button"
            onClick={onNavigateRegister}
            className="hover:text-[#0B1F3A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Register
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onNavigateLogin}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </header>

      {/* Full-Bleed 3D Interactive Hero Viewport */}
      <section id="top" className="relative w-full h-[calc(100vh-61px)] min-h-[580px] overflow-hidden">
        <ThreeKiranaScene mode="hero" shopName="KSAI Smart Kirana" todaySales={24850} />

        <div className="pointer-events-none absolute top-6 left-6 sm:top-10 sm:left-10 z-10 max-w-lg">
          <div className="pointer-events-auto bg-white/95 dark:bg-[#0B1F3A]/95 border border-slate-200 dark:border-slate-700 rounded-2xl p-6 shadow-lg">
            <p className="text-xs font-medium text-sky-700 dark:text-sky-300 mb-2">{tagline}</p>
            <h1
              className="font-bold tracking-tight text-[#0B1F3A] dark:text-white leading-tight"
              style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.75rem)', textWrap: 'balance' }}
            >
              Run Your Kirana Store by Voice
            </h1>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Record bills, scan products with camera AI, analyze weekly & monthly profits, manage
              customer udhaar credit, and talk in Telugu, Hindi, English, Kannada, or Tamil.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onNavigateRegister}
                className="px-5 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Create Shop Account</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onNavigateLogin}
                className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Dashboard
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section id="capabilities" className="max-w-6xl mx-auto px-6 py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Built for Indian Retail Operations
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0B1F3A] dark:text-white">
            One Intelligent Platform for Voice Billing, Camera Stock Scan & Business Analysis
          </h2>
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ksai-card-hover">
            <Mic className="w-5 h-5 text-[#7C3AED]" />
            <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
              01. Sweet Voice AI & Help
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Natural greeting, male/female voice customization, and spoken AI troubleshooting
              whenever any error happens.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ksai-card-hover">
            <Store className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
              02. Camera Scanner & Stock
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Capture product photos or barcodes to extract product name, brand, pack weight, and
              price before saving to inventory.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ksai-card-hover">
            <TrendingUp className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
              03. Weekly & Monthly BI
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Track best-sellers, slow-moving items, net profit margins, customer udhaar, and ask
              grounded AI questions.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ksai-card-hover">
            <ShieldCheck className="w-5 h-5 text-[#0B1F3A] dark:text-sky-300" />
            <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
              04. Cashier RBAC & Isolation
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Every shopkeeper’s data is strictly isolated. Assign cashier permissions with discount
              caps and full activity auditing.
            </p>
          </div>
        </div>
      </section>

      {/* Multilingual Voice Section + Kirana Owner Photo */}
      <section id="languages" className="bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 py-20">
        <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-2 gap-12 items-stretch">
          <div className="flex flex-col justify-between space-y-6">
            <div>
              <p className="text-xs font-medium text-[#7C3AED]">Multilingual Voice Understanding</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0B1F3A] dark:text-white">
                Speak in Your Regional Language or Mixed Hinglish & Tenglish
              </h2>
              <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                KSAI combines browser speech recognition with Gemini intelligence so shopkeepers can
                manage accounts hands-free during busy morning and evening rush hours.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
              {[
                { lang: 'Telugu · తెలుగు', sample: '"ఈరోజు సేల్స్ ఎంత అయింది?"' },
                { lang: 'Hindi · हिन्दी', sample: '"200 रुपये ट्रांसपोर्ट खर्च जोड़ो"' },
                { lang: 'English · India', sample: '"Which items are low in stock?"' },
                { lang: 'Kannada · ಕನ್ನಡ', sample: '"ಇಂದಿನ ಲಾಭ ಎಷ್ಟು?"' },
                { lang: 'Tamil · தமிழ்', sample: '"20 பிஸ்கட் பாக்கெட் சேர்"' },
                { lang: 'Malayalam · മലയാളം', sample: '"ഇന്നത്തെ വിൽപ്പന എത്ര?"' },
              ].map((item) => (
                <div
                  key={item.lang}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F4F8FC] dark:bg-[#071120]"
                >
                  <div className="font-semibold text-xs text-[#0B1F3A] dark:text-sky-300">
                    {item.lang}
                  </div>
                  <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {item.sample}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800">
            <img
              src="/src/assets/images/landing_kirana_owner_1795530867013.jpg"
              alt="Indian kirana store owner managing counter inventory"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover min-h-[340px]"
            />
          </div>
        </div>
      </section>

      {/* Founder Section */}
      <section id="founder" className="max-w-5xl mx-auto px-6 py-20">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-10 flex flex-col md:flex-row items-center gap-8">
          <div className="w-32 h-32 rounded-2xl overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-100">
            <img
              src={founderPhoto}
              alt={`${founderName}, Founder of KSAI`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex-1">
            <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
              {founderName} · {founderTitle}
            </p>
            <h2 className="mt-1.5 text-2xl font-bold text-[#0B1F3A] dark:text-white">
              Built to Give Every Neighborhood Kirana Shopkeeper Enterprise-Grade Clarity
            </h2>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {founderBio}
            </p>
            {founderInfo?.founderDescription && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {founderInfo.founderDescription}
              </p>
            )}
            <div className="mt-5">
              <button
                type="button"
                onClick={onNavigateRegister}
                className="px-5 py-2.5 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Register Your Kirana Store
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-8 px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div>
            KSAI Voice Kirana Shop AI Assistant · Founded by {founderName} · {tagline}
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onNavigateLogin}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onNavigateRegister}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Register Shop
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
