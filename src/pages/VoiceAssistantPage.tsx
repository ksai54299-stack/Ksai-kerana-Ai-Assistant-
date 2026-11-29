import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../context/VoiceContext';
import { apiRequest } from '../lib/api';
import { formatDateTime, LANGUAGES } from '../lib/format';
import { ThreeKiranaScene } from '../components/ThreeKiranaScene';

interface InterpretedResponse {
  conversationId: number;
  intent: string;
  requiresConfirmation: boolean;
  confidence: number;
  spokenReply: string;
  actionSummary: string;
  saleAmount?: number;
  paymentMethod?: string;
  saleItems?: Array<{ productId?: number; productName: string; quantity: number }>;
  productId?: number;
  productName?: string;
  quantity?: number;
  expenseAmount?: number;
  expenseCategory?: string;
  expenseDescription?: string;
  customerId?: number;
  customerName?: string;
  customerMobile?: string;
}

interface VoiceHistoryItem {
  id: number;
  language: string;
  userInput: string;
  interpretedIntent: string;
  assistantResponse: string;
  executed: boolean;
  createdAt: string;
}

const SAMPLE_PROMPTS = [
  'Today how much business did I do?',
  'Add 500 rupees sale',
  'Which products are running out?',
  'Add 20 packets of Parle-G biscuits',
  'Add 200 rupees transport expense',
  'Show customers who have pending payments',
];

