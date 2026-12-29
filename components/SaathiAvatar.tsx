'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AgentState } from 'agora-agent-client-toolkit';
import type { SaathiVoice } from '@/types/conversation';
import {
  AudioLipSyncAnalyser,
  REST_MOUTH,
  computeTargetMouth,
  stepMouthShape,
  textToVisemes,
  type AnalyzableAudioTrack,
  type MouthShape,
} from '@/lib/lip-sync';
import { RajasthaniAvatarSvg, type AvatarExpressionState } from './RajasthaniAvatarSvg';
import { CornerLotus, HangingLantern, MehrabCrown, MehrangarhBackdrop } from './RajasthaniMotifs';

const EQ_WEIGHTS = [0.42, 0.72, 0.94, 1.0, 0.88, 0.68, 0.44];

const AVATAR_META: Record<SaathiVoice, { title: string; subtitle: string }> = {
  male: {
    title: 'हथाई राम',
    subtitle: 'जोधपुर के बातां रो भंडार साथी',
  },
  female: {
    title: 'ज्ञानू बाई',
    subtitle: 'चाबी रो गुच्छो व ज्ञान रो भंडार',
  },
};

type SaathiAvatarProps = {
  voice: SaathiVoice;
  agentState: AgentState | null;
  isAgentConnected: boolean;
  connectionState: string;
  voiceLevel: number;
  /** Raw Agora remote audio track used for passive 60fps FFT lip-sync analysis. */
  audioTrack?: AnalyzableAudioTrack | null;
  /** Latest spoken agent text (streaming partial or recent turn) for phoneme cues. */
  spokenText?: string;
};

type AnimationFrameState = {
  mouth: MouthShape;
  blinkAmount: number;
  gazeX: number;
  gazeY: number;
  browLift: number;
  headTilt: number;
  headBob: number;
  ornamentSway: number;
};

const INITIAL_FRAME: AnimationFrameState = {
  mouth: REST_MOUTH,
  blinkAmount: 0,
  gazeX: 0,
  gazeY: 0,
  browLift: 0,
  headTilt: 0,
  headBob: 0,
  ornamentSway: 0,
};

