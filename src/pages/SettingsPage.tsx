import React, { useEffect, useState } from 'react';
import { Download, Lock, Moon, Save, Store, Sun, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';
import { apiRequest } from '../lib/api';
import { LANGUAGES } from '../lib/format';

export const SettingsPage: React.FC = () => {
  const { user, shop, theme, setThemeMode, refreshProfile } = useAuth();
  const {
    settings: voiceSettings,
    availableVoices,
    updateVoiceSettings,
    previewVoice,
    replayWelcomeNow,
    reportError,
  } = useVoice();

  // Profile & Voice state
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [mobile, setMobile] = useState(user?.mobile || '');
  const [preferredLanguage, setPreferredLanguage] = useState(
    (voiceSettings.language || user?.preferredLanguage || 'en').split('-')[0]
  );
  const [followPlatformDefault, setFollowPlatformDefault] = useState(
    voiceSettings.followPlatformDefault
  );
  const [voiceGender, setVoiceGender] = useState<'auto' | 'female' | 'male'>(
    voiceSettings.voiceGender || 'female'
  );
  const [preferredVoice, setPreferredVoice] = useState(voiceSettings.voiceUri || 'default');
  const [speechRate, setSpeechRate] = useState(voiceSettings.speechRate || 1.0);
  const [speechPitch, setSpeechPitch] = useState(voiceSettings.speechPitch || 1.05);
  const [volume, setVolume] = useState(voiceSettings.volume ?? 0.92);
  const [muted, setMuted] = useState(voiceSettings.muted);
  const [welcomeVoiceEnabled, setWelcomeVoiceEnabled] = useState(
    voiceSettings.welcomeVoiceEnabled
  );
  const [errorVoiceEnabled, setErrorVoiceEnabled] = useState(voiceSettings.errorVoiceEnabled);
  const [assistantVoiceEnabled, setAssistantVoiceEnabled] = useState(
    voiceSettings.assistantVoiceEnabled
  );
  const [reducedMotion, setReducedMotion] = useState(voiceSettings.reducedMotion);

  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  // Shop & Billing state
  const [shopName, setShopName] = useState(shop?.name || '');
  const [shopLocation, setShopLocation] = useState(shop?.location || '');
  const [shopPhone, setShopPhone] = useState(shop?.phone || '');
  const [gstNumber, setGstNumber] = useState(shop?.gstNumber || '');
  const [gstEnabled, setGstEnabled] = useState(shop?.gstEnabled ?? true);
  const [defaultGstRate, setDefaultGstRate] = useState(shop?.defaultGstRate || '5');
  const [invoicePrefix, setInvoicePrefix] = useState(shop?.invoicePrefix || 'KSAI');
  const [invoiceFooter, setInvoiceFooter] = useState(
    shop?.invoiceFooter || 'Thank you for shopping with us!'
  );
  const [lowStockAlertsEnabled, setLowStockAlertsEnabled] = useState(
    shop?.lowStockAlertsEnabled ?? true
  );
  const [shopSaving, setShopSaving] = useState(false);
  const [shopMsg, setShopMsg] = useState('');
  const [shopErr, setShopErr] = useState('');

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setMobile(user.mobile || '');
    }
  }, [user]);

  useEffect(() => {
    setPreferredLanguage((voiceSettings.language || 'en').split('-')[0]);
    setFollowPlatformDefault(voiceSettings.followPlatformDefault);
    setVoiceGender(voiceSettings.voiceGender || 'female');
    setPreferredVoice(voiceSettings.voiceUri || 'default');
    setSpeechRate(voiceSettings.speechRate ?? 1.0);
    setSpeechPitch(voiceSettings.speechPitch ?? 1.05);
    setVolume(voiceSettings.volume ?? 0.92);
    setMuted(Boolean(voiceSettings.muted));
    setWelcomeVoiceEnabled(Boolean(voiceSettings.welcomeVoiceEnabled));
    setErrorVoiceEnabled(Boolean(voiceSettings.errorVoiceEnabled));
    setAssistantVoiceEnabled(Boolean(voiceSettings.assistantVoiceEnabled));
    setReducedMotion(Boolean(voiceSettings.reducedMotion));
  }, [voiceSettings]);

  useEffect(() => {
    if (shop) {
      setShopName(shop.name);
      setShopLocation(shop.location);
      setShopPhone(shop.phone);
      setGstNumber(shop.gstNumber || '');
      setGstEnabled(shop.gstEnabled);
      setDefaultGstRate(shop.defaultGstRate || '5');
      setInvoicePrefix(shop.invoicePrefix || 'KSAI');
      setInvoiceFooter(shop.invoiceFooter || 'Thank you for shopping with us!');
      setLowStockAlertsEnabled(shop.lowStockAlertsEnabled);
    }
  }, [shop]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    setProfileSaving(true);
    try {
      await apiRequest('/api/settings/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          mobile,
          preferredLanguage,
          preferredVoice,
          theme,
        }),
      });
      await updateVoiceSettings({
        followPlatformDefault,
        language: preferredLanguage,
        voiceGender,
        voiceUri: preferredVoice,
        speechRate,
        speechPitch,
        volume,
        muted,
        welcomeVoiceEnabled,
        errorVoiceEnabled,
        assistantVoiceEnabled,
        reducedMotion,
      });
      await refreshProfile();
      setProfileMsg('Voice, accessibility, language, and profile preferences saved.');
    } catch (err: any) {
      const msg = err?.message || 'Failed to update profile preferences.';
      setProfileErr(msg);
      reportError(err, 'settings_profile');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSaveTheme = async (nextTheme: 'light' | 'dark') => {
    setThemeMode(nextTheme);
    try {
      await apiRequest('/api/settings/profile', {
        method: 'PUT',
        body: JSON.stringify({
          preferredLanguage,
          preferredVoice,
          theme: nextTheme,
        }),
      });
      await refreshProfile();
    } catch {
      // Theme already applied in UI
    }
  };

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setShopMsg('');
    setShopErr('');
    setShopSaving(true);
    try {
      await apiRequest('/api/settings/shop', {
        method: 'PUT',
        body: JSON.stringify({
          name: shopName,
          location: shopLocation,
          phone: shopPhone,
          gstNumber,
          gstEnabled,
          defaultGstRate: Number(defaultGstRate),
          invoicePrefix,
          invoiceFooter,
          lowStockAlertsEnabled,
        }),
      });
      await refreshProfile();
      setShopMsg('Shop, GST, and invoice preferences updated.');
    } catch (err: any) {
      const msg = err?.message || 'Failed to update shop settings.';
      setShopErr(msg);
      reportError(err, 'settings_shop');
    } finally {
      setShopSaving(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg('');
    setPwErr('');
    if (newPassword.length < 8) {
      setPwErr('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwErr('New password and confirmation do not match.');
      return;
    }
    setPwSaving(true);
    try {
      await apiRequest('/api/settings/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMsg('Password updated successfully.');
    } catch (err: any) {
      setPwErr(err?.message || 'Unable to change password.');
    } finally {
      setPwSaving(false);
    }
  };

  const canEditShop = Boolean(shop && user?.role !== 'cashier_assistant');
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  const handleDownloadShopBackup = async () => {
    setDownloadingBackup(true);
    setShopErr('');
    try {
      const data = await apiRequest<Record<string, unknown>>('/api/shop/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(shop?.shopCode || 'ksai-shop').toLowerCase()}-backup-${new Date()
        .toISOString()
        .slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setShopMsg('Permanent shop backup JSON downloaded.');
    } catch (err: any) {
      setShopErr(err?.message || 'Failed to download shop backup.');
    } finally {
      setDownloadingBackup(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* User, Multilingual AI Voice & Accessibility Preferences */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Profile, AI Voice Studio & Accessibility
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Customize language, male/female voice, speech rate, welcome greeting, and motion
              comfort.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSaveTheme('light')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                theme === 'light'
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => handleSaveTheme('dark')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                theme === 'dark'
                  ? 'bg-sky-500 text-slate-950 border-sky-500 font-semibold'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>
        </div>

        {profileMsg && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
            {profileMsg}
          </div>
        )}
        {profileErr && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {profileErr}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Mobile Number
              </label>
              <input
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="9876543210"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#F4F8FC] dark:bg-[#071120] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  AI Voice Selection & Speech Controls
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Browser voice options depend on installed OS voices; regional fallback activates
                  automatically.
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={followPlatformDefault}
                  onChange={(e) => setFollowPlatformDefault(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Follow KSAI Platform Defaults
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Preferred Language
                </label>
                <select
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label} ({lang.native})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Voice Option (Gender)
                </label>
                <select
                  disabled={followPlatformDefault}
                  value={voiceGender}
                  onChange={(e) =>
                    setVoiceGender(e.target.value as 'auto' | 'female' | 'male')
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm disabled:opacity-60"
                >
                  <option value="female">Sweet Female Voice</option>
                  <option value="male">Clear Male Voice</option>
                  <option value="auto">Automatic Regional</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Specific Browser Voice
                </label>
                <select
                  disabled={followPlatformDefault}
                  value={preferredVoice}
                  onChange={(e) => setPreferredVoice(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm disabled:opacity-60"
                >
                  <option value="default">System Recommended Voice</option>
                  {availableVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Speed</span>
                  <span className="tabular-nums font-mono">{speechRate.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min="0.6"
                  max="1.5"
                  step="0.05"
                  disabled={followPlatformDefault}
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="w-full accent-sky-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Pitch</span>
                  <span className="tabular-nums font-mono">{speechPitch.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.7"
                  max="1.4"
                  step="0.05"
                  disabled={followPlatformDefault}
                  value={speechPitch}
                  onChange={(e) => setSpeechPitch(Number(e.target.value))}
                  className="w-full accent-sky-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Volume</span>
                  <span className="tabular-nums font-mono">{Math.round(volume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  disabled={followPlatformDefault}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="w-full accent-sky-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={muted}
                  onChange={(e) => setMuted(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span className="inline-flex items-center gap-1">
                  {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  Mute Voice Output
                </span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={followPlatformDefault}
                  checked={welcomeVoiceEnabled}
                  onChange={(e) => setWelcomeVoiceEnabled(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Sweet Welcome Voice
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={followPlatformDefault}
                  checked={errorVoiceEnabled}
                  onChange={(e) => setErrorVoiceEnabled(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Spoken Error Help
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(e) => setReducedMotion(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Reduced Motion Mode
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  previewVoice({
                    language: preferredLanguage,
                    gender: voiceGender,
                    voiceUri: preferredVoice,
                    rate: speechRate,
                    pitch: speechPitch,
                    volume,
                  })
                }
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5 text-[#7C3AED]" />
                Preview Selected Voice
              </button>
              <button
                type="button"
                onClick={replayWelcomeNow}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hear Full Welcome Greeting
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={profileSaving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {profileSaving ? 'Saving...' : 'Save Voice & Profile Preferences'}
            </button>
          </div>
        </form>
      </section>

      {/* Shop & Billing Settings */}
      {shop && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2.5">
              <Store className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                  <span>Kirana Store, GST &amp; Invoice Settings</span>
                  {shop.shopCode && (
                    <span className="font-mono text-xs bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 px-2 py-0.5 rounded">
                      {shop.shopCode}
                    </span>
                  )}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Currency: INR (₹) · Configure tax invoice headers, GST defaults, and stock alerts.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={downloadingBackup}
              onClick={handleDownloadShopBackup}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-sky-600" />
              {downloadingBackup ? 'Exporting...' : 'Download Permanent Shop Backup (JSON)'}
            </button>
          </div>

          {!canEditShop && (
            <div className="mb-4 p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300">
              Shop configuration can only be modified by the Shop Owner.
            </div>
          )}
          {shopMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
              {shopMsg}
            </div>
          )}
          {shopErr && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {shopErr}
            </div>
          )}

          <form onSubmit={handleSaveShop} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Shop Name
                </label>
                <input
                  type="text"
                  required
                  disabled={!canEditShop}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Shop Phone
                </label>
                <input
                  type="tel"
                  required
                  disabled={!canEditShop}
                  value={shopPhone}
                  onChange={(e) => setShopPhone(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Shop Location
                </label>
                <input
                  type="text"
                  required
                  disabled={!canEditShop}
                  value={shopLocation}
                  onChange={(e) => setShopLocation(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  GSTIN (Optional)
                </label>
                <input
                  type="text"
                  disabled={!canEditShop}
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value)}
                  placeholder="36ABCDE1234F1Z5"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Default GST Rate (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="28"
                  step="0.5"
                  disabled={!canEditShop}
                  value={defaultGstRate}
                  onChange={(e) => setDefaultGstRate(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Invoice Prefix
                </label>
                <input
                  type="text"
                  maxLength={12}
                  disabled={!canEditShop}
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Currency
                </label>
                <input
                  type="text"
                  disabled
                  value="INR (₹)"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-sm text-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Invoice Footer Message
              </label>
              <input
                type="text"
                disabled={!canEditShop}
                value={invoiceFooter}
                onChange={(e) => setInvoiceFooter(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm disabled:opacity-60"
              />
            </div>

            <div className="flex flex-wrap gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEditShop}
                  checked={gstEnabled}
                  onChange={(e) => setGstEnabled(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Enable GST calculation on POS bills by default
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEditShop}
                  checked={lowStockAlertsEnabled}
                  onChange={(e) => setLowStockAlertsEnabled(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Enable automatic low-stock alerts
              </label>
            </div>

            {canEditShop && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={shopSaving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {shopSaving ? 'Saving...' : 'Save Shop Settings'}
                </button>
              </div>
            )}
          </form>
        </section>
      )}

      {/* Password & Security */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-center gap-2.5 mb-5">
          <Lock className="w-4 h-4 text-[#7C3AED]" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Password & Account Security
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Update your account sign-in password. Passwords are hashed securely on the server.
            </p>
          </div>
        </div>

        {pwMsg && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
            {pwMsg}
          </div>
        )}
        {pwErr && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {pwErr}
          </div>
        )}

        <form onSubmit={handleSavePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Current Password
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Leave blank if Google-only"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              New Password
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 characters"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Confirm Password
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat new password"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={pwSaving}
              className="px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              {pwSaving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
