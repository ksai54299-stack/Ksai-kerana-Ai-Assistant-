import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, RefreshCw, Volume2, VolumeX, X, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { LANGUAGES } from '../lib/format';
import { useAuth } from './AuthContext';
import type { EffectiveVoiceSettings, ErrorExplanation } from '../types';

const DEFAULT_WELCOME_BY_LANG: Record<string, string> = {
  en: 'Welcome to KSAI Kirana AI Assistant! I am happy to help you manage your shop. Speak naturally in your preferred language, and I will help you manage your sales, inventory, customers, expenses, and business.',
  te: 'KSAI కిరాణా AI అసిస్టెంట్‌కు స్వాగతం! మీ షాప్‌ను నిర్వహించడంలో సహాయం చేయడానికి నేను సంతోషిస్తున్నాను. మీకు ఇష్టమైన భాషలో సహజంగా మాట్లాడండి, మీ సేల్స్, స్టాక్, కస్టమర్లు, ఖర్చులు మరియు వ్యాపారాన్ని నేను సులభంగా మేనేజ్ చేస్తాను.',
  hi: 'KSAI किराना AI असिस्टेंट में आपका स्वागत है! आपकी दुकान को संभालने में मदद करके मुझे बहुत खुशी है। अपनी पसंदीदा भाषा में स्वाभाविक रूप से बोलें, और मैं आपकी बिक्री, स्टॉक, ग्राहकों, खर्चों और व्यापार को संभालने में आपकी मदद करूंगा।',
  kn: 'KSAI ಕಿರಾಣಾ AI ಅಸಿಸ್ಟೆಂಟ್‌ಗೆ ಸ್ವಾಗತ! ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ನಿರ್ವಹಿಸಲು ಸಹಾಯ ಮಾಡಲು ನನಗೆ ಸಂತೋಷವಾಗಿದೆ. ನಿಮ್ಮ ಇಷ್ಟದ ಭಾಷೆಯಲ್ಲಿ ಸಹಜವಾಗಿ ಮಾತನಾಡಿ, ನಿಮ್ಮ ಮಾರಾಟ, ಸ್ಟಾಕ್, ಗ್ರಾಹಕರು ಮತ್ತು ಖರ್ಚುಗಳನ್ನು ನಾನು ನಿರ್ವಹಿಸಲು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ.',
  ta: 'KSAI கிரானா AI உதவியாளருக்கு வரவேற்கிறோம்! உங்கள் கடையை நிர்வகிக்க உதவுவதில் மகிழ்ச்சி அடைகிறேன். உங்கள் விருப்பமான மொழியில் இயல்பாகப் பேசுங்கள், உங்கள் விற்பனை, சரக்கு, வாடிக்கையாளர்கள் மற்றும் செலவுகளை நிர்வகிக்க நான் உதவுவேன்.',
  ml: 'KSAI കിരാന AI അസിസ്റ്റന്റിലേക്ക് സ്വാഗതം! നിങ്ങളുടെ കട കൈകാര്യം ചെയ്യാൻ സഹായിക്കുന്നതിൽ എനിക്ക് സന്തോഷമുണ്ട്. നിങ്ങളുടെ ഇഷ്ടമുള്ള ഭാഷയിൽ സ്വാഭാവികമായി സംസാരിക്കുക, വിൽപ്പന, സ്റ്റോക്ക്, ഉപഭോക്താക്കൾ, ചെലവുകൾ എന്നിവ കൈകാര്യം ചെയ്യാൻ ഞാൻ സഹായിക്കും.',
};

const DEFAULT_SETTINGS: EffectiveVoiceSettings = {
  followPlatformDefault: true,
  language: 'en',
  voiceGender: 'female',
  voiceUri: 'default',
  speechRate: 1.0,
  speechPitch: 1.05,
  volume: 0.92,
  muted: false,
  welcomeVoiceEnabled: true,
  welcomeMessage: DEFAULT_WELCOME_BY_LANG.en,
  errorVoiceEnabled: true,
  assistantVoiceEnabled: true,
  reducedMotion: false,
  languageVoices: {},
};

const FEMALE_HINTS = ['female', 'woman', 'samantha', 'victoria', 'zira', 'heera', 'kalpana', 'lekha', 'veena', 'shruti', 'priya', 'ananya', 'neerja', 'swara', 'google हिन्दी', 'aria', 'jenny'];
const MALE_HINTS = ['male', 'man', 'ravi', 'hemant', 'prabhat', 'madhur', 'daniel', 'alex', 'david', 'mark', 'george', 'arjun'];

