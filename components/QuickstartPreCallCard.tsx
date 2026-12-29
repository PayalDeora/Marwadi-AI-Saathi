'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  AudioLines,
  Check,
  ChevronDown,
  Globe,
  Languages,
  MessageCircleHeart,
  Mic,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  Waves,
} from 'lucide-react';
import type { SaathiLanguage, SaathiTheme, SaathiVoice } from '@/types/conversation';
import {
  MODEL_OPTIONS,
  supportsThinkingLevel,
  type SupportedModel,
  type ThinkingLevel,
} from '@/lib/gemini-live-models';
import {
  REST_MOUTH,
  getVisemeShape,
  stepMouthShape,
  textToVisemes,
  type MouthShape,
} from '@/lib/lip-sync';
import { ModelSelect } from './ModelSelect';
import { ThinkingLevelChoice } from './ThinkingLevelChoice';
import { RajasthaniAvatarSvg } from './RajasthaniAvatarSvg';
import { CornerLotus, HangingLantern, MehrabCrown, MehrangarhBackdrop, MehrangarhFort, ToranGarland } from './RajasthaniMotifs';
import { WebResearchPanel } from './WebResearchPanel';

type QuickstartPreCallCardProps = {
  isLoading: boolean;
  error: string | null;
  onStartConversation: () => void;
  language: SaathiLanguage;
  onLanguageChange: (language: SaathiLanguage) => void;
  voice: SaathiVoice;
  onVoiceChange: (voice: SaathiVoice) => void;
  theme?: SaathiTheme;
  onThemeChange?: (theme: SaathiTheme) => void;
  model: SupportedModel;
  onModelChange: (model: SupportedModel) => void;
  thinkingLevel: ThinkingLevel | undefined;
  onThinkingLevelChange: (level: ThinkingLevel | undefined) => void;
  onReplayCurtain?: () => void;
};

const LANGUAGES: { id: SaathiLanguage; label: string; sub: string }[] = [
  { id: 'marwadi', label: 'मारवाड़ी', sub: 'Marwadi' },
  { id: 'hindi', label: 'हिन्दी', sub: 'Hindi' },
];

type StarterChip = {
  id: string;
  label: string;
  marwadi: string;
  hindi: string;
};

const THEME_SWATCHES: { id: SaathiTheme; label: string; color: string; ring: string }[] = [
  { id: 'sunset', label: 'रॉयल संध्या', color: '#D91B5C', ring: '#F5C96B' },
  { id: 'bandhani', label: 'सिंदूरी बंधेज', color: '#8F191E', ring: '#F5C96B' },
  { id: 'emerald', label: 'मोर पन्ना', color: '#135E54', ring: '#F5C96B' },
];

const STARTERS: StarterChip[] = [
  {
    id: 'welcome',
    label: 'बोलो सा',
    marwadi: 'बोलो सा! खम्मा घणी—आज मन में के मीठी बात चल री है?',
    hindi: 'बोलिए जी! नमस्ते—आज मन में क्या बात चल रही है?',
  },
  {
    id: 'ramram',
    label: 'राम राम सा',
    marwadi: 'राम राम सा! आओ, बैठो—गरमा-गरम चाय के संग थोड़ी बातां करां।',
    hindi: 'राम राम जी! आइए, बैठिए—गरमा-गरम चाय के साथ थोड़ी बातें करते हैं।',
  },
  {
    id: 'khamma',
    label: 'खम्मा घणी',
    marwadi: 'खम्मा घणी सा! बचपन की कोई पुरानी याद सुनाओ, म्हने घणो आनंद आवेला।',
    hindi: 'नमस्ते जी! बचपन की कोई मीठी याद सुनाइए, मुझे बहुत अच्छा लगेगा।',
  },
  {
    id: 'proverb',
    label: 'मारवाड़ी बात',
    marwadi: 'घणो मान, मीठी वाणी—यही तो अपणे राजस्थान री असली शान है सा!',
    hindi: 'सच्चा सम्मान और मीठी वाणी—यही हमारी सबसे प्यारी पहचान है!',
  },
];