export function SaathiAvatar({
  voice,
  agentState,
  isAgentConnected,
  connectionState,
  voiceLevel,
  audioTrack,
  spokenText = '',
}: SaathiAvatarProps) {
  const [frame, setFrame] = useState<AnimationFrameState>(INITIAL_FRAME);
  const analyserRef = useRef<AudioLipSyncAnalyser | null>(null);
  const mouthRef = useRef<MouthShape>(REST_MOUTH);

  const [audioSpeaking, setAudioSpeaking] = useState(false);

  useEffect(() => {
    if (!isAgentConnected) {
      setAudioSpeaking(false);
      return;
    }
    if (voiceLevel > 0.055) {
      setAudioSpeaking(true);
      return;
    }
    const timer = window.setTimeout(() => setAudioSpeaking(false), 380);
    return () => window.clearTimeout(timer);
  }, [isAgentConnected, voiceLevel]);

  const isSpeaking =
    isAgentConnected && (agentState === AgentState.SPEAKING || audioSpeaking);
  const isListening = isAgentConnected && !isSpeaking && agentState === AgentState.LISTENING;
  const isThinking = isAgentConnected && !isSpeaking && agentState === AgentState.THINKING;
  const state: AvatarExpressionState = isSpeaking
    ? 'speaking'
    : isThinking
      ? 'thinking'
      : isListening
        ? 'listening'
        : 'waiting';

  const visemeCues = useMemo(() => textToVisemes(spokenText), [spokenText]);

  // Keep latest reactive values accessible inside the 60fps animation loop without restarting it.
  const latestRef = useRef({
    isSpeaking,
    isListening,
    isThinking,
    voiceLevel,
    audioTrack,
    visemeCues,
  });
  useEffect(() => {
    latestRef.current = {
      isSpeaking,
      isListening,
      isThinking,
      voiceLevel,
      audioTrack,
      visemeCues,
    };
  }, [isSpeaking, isListening, isThinking, voiceLevel, audioTrack, visemeCues]);

  // Create and clean up passive Web Audio FFT analyser; unlock on user gesture.
  useEffect(() => {
    const analyser = new AudioLipSyncAnalyser();
    analyserRef.current = analyser;
    const unlock = () => {
      if (latestRef.current.audioTrack) {
        analyser.attach(latestRef.current.audioTrack);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      analyser.detach();
      analyserRef.current = null;
    };
  }, []);

  // Re-bind whenever the remote Agora audio track changes.
  useEffect(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    if (audioTrack) {
      analyser.attach(audioTrack);
    } else {
      analyser.detach();
    }
  }, [audioTrack]);

  // 60fps real-time lip-sync, eye blinking, gaze shifts, brow lifts & head motion loop.
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    // Blink state machine (supports natural occasional double-blinks).
    let nextBlinkAt = lastTime + 2000 + Math.random() * 2400;
    let blinkStartAt = -1;
    let pendingDoubleBlink = false;
    const BLINK_DURATION = 165;

    // Gaze micro-saccade state machine.
    let nextGazeAt = lastTime + 1800 + Math.random() * 2000;
    let targetGazeX = 0;
    let targetGazeY = 0;
    let currentGazeX = 0;
    let currentGazeY = 0;

    let currentBrow = 0;
    let currentTilt = 0;
    let currentBob = 0;
    let currentSway = 0;
    let lastAudioActiveMs = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const {
        isSpeaking: speaking,
        isListening: listening,
        isThinking: thinking,
        voiceLevel: fallbackVolume,
        audioTrack: track,
        visemeCues: cues,
      } = latestRef.current;

      // 1. Sample acoustic spectrum / energy from the live remote Agora audio track.
      const analyser = analyserRef.current;
      const acoustic = analyser
        ? analyser.sample(now, track)
        : {
            hasLiveSpectrum: false,
            rms: fallbackVolume,
            lowRatio: 0.25,
            f1Ratio: 0.35,
            f2Ratio: 0.25,
            sibilantRatio: 0.15,
            dipClosed: false,
          };

      if (!acoustic.hasLiveSpectrum && fallbackVolume > acoustic.rms) {
        acoustic.rms = fallbackVolume;
      }

      // Detect live speech even if RTM AGENT_STATE_CHANGED lags behind WebRTC audio.
      if (acoustic.rms > 0.055 || fallbackVolume > 0.055) {
        lastAudioActiveMs = now;
      }
      const effectivelySpeaking = speaking || (now - lastAudioActiveMs < 240);

      // 2. Compute & smoothly interpolate real-time viseme mouth shape.
      const targetMouth = computeTargetMouth({
        isSpeaking: effectivelySpeaking,
        isListening: listening && !effectivelySpeaking,
        isThinking: thinking && !effectivelySpeaking,
        acoustic,
        visemeCues: cues,
        nowMs: now,
      });
      const nextMouth = stepMouthShape(mouthRef.current, targetMouth, dtSec);
      mouthRef.current = nextMouth;

      // 3. Natural eye blink timing (smooth cosine close/open curve).
      let blinkAmount = 0;
      if (blinkStartAt < 0 && now >= nextBlinkAt) {
        blinkStartAt = now;
        pendingDoubleBlink = Math.random() < 0.22;
      }
      if (blinkStartAt >= 0) {
        const progress = (now - blinkStartAt) / BLINK_DURATION;
        if (progress >= 1) {
          blinkStartAt = -1;
          nextBlinkAt = pendingDoubleBlink
            ? now + 115
            : now + 2400 + Math.random() * 3200;
          pendingDoubleBlink = false;
          blinkAmount = 0;
        } else {
          blinkAmount = Math.sin(progress * Math.PI);
        }
      }

      // 4. Subtle human eye gaze shifts.
      if (now >= nextGazeAt) {
        if (thinking) {
          targetGazeX = (Math.random() > 0.5 ? 1 : -1) * (1.8 + Math.random() * 1.4);
          targetGazeY = -1.6 - Math.random() * 0.8;
          nextGazeAt = now + 1200 + Math.random() * 1400;
        } else if (speaking) {
          targetGazeX = (Math.random() - 0.5) * 1.8;
          targetGazeY = (Math.random() - 0.5) * 1.0;
          nextGazeAt = now + 1700 + Math.random() * 2000;
        } else {
          targetGazeX = (Math.random() - 0.5) * 1.2;
          targetGazeY = (Math.random() - 0.5) * 0.7;
          nextGazeAt = now + 2600 + Math.random() * 2600;
        }
      }
      const gazeAlpha = 1 - Math.exp(-8 * dtSec);
      currentGazeX += (targetGazeX - currentGazeX) * gazeAlpha;
      currentGazeY += (targetGazeY - currentGazeY) * gazeAlpha;

      // 5. Speech-synced brow lift, head cadence, breathing & jhumka sway.
      const breath = Math.sin(now * 0.0018) * 1.4;
      const targetBrow = speaking ? Math.min(1, nextMouth.energy * 1.25) : 0;
      const targetTilt = speaking
        ? Math.sin(now * 0.0031) * (1.2 + nextMouth.energy * 2.1)
        : listening
          ? Math.sin(now * 0.0014) * 1.8 + 1.1
          : thinking
            ? -2.2 + Math.sin(now * 0.0012) * 0.8
            : Math.sin(now * 0.0011) * 0.7;
      const targetBob = speaking
        ? breath * 0.6 - nextMouth.energy * 2.6 + Math.sin(now * 0.009) * nextMouth.energy * 1.4
        : listening
          ? breath * 0.7 + Math.max(0, Math.sin(now * 0.0036)) * 1.3
          : breath;
      const targetSway = speaking
        ? Math.sin(now * 0.0062) * (0.45 + nextMouth.energy * 0.65)
        : Math.sin(now * 0.0019) * 0.22;

      const motionAlpha = 1 - Math.exp(-10 * dtSec);
      currentBrow += (targetBrow - currentBrow) * (1 - Math.exp(-14 * dtSec));
      currentTilt += (targetTilt - currentTilt) * motionAlpha;
      currentBob += (targetBob - currentBob) * motionAlpha;
      currentSway += (targetSway - currentSway) * (1 - Math.exp(-7 * dtSec));

      setFrame({
        mouth: nextMouth,
        blinkAmount,
        gazeX: currentGazeX,
        gazeY: currentGazeY,
        browLift: currentBrow,
        headTilt: currentTilt,
        headBob: currentBob,
        ornamentSway: currentSway,
      });

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const meta = AVATAR_META[voice];
  const activeEnergy = isSpeaking ? frame.mouth.energy : 0;

  const status = isSpeaking
    ? 'Saathi बोल रहे हैं'
    : isThinking
      ? 'Saathi सोच रहे हैं'
      : isListening
        ? 'आपकी बात सुन रहे हैं'
        : connectionState === 'CONNECTING' || connectionState === 'RECONNECTING'
          ? 'Saathi से जुड़ रहे हैं'
          : isAgentConnected
            ? 'बात शुरू करने के लिए तैयार'
            : 'Saathi अभी नहीं जुड़े';

  const haloOpacity = isSpeaking
    ? 0.28 + activeEnergy * 0.62
    : isListening
      ? 0.44
      : isThinking
        ? 0.3
        : 0.16;
  const haloScale = isSpeaking ? 1 + activeEnergy * 0.055 : 1;

  const chipLabel = isSpeaking
    ? '● बोल रहे हैं'
    : isThinking
      ? '◐ सोच रहे हैं'
      : isListening
        ? '◉ सुन रहे हैं'
        : isAgentConnected
          ? '✦ तैयार हैं'
          : '○ जुड़ रहे हैं';

  const captionSnippet =
    isAgentConnected && agentState === AgentState.SPEAKING && spokenText.trim()
      ? spokenText.trim().split(/\s+/).slice(-9).join(' ')
      : '';

  return (
    <section className="saathi-avatar-card" aria-label={`AI Saathi avatar: ${status}`}>
      <CornerLotus className="absolute left-2 top-2 h-10 w-10" />
      <CornerLotus flip className="absolute right-2 top-2 h-10 w-10" />
      <HangingLantern className="royal-lantern-sway absolute left-1.5 top-10 hidden h-20 w-8 sm:block" />
      <HangingLantern className="royal-lantern-sway absolute right-1.5 top-10 hidden h-20 w-8 sm:block [animation-delay:0.8s]" />
      <div
        className={`saathi-avatar-status-chip ${isSpeaking ? 'is-speaking' : isListening ? 'is-listening' : isThinking ? 'is-thinking' : ''}`}
        aria-hidden="true"
      >
        <span>{chipLabel}</span>
      </div>

      <MehrabCrown className="relative z-10 -mb-2 mt-0.5 h-5 w-36 shrink-0" />

      <div
        className={`saathi-avatar-art ${voice === 'female' ? 'saathi-avatar-female' : 'saathi-avatar-male'}`}
        data-state={state}
      >
        <div
          className="saathi-avatar-aura"
          style={{
            opacity: haloOpacity,
            transform: `scale(${haloScale.toFixed(3)})`,
            borderColor: isSpeaking
              ? 'rgba(61, 122, 76, 0.5)'
              : isListening
                ? 'rgba(47, 108, 158, 0.5)'
                : 'rgba(190, 143, 57, 0.55)',
          }}
        />

        <div className="saathi-avatar-vector-frame">
          <MehrangarhBackdrop className="absolute inset-x-0 bottom-0 h-[48%] w-full opacity-90" />
          <RajasthaniAvatarSvg
            voice={voice}
            mouth={frame.mouth}
            blinkAmount={frame.blinkAmount}
            gazeX={frame.gazeX}
            gazeY={frame.gazeY}
            browLift={frame.browLift}
            headTilt={frame.headTilt}
            headBob={frame.headBob}
            ornamentSway={frame.ornamentSway}
            state={state}
            className="saathi-avatar-svg relative z-10"
          />
        </div>
      </div>

      {captionSnippet && (
        <p className="saathi-avatar-caption" aria-live="off">
          “{captionSnippet}”
        </p>
      )}

      <div className="saathi-avatar-footer">
        <div
          className={`saathi-avatar-live-dot ${isSpeaking ? 'is-speaking' : isListening ? 'is-listening' : ''}`}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="truncate text-lg font-bold text-[#54202a]">{meta.title}</p>
          <p className="truncate text-sm text-[#806b56]" aria-live="polite">
            {status}
          </p>
        </div>
        <div className={`saathi-avatar-equalizer ${isSpeaking ? 'is-speaking' : ''}`} aria-hidden="true">
          {EQ_WEIGHTS.map((weight, index) => {
            const scale = isSpeaking
              ? Math.max(0.28, Math.min(1, 0.28 + activeEnergy * weight * 0.92))
              : isListening
                ? 0.34
                : 0.24;
            return (
              <span
                key={index}
                style={{
                  height: 24,
                  transform: `scaleY(${scale.toFixed(2)})`,
                  opacity: isSpeaking ? 0.55 + activeEnergy * 0.45 : 0.45,
                }}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