interface ActiveErrorState {
  explanation: ErrorExplanation;
  retryFn?: (() => void) | null;
}

interface VoiceContextValue {
  settings: EffectiveVoiceSettings;
  personalSettings: Record<string, any> | null;
  platformSettings: Record<string, any> | null;
  availableVoices: SpeechSynthesisVoice[];
  isSpeaking: boolean;
  reducedMotion: boolean;
  welcomePromptVisible: boolean;
  dismissWelcomePrompt: () => void;
  refreshVoiceSettings: () => Promise<void>;
  updateVoiceSettings: (patch: Partial<EffectiveVoiceSettings> & { languageVoices?: Record<string, string> }) => Promise<void>;
  toggleMute: () => Promise<void>;
  toggleReducedMotion: (enabled?: boolean) => Promise<void>;
  speak: (
    text: string,
    options?: {
      language?: string;
      gender?: 'auto' | 'female' | 'male';
      voiceUri?: string;
      rate?: number;
      pitch?: number;
      volume?: number;
      forceUnmuted?: boolean;
      onBlocked?: () => void;
    }
  ) => void;
  previewVoice: (opts?: {
    language?: string;
    gender?: 'auto' | 'female' | 'male';
    voiceUri?: string;
    rate?: number;
    pitch?: number;
    volume?: number;
    text?: string;
  }) => void;
  stopSpeaking: () => void;
  playWelcomeOncePerSession: () => void;
  replayWelcomeNow: () => void;
  reportError: (
    err: unknown,
    contextArea?: string,
    retryFn?: (() => void) | null,
    overrideLanguage?: string
  ) => Promise<void>;
  clearError: () => void;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

export const VoiceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [settings, setSettings] = useState<EffectiveVoiceSettings>(DEFAULT_SETTINGS);
  const [personalSettings, setPersonalSettings] = useState<Record<string, any> | null>(null);
  const [platformSettings, setPlatformSettings] = useState<Record<string, any> | null>(null);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [welcomePromptVisible, setWelcomePromptVisible] = useState(false);
  const [activeError, setActiveError] = useState<ActiveErrorState | null>(null);
  const [loadingErrorHelp, setLoadingErrorHelp] = useState(false);

  const audioUnlockedRef = useRef(false);

