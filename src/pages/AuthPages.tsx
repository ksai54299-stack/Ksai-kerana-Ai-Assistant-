import React, { useEffect, useState } from 'react';
import { ArrowLeft, HelpCircle, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';
import { apiRequest } from '../lib/api';

interface AuthPagesProps {
  mode: 'login' | 'register';
  onSwitchMode: (mode: 'login' | 'register') => void;
  onBackLanding: () => void;
}

export const AuthPages: React.FC<AuthPagesProps> = ({
  mode,
  onSwitchMode,
  onBackLanding,
}) => {
  const { loginWithEmail, registerShopkeeper, loginWithGoogle, claimFounderAdmin } = useAuth();
  const { reportError } = useVoice();

  const DEFAULT_CATEGORIES = [
    'Grains & Rice',
    'Cooking Oil & Ghee',
    'Spices & Pulses',
    'Biscuits & Snacks',
    'Beverages & Dairy',
    'Personal Care & Soap',
    'Household & Cleaning',
  ];

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Registration state (12 fields)
  const [fullName, setFullName] = useState('');
  const [shopName, setShopName] = useState('');
  const [mobile, setMobile] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [villageTownCity, setVillageTownCity] = useState('');
  const [shopCategory, setShopCategory] = useState('General Kirana & Provision Store');
  const [openingDate, setOpeningDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [workingHours, setWorkingHours] = useState('7:00 AM - 10:00 PM');
  const [availableCategories, setAvailableCategories] = useState<string[]>([
    'Grains & Rice',
    'Cooking Oil & Ghee',
    'Spices & Pulses',
    'Biscuits & Snacks',
    'Beverages & Dairy',
  ]);
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [initialInventory, setInitialInventory] = useState<
    Array<{
      name: string;
      categoryName: string;
      unit: string;
      purchasePrice: string;
      sellingPrice: string;
      quantity: string;
      minStockLevel: string;
    }>
  >([
    {
      name: '',
      categoryName: 'Grains & Rice',
      unit: 'kg',
      purchasePrice: '',
      sellingPrice: '',
      quantity: '',
      minStockLevel: '5',
    },
  ]);
  const [approxMonthlySales, setApproxMonthlySales] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Forgot password & Founder Admin setup modal
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');

  const [showFounderSetup, setShowFounderSetup] = useState(false);
  const [founderStatus, setFounderStatus] = useState<{
    hasFounder: boolean;
    envPasscodeConfigured: boolean;
  } | null>(null);
  const [founderPasscode, setFounderPasscode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/api/auth/founder-status')
      .then((res) => setFounderStatus(res))
      .catch(() => {});
  }, []);

  const toggleCategory = (cat: string) => {
    setAvailableCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const addCustomCategory = () => {
    const clean = customCategoryInput.trim();
    if (!clean) return;
    if (!availableCategories.includes(clean)) {
      setAvailableCategories((prev) => [...prev, clean]);
    }
    setCustomCategoryInput('');
  };

  const addInventoryRow = () => {
    setInitialInventory((prev) => [
      ...prev,
      {
        name: '',
        categoryName: availableCategories[0] || 'General',
        unit: 'pcs',
        purchasePrice: '',
        sellingPrice: '',
        quantity: '',
        minStockLevel: '5',
      },
    ]);
  };

  const removeInventoryRow = (idx: number) => {
    setInitialInventory((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await loginWithEmail(identifier, password, rememberMe);
    } catch (err: any) {
      const msg = err?.message || 'Unable to sign in.';
      setError(msg);
      if (!navigator.onLine || msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
        reportError(msg, 'login', () => handleLogin(e));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    const cleanInventory = initialInventory
      .filter((row) => row.name.trim().length > 0)
      .map((row) => ({
        name: row.name.trim(),
        categoryName: row.categoryName.trim() || 'General',
        unit: row.unit.trim() || 'pcs',
        purchasePrice: Number(row.purchasePrice) || 0,
        sellingPrice: Number(row.sellingPrice) || Number(row.purchasePrice) || 1,
        quantity: Math.max(0, Number(row.quantity) || 0),
        minStockLevel: Math.max(0, Number(row.minStockLevel) || 5),
      }));

    setSubmitting(true);
    try {
      await registerShopkeeper({
        fullName,
        shopName,
        mobile,
        email: regEmail.trim() || undefined,
        shopAddress,
        villageTownCity,
        shopCategory,
        openingDate,
        workingHours,
        availableCategories,
        initialInventory: cleanInventory,
        approxMonthlySales: approxMonthlySales ? Number(approxMonthlySales) : undefined,
        password,
      });
    } catch (err: any) {
      setError(err?.message || 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err: any) {
      setError(err?.message || 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMessage('');
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail }),
      });
      setForgotMessage(res.message);
    } catch (err: any) {
      setForgotMessage(err?.message || 'Unable to process request.');
    }
  };

  const handleFounderClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await claimFounderAdmin({
        fullName: fullName || 'Sai Krish (KSAI)',
        email: identifier,
        password,
        passcode: founderPasscode || undefined,
      });
    } catch (err: any) {
      setError(err?.message || 'Founder admin setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F8FC] dark:bg-[#071120] flex flex-col justify-center py-10 px-4 sm:px-6">
      <div className={`${mode === 'register' && !showFounderSetup ? 'max-w-3xl' : 'max-w-md'} w-full mx-auto`}>
        <button
          type="button"
          onClick={onBackLanding}
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to KSAI Home
        </button>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 shadow-sm">
          <div className="mb-6">
            <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">
              KSAI Voice Kirana Shop AI Assistant
            </div>
            <h1 className="mt-1 text-2xl font-bold text-[#0B1F3A] dark:text-white">
              {showFounderSetup
                ? 'Founder Admin Setup'
                : mode === 'login'
                ? 'Sign In to Your Shop'
                : 'New Kirana Shopkeeper Registration'}
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {showFounderSetup
                ? 'Configure secure Founder Admin access for Sai Krish (KSAI).'
                : mode === 'login'
                ? 'Sign in with your registered mobile number or email address.'
                : 'Complete your shop profile & initial stock. New shops start with ₹0 live sales and a unique Shop ID.'}
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => reportError(error, mode)}
                className="inline-flex items-center gap-1 text-red-800 dark:text-red-200 font-semibold underline shrink-0 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Explain & Fix
              </button>
            </div>
          )}

          {showFounderSetup ? (
            <form onSubmit={handleFounderClaim} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Founder Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Sai Krish (KSAI)"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Founder Email
                </label>
                <input
                  type="email"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="founder@ksai.in"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  New Admin Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              {founderStatus?.envPasscodeConfigured && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Admin Setup Passcode
                  </label>
                  <input
                    type="password"
                    required
                    value={founderPasscode}
                    onChange={(e) => setFounderPasscode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Configuring...' : 'Claim Founder Admin Access'}
              </button>
              <button
                type="button"
                onClick={() => setShowFounderSetup(false)}
                className="w-full text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                Return to standard sign in
              </button>
            </form>
          ) : mode === 'login' ? (
            <>
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Mobile Number or Email
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="9876543210 or shopkeeper@example.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Remember me
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(identifier.includes('@') ? identifier : '');
                      setShowForgot(true);
                    }}
                    className="text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Signing in...' : 'Login'}
                </button>
              </form>

              <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span>or</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogle}
                className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
              >
                Continue with Google
              </button>

              <div className="mt-5 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>
                  New shopkeeper?{' '}
                  <button
                    type="button"
                    onClick={() => onSwitchMode('register')}
                    className="font-semibold text-[#7C3AED] hover:underline cursor-pointer"
                  >
                    Register Shop
                  </button>
                </span>

                {(!founderStatus?.hasFounder || founderStatus?.envPasscodeConfigured) && (
                  <button
                    type="button"
                    onClick={() => setShowFounderSetup(true)}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-[#0B1F3A] dark:hover:text-white cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Founder Setup
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      1. Shopkeeper Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ramesh Goud"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      2. Shop Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder="Sri Sai Kirana & General"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      3. Mobile Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="9876543210"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      4. Email Address (Optional)
                    </label>
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="owner@shop.in (optional)"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      5. Shop Address *
                    </label>
                    <input
                      type="text"
                      required
                      value={shopAddress}
                      onChange={(e) => setShopAddress(e.target.value)}
                      placeholder="Main Road, Near Bus Stand, Plot 14"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      6. Village / Town / City *
                    </label>
                    <input
                      type="text"
                      required
                      value={villageTownCity}
                      onChange={(e) => setVillageTownCity(e.target.value)}
                      placeholder="Siddipet, Telangana"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      7. Shop Category *
                    </label>
                    <select
                      value={shopCategory}
                      onChange={(e) => setShopCategory(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    >
                      <option value="General Kirana & Provision Store">General Kirana &amp; Provision Store</option>
                      <option value="Supermarket & Mini Mart">Supermarket &amp; Mini Mart</option>
                      <option value="Rice & Grain Wholesale">Rice &amp; Grain Wholesale</option>
                      <option value="Dairy, Bakery & Snacks">Dairy, Bakery &amp; Snacks</option>
                      <option value="Rural Provision & Fertilizer Depot">Rural Provision Depot</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      8. Shop Opening Date
                    </label>
                    <input
                      type="date"
                      value={openingDate}
                      onChange={(e) => setOpeningDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      9. Working Hours
                    </label>
                    <input
                      type="text"
                      value={workingHours}
                      onChange={(e) => setWorkingHours(e.target.value)}
                      placeholder="7:00 AM - 10:00 PM"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                </div>

                {/* 10. Available Product Categories */}
                <div className="p-3.5 rounded-xl bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    10. Available Product Categories
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Array.from(new Set([...DEFAULT_CATEGORIES, ...availableCategories])).map((cat) => {
                      const active = availableCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => toggleCategory(cat)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                            active
                              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={customCategoryInput}
                      onChange={(e) => setCustomCategoryInput(e.target.value)}
                      placeholder="Add custom category..."
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                    <button
                      type="button"
                      onClick={addCustomCategory}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* 11. Initial Inventory Details */}
                <div className="p-3.5 rounded-xl bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        11. Initial Inventory Details (Submitted Stock)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Only the items you enter here are added. Leave blank to start with an empty catalog.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={addInventoryRow}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white dark:bg-sky-500 dark:text-slate-950 text-xs font-semibold cursor-pointer shrink-0"
                    >
                      + Add Item
                    </button>
                  </div>

                  {initialInventory.length > 0 && (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {initialInventory.map((item, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                        >
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => {
                              const next = [...initialInventory];
                              next[idx].name = e.target.value;
                              setInitialInventory(next);
                            }}
                            placeholder="Product name"
                            className="col-span-2 sm:col-span-3 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <input
                            type="text"
                            value={item.categoryName}
                            onChange={(e) => {
                              const next = [...initialInventory];
                              next[idx].categoryName = e.target.value;
                              setInitialInventory(next);
                            }}
                            placeholder="Category"
                            className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <input
                            type="text"
                            value={item.unit}
                            onChange={(e) => {
                              const next = [...initialInventory];
                              next[idx].unit = e.target.value;
                              setInitialInventory(next);
                            }}
                            placeholder="Unit"
                            className="sm:col-span-1 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.purchasePrice}
                            onChange={(e) => {
                              const next = [...initialInventory];
                              next[idx].purchasePrice = e.target.value;
                              setInitialInventory(next);
                            }}
                            placeholder="Buy ₹"
                            className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.sellingPrice}
                            onChange={(e) => {
                              const next = [...initialInventory];
                              next[idx].sellingPrice = e.target.value;
                              setInitialInventory(next);
                            }}
                            placeholder="Sell ₹"
                            className="sm:col-span-2 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.quantity}
                            onChange={(e) => {
                              const next = [...initialInventory];
                              next[idx].quantity = e.target.value;
                              setInitialInventory(next);
                            }}
                            placeholder="Qty"
                            className="sm:col-span-1 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => removeInventoryRow(idx)}
                            className="sm:col-span-1 text-red-600 hover:underline text-center cursor-pointer"
                          >
                            Del
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      12. Monthly Sales Info (₹ Optional)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={approxMonthlySales}
                      onChange={(e) => setApproxMonthlySales(e.target.value)}
                      placeholder="e.g. 120000 (profile note)"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Password *
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 chars"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Confirm Password *
                    </label>
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Creating Shop & Unique Shop ID...' : 'Register Shop & Launch Dashboard'}
                </button>
              </form>

              <p className="mt-5 text-center text-xs text-slate-600 dark:text-slate-400">
                Already have a shop account?{' '}
                <button
                  type="button"
                  onClick={() => onSwitchMode('login')}
                  className="font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Sign In
                </button>
              </p>
            </>
          )}
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold">
              <KeyRound className="w-4 h-4 text-sky-600" />
              <span>Password Recovery</span>
            </div>
            <form onSubmit={handleForgotSubmit} className="space-y-3">
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="Enter registered email"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              {forgotMessage && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">{forgotMessage}</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForgot(false)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0B1F3A] text-white cursor-pointer"
                >
                  Request Reset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const GoogleShopOnboardingModal: React.FC = () => {
  const { user, completeGoogleOnboarding, logout } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [shopName, setShopName] = useState('');
  const [shopLocation, setShopLocation] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await completeGoogleOnboarding({ fullName, shopName, shopLocation, phone });
    } catch (err: any) {
      setError(err?.message || 'Failed to set up shop.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F8FC] dark:bg-[#071120] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7">
        <h1 className="text-xl font-bold text-[#0B1F3A] dark:text-white">
          Complete Your Kirana Shop Profile
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Signed in as {user?.email}. Enter your shop details to initialize your isolated store
          database.
        </p>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Owner Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Shop Name</label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="Balaji General & Kirana Store"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Shop Location</label>
            <input
              type="text"
              required
              value={shopLocation}
              onChange={(e) => setShopLocation(e.target.value)}
              placeholder="Madhapur, Hyderabad"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Mobile Number</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9876543210"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div className="pt-2 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => logout()}
              className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
            >
              Sign Out
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#7C3AED] text-white cursor-pointer"
            >
              {saving ? 'Initializing...' : 'Launch Shop Dashboard'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
