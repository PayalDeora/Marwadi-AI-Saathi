'use client';

import { useState, useRef, Suspense, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import type { RTMClient } from 'agora-rtm';
import type {
  AgoraTokenData,
  AgoraRenewalTokens,
} from '../types/conversation';
import { ErrorBoundary } from './ErrorBoundary';
import { LoadingSkeleton } from './LoadingSkeleton';
import { QuickstartPreCallCard } from './QuickstartPreCallCard';
import { Volume2 } from 'lucide-react';
import { DEFAULT_MODEL, type SupportedModel, type ThinkingLevel } from '@/lib/gemini-live-models';
import type { SaathiLanguage, SaathiTheme, SaathiVoice } from '@/types/conversation';

// Dynamically import the ConversationComponent with ssr disabled
const ConversationComponent = dynamic(() => import('./ConversationComponent'), {
  ssr: false,
});

// Dynamically import AgoraRTCProvider (browser-only).
// The AgoraVoiceAI toolkit is initialized inside ConversationComponent after
// the RTC join succeeds, so this wrapper only needs to provide the RTC client.
const AgoraProvider = dynamic(
  async () => {
    const { AgoraRTCProvider, default: AgoraRTC } =
      await import('agora-rtc-react');
    return {
      default: function AgoraProviders({
        children,
      }: {
        children: React.ReactNode;
      }) {
        // useRef persists across StrictMode's simulated unmount/remount, so only
        // one RTC client is ever created per session (useMemo creates two in StrictMode).
        const clientRef = useRef<ReturnType<
          typeof AgoraRTC.createClient
        > | null>(null);
        if (!clientRef.current) {
          clientRef.current = AgoraRTC.createClient({
            mode: 'rtc',
            codec: 'vp8',
          });
        }
        return (
          <AgoraRTCProvider client={clientRef.current}>
            {children}
          </AgoraRTCProvider>
        );
      },
    };
  },
  { ssr: false },
);

export default function LandingPage() {
  const [showConversation, setShowConversation] = useState(false);
  // Start with curtains drawn so refresh shows velvet drapes immediately on frame 0 (no flash).
  const [showCurtain, setShowCurtain] = useState(true);
  const [curtainPhase, setCurtainPhase] = useState<'waiting' | 'speaking' | 'opening'>('waiting');
  const [needsTapToHear, setNeedsTapToHear] = useState(false);
  const [curtainKey, setCurtainKey] = useState(0);
  const curtainBeginOpenRef = useRef<(() => void) | null>(null);
  const curtainSpeakNowRef = useRef<(() => void) | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  // undefined = model default: the route omits mllm.params.thinking_level.
  const [model, setModel] = useState<SupportedModel>(DEFAULT_MODEL);
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel | undefined>(undefined);
  const [language, setLanguage] = useState<SaathiLanguage>('marwadi');
  const [voice, setVoice] = useState<SaathiVoice>('male');
  const [theme, setTheme] = useState<SaathiTheme>('sunset');

  useEffect(() => {
    const saved = window.localStorage.getItem('ai-saathi-language');
    if (saved === 'marwadi' || saved === 'hindi') setLanguage(saved);
    const savedVoice = window.localStorage.getItem('ai-saathi-voice');
    if (savedVoice === 'male' || savedVoice === 'female') setVoice(savedVoice);
    const savedTheme = window.localStorage.getItem('ai-saathi-theme');
    if (savedTheme === 'sunset' || savedTheme === 'bandhani' || savedTheme === 'emerald') {
      setTheme(savedTheme);
    }
  }, []);

  const handleThemeChange = (next: SaathiTheme) => {
    setTheme(next);
    try {
      window.localStorage.setItem('ai-saathi-theme', next);
    } catch {
      // Ignore storage access errors.
    }
  };

  useEffect(() => {
    // Play studio-quality Gemini TTS greeting WAV (/greeting-male.wav or /greeting-female.wav)
    // and part the velvet curtains IN SYNC so speech finishes right as the curtains dismiss.
    let cancelled = false;
    let started = false;
    let opening = false;
    let audioEnded = false;
    let animDone = false;
    let lastGestureMs = -1000;
    let animTimer: number | undefined;
    let safetyCapTimer: number | undefined;

    // Always welcome with Hathai Ram's trimmed studio WAV voice (/greeting-male.wav, Algenib).
    const audio = new Audio('/greeting-male.wav');
    audio.preload = 'auto';
    audio.volume = 1;
    // Natural chat-intro pacing matching Hathai Ram's live voice.
    audio.preservesPitch = true;
    audio.playbackRate = 1.06;
    activeAudioRef.current = audio;

    const clearTimers = () => {
      if (animTimer !== undefined) window.clearTimeout(animTimer);
      if (safetyCapTimer !== undefined) window.clearTimeout(safetyCapTimer);
    };

    const stopAudio = () => {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // Ignore pause errors.
      }
    };

    const tryDismissCurtain = () => {
      if (cancelled || !opening) return;
      if (animDone && audioEnded) {
        if (safetyCapTimer !== undefined) window.clearTimeout(safetyCapTimer);
        setShowCurtain(false);
      }
    };

    const beginOpening = (withAudio = false) => {
      if (cancelled || opening) return;
      opening = true;
      if (!withAudio) audioEnded = true;
      setNeedsTapToHear(false);
      setCurtainPhase('opening');
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      // Match the crisp 3.05s velvet parting animation so the energetic ~3.0s greeting finishes together.
      animTimer = window.setTimeout(() => {
        animDone = true;
        tryDismissCurtain();
      }, 3050);
      safetyCapTimer = window.setTimeout(() => {
        if (!cancelled) {
          audioEnded = true;
          animDone = true;
          setShowCurtain(false);
        }
      }, 4800);
    };

    const onAudioPlaying = () => {
      if (cancelled) return;
      started = true;
      setNeedsTapToHear(false);
      setCurtainPhase('speaking');
      beginOpening(true);
    };

    const onAudioEnded = () => {
      audioEnded = true;
      if (!cancelled && !opening) {
        beginOpening(false);
      } else {
        tryDismissCurtain();
      }
    };

    const onAudioError = () => {
      audioEnded = true;
      if (!cancelled && !opening) {
        beginOpening(false);
      } else {
        tryDismissCurtain();
      }
    };

    audio.addEventListener('playing', onAudioPlaying);
    audio.addEventListener('ended', onAudioEnded);
    audio.addEventListener('error', onAudioError);

    const playGreeting = (fromUserGesture = false) => {
      if (cancelled || opening || started) return;
      if (fromUserGesture) {
        const now = performance.now();
        if (now - lastGestureMs < 400) return;
        lastGestureMs = now;
      }
      try {
        audio.currentTime = 0;
        const promise = audio.play();
        if (promise && typeof promise.then === 'function') {
          promise.catch(() => {
            // Browser blocked un-interacted autoplay — hold curtains with clear tap prompt.
            if (!cancelled && !started && !opening) {
              setNeedsTapToHear(true);
            }
          });
        }
      } catch {
        if (!cancelled && !started && !opening) {
          setNeedsTapToHear(true);
        }
      }
    };

    curtainBeginOpenRef.current = () => {
      stopAudio();
      beginOpening(false);
    };
    curtainSpeakNowRef.current = () => {
      if (!started && !opening) playGreeting(true);
    };

    const onFirstGesture = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-curtain-skip="true"]')) return;
      if (!started && !opening) playGreeting(true);
    };

    window.addEventListener('pointerdown', onFirstGesture);
    window.addEventListener('keydown', onFirstGesture);

    // Attempt playback immediately on load (no tap required whenever browser allows autoplay).
    setCurtainPhase('waiting');
    setNeedsTapToHear(false);
    playGreeting(curtainKey > 0);

    return () => {
      cancelled = true;
      clearTimers();
      curtainBeginOpenRef.current = null;
      curtainSpeakNowRef.current = null;
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      audio.removeEventListener('playing', onAudioPlaying);
      audio.removeEventListener('ended', onAudioEnded);
      audio.removeEventListener('error', onAudioError);
      stopAudio();
      if (activeAudioRef.current === audio) {
        activeAudioRef.current = null;
      }
    };
  }, [curtainKey]);

  const handleVoiceChange = (next: SaathiVoice) => {
    setVoice(next);
    try {
      window.localStorage.setItem('ai-saathi-voice', next);
    } catch {
      // Ignore storage access errors.
    }
  };

  const handleReplayCurtain = () => {
    setCurtainPhase('waiting');
    setNeedsTapToHear(false);
    setShowCurtain(true);
    setCurtainKey((k) => k + 1);
  };

  // Preload heavy modules on mount so they're already cached when the user
  // clicks "Try it Now" — eliminates the ~1.8s dynamic-import delay.
  useEffect(() => {
    import('agora-rtc-react').catch(() => {});
    import('agora-rtm').catch(() => {});
  }, []);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agoraData, setAgoraData] = useState<AgoraTokenData | null>(null);
  const [rtmClient, setRtmClient] = useState<RTMClient | null>(null);
  const [agentJoinError, setAgentJoinError] = useState<string | null>(null);

  const handleStartConversation = async () => {
    setIsLoading(true);
    setError(null);
    setAgentJoinError(null);

    try {
      // 1. Fetch RTC token + channel
      // console.log('Fetching Agora token...');
      const agoraResponse = await fetch('/api/generate-agora-token');
      const responseData = await agoraResponse.json();
      // console.log('Agora token response: uid =', responseData.uid, 'channel =', responseData.channel);

      if (!agoraResponse.ok) {
        throw new Error(
          `Failed to generate Agora token: ${JSON.stringify(responseData)}`,
        );
      }

      // 2. Set up RTM before mounting the call UI. The call component joins RTC,
      //    subscribes to agent events, and only then starts the agent. This way
      //    the greeting and any startup errors cannot race past the client.
      const { default: AgoraRTM } = await import('agora-rtm');
      const rtm: RTMClient = new AgoraRTM.RTM(
        process.env.NEXT_PUBLIC_AGORA_APP_ID!,
        responseData.uid,
      );
      await rtm.login({ token: responseData.token });
      await rtm.subscribe(responseData.channel, {
        withMessage: true,
        withPresence: true,
      });

      // 3. All dependencies ready — store state and show conversation
      setRtmClient(rtm);
      setAgoraData(responseData);
      setShowConversation(true);
    } catch (err) {
      setError('Failed to start conversation. Please try again.');
      console.error('Error starting conversation:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTokenWillExpire = useCallback(
    async (uid: string): Promise<AgoraRenewalTokens> => {
      try {
        const channel = agoraData?.channel;
        if (!channel) {
          throw new Error('Missing channel for token renewal');
        }

        // RTC and RTM tokens are renewed independently:
        //   - RTC uses the browser client's assigned UID (passed in from ConversationComponent).
        //   - RTM uses the same UID that was used during RTM login (agoraData.uid).
        // Both are fetched in parallel to stay within the token-expiry grace-period window.
        const [rtcResponse, rtmResponse] = await Promise.all([
          fetch(`/api/generate-agora-token?channel=${channel}&uid=${uid}`),
          fetch(`/api/generate-agora-token?channel=${channel}&uid=${agoraData.uid}`),
        ]);
        const [rtcData, rtmData] = await Promise.all([
          rtcResponse.json(),
          rtmResponse.json(),
        ]);

        if (!rtcResponse.ok || !rtmResponse.ok) {
          throw new Error('Failed to generate renewal tokens');
        }

        return {
          rtcToken: rtcData.token,
          rtmToken: rtmData.token,
        };
      } catch (error) {
        console.error('Error renewing token:', error);
        throw error;
      }
    },
    [agoraData],
  );

  const handleEndConversation = async () => {
    // Stop the AI agent
    if (agoraData?.agentId) {
      try {
        // console.log('Stopping agent:', agoraData.agentId);
        const response = await fetch('/api/stop-conversation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ agent_id: agoraData.agentId }),
        });
        if (!response.ok) {
          console.error('Failed to stop agent:', await response.text());
        }
        // else console.log('Agent stopped successfully');
      } catch (error) {
        console.error('Error stopping agent:', error);
      }
    }

    // Tear down RTM — owned here since we created it here
    rtmClient?.logout().catch((err) => console.error('RTM logout error:', err));
    setRtmClient(null);
    setShowConversation(false);
  };

  return (
    <div
      data-theme={theme}
      className={`royal-theme relative flex min-h-screen flex-col text-[#54202a] transition-colors duration-500 ${showConversation ? 'min-h-dvh overflow-x-hidden lg:h-dvh lg:overflow-hidden' : 'min-h-dvh overflow-x-hidden'}`}
    >
      {/* Fixed full-bleed Mehrangarh Fort sunset backdrop — persists on every theme & view */}
      <div className="royal-sunset-bg-layer" aria-hidden="true">
        <Image
          src="/mehrangarh-fort.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-[50%_42%]"
        />
        <div className="royal-sunset-bg-scrim" />
      </div>
      {showCurtain && (
        <div
          key={curtainKey}
          data-phase={curtainPhase}
          className="royal-curtain-overlay"
          onClick={() => {
            if (curtainPhase !== 'opening') curtainSpeakNowRef.current?.();
          }}
        >
          <div className="royal-curtain-backdrop" />
          <div className="royal-curtain-spotlight-left" />
          <div className="royal-curtain-spotlight-right" />
          <div className="royal-curtain-left" />
          <div className="royal-curtain-right" />
          <div className="royal-curtain-sparkles" aria-hidden="true">
            {[
              { left: '8%', delay: '0s' },
              { left: '16%', delay: '0.35s' },
              { left: '25%', delay: '0.7s' },
              { left: '34%', delay: '0.2s' },
              { left: '44%', delay: '0.55s' },
              { left: '54%', delay: '0.1s' },
              { left: '63%', delay: '0.45s' },
              { left: '72%', delay: '0.8s' },
              { left: '81%', delay: '0.28s' },
              { left: '90%', delay: '0.62s' },
            ].map((s) => (
              <span key={s.left} style={{ left: s.left, animationDelay: s.delay }} />
            ))}
          </div>
          <div className="royal-curtain-valance"><span>✦</span><b>पधारो म्हारे मारवाड़</b><span>✦</span></div>
          <button
            type="button"
            data-speaking={curtainPhase === 'speaking' || curtainPhase === 'opening'}
            onClick={(e) => {
              e.stopPropagation();
              if (curtainPhase !== 'opening') curtainSpeakNowRef.current?.();
            }}
            className="royal-curtain-center cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#ffe08a]/70"
            aria-label="पधारो सा, खम्मा घणी सुनें और प्रवेश करें"
          >
            <span className="royal-curtain-center-title">खम्मा घणी</span>
            {curtainPhase === 'speaking' || curtainPhase === 'opening' ? (
              <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-[#ffe399] sm:text-sm">
                <span className="royal-curtain-wave" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
                खम्मा घणी सा! पधारो म्हारे मारवाड़!
              </span>
            ) : needsTapToHear ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#f5ce75]/70 bg-[#fff2c6]/15 px-3.5 py-1 text-xs font-bold tracking-wide text-[#ffe9b3] sm:text-sm">
                <Volume2 size={14} aria-hidden="true" />
                टैप कर सुनें व प्रवेश करें
              </span>
            ) : (
              <span className="text-xs font-semibold tracking-widest text-[#ffe399]/90 sm:text-sm">
                पधारो सा • स्वागत है
              </span>
            )}
          </button>
          <div className="royal-curtain-creator" aria-label="Created by Payal Deora">
            <span className="royal-curtain-creator-kicker">✦ Crafted with pride by ✦</span>
            <span className="royal-curtain-creator-name">Payal Deora</span>
          </div>
          {needsTapToHear && curtainPhase !== 'opening' && (
            <button
              type="button"
              data-curtain-skip="true"
              onClick={(e) => {
                e.stopPropagation();
                curtainBeginOpenRef.current?.();
              }}
              className="absolute bottom-8 left-1/2 z-[7] -translate-x-1/2 rounded-full border border-[#f5ce75]/45 bg-[#2e030c]/75 px-4 py-1.5 text-xs font-semibold text-[#ffe8b3]/90 backdrop-blur-sm transition hover:bg-[#520510] hover:text-white"
            >
              बिना आवाज़ प्रवेश करें
            </button>
          )}
        </div>
      )}
      {/* Hero shell: either shows the pre-call CTA or swaps in the live conversation experience. */}
      <div
        className={`flex min-h-0 flex-1 flex-col ${
          showConversation
            ? 'items-stretch justify-start'
            : 'items-center justify-center'
        }`}
      >
        <div
          className={`z-10 flex min-h-0 flex-1 flex-col ${
            showConversation
              ? 'h-full w-full max-w-none items-stretch gap-0 px-0 text-left'
              : 'w-full max-w-none items-center justify-center px-4 text-center'
          }`}
        >
          {!showConversation ? (
            <QuickstartPreCallCard
              isLoading={isLoading}
              error={error}
              onStartConversation={handleStartConversation}
              language={language}
              onLanguageChange={setLanguage}
              voice={voice}
              onVoiceChange={handleVoiceChange}
              theme={theme}
              onThemeChange={handleThemeChange}
              model={model}
              onModelChange={setModel}
              thinkingLevel={thinkingLevel}
              onThinkingLevelChange={setThinkingLevel}
              onReplayCurtain={handleReplayCurtain}
            />
          ) : agoraData && rtmClient ? (
            <>
              {/* Non-fatal invite warning: the browser session can still render even if agent start failed. */}
              {agentJoinError && (
                <div className="p-3 bg-destructive/10 rounded-md text-destructive text-sm max-w-sm">
                  {agentJoinError}
                </div>
              )}
              {/* Browser-only conversation mount: RTC provider, error boundary, and lazy-loaded call UI. */}
              <Suspense fallback={<LoadingSkeleton />}>
                <ErrorBoundary>
                  <AgoraProvider>
                    <ConversationComponent
                      agoraData={agoraData}
                      model={model}
                      thinkingLevel={thinkingLevel}
                      saathiLanguage={language}
                      saathiVoice={voice}
                      theme={theme}
                      onThemeChange={handleThemeChange}
                      rtmClient={rtmClient}
                      onAgentStarted={(agentId) => {
                        setAgentJoinError(null);
                        setAgoraData((current) => current ? { ...current, agentId } : current);
                      }}
                      onAgentStartFailed={setAgentJoinError}
                      onTokenWillExpire={handleTokenWillExpire}
                      onEndConversation={handleEndConversation}
                    />
                  </AgoraProvider>
                </ErrorBoundary>
              </Suspense>
            </>
          ) : (
            /* Fallback if session bootstrap partially succeeded but required state is missing. */
            <p className="text-sm text-muted-foreground">
              Failed to load conversation data.
            </p>
          )}
        </div>
      </div>

      {/* Persistent attribution footer for the pre-call and in-call views. */}
      <footer className={`fixed bottom-0 right-0 z-40 py-4 pr-4 md:py-6 md:pr-6 ${showConversation ? 'hidden lg:block' : ''}`}>
        <div className="royal-muted-ink flex items-center justify-end gap-2">
          <span className="text-xs font-medium tracking-wide uppercase">
            Powered by
          </span>
          <a
            href="https://agora.io/en/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary transition-colors"
            aria-label="Visit Agora's website"
          >
            <Image
              src="/agora-logo-rgb-blue.svg"
              alt="Agora"
              width={86}
              height={24}
              priority
              className="h-6 w-auto hover:opacity-80 transition-opacity translate-y-1"
            />
            <span className="sr-only">Agora</span>
          </a>
        </div>
      </footer>
    </div>
  );
}