  useEffect(() => {
    const unlock = () => {
      audioUnlockedRef.current = true;
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      setAvailableVoices(list);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', Boolean(settings.reducedMotion));
  }, [settings.reducedMotion]);

  const refreshVoiceSettings = useCallback(async () => {
    if (!user) {
      setSettings(DEFAULT_SETTINGS);
      setPersonalSettings(null);
      return;
    }
    try {
      const data = await apiRequest<{
        personal: Record<string, any>;
        platform: Record<string, any>;
        effective: EffectiveVoiceSettings;
        reducedMotion?: boolean;
      }>('/api/voice/settings');
      setPersonalSettings(data.personal || null);
      setPlatformSettings(data.platform || null);
      setSettings({
        ...DEFAULT_SETTINGS,
        ...data.effective,
        reducedMotion: Boolean(data.effective?.reducedMotion || data.reducedMotion),
      });
    } catch {
      setSettings((prev) => ({
        ...prev,
        language: (user.preferredLanguage || 'en').split('-')[0],
      }));
    }
  }, [user]);

  useEffect(() => {
    refreshVoiceSettings();
  }, [refreshVoiceSettings]);

  const pickVoice = useCallback(
    (langCode: string, gender: 'auto' | 'female' | 'male', preferredUri?: string) => {
      if (!availableVoices.length) return null;
      if (preferredUri && preferredUri !== 'default') {
        const exact = availableVoices.find((v) => v.voiceURI === preferredUri || v.name === preferredUri);
        if (exact) return exact;
      }

      const bcp = LANGUAGES.find((l) => l.code === langCode)?.bcp47 || 'en-IN';
      const prefix = langCode.split('-')[0].toLowerCase();

      const langMatches = availableVoices.filter(
        (v) => v.lang.toLowerCase() === bcp.toLowerCase() || v.lang.toLowerCase().startsWith(prefix)
      );
      const pool = langMatches.length ? langMatches : availableVoices.filter((v) => v.lang.toLowerCase().startsWith('en'));
      const searchPool = pool.length ? pool : availableVoices;

      if (gender === 'female') {
        const f = searchPool.find((v) => FEMALE_HINTS.some((h) => v.name.toLowerCase().includes(h)));
        if (f) return f;
      } else if (gender === 'male') {
        const m = searchPool.find((v) => MALE_HINTS.some((h) => v.name.toLowerCase().includes(h)));
        if (m) return m;
      }
      return searchPool[0] || availableVoices[0];
    },
    [availableVoices]
  );

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (
      text: string,
      options?: {
        language?: string;
        gender?: 'auto' | 'female' | 'male';
        voiceUri?: string;
        rate?: number;
        pitch?: number;
        volume?: number;
        forceUnmuted?: boolean;
        onBlocked?: () => void;
      }
    ) => {
      if (!text?.trim()) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      if (settings.muted && !options?.forceUnmuted) return;

      const langCode = (options?.language || settings.language || 'en').split('-')[0];
      const gender = options?.gender || settings.voiceGender || 'female';
      const mappedUri = options?.voiceUri || settings.languageVoices?.[langCode] || settings.voiceUri;
      const bcp = LANGUAGES.find((l) => l.code === langCode)?.bcp47 || 'en-IN';

      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = bcp;
        utter.rate = Math.min(2, Math.max(0.5, options?.rate ?? settings.speechRate ?? 1.0));
        utter.pitch = Math.min(2, Math.max(0.5, options?.pitch ?? settings.speechPitch ?? 1.05));
        utter.volume = Math.min(1, Math.max(0, options?.volume ?? settings.volume ?? 0.92));

        const chosen = pickVoice(langCode, gender, mappedUri);
        if (chosen) utter.voice = chosen;

        let started = false;
        utter.onstart = () => {
          started = true;
          setIsSpeaking(true);
        };
        utter.onend = () => setIsSpeaking(false);
        utter.onerror = (ev) => {
          setIsSpeaking(false);
          if (!started && (ev.error === 'not-allowed' || !audioUnlockedRef.current)) {
            options?.onBlocked?.();
          }
        };

        window.speechSynthesis.speak(utter);

        // Guard against silent autoplay blocks in browsers where onerror doesn't immediately fire
        setTimeout(() => {
          if (!started && !audioUnlockedRef.current && window.speechSynthesis.pending) {
            options?.onBlocked?.();
          }
        }, 450);
      } catch {
        setIsSpeaking(false);
        options?.onBlocked?.();
      }
    },
    [pickVoice, settings]
  );

  const previewVoice = useCallback(
    (opts?: {
      language?: string;
      gender?: 'auto' | 'female' | 'male';
      voiceUri?: string;
      rate?: number;
      pitch?: number;
      volume?: number;
      text?: string;
    }) => {
      const lang = (opts?.language || settings.language || 'en').split('-')[0];
      const sampleText = opts?.text || DEFAULT_WELCOME_BY_LANG[lang] || DEFAULT_WELCOME_BY_LANG.en;
      speak(sampleText, {
        language: lang,
        gender: opts?.gender ?? settings.voiceGender,
        voiceUri: opts?.voiceUri ?? settings.voiceUri,
        rate: opts?.rate ?? settings.speechRate,
        pitch: opts?.pitch ?? settings.speechPitch,
        volume: opts?.volume ?? settings.volume,
        forceUnmuted: true,
      });
    },
    [settings, speak]
  );

  const updateVoiceSettings = useCallback(
    async (patch: Partial<EffectiveVoiceSettings> & { languageVoices?: Record<string, string> }) => {
      const next = {
        followPlatformDefault: patch.followPlatformDefault ?? settings.followPlatformDefault,
        preferredLanguage: patch.language ?? settings.language,
        voiceGender: patch.voiceGender ?? settings.voiceGender,
        voiceUri: patch.voiceUri ?? settings.voiceUri,
        speechRate: patch.speechRate ?? settings.speechRate,
        speechPitch: patch.speechPitch ?? settings.speechPitch,
        volume: patch.volume ?? settings.volume,
        muted: patch.muted ?? settings.muted,
        welcomeVoiceEnabled: patch.welcomeVoiceEnabled ?? settings.welcomeVoiceEnabled,
        errorVoiceEnabled: patch.errorVoiceEnabled ?? settings.errorVoiceEnabled,
        assistantVoiceEnabled: patch.assistantVoiceEnabled ?? settings.assistantVoiceEnabled,
        reducedMotion: patch.reducedMotion ?? settings.reducedMotion,
        languageVoices: patch.languageVoices ?? settings.languageVoices,
      };
      setSettings((prev) => ({
        ...prev,
        ...patch,
      }));
      if (user) {
        const data = await apiRequest<{
          personal: Record<string, any>;
          platform: Record<string, any>;
          effective: EffectiveVoiceSettings;
        }>('/api/voice/settings', {
          method: 'PUT',
          body: JSON.stringify(next),
        });
        setPersonalSettings(data.personal || null);
        setPlatformSettings(data.platform || null);
        setSettings((prev) => ({ ...prev, ...data.effective }));
      }
    },
    [settings, user]
  );

  const toggleMute = useCallback(async () => {
    const nextMuted = !settings.muted;
    if (nextMuted) stopSpeaking();
    await updateVoiceSettings({ muted: nextMuted });
  }, [settings.muted, stopSpeaking, updateVoiceSettings]);

  const toggleReducedMotion = useCallback(
    async (enabled?: boolean) => {
      const next = enabled !== undefined ? enabled : !settings.reducedMotion;
      await updateVoiceSettings({ reducedMotion: next });
    },
    [settings.reducedMotion, updateVoiceSettings]
  );

  const getWelcomeText = useCallback(() => {
    const lang = (settings.language || user?.preferredLanguage || 'en').split('-')[0];
    const isDefaultEnglish =
      !settings.welcomeMessage ||
      settings.welcomeMessage.trim() === DEFAULT_WELCOME_BY_LANG.en.trim();
    if (lang !== 'en' && isDefaultEnglish && DEFAULT_WELCOME_BY_LANG[lang]) {
      return DEFAULT_WELCOME_BY_LANG[lang];
    }
    return settings.welcomeMessage || DEFAULT_WELCOME_BY_LANG[lang] || DEFAULT_WELCOME_BY_LANG.en;
  }, [settings.language, settings.welcomeMessage, user?.preferredLanguage]);

  const playWelcomeOncePerSession = useCallback(() => {
    if (!user || !settings.welcomeVoiceEnabled || settings.muted) return;
    const key = `ksai_welcome_played_${user.id}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');

    const msg = getWelcomeText();
    if (!audioUnlockedRef.current) {
      setWelcomePromptVisible(true);
      return;
    }
    speak(msg, {
      onBlocked: () => setWelcomePromptVisible(true),
    });
  }, [getWelcomeText, settings.muted, settings.welcomeVoiceEnabled, speak, user]);

  const replayWelcomeNow = useCallback(() => {
    audioUnlockedRef.current = true;
    setWelcomePromptVisible(false);
    speak(getWelcomeText(), { forceUnmuted: true });
  }, [getWelcomeText, speak]);

  const dismissWelcomePrompt = useCallback(() => {
    setWelcomePromptVisible(false);
  }, []);

  const reportError = useCallback(
    async (
      err: unknown,
      contextArea = 'application',
      retryFn?: (() => void) | null,
      overrideLanguage?: string
    ) => {
      const rawMessage =
        err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unexpected application error';
      const language = (overrideLanguage || settings.language || user?.preferredLanguage || 'en').split('-')[0];

      setLoadingErrorHelp(true);
      try {
        const res = await apiRequest<{
          category: string;
          simpleExplanation: string;
          whyItHappened: string;
          fixSteps: string[];
          spokenSummary?: string;
          spokenMessage?: string;
        }>('/api/ai/explain-error', {
          method: 'POST',
          body: JSON.stringify({
            errorMessage: rawMessage,
            contextArea,
            language,
            isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
          }),
        });
        const mapped: ErrorExplanation = {
          errorTitle:
            res.category === 'internet' || res.category === 'network'
              ? 'Connection Problem'
              : res.category === 'microphone'
              ? 'Microphone Access Issue'
              : res.category === 'authentication' || res.category === 'auth'
              ? 'Sign-In Issue'
              : res.category === 'image_upload'
              ? 'Image Upload Issue'
              : res.category === 'voice_recognition'
              ? 'Voice Recognition Issue'
              : 'Helpful Troubleshooting',
          whatHappened: res.simpleExplanation,
          whyItHappened: res.whyItHappened,
          stepsToFix: Array.isArray(res.fixSteps) ? res.fixSteps : [],
          spokenSummary: res.spokenSummary || res.spokenMessage || res.simpleExplanation,
          severity: 'general',
        };
        setActiveError({ explanation: mapped, retryFn: retryFn || null });
        if (settings.errorVoiceEnabled && !settings.muted && mapped.spokenSummary) {
          speak(mapped.spokenSummary, { language });
        }
      } catch {
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        const fallback: ErrorExplanation = {
          errorTitle: offline ? 'Internet Connection Issue' : 'Action Could Not Be Completed',
          whatHappened: offline
            ? 'Your device appears offline right now.'
            : 'The requested action ran into a temporary issue and was not saved.',
          whyItHappened: rawMessage.slice(0, 160),
          stepsToFix: offline
            ? [
                'Check Wi-Fi or mobile data on your phone or computer.',
                'Tap Retry once internet signal returns.',
              ]
            : [
                'Check the details you entered and try again.',
                'If the issue continues, refresh the page or check your permissions.',
              ],
          spokenSummary: offline
            ? 'Your internet connection seems offline. Please reconnect and tap Retry.'
            : 'Something went wrong and the action was not saved. Please check your details and try again.',
          severity: offline ? 'network' : 'general',
        };
        setActiveError({ explanation: fallback, retryFn: retryFn || null });
        if (settings.errorVoiceEnabled && !settings.muted) {
          speak(fallback.spokenSummary, { language });
        }
      } finally {
        setLoadingErrorHelp(false);
      }
    },
    [settings.errorVoiceEnabled, settings.language, settings.muted, speak, user?.preferredLanguage]
  );

  const clearError = useCallback(() => {
    setActiveError(null);
  }, []);

  return (
    <VoiceContext.Provider
      value={{
        settings,
        personalSettings,
        platformSettings,
        availableVoices,
        isSpeaking,
        reducedMotion: settings.reducedMotion,
        welcomePromptVisible,
        dismissWelcomePrompt,
        refreshVoiceSettings,
        updateVoiceSettings,
        toggleMute,
        toggleReducedMotion,
        speak,
        previewVoice,
        stopSpeaking,
        playWelcomeOncePerSession,
        replayWelcomeNow,
        reportError,
        clearError,
      }}
    >
      {children}

      {/* Browser-autoplay respectful welcome bar */}
      {welcomePromptVisible && user && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 z-40 max-w-sm rounded-xl bg-white dark:bg-[#0D1A2D] border border-sky-200 dark:border-sky-800 shadow-lg p-4 ksai-fade-up">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
              <Volume2 className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                KSAI Welcome Voice Ready
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Tap to hear your friendly greeting in your saved language.
              </p>
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={replayWelcomeNow}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors"
                >
                  Play Welcome
                </button>
                <button
                  type="button"
                  onClick={dismissWelcomePrompt}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Intelligent Error Assistance Modal */}
      {(activeError || loadingErrorHelp) && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0D1A2D] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden ksai-fade-up">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-rose-50/70 dark:bg-rose-950/30">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 flex items-center justify-center">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-slate-900 dark:text-white text-base">
                    {loadingErrorHelp ? 'Analyzing What Happened...' : activeError?.explanation.errorTitle}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    KSAI Intelligent Error Assistant
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  clearError();
                }}
                aria-label="Close error help"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {loadingErrorHelp ? (
                <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  Preparing clear instructions in your language...
                </div>
              ) : activeError ? (
                <>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      What Happened
                    </p>
                    <p className="text-sm text-slate-800 dark:text-slate-100 mt-1">
                      {activeError.explanation.whatHappened}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Why It Happened
                    </p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                      {activeError.explanation.whyItHappened}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                      How To Fix It
                    </p>
                    <ul className="space-y-2">
                      {activeError.explanation.stepsToFix.map((step, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                          <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        if (isSpeaking) {
                          stopSpeaking();
                        } else {
                          speak(activeError.explanation.spokenSummary, { forceUnmuted: true });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      {isSpeaking ? 'Stop Voice' : 'Speak Instructions'}
                    </button>

                    <div className="flex items-center gap-2">
                      {activeError.retryFn && (
                        <button
                          type="button"
                          onClick={() => {
                            const fn = activeError.retryFn;
                            stopSpeaking();
                            clearError();
                            fn?.();
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Retry Now
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          stopSpeaking();
                          clearError();
                        }}
                        className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                      >
                        Got It
                      </button>
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </VoiceContext.Provider>
  );
};

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error('useVoice must be used inside VoiceProvider');
  return ctx;
}