export const VoiceAssistantPage: React.FC = () => {
  const { user, shop } = useAuth();
  const {
    settings: voiceSettings,
    availableVoices,
    speak,
    stopSpeaking,
    toggleMute,
    updateVoiceSettings,
    reportError,
    reducedMotion,
  } = useVoice();

  const [language, setLanguage] = useState(
    (voiceSettings.language || user?.preferredLanguage || 'en').split('-')[0]
  );
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [typedInput, setTypedInput] = useState('');
  const [processing, setProcessing] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState('');
  const [speechUnavailable, setSpeechUnavailable] = useState(false);

  const [pendingAction, setPendingAction] = useState<InterpretedResponse | null>(null);
  const [assistantReply, setAssistantReply] = useState<string>('');
  const [statusNote, setStatusNote] = useState<string>('');
  const [history, setHistory] = useState<VoiceHistoryItem[]>([]);
  const [show3D, setShow3D] = useState(false);

  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    setLanguage((voiceSettings.language || user?.preferredLanguage || 'en').split('-')[0]);
  }, [voiceSettings.language, user?.preferredLanguage]);

  const loadHistory = useCallback(async () => {
    try {
      const rows = await apiRequest<VoiceHistoryItem[]>('/api/voice/history');
      setHistory(rows);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const submitCommand = useCallback(
    async (commandText: string) => {
      const clean = commandText.trim();
      if (!clean) return;
      setProcessing(true);
      setError('');
      setStatusNote('');
      setPendingAction(null);

      try {
        const res = await apiRequest<InterpretedResponse>('/api/voice/interpret', {
          method: 'POST',
          body: JSON.stringify({ transcript: clean, language }),
        });

        setAssistantReply(res.spokenReply);
        if (voiceSettings.assistantVoiceEnabled && !voiceSettings.muted) {
          speak(res.spokenReply, { language });
        }

        if (res.requiresConfirmation && res.intent !== 'clarify') {
          setPendingAction(res);
        }
        await loadHistory();
      } catch (err: any) {
        const msg = err?.message || 'Unable to process voice command.';
        setError(msg);
        reportError(err, 'voice_interpret', () => submitCommand(clean), language);
      } finally {
        setProcessing(false);
      }
    },
    [language, loadHistory, reportError, speak, voiceSettings.assistantVoiceEnabled, voiceSettings.muted]
  );

  const toggleMicrophone = async () => {
    setError('');
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRec) {
      setSpeechUnavailable(true);
      const msg = 'Browser speech recognition is unavailable here. Use the typed command box below.';
      setError(msg);
      reportError(msg, 'voice_recognition', undefined, language);
      return;
    }

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      }
    } catch (micErr) {
      setSpeechUnavailable(true);
      const msg = 'Microphone permission denied. Please allow microphone access in your browser.';
      setError(msg);
      reportError(micErr instanceof Error ? micErr : msg, 'microphone_permission', toggleMicrophone, language);
      return;
    }

    const recognition = new SpeechRec();
    const bcp47 = LANGUAGES.find((l) => l.code === language)?.bcp47 || 'en-IN';
    recognition.lang = bcp47;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let finalHeard = '';

    recognition.onstart = () => {
      setListening(true);
      setTranscript('');
    };

    recognition.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const resText = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalHeard += resText + ' ';
        } else {
          interim += resText;
        }
      }
      setTranscript((finalHeard + interim).trim());
    };

    recognition.onerror = (event: any) => {
      setListening(false);
      if (event.error !== 'no-speech') {
        const msg = `Speech recognition error (${event.error}). You can type your command below.`;
        setError(msg);
        reportError(msg, 'voice_recognition', toggleMicrophone, language);
      }
    };

    recognition.onend = () => {
      setListening(false);
      const textToRun = finalHeard.trim();
      if (textToRun) {
        submitCommand(textToRun);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    setExecuting(true);
    setError('');
    try {
      await apiRequest('/api/voice/execute', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: pendingAction.conversationId,
          intent: pendingAction.intent,
          actionData: pendingAction,
        }),
      });
      setStatusNote(`Confirmed & saved: ${pendingAction.actionSummary}`);
      if (voiceSettings.assistantVoiceEnabled && !voiceSettings.muted) {
        speak('Transaction saved successfully.', { language });
      }
      setPendingAction(null);
      await loadHistory();
    } catch (err: any) {
      const msg = err?.message || 'Failed to save confirmed transaction.';
      setError(msg);
      reportError(err, 'voice_execute', handleConfirmAction, language);
    } finally {
      setExecuting(false);
    }
  };

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedInput.trim()) return;
    setTranscript(typedInput.trim());
    submitCommand(typedInput.trim());
    setTypedInput('');
  };

  return (
    <div className="space-y-6">
      {/* Language, Voice & 3D View Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-2">
            <span>Language</span>
            <select
              value={language}
              onChange={(e) => {
                const nextLang = e.target.value;
                setLanguage(nextLang);
                updateVoiceSettings({ language: nextLang, followPlatformDefault: false }).catch(() => {});
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.native})
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-2">
            <span>Gender</span>
            <select
              value={voiceSettings.voiceGender}
              onChange={(e) =>
                updateVoiceSettings({
                  voiceGender: e.target.value as 'auto' | 'female' | 'male',
                  followPlatformDefault: false,
                }).catch(() => {})
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            >
              <option value="female">Female Voice</option>
              <option value="male">Male Voice</option>
              <option value="auto">Auto</option>
            </select>
          </label>

          <label className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-2">
            <span>Voice</span>
            <select
              value={voiceSettings.voiceUri}
              onChange={(e) =>
                updateVoiceSettings({ voiceUri: e.target.value, followPlatformDefault: false }).catch(
                  () => {}
                )
              }
              className="max-w-[180px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            >
              <option value="default">Auto Regional Voice</option>
              {availableVoices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!voiceSettings.muted) stopSpeaking();
              toggleMute();
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            {!voiceSettings.muted ? (
              <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-400" />
            )}
            {!voiceSettings.muted ? 'Voice On' : 'Muted'}
          </button>

          <button
            type="button"
            onClick={() => setShow3D((s) => !s)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
              show3D
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            {show3D ? 'Hide 3D Counter' : '3D Counter Twin'}
          </button>
        </div>
      </div>

      {show3D && (
        <ThreeKiranaScene
          mode="studio"
          voiceActive={listening || processing}
          shopName={shop?.name || 'KSAI Kirana'}
        />
      )}

      {/* Voice Centerpiece Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col items-center text-center">
          <div className="text-xs font-medium text-[#7C3AED]">
            KSAI Multilingual Voice Command Engine
          </div>
          <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            Tap the Microphone and Speak Naturally
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md">
            Financial transactions always display a confirmation preview before saving to your shop
            ledger.
          </p>

          {/* Large Animated Microphone Button */}
          <div className="relative my-8 flex items-center justify-center">
            {listening && !reducedMotion && (
              <>
                <span className="absolute w-36 h-36 rounded-full bg-[#7C3AED]/25 animate-voice-ripple" />
                <span
                  className="absolute w-32 h-32 rounded-full bg-sky-500/20 animate-voice-ripple"
                  style={{ animationDelay: '0.5s' }}
                />
              </>
            )}
            <button
              type="button"
              onClick={toggleMicrophone}
              disabled={processing}
              aria-label={listening ? 'Stop listening' : 'Start voice command'}
              className={`relative z-10 w-28 h-28 rounded-full flex flex-col items-center justify-center text-white shadow-lg transition-transform active:scale-95 cursor-pointer ${
                listening
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-[#7C3AED] hover:bg-[#6D28D9]'
              }`}
            >
              {listening ? <MicOff className="w-9 h-9" /> : <Mic className="w-9 h-9" />}
              <span className="mt-1 text-[11px] font-semibold">
                {listening ? 'Listening' : processing ? 'Thinking' : 'Speak'}
              </span>
            </button>
          </div>

          {transcript && (
            <div className="w-full max-w-xl mb-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-left text-xs">
              <span className="text-slate-500 dark:text-slate-400">You said: </span>
              <span className="font-medium text-slate-900 dark:text-white">{transcript}</span>
            </div>
          )}

          {error && (
            <div className="w-full max-w-xl mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
              {error}
            </div>
          )}

          {statusNote && (
            <div className="w-full max-w-xl mb-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusNote}</span>
            </div>
          )}

          {assistantReply && (
            <div className="w-full max-w-xl mb-5 p-4 rounded-xl bg-[#F4F8FC] dark:bg-[#0B1F3A] border border-sky-200 dark:border-sky-800 text-left">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                  KSAI Assistant Reply
                </span>
                <button
                  type="button"
                  onClick={() => speak(assistantReply, { language, forceUnmuted: true })}
                  className="text-[11px] text-sky-700 dark:text-sky-300 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Volume2 className="w-3 h-3" /> Replay
                </button>
              </div>
              <p className="mt-1 text-sm text-slate-900 dark:text-white leading-relaxed">
                {assistantReply}
              </p>
            </div>
          )}

          {pendingAction && (
            <div className="w-full max-w-xl mb-6 p-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 text-left space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-900 dark:text-amber-300">
                  Confirm Transaction Before Saving
                </div>
                <span className="text-xs font-mono text-amber-700 dark:text-amber-400">
                  {pendingAction.intent}
                </span>
              </div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                {pendingAction.actionSummary}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={executing}
                  onClick={handleConfirmAction}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {executing ? 'Saving...' : 'Confirm & Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAction(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Typed Fallback Input */}
          <form onSubmit={handleTypedSubmit} className="w-full max-w-xl flex items-center gap-2">
            <input
              type="text"
              value={typedInput}
              onChange={(e) => setTypedInput(e.target.value)}
              placeholder={
                speechUnavailable
                  ? 'Type your kirana command in any language...'
                  : 'Or type a command (e.g., Add 500 rupees sale)...'
              }
              className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <button
              type="submit"
              disabled={processing || !typedInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-sm font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>

          {/* Quick Sample Commands */}
          <div className="mt-5 w-full max-w-xl">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
              Try sample voice commands:
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setTranscript(sample);
                    submitCommand(sample);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Voice Command Audit History */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Recent Voice Sessions
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Logged to ai_conversations table
          </p>

          <div className="mt-4 space-y-3 overflow-y-auto max-h-[500px] pr-1">
            {history.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No voice interactions yet. Speak or type a command to begin.
              </p>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F4F8FC] dark:bg-[#071120] text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {item.interpretedIntent} · {item.executed ? 'Executed' : 'Preview'}
                    </span>
                    <span className="tabular-nums">{formatDateTime(item.createdAt)}</span>
                  </div>
                  <div className="font-medium text-slate-900 dark:text-white">
                    “{item.userInput}”
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{item.assistantResponse}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