const FEATURES = [
  {
    icon: Waves,
    title: 'असली लिप-सिंक अवतार',
    desc: 'हर शब्द, स्वर और ठहराव के साथ 60fps में होंठों और भावों की जीवंत चाल।',
  },
  {
    icon: Languages,
    title: 'मारवाड़ी व हिन्दी अपनापन',
    desc: 'बोलचाल की मारवाड़ी और सरल हिन्दी में बिना टोके, इत्मीनान से बातचीत।',
  },
  {
    icon: ShieldCheck,
    title: 'निजी व सुरक्षित संवाद',
    desc: 'बातचीत कहीं सहेजी नहीं जाती—बस इस सत्र में आपकी स्क्रीन पर दिखती है।',
  },
];

export function QuickstartPreCallCard({
  isLoading,
  error,
  onStartConversation,
  language,
  onLanguageChange,
  voice,
  onVoiceChange,
  theme = 'sunset',
  onThemeChange,
  model,
  onModelChange,
  thinkingLevel,
  onThinkingLevelChange,
  onReplayCurtain,
}: QuickstartPreCallCardProps) {
  const [rememberPreference, setRememberPreference] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showWebResearch, setShowWebResearch] = useState(false);
  const [activeStarterId, setActiveStarterId] = useState(STARTERS[0].id);
  const [isDemoSpeaking, setIsDemoSpeaking] = useState(false);
  const [demoWordIndex, setDemoWordIndex] = useState(-1);
  const [previewFrame, setPreviewFrame] = useState<{
    mouth: MouthShape;
    blink: number;
    brow: number;
    tilt: number;
    bob: number;
    sway: number;
  }>({ mouth: REST_MOUTH, blink: 0, brow: 0, tilt: 0, bob: 0, sway: 0 });

  const demoUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const demoRef = useRef<{
    active: boolean;
    startMs: number;
    durationMs: number;
    words: string[];
    visemes: ReturnType<typeof textToVisemes>;
  }>({ active: false, startMs: 0, durationMs: 3600, words: [], visemes: [] });
  const mouthRef = useRef<MouthShape>(REST_MOUTH);

  const activeStarter = STARTERS.find((s) => s.id === activeStarterId) ?? STARTERS[0];
  const samplePhrase =
    activeStarter.id === 'welcome'
      ? voice === 'male'
        ? language === 'marwadi'
          ? 'खम्मा घणी सा! हथाई राम हाज़िर है—बोलो हुकुम, आज कुणसी ख़बर या बातां री रेल चलावां?'
          : 'खम्मा घणी सा! हथाई राम हाज़िर है। काम री बात हो या चाय-पाणी री हथाई, बताइए क्या चर्चा करें?'
        : language === 'marwadi'
          ? 'खम्मा घणी सा! पधारो सा, मैं हूं थारी ज्ञानू बाई—आराम सूं बताओ सा, आज किण बात माथे चर्चा करनी है?'
          : 'पधारो सा! मैं हूँ थारी ज्ञानू बाई। आराम से बताइए सा, आज मैं आपकी क्या सेवा करूँ?'
      : language === 'marwadi'
        ? activeStarter.marwadi
        : activeStarter.hindi;
  const sampleWords = samplePhrase.split(/\s+/);

  useEffect(() => {
    setRememberPreference(window.localStorage.getItem('ai-saathi-language') !== null);
  }, []);

  const stopDemo = useCallback(() => {
    const wasActive = demoRef.current.active;
    demoRef.current.active = false;
    demoUtteranceRef.current = null;
    setIsDemoSpeaking(false);
    setDemoWordIndex(-1);
    // Only cancel speechSynthesis if the pre-call demo itself started it, so
    // StrictMode unmount of this card never kills the landing curtain greeting.
    if (wasActive && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore synthesis cancel errors in restricted browsers.
      }
    }
  }, []);

  const playDemo = useCallback(
    (phrase: string) => {
      stopDemo();
      const words = phrase.split(/\s+/).filter(Boolean);
      const visemes = textToVisemes(phrase);
      const durationMs = Math.max(2800, words.length * 410);

      demoRef.current = {
        active: true,
        startMs: performance.now(),
        durationMs,
        words,
        visemes,
      };
      setIsDemoSpeaking(true);
      setDemoWordIndex(0);

      // Optional browser speech synthesis for real audio during the preview.
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          const synth = window.speechSynthesis;
          const utterance = new SpeechSynthesisUtterance(phrase);
          utterance.lang = 'hi-IN';
          const voices = synth.getVoices();
          const hindiVoices = [...voices]
            .filter((v) => v.lang.toLowerCase().startsWith('hi'))
            .sort((a, b) => Number(b.localService) - Number(a.localService));
          const namedFemale = hindiVoices.find((v) =>
            /swara|heera|kalpana|lekha|ananya|neerja|kavya|meera|aditi|priya|google\s*हिन्दी|female|woman/i.test(v.name),
          );
          const nonMale = hindiVoices.find(
            (v) => !/madhur|hemant|rishi|prabhat|aarav|vikram|ravi|deepak|\bmale\b|\bman\b/i.test(v.name),
          );
          const preferredVoice =
            voice === 'male'
              ? hindiVoices.find((v) => /madhur|hemant|rishi|prabhat|aarav|vikram|ravi|deepak|\bmale\b|\bman\b/i.test(v.name)) ??
                hindiVoices.find((v) => !/swara|heera|kalpana|lekha|ananya|neerja|female|woman/i.test(v.name)) ??
                hindiVoices[0]
              : namedFemale ?? nonMale ?? hindiVoices[0];
          if (preferredVoice) utterance.voice = preferredVoice;
          utterance.rate = voice === 'male' ? 0.82 : 0.92;
          utterance.pitch =
            voice === 'male'
              ? 0.55
              : namedFemale
                ? 1.06
                : 1.32;
          demoUtteranceRef.current = utterance;
          utterance.onstart = () => {
            if (demoRef.current.active) {
              // Sync viseme clock right to when audio actually starts playing.
              demoRef.current.startMs = performance.now();
            }
          };
          utterance.onboundary = (event) => {
            if (!demoRef.current.active || typeof event.charIndex !== 'number') return;
            const spokenPrefix = phrase.slice(0, event.charIndex).trim();
            const wIdx = spokenPrefix ? spokenPrefix.split(/\s+/).length : 0;
            setDemoWordIndex(Math.max(0, Math.min(words.length - 1, wIdx)));
          };
          utterance.onend = () => {
            if (demoRef.current.active) stopDemo();
          };
          utterance.onerror = () => {
            // Keep visual viseme demo running even if speechSynthesis isn't available.
          };
          synth.resume?.();
          synth.speak(utterance);
        } catch {
          // Graceful visual-only demo fallback.
        }
      }
    },
    [stopDemo, voice],
  );

  // Stop preview cleanly on unmount or when starting a live call.
  useEffect(() => stopDemo, [stopDemo]);

  // Smooth 60fps preview loop for idle blinking, breathing, and live lip-sync demo.
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let nextBlink = lastTime + 2200 + Math.random() * 2000;
    let blinkStart = -1;
    let currentBrow = 0;
    let currentTilt = 0;
    let currentBob = 0;
    let currentSway = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      let targetMouth: MouthShape = { ...REST_MOUTH, smile: 0.72 };
      let activeSpeaking = false;

      if (demoRef.current.active) {
        // Clamp elapsed >= 0 because a queued rAF callback's `now` can slightly precede performance.now().
        const elapsed = Math.max(0, now - demoRef.current.startMs);
        if (elapsed >= demoRef.current.durationMs + 450) {
          stopDemo();
        } else {
          activeSpeaking = true;
          const progress = Math.max(0, Math.min(1, elapsed / demoRef.current.durationMs));
          const wordCount = demoRef.current.words.length;
          if (wordCount > 0) {
            const wIdx = Math.max(0, Math.min(wordCount - 1, Math.floor(progress * wordCount)));
            setDemoWordIndex((prev) => (prev === wIdx ? prev : wIdx));
          }

          const cues = demoRef.current.visemes;
          if (cues.length > 0) {
            const vIdx = Math.max(0, Math.min(cues.length - 1, Math.floor(progress * cues.length)));
            const pulse = 0.62 + 0.34 * Math.abs(Math.sin(elapsed * 0.017));
            targetMouth = getVisemeShape(cues[vIdx], pulse);
          }
        }
      }

      const nextMouth = stepMouthShape(mouthRef.current, targetMouth, dtSec);
      mouthRef.current = nextMouth;

      let blink = 0;
      if (blinkStart < 0 && now >= nextBlink) blinkStart = now;
      if (blinkStart >= 0) {
        const p = (now - blinkStart) / 160;
        if (p >= 1) {
          blinkStart = -1;
          nextBlink = now + 2600 + Math.random() * 2800;
        } else {
          blink = Math.sin(p * Math.PI);
        }
      }

      const alpha = 1 - Math.exp(-10 * dtSec);
      currentBrow += ((activeSpeaking ? nextMouth.energy * 0.9 : 0) - currentBrow) * alpha;
      currentTilt +=
        ((activeSpeaking ? Math.sin(now * 0.0036) * 2.4 : Math.sin(now * 0.0012) * 0.9) - currentTilt) *
        alpha;
      currentBob +=
        ((activeSpeaking ? Math.sin(now * 0.008) * 1.4 - nextMouth.energy * 2 : Math.sin(now * 0.0018) * 1.2) -
          currentBob) *
        alpha;
      currentSway +=
        ((activeSpeaking ? Math.sin(now * 0.0062) * 0.9 : Math.sin(now * 0.0019) * 0.25) - currentSway) * alpha;

      setPreviewFrame({
        mouth: nextMouth,
        blink,
        brow: currentBrow,
        tilt: currentTilt,
        bob: currentBob,
        sway: currentSway,
      });

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [stopDemo]);

  const chooseLanguage = (value: SaathiLanguage) => {
    stopDemo();
    onLanguageChange(value);
    if (rememberPreference) window.localStorage.setItem('ai-saathi-language', value);
  };

  const handleModelChange = (next: SupportedModel) => {
    onModelChange(next);
    if (!supportsThinkingLevel(next)) {
      onThinkingLevelChange(undefined);
    }
  };

  return (
    <main className="animate-fade-up mx-auto w-full max-w-7xl px-5 pb-20 pt-6 sm:px-8 lg:px-12 lg:pt-8">
      {/* Top royal navigation header */}
      <header className="mb-1 flex flex-wrap items-center justify-between gap-4 pb-3">
        <div className="flex items-center gap-3.5">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[linear-gradient(145deg,#8d2634,#5c1421)] text-[#ffe9b3] shadow-[0_8px_22px_rgba(116,29,43,0.24)] ring-1 ring-[#d9b968]">
            <AudioLines size={22} strokeWidth={2.3} aria-hidden="true" />
          </div>
          <div>
            <p className="royal-heading-ink font-display text-2xl leading-none tracking-tight">AI Saathi</p>
            <p className="royal-muted-ink mt-1 text-xs font-medium tracking-wide">आपका मारवाड़ी आवाज़ साथी</p>
          </div>
          <span className="royal-placard hidden rounded-full px-3 py-1 text-xs font-bold sm:inline-flex">
            ✦ पधारो म्हारे मारवाड़
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onThemeChange && (
            <div
              className="inline-flex items-center gap-1.5 rounded-full border border-[#d6b267]/80 bg-[#fdf3de]/95 px-2.5 py-1 shadow-sm"
              role="group"
              aria-label="राजस्थानी बैकग्राउंड थीम चुनें"
            >
              {THEME_SWATCHES.map((sw) => {
                const active = sw.id === theme;
                return (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={() => onThemeChange(sw.id)}
                    aria-pressed={active}
                    title={sw.label}
                    className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold transition ${
                      active
                        ? 'bg-[#5b1114] text-[#fff4d8] shadow-sm'
                        : 'text-[#6c3b28] hover:bg-[#f2dfbc]'
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full border"
                      style={{ backgroundColor: sw.color, borderColor: sw.ring }}
                      aria-hidden="true"
                    />
                    <span className="hidden md:inline">{sw.label}</span>
                  </button>
                );
              })}
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowWebResearch(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc899] bg-[#fdf3de]/95 px-3.5 py-1.5 text-xs font-semibold text-[#6b2824] shadow-sm transition hover:border-[#b58a3a] hover:bg-[#fff4de]"
          >
            <Globe size={13} className="text-[#8c191d]" aria-hidden="true" />
            वेब खोज
          </button>
          {onReplayCurtain && (
            <button
              type="button"
              onClick={onReplayCurtain}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc899] bg-[#fdf3de]/95 px-3.5 py-1.5 text-xs font-semibold text-[#6b2824] shadow-sm transition hover:border-[#b58a3a] hover:bg-[#fff4de]"
            >
              <RotateCcw size={13} aria-hidden="true" />
              पर्दा फिर देखें
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#176b3c]/40 bg-[#e8f5ec] px-3 py-1.5 text-xs font-semibold text-[#175933]">
            <span className="h-2 w-2 rounded-full bg-[#1d7a44]" aria-hidden="true" />
            तैयार
          </span>
        </div>
      </header>
      <ToranGarland className="mb-7 opacity-90" />

      {/* Main hero split */}
      <div className="grid items-start gap-10 lg:grid-cols-[1.06fr_0.94fr] lg:gap-12">
        <section className="min-w-0">
          <p className="royal-placard mb-3 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-bold">
            <Sparkles size={15} className="text-[#d67f22]" aria-hidden="true" /> आपकी बोली, रियल-टाइम लिप-सिंक के साथ
          </p>

          <h1 className="royal-heading-ink font-display text-5xl leading-[1.12] tracking-[-0.02em] sm:text-6xl lg:text-[4.35rem]">
            पधारो सा,
            <span className="royal-warm-ink mt-1 block">थोड़ी बातां करां?</span>
          </h1>

          <p className="royal-body-ink mt-5 max-w-xl text-lg leading-8 sm:text-xl sm:leading-9">
            दिन केड़ो बीत्यो? पुरानी याद हो, घर-परिवार की बात हो या बस हल्की-फुल्की गपशप—आपका
            <strong className="royal-heading-ink font-bold"> AI Saathi </strong>
            इत्मीनान से सुनण और जवाब देण खातर यहीं है।
          </p>

          {/* Primary CTA row */}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => {
                stopDemo();
                onStartConversation();
              }}
              disabled={isLoading}
              className="royal-shimmer-btn group inline-flex min-h-[62px] items-center justify-center gap-3 rounded-2xl bg-[linear-gradient(135deg,#7f1f30_0%,#5c1421_100%)] px-8 text-lg font-bold text-[#fffaf0] shadow-[0_14px_30px_rgba(116,29,43,0.28)] ring-1 ring-[#d9b968]/70 transition hover:-translate-y-0.5 hover:shadow-[0_18px_36px_rgba(116,29,43,0.34)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#c5963e]/45 disabled:cursor-wait disabled:opacity-75"
              aria-label={isLoading ? 'साथी से जुड़ रहे हैं' : 'साथी से बात शुरू करें'}
            >
              {isLoading ? (
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <Mic size={21} aria-hidden="true" />
              )}
              {isLoading ? 'जुड़ रहे हैं…' : 'साथी से बात करें'}
              {!isLoading && (
                <ArrowUpRight
                  size={19}
                  className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-3 rounded-xl border border-[#e3b2ac] bg-[#fdf0ee] px-4 py-2.5 text-sm font-semibold text-[#9a2e25]">
              {error}
            </p>
          )}

          {/* Setup Card: Language, Voice & Collapsible Model Drawer */}
          <div className="royal-glass-card mt-7 rounded-3xl p-5 sm:p-6">
            <div className="space-y-5">
              {/* Language selector */}
              <div>
                <p className="mb-2.5 flex items-center gap-2 text-sm font-bold text-[#54202a]">
                  <Languages size={17} className="text-[#a45e32]" aria-hidden="true" /> बात करने की भाषा
                </p>
                <div className="grid grid-cols-2 gap-3" role="group" aria-label="बात करने की भाषा चुनें">
                  {LANGUAGES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => chooseLanguage(item.id)}
                      aria-pressed={language === item.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border-2 px-4 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#741d2b]/15 ${
                        language === item.id
                          ? 'border-[#741d2b] bg-[#f8e7e2] text-[#54202a] shadow-sm'
                          : 'border-[#e2d1b2] bg-[#fffdf8] text-[#655a50] hover:border-[#c5a55c]'
                      }`}
                    >
                      <span>
                        <span className="block text-base font-bold leading-tight">{item.label}</span>
                        <span className="mt-0.5 block text-xs opacity-80">{item.sub}</span>
                      </span>
                      {language === item.id && <Check size={17} className="shrink-0 text-[#741d2b]" aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Voice selector using the exact single Rajasthani SVG avatar */}
              <div>
                <p className="mb-2.5 flex items-center gap-2 text-sm font-bold text-[#54202a]">
                  <Volume2 size={17} className="text-[#a45e32]" aria-hidden="true" /> Saathi का अवतार व आवाज़
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="group" aria-label="Saathi की आवाज़ चुनें">
                  {(
                    [
                      { id: 'male', label: 'हथाई राम (पुरुष)', sub: 'Algenib · गहरी, रौबदार जोधपुरी आवाज़' },
                      { id: 'female', label: 'ज्ञानू बाई (महिला)', sub: 'Aoede · मीठी, विनम्र महिला आवाज़' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={voice === item.id}
                      onClick={() => {
                        stopDemo();
                        onVoiceChange(item.id);
                      }}
                      className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#741d2b]/15 ${
                        voice === item.id
                          ? 'border-[#741d2b] bg-[#f8e7e2] text-[#54202a] shadow-sm'
                          : 'border-[#e2d1b2] bg-[#fffdf8] text-[#655a50] hover:border-[#c5a55c]'
                      }`}
                    >
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full border-2 border-[#d4b163] bg-[#fff4de]">
                        <RajasthaniAvatarSvg voice={item.id} compact className="h-full w-full" />
                      </div>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold leading-tight">{item.label}</span>
                        <span className="mt-0.5 block text-xs opacity-75">{item.sub}</span>
                      </span>
                      {voice === item.id && <Check size={16} className="ml-auto shrink-0 text-[#741d2b]" aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer utility row: remember preference + collapsible AI model settings */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#e8d9bc] pt-4">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#63584f]">
                <input
                  type="checkbox"
                  checked={rememberPreference}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setRememberPreference(checked);
                    if (checked) window.localStorage.setItem('ai-saathi-language', language);
                    else window.localStorage.removeItem('ai-saathi-language');
                  }}
                  className="h-4 w-4 rounded border-[#b9a37e] accent-[#741d2b]"
                />
                <span>मेरी भाषा याद रखें</span>
              </label>

              <button
                type="button"
                aria-expanded={showAdvanced}
                onClick={() => setShowAdvanced((open) => !open)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#741d2b] transition hover:bg-[#f6e8d5]"
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                उन्नत मॉडल सेटिंग्स
                <ChevronDown
                  size={14}
                  className={`transition-transform duration-200 ${showAdvanced ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>

            {showAdvanced && (
              <div className="mt-3 rounded-2xl border border-[#e6d5b5] bg-[#fffaf0]/90 p-4">
                <ModelSelect
                  label="Gemini Live Model"
                  options={MODEL_OPTIONS}
                  value={model}
                  onChange={handleModelChange}
                  disabled={isLoading}
                />
                {supportsThinkingLevel(model) && (
                  <ThinkingLevelChoice
                    thinkingLevel={thinkingLevel}
                    onThinkingLevelChange={onThinkingLevelChange}
                    disabled={isLoading}
                  />
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right: Live Interactive Rajasthani Avatar Showcase */}
        <aside className="animate-fade-up animate-fade-up-d2 mx-auto w-full max-w-[33rem] lg:max-w-none" aria-label="AI Saathi लाइव प्रीव्यू">
          <div className="relative overflow-hidden rounded-[2.2rem] border-2 border-[#f2c464] bg-[radial-gradient(ellipse_at_50%_20%,#fffdf8_0%,#fce3b5_58%,#e7b46a_100%)] p-5 shadow-[0_28px_75px_rgba(20,4,28,0.45),0_0_42px_rgba(255,184,77,0.2)] sm:p-6">
            <CornerLotus className="absolute left-2 top-2 h-11 w-11" />
            <CornerLotus flip className="absolute right-2 top-2 h-11 w-11" />
            <HangingLantern className="royal-lantern-sway absolute left-2 top-11 hidden h-24 w-10 sm:block" />
            <HangingLantern className="royal-lantern-sway absolute right-2 top-11 hidden h-24 w-10 sm:block [animation-delay:0.8s]" />

            {/* Top heritage badge */}
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="royal-placard inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold">
                <Sparkles size={13} className="text-[#d67f22]" aria-hidden="true" />
                {isDemoSpeaking ? 'लाइव लिप-सिंक प्रीव्यू' : 'खम्मा घणी सा'}
              </span>
              <span className="rounded-full border border-[#f2c46b] bg-[#9e1a18] px-3 py-1 text-[11px] font-bold tracking-wide text-[#fff3d2] shadow-sm">
                60 FPS LIP-SYNC
              </span>
            </div>

            {/* Golden Rajput Mehrab Arch containing the live animated avatar */}
            <div className="relative mx-auto mt-2 flex max-w-[21rem] flex-col items-center">
              <MehrabCrown className="mb-0.5 h-6 w-44" />
              <div
                className={`relative aspect-square w-full overflow-hidden rounded-[44%_44%_1.75rem_1.75rem] border-[4px] border-[#d4b163] bg-[radial-gradient(circle_at_50%_42%,#ffffff_0%,#fffaf0_58%,#f4e2bf_100%)] shadow-[inset_0_0_0_2px_rgba(255,255,255,0.75),0_18px_36px_rgba(88,30,36,0.16)] ${isDemoSpeaking ? '' : 'royal-avatar-float'}`}
              >
                <MehrangarhBackdrop className="absolute inset-x-0 bottom-0 h-[48%] w-full opacity-90" />
                <RajasthaniAvatarSvg
                  voice={voice}
                  mouth={previewFrame.mouth}
                  blinkAmount={previewFrame.blink}
                  browLift={previewFrame.brow}
                  headTilt={previewFrame.tilt}
                  headBob={previewFrame.bob}
                  ornamentSway={previewFrame.sway}
                  state={isDemoSpeaking ? 'speaking' : 'waiting'}
                  className="relative z-10 h-full w-full"
                />
              </div>

              {/* Word-by-word karaoke caption bubble styled like a scalloped Rajasthani placard */}
              <div className="royal-placard relative z-10 -mt-5 w-full rounded-2xl px-4 py-3.5 text-center">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#a06c2c]">
                  {voice === 'male' ? 'हथाई राम कह रहे हैं' : 'ज्ञानू बाई कह रही हैं'}
                </p>
                <p className="mt-1.5 flex flex-wrap justify-center gap-x-1.5 gap-y-0.5 text-base font-medium leading-7 text-[#4c2b2c]">
                  {sampleWords.map((word, idx) => (
                    <span
                      key={`${activeStarter.id}-${idx}`}
                      className={`rounded-md px-1 transition-colors duration-150 ${
                        isDemoSpeaking && idx === demoWordIndex
                          ? 'bg-[#741d2b] text-[#fff8eb] shadow-sm'
                          : isDemoSpeaking && idx < demoWordIndex
                            ? 'text-[#741d2b]'
                            : ''
                      }`}
                    >
                      {word}
                    </span>
                  ))}
                </p>
              </div>
            </div>

            {/* Interactive conversation starter chips */}
            <div className="mt-4">
              <p className="mb-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#755b45]">
                <MessageCircleHeart size={14} aria-hidden="true" />
                किसी भी विषय पर क्लिक करके आवाज़ व लिप-सिंक देखें:
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {STARTERS.map((starter) => {
                  const isActive = starter.id === activeStarterId;
                  return (
                    <button
                      key={starter.id}
                      type="button"
                      onClick={() => {
                        setActiveStarterId(starter.id);
                        const phrase = language === 'marwadi' ? starter.marwadi : starter.hindi;
                        playDemo(phrase);
                      }}
                      className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                        isActive
                          ? 'border-[#741d2b] bg-[#741d2b] text-[#fff7e6] shadow-sm'
                          : 'border-[#d6bc88] bg-[#fffaf0] text-[#633638] hover:border-[#b58a3a] hover:bg-[#fff2d4]'
                      }`}
                    >
                      {starter.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Gold filigree divider + Feature highlights strip */}
      <div className="royal-gold-divider my-12 text-sm font-semibold tracking-widest">✦</div>

      <section aria-label="AI Saathi विशेषताएँ" className="grid gap-4 md:grid-cols-3">
        {FEATURES.map((feat, idx) => {
          const Icon = feat.icon;
          const badgeTone = idx === 1
            ? 'border-[#0f6b68]/45 bg-[#0f6b68] text-[#fff6e2]'
            : idx === 2
              ? 'border-[#c9963a]/65 bg-[#b8671b] text-[#fff6e2]'
              : 'border-[#e2c68e] bg-[#6e1423] text-[#ffe6a5]';
          return (
            <article
              key={feat.title}
              className="royal-glass-card flex items-start gap-4 rounded-2xl p-5 transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(86,32,38,0.12)]"
            >
              <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border shadow-sm ${badgeTone}`}>
                <Icon size={20} aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#54202a]">{feat.title}</h2>
                <p className="mt-1 text-sm leading-6 text-[#695c50]">{feat.desc}</p>
              </div>
            </article>
          );
        })}
      </section>

      <div className="mt-10">
        <MehrangarhFort />
      </div>
      {/* Live Google Search Research Drawer */}
      <WebResearchPanel
        isOpen={showWebResearch}
        onClose={() => setShowWebResearch(false)}
        language={language}
        voice={voice}
      />
    </main>
  );
}
