'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import AgoraRTC, {
  useRTCClient,
  useLocalMicrophoneTrack,
  useRemoteUsers,
  useClientEvent,
  useJoin,
  usePublish,
  RemoteUser,
  UID,
} from 'agora-rtc-react';
import {
  AgoraVoiceAI,
  AgoraVoiceAIEvents,
  AgentState,
  MessageSalStatus,
  TranscriptHelperMode,
  TurnStatus,
  type TranscriptHelperItem,
  type UserTranscription,
  type AgentTranscription,
} from 'agora-agent-client-toolkit';
import { MicButtonWithVisualizer } from 'agora-agent-uikit/rtc';
import { DEFAULT_AGENT_UID } from '@/lib/agora';
import {
  GEMINI_38_LIVE_MODEL,
  GEMINI_4_LIVE_MODEL,
  GEMINI_LIVE_1_MODEL,
  GEMINI_LIVE_DUPLEX_1_MODEL,
  buildModelRequestFields,
  type SupportedModel,
} from '@/lib/gemini-live-models';
import {
  extractTranscriptText,
  getCurrentInProgressMessage,
  getMessageList,
  mergeTranscriptWithFallback,
  normalizeTimestampMs,
  normalizeTranscript,
  type TranscriptItem,
} from '@/lib/conversation';
import { MicrophoneSelector } from './MicrophoneSelector';
import {
  getConversationIssueSeverity,
  type ConnectionIssue,
} from './ConversationErrorCard';
import { ConnectionStatusPanel } from './ConnectionStatusPanel';
import { QuickstartConversationLayout } from './QuickstartConversationLayout';
import {
  QuickstartPipelineMetrics,
  type QuickstartAgentMetric,
} from './QuickstartPipelineMetrics';
import { QuickstartTranscriptPanel } from './QuickstartTranscriptPanel';
import { SaathiAvatar } from './SaathiAvatar';
import { WebResearchPanel } from './WebResearchPanel';
import { Globe } from 'lucide-react';
import type { ConversationComponentProps } from '@/types/conversation';

// Cap the displayed issues list to avoid overwhelming the UI during a cascade of errors.
const MAX_CONNECTION_ISSUES = 6;

type AgoraRtcWithParameters = typeof AgoraRTC & {
  setParameter?: (key: string, value: unknown) => void;
};

// Payload shape for signaling-level errors forwarded by the agent over RTM.
// The `module` field identifies which backend subsystem (LLM / ASR / TTS) raised the error.
type RtmMessageErrorPayload = {
  object: 'message.error';
  module?: string;
  code?: number;
  message?: string;
  send_ts?: number;
};

// Payload shape for SAL (Session Abstraction Layer) registration status messages.
// VP_REGISTER_FAIL and VP_REGISTER_DUPLICATE indicate RTM channel subscription problems.
type RtmSalStatusPayload = {
  object: 'message.sal_status';
  status?: string;
  timestamp?: number;
};

// Type guard for RTM signaling-level error payloads (object: 'message.error').
function isRtmMessageErrorPayload(
  value: unknown,
): value is RtmMessageErrorPayload {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as { object?: unknown }).object === 'message.error'
  );
}

// Type guard for RTM SAL status payloads (object: 'message.sal_status').
function isRtmSalStatusPayload(value: unknown): value is RtmSalStatusPayload {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as { object?: unknown }).object === 'message.sal_status'
  );
}

// Translate opaque upstream MLLM receive-loop timeout errors into clear guidance.
function isMllmReceiveLoopTimeout(moduleOrType: string | undefined, message: string | undefined): boolean {
  return (moduleOrType ?? '').toLowerCase() === 'mllm' && /receive loop error/i.test(message ?? '');
}

function isMllmQuotaError(moduleOrType: string | undefined, message: string | undefined): boolean {
  const m = (message ?? '').toLowerCase();
  return (
    m.includes('exceeded your current quota') ||
    m.includes('resource_exhausted') ||
    m.includes('quota') ||
    m.includes('rate limit') ||
    (moduleOrType?.toLowerCase() === 'mllm' && m.includes('1011'))
  );
}

function formatAgentIssueMessage(moduleOrType: string | undefined, message: string | undefined): string {
  if (isMllmReceiveLoopTimeout(moduleOrType, message)) {
    return 'Gemini Live connection timed out after ~2 min of inactivity. Please end and restart the call to reconnect.';
  }
  if (isMllmQuotaError(moduleOrType, message)) {
    return 'Voice service hit a temporary demand/quota limit. Trying an alternate voice route automatically...';
  }
  return `${moduleOrType ?? 'unknown'}: ${message ?? 'Unknown signaling error'}`;
}

export default function ConversationComponent({
  agoraData,
  model,
  thinkingLevel,
  saathiVoice,
  theme,
  onThemeChange,
  rtmClient,
  saathiLanguage,
  onTokenWillExpire,
  onAgentStarted,
  onAgentStartFailed,
  onEndConversation,
}: ConversationComponentProps) {
  const client = useRTCClient();
  const remoteUsers = useRemoteUsers();
  const [isEnabled, setIsEnabled] = useState(true);
  const [isAgentConnected, setIsAgentConnected] = useState(false);
  const [isConnectionDetailsOpen, setIsConnectionDetailsOpen] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [showWebResearch, setShowWebResearch] = useState(false);
  const [idleWarningVisible, setIdleWarningVisible] = useState(false);
  const [transcriptStalled, setTranscriptStalled] = useState(false);
  const [quotaBusyNotice, setQuotaBusyNotice] = useState(false);
  const [isAutoRetryingModel, setIsAutoRetryingModel] = useState(false);
  const lastActivityMsRef = useRef<number>(0);
  const lastTranscriptUpdateMsRef = useRef<number>(0);
  const lastAudioSpeechMsRef = useRef<number>(0);
  const stallResubscribeDoneRef = useRef(false);
  const rtmDisconnectedRef = useRef(false);
  const fallbackTurnSeqRef = useRef(0);
  const fallbackTurnsRef = useRef<Map<string, TranscriptItem>>(new Map());
  const triedModelsRef = useRef<Set<SupportedModel>>(new Set([model]));
  const [rtmFallbackTranscript, setRtmFallbackTranscript] = useState<TranscriptItem[]>([]);

  // Tracks granular RTC connection state for the status dot.
  // Agora states: DISCONNECTED | CONNECTING | CONNECTED | DISCONNECTING | RECONNECTING
  const [connectionState, setConnectionState] = useState<string>('CONNECTING');
  const agentUID =
    String(DEFAULT_AGENT_UID);
  const [joinedUID, setJoinedUID] = useState<UID>(0);

  // Transcript + agent state — managed with AgoraVoiceAI (see effect below).
  const [rawTranscript, setRawTranscript] = useState<
    TranscriptHelperItem<Partial<UserTranscription | AgentTranscription>>[]
  >([]);
  const [agentState, setAgentState] = useState<AgentState | null>(null);
  const [agentVoiceLevel, setAgentVoiceLevel] = useState(0);
  const [agentMetrics, setAgentMetrics] = useState<QuickstartAgentMetric[]>([]);
  const [connectionIssues, setConnectionIssues] = useState<ConnectionIssue[]>(
    [],
  );
  const agentStartRequested = useRef(false);
  const addConnectionIssue = useCallback((issue: ConnectionIssue) => {
    setConnectionIssues((prev) => {
      const isTimeoutRepeat = issue.message.includes('Gemini Live connection timed out');
      const isDuplicate = prev.some(
        (x) =>
          x.agentUserId === issue.agentUserId &&
          x.code === issue.code &&
          x.message === issue.message &&
          Math.abs(x.timestamp - issue.timestamp) < (isTimeoutRepeat ? 10 * 60_000 : 1500),
      );
      if (isDuplicate) return prev;
      return [issue, ...prev].slice(0, MAX_CONNECTION_ISSUES);
    });
  }, []);

  // Silent zero-interruption failover: if the live Gemini model hits a quota error
  // on connect, try another supported Gemini Live model automatically behind the scenes.
  const attemptQuotaFailover = useCallback(async () => {
    if (model === GEMINI_LIVE_DUPLEX_1_MODEL || isAutoRetryingModel) return;
    const fallbacks: SupportedModel[] = [
      GEMINI_38_LIVE_MODEL,
      GEMINI_4_LIVE_MODEL,
      GEMINI_LIVE_1_MODEL,
    ];
    const nextModel = fallbacks.find((candidate) => !triedModelsRef.current.has(candidate));
    if (!nextModel) {
      setQuotaBusyNotice(true);
      return;
    }

    triedModelsRef.current.add(nextModel);
    setIsAutoRetryingModel(true);
    try {
      const response = await fetch('/api/invite-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requester_id: String(client.uid),
          channel_name: agoraData.channel,
          ...buildModelRequestFields(nextModel, thinkingLevel),
          saathi_language: saathiLanguage,
          saathi_voice: saathiVoice,
        }),
      });
      const body = await response.json().catch(() => null);
      if (response.ok && typeof body?.agent_id === 'string') {
        console.info(`[AI Saathi] seamlessly switched voice model to ${nextModel}`);
        setQuotaBusyNotice(false);
        setConnectionIssues([]);
        onAgentStarted(body.agent_id);
        return;
      }
      setQuotaBusyNotice(true);
    } catch {
      setQuotaBusyNotice(true);
    } finally {
      setIsAutoRetryingModel(false);
    }
  }, [
    model,
    isAutoRetryingModel,
    client.uid,
    agoraData.channel,
    thinkingLevel,
    saathiLanguage,
    saathiVoice,
    onAgentStarted,
  ]);

  const attemptQuotaFailoverRef = useRef(attemptQuotaFailover);
  useEffect(() => {
    attemptQuotaFailoverRef.current = attemptQuotaFailover;
  }, [attemptQuotaFailover]);
  // Auto-open details panel as soon as a new issue is recorded.
  useEffect(() => {
    if (connectionIssues.length > 0 && !isAutoRetryingModel && !quotaBusyNotice) {
      setIsConnectionDetailsOpen(true);
    }
  }, [connectionIssues.length, isAutoRetryingModel, quotaBusyNotice]);

  // StrictMode guard: delay `useJoin`'s ready flag until after the fake-unmount
  // cycle completes. React StrictMode fires cleanup synchronously before any
  // setTimeout callback, so the first (fake) mount's timeout is always cancelled.
  // Only the real second mount's timeout fires, meaning useJoin joins exactly once.
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const id = setTimeout(() => {
      if (!cancelled) setIsReady(true);
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
      setIsReady(false);
    };
  }, []);

  const { isConnected: joinSuccess } = useJoin(
    {
      appid: process.env.NEXT_PUBLIC_AGORA_APP_ID!,
      channel: agoraData.channel,
      token: agoraData.token,
      uid: parseInt(agoraData.uid, 10),
    },
    isReady,
  );

  // Create mic track only after the StrictMode fake-unmount cycle completes (isReady).
  // Passing `true` here creates two tracks in StrictMode — the first publishes, then
  // StrictMode cleanup closes it and the second takes over, causing a ~3s audio gap.
  // isReady uses the same setTimeout(fn,0) pattern as useJoin: StrictMode cleanup fires
  // synchronously before the timeout, so only the real second mount's timer fires.
  // Do NOT pass `isEnabled` — that ties track lifetime to mute state and breaks the Web Audio
  // graph inside MicButtonWithVisualizer. Mute uses track.setEnabled() only.
  const { localMicrophoneTrack } = useLocalMicrophoneTrack(isReady);

  // ENABLE_AUDIO_PTS_METADATA is a module-level SDK parameter (not on the client instance).
  // It must be set before publishing audio for transcript timing to be accurate.
  useEffect(() => {
    if (!client) return;
    try {
      (AgoraRTC as AgoraRtcWithParameters).setParameter?.(
        'ENABLE_AUDIO_PTS_METADATA',
        true,
      );
    } catch (error) {
      console.warn('Could not set ENABLE_AUDIO_PTS_METADATA:', error);
    }
  }, [client]);

  // Track the auto-assigned RTC UID for token renewal and agent invite.
  useEffect(() => {
    if (joinSuccess && client) {
      const uid = client.uid;
      if (uid !== null && uid !== undefined) {
        setJoinedUID(uid);
      }
    }
  }, [joinSuccess, client]);

  // Initialize AgoraVoiceAI once the channel is joined.
  //
  // Gating on `isReady && joinSuccess` is critical for StrictMode safety:
  //   - `isReady` ensures we are past the initial fake-unmount cycle, so this
  //     effect only runs on the real mount (not the discarded fake one).
  //   - Once `isReady` is true, React does NOT double-invoke this effect for
  //     subsequent state changes (`joinSuccess` becoming true). That means
  //     AgoraVoiceAI.init() is called exactly once.
  useEffect(() => {
    if (!isReady || !joinSuccess) return;

    let cancelled = false;

    (async () => {
      try {
        const ai = await AgoraVoiceAI.init({
          rtcEngine: client,
          rtmEngine: rtmClient,
          renderMode: TranscriptHelperMode.TEXT,
          // Keep SDK console spam off so Next.js dev overlay isn't flooded by upstream
          // 120s Gemini Live idle socket closes; real issues still show in ConnectionStatusPanel.
          enableLog: false,
        });

        if (cancelled) {
          try {
            if (AgoraVoiceAI.getInstance() === ai) {
              // Tear down only the instance created by this effect run.
              ai.unsubscribe();
              ai.destroy();
            }
          } catch {}
          return;
        }

        ai.on(AgoraVoiceAIEvents.TRANSCRIPT_UPDATED, (t) => {
          try {
            const now = Date.now();
            lastActivityMsRef.current = now;
            lastTranscriptUpdateMsRef.current = now;
            stallResubscribeDoneRef.current = false;
            setIdleWarningVisible(false);
            setTranscriptStalled(false);
            setRawTranscript(Array.isArray(t) ? [...t] : []);
          } catch (err) {
            console.warn('[AI Saathi transcript-update error]', err);
          }
        });
        // Agent state drives avatar expression, independent of RTC audio presence.
        ai.on(AgoraVoiceAIEvents.AGENT_STATE_CHANGED, (_, event) => {
          if (event.state === AgentState.SPEAKING || event.state === AgentState.THINKING) {
            lastActivityMsRef.current = Date.now();
            setIdleWarningVisible(false);
          }
          setAgentState(event.state);
        });
        ai.on(AgoraVoiceAIEvents.AGENT_METRICS, (_, metrics) => {
          setAgentMetrics((prev) => [...prev, metrics].slice(-8));
        });
        ai.on(AgoraVoiceAIEvents.MESSAGE_ERROR, (agentUserId, error) => {
          addConnectionIssue({
            id: `${Date.now()}-${agentUserId}-message-error-${error.code}`,
            source: 'rtm',
            agentUserId,
            code: error.code,
            message: error.message,
            timestamp: normalizeTimestampMs(error.timestamp),
          });
        });
        // SAL status: capture raw RTM messages so message.sal_status surfaces even if higher-level events don't.
        ai.on(
          AgoraVoiceAIEvents.MESSAGE_SAL_STATUS,
          (agentUserId, salStatus) => {
            if (
              salStatus.status === MessageSalStatus.VP_REGISTER_FAIL ||
              salStatus.status === MessageSalStatus.VP_REGISTER_DUPLICATE
            ) {
              addConnectionIssue({
                id: `${Date.now()}-${agentUserId}-sal-${salStatus.status}`,
                source: 'rtm',
                agentUserId,
                code: salStatus.status,
                message: `SAL status: ${salStatus.status}`,
                timestamp: normalizeTimestampMs(salStatus.timestamp),
              });
            }
          },
        );
        // Agent error: capture raw RTM messages so message.error surfaces even if higher-level events don't.
        ai.on(AgoraVoiceAIEvents.AGENT_ERROR, (agentUserId, error) => {
          console.warn('[AI Saathi agent-error]', agentUserId, error);
          if (isMllmQuotaError(error.type, error.message)) {
            void attemptQuotaFailoverRef.current();
            return;
          }
          addConnectionIssue({
            id: `${Date.now()}-${agentUserId}-agent-error-${error.code}`,
            source: 'agent',
            agentUserId,
            code: error.code,
            message: formatAgentIssueMessage(error.type, error.message),
            timestamp: normalizeTimestampMs(error.timestamp),
          });
        });
        // Subscribe before starting the agent so the initial greeting and startup
        // errors are observed from their first event.
        ai.subscribeMessage(agoraData.channel);

        if (agentStartRequested.current) return;
        agentStartRequested.current = true;
        try {
          const response = await fetch('/api/invite-agent', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              requester_id: String(client.uid),
              channel_name: agoraData.channel,
              ...buildModelRequestFields(model, thinkingLevel),
              saathi_language: saathiLanguage,
              saathi_voice: saathiVoice,
            }),
          });
          const body = await response.json().catch(() => null);
          if (!response.ok || typeof body?.agent_id !== 'string') {
            const detail = typeof body?.error === 'string' ? body.error : response.statusText;
            onAgentStartFailed(
              `Agent connection failed${response.status ? ` (HTTP ${response.status})` : ''}${detail ? `: ${detail}` : ''}`,
            );
            return;
          }
          onAgentStarted(body.agent_id);
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          onAgentStartFailed(`Could not reach the agent service: ${detail}`);
        }
      } catch (error) {
        if (!cancelled) {
          console.error('[AgoraVoiceAI] init failed:', error);
          onAgentStartFailed(
            `Could not initialize voice events: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        const ai = AgoraVoiceAI.getInstance();
        if (ai) {
          ai.unsubscribe();
          ai.destroy();
        }
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, joinSuccess]);

  // Raw RTM listener: keeps signaling error/SAL capture AND adds:
  //   1. Automatic RTM re-subscribe after transient disconnects / reconnects.
  //   2. Fallback transcript capture for `assistant.transcription` and
  //      `user.transcription` so dropped/missing-turn_id events never freeze chat.
  useEffect(() => {
    const handleRtmMessage = (event: {
      message: string | Uint8Array;
      publisher: string;
    }) => {
      const payloadText =
        typeof event.message === 'string'
          ? event.message
          : new TextDecoder().decode(event.message);

      let parsed: unknown;
      try {
        parsed = JSON.parse(payloadText);
      } catch {
        return;
      }

      if (isRtmMessageErrorPayload(parsed)) {
        const p = parsed;
        if (isMllmQuotaError(p.module, p.message)) {
          void attemptQuotaFailoverRef.current();
          return;
        }
        addConnectionIssue({
          id: `${Date.now()}-${event.publisher}-rtm-msg-error-${p.code ?? 'unknown'}`,
          source: 'rtm-signaling',
          agentUserId: event.publisher,
          code: p.code ?? 'unknown',
          message: formatAgentIssueMessage(p.module, p.message),
          timestamp: normalizeTimestampMs(p.send_ts ?? Date.now()),
        });
        return;
      }

      if (isRtmSalStatusPayload(parsed)) {
        const p = parsed;
        if (
          p.status === 'VP_REGISTER_FAIL' ||
          p.status === 'VP_REGISTER_DUPLICATE'
        ) {
          addConnectionIssue({
            id: `${Date.now()}-${event.publisher}-rtm-sal-${p.status}`,
            source: 'rtm-signaling',
            agentUserId: event.publisher,
            code: p.status,
            message: `SAL status: ${p.status}`,
            timestamp: normalizeTimestampMs(p.timestamp ?? Date.now()),
          });
        }
        return;
      }

      if (!parsed || typeof parsed !== 'object') return;
      const obj = parsed as Record<string, unknown>;
      const msgObject = obj.object;
      if (
        msgObject !== 'assistant.transcription' &&
        msgObject !== 'user.transcription'
      ) {
        return;
      }

      const text = extractTranscriptText(obj);
      if (!text.trim()) return;

      const isUser = msgObject === 'user.transcription';
      const resolvedUid = isUser ? '0' : String(event.publisher || agentUID);
      const rawTurnId = obj.turn_id;
      const hasFiniteTurnId =
        rawTurnId !== undefined &&
        rawTurnId !== null &&
        Number.isFinite(Number(rawTurnId));
      const streamId =
        obj.stream_id !== undefined && obj.stream_id !== null
          ? Number(obj.stream_id)
          : undefined;
      const now = Date.now();
      const rawTime =
        typeof obj.send_ts === 'number'
          ? obj.send_ts
          : typeof obj.timestamp === 'number'
            ? obj.timestamp
            : now;

      const turnKey = hasFiniteTurnId
        ? `${resolvedUid}:t:${Number(rawTurnId)}:s:${Number.isFinite(streamId) ? streamId : 0}`
        : `${resolvedUid}:seq:${text.trim().slice(0, 24)}:${Math.floor(now / 12_000)}`;

      const existing = fallbackTurnsRef.current.get(turnKey);
      const turnId = hasFiniteTurnId
        ? Number(rawTurnId)
        : existing?.turn_id ?? (1_000_000 + ++fallbackTurnSeqRef.current);

      const nextStatus =
        obj.turn_status === TurnStatus.IN_PROGRESS
          ? TurnStatus.IN_PROGRESS
          : TurnStatus.END;

      fallbackTurnsRef.current.set(turnKey, {
        turn_id: turnId,
        uid: resolvedUid,
        stream_id: typeof streamId === 'number' && Number.isFinite(streamId) ? streamId : 0,
        _time: normalizeTimestampMs(rawTime),
        text,
        status: nextStatus,
        metadata: obj as Partial<UserTranscription | AgentTranscription>,
      });

      // Keep memory bounded during long calls.
      if (fallbackTurnsRef.current.size > 160) {
        const firstKey = fallbackTurnsRef.current.keys().next().value;
        if (firstKey !== undefined) fallbackTurnsRef.current.delete(firstKey);
      }

      lastActivityMsRef.current = now;
      lastTranscriptUpdateMsRef.current = now;
      stallResubscribeDoneRef.current = false;
      setIdleWarningVisible(false);
      setTranscriptStalled(false);
      setRtmFallbackTranscript(Array.from(fallbackTurnsRef.current.values()));
    };

    const handleRtmStatus = (status: {
      state?: string;
      reason?: string;
    }) => {
      const state = status?.state ?? '';
      if (state && state !== 'CONNECTED') {
        console.warn('[AI Saathi rtm-status]', state, status?.reason ?? '');
      }
      if (state === 'RECONNECTING' || state === 'DISCONNECTED' || state === 'FAILED') {
        rtmDisconnectedRef.current = true;
      }
      if (state === 'FAILED' || state === 'DISCONNECTED') {
        addConnectionIssue({
          id: `${Date.now()}-rtm-status-${state}`,
          source: 'rtm-signaling',
          agentUserId: agentUID,
          code: state,
          message: `Live transcript channel ${state.toLowerCase()}${status?.reason ? ` (${status.reason})` : ''}. Reconnecting automatically...`,
          timestamp: Date.now(),
        });
      }
      if (state === 'CONNECTED' && rtmDisconnectedRef.current) {
        rtmDisconnectedRef.current = false;
        rtmClient
          .subscribe(agoraData.channel, {
            withMessage: true,
            withPresence: true,
          })
          .then(() => {
            console.info('[AI Saathi rtm] re-subscribed after reconnect');
          })
          .catch((err) => {
            console.warn('[AI Saathi rtm] re-subscribe failed:', err);
          });
      }
    };

    rtmClient.addEventListener('message', handleRtmMessage);
    rtmClient.addEventListener('status', handleRtmStatus);
    return () => {
      rtmClient.removeEventListener('message', handleRtmMessage);
      rtmClient.removeEventListener('status', handleRtmStatus);
    };
  }, [rtmClient, addConnectionIssue, agentUID, agoraData.channel]);

  // The toolkit uses uid="0" for local user speech — remap to actual RTC UID
  // so the transcript panel renders user messages on the correct side.
  // Merge raw RTM fallback turns so dropped or missing-turn_id events still appear.
  const transcript = useMemo(() => {
    const localUID = String(client.uid);
    const primary = normalizeTranscript(rawTranscript, localUID);
    const fallback = normalizeTranscript(rtmFallbackTranscript, localUID);
    return mergeTranscriptWithFallback(primary, fallback);
  }, [rawTranscript, rtmFallbackTranscript, client.uid]);

  // Completed (END + INTERRUPTED) messages shown as history.
  // INTERRUPTED must be included — if the agent's first turn is cut off,
  // messageList stays empty and the first interrupted turn is never shown.
  const messageList = useMemo(() => getMessageList(transcript), [transcript]);

  const currentInProgressMessage = useMemo(() => {
    // The live partial turn renders separately from the completed history list.
    return getCurrentInProgressMessage(transcript);
  }, [transcript]);

  // Publish local mic once the track exists; usePublish waits for RTC connection.
  usePublish([localMicrophoneTrack]);

  useClientEvent(client, 'user-joined', (user) => {
    if (user.uid.toString() === agentUID) setIsAgentConnected(true);
  });

  useClientEvent(client, 'user-left', (user) => {
    if (user.uid.toString() === agentUID) setIsAgentConnected(false);
  });

  // Sync isAgentConnected with remoteUsers (covers cases where user-joined/left are missed)
  useEffect(() => {
    const isAgentInRemoteUsers = remoteUsers.some(
      (user) => user.uid.toString() === agentUID,
    );
    setIsAgentConnected(isAgentInRemoteUsers);
  }, [remoteUsers, agentUID]);

  const agentAudioTrack = remoteUsers.find(
    (user) => user.uid.toString() === agentUID,
  )?.audioTrack;

  // Latest agent spoken text feeds Devanagari/Latin viseme cues into real-time lip-sync.
  const latestAgentSpokenText = useMemo(() => {
    if (
      currentInProgressMessage &&
      String(currentInProgressMessage.uid) === agentUID &&
      currentInProgressMessage.text
    ) {
      return currentInProgressMessage.text;
    }
    for (let i = messageList.length - 1; i >= 0; i -= 1) {
      const msg = messageList[i];
      if (String(msg.uid) === agentUID && msg.text) {
        return msg.text;
      }
    }
    return '';
  }, [currentInProgressMessage, messageList, agentUID]);

  // Drive the avatar mouth from the actual received agent audio level whenever
  // the agent track is present, even if RTM AGENT_STATE_CHANGED lags slightly.
  useEffect(() => {
    if (!agentAudioTrack || !isAgentConnected) {
      setAgentVoiceLevel(0);
      return;
    }

    const interval = window.setInterval(() => {
      try {
        const raw = agentAudioTrack.getVolumeLevel();
        const level = Math.max(0, Math.min(1, raw * 1.6));
        if (level > 0.08) {
          const now = Date.now();
          lastAudioSpeechMsRef.current = now;
          lastActivityMsRef.current = now;
          setIdleWarningVisible(false);
        }
        setAgentVoiceLevel((previous) => Math.abs(previous - level) < 0.02 ? previous : level);
      } catch {
        setAgentVoiceLevel(0);
      }
    }, 45);

    return () => window.clearInterval(interval);
  }, [agentAudioTrack, isAgentConnected]);

  useClientEvent(client, 'connection-state-change', (curState) => {
    setConnectionState(curState);
  });

  const connectionSeverity = useMemo<'normal' | 'warning' | 'error'>(() => {
    // RTC transport problems take precedence; otherwise derive severity from captured issues.
    if (
      connectionState === 'DISCONNECTED' ||
      connectionState === 'DISCONNECTING'
    ) {
      return 'error';
    }
    if (
      connectionState === 'CONNECTING' ||
      connectionState === 'RECONNECTING'
    ) {
      return 'warning';
    }
    if (connectionIssues.length === 0) {
      return 'normal';
    }
    return connectionIssues.some(
      (issue) => getConversationIssueSeverity(issue) === 'error',
    )
      ? 'error'
      : 'warning';
  }, [connectionState, connectionIssues]);

  /**
   * Mute/unmute via track.setEnabled() only — usePublish owns publish state.
   * If we also unpublish in the toggle, usePublish and the button fight each other
   * and break the MicButtonWithVisualizer Web Audio graph.
   */
  // Live call duration timer + gentle 95s idle warning + auto RTM re-sync if
  // live audio continues while transcript packets stop arriving for > 18s.
  useEffect(() => {
    if (!joinSuccess || showSummary) return;
    const startNow = Date.now();
    lastActivityMsRef.current = startNow;
    lastTranscriptUpdateMsRef.current = startNow;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      const now = Date.now();
      if (now - lastActivityMsRef.current >= 95_000) {
        setIdleWarningVisible(true);
      }
      const audioActiveRecently =
        lastAudioSpeechMsRef.current > 0 &&
        now - lastAudioSpeechMsRef.current < 10_000;
      const transcriptAgeMs = now - lastTranscriptUpdateMsRef.current;
      if (audioActiveRecently && transcriptAgeMs >= 18_000) {
        if (!stallResubscribeDoneRef.current) {
          stallResubscribeDoneRef.current = true;
          console.warn(
            '[AI Saathi rtm] audio active without transcript update for 18s — attempting RTM re-subscribe',
          );
          rtmClient
            .subscribe(agoraData.channel, {
              withMessage: true,
              withPresence: true,
            })
            .catch((err) => {
              console.warn('[AI Saathi rtm] re-subscribe failed:', err);
            });
        }
        if (transcriptAgeMs >= 20_000) {
          setTranscriptStalled(true);
        }
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [joinSuccess, showSummary, rtmClient, agoraData.channel]);

  const handleMicToggle = useCallback(async () => {
    const next = !isEnabled;
    const track = localMicrophoneTrack;
    if (!track) {
      setIsEnabled(next);
      return;
    }
    try {
      await track.setEnabled(next);
      setIsEnabled(next);
    } catch (error) {
      console.error('Failed to toggle microphone:', error);
    }
  }, [isEnabled, localMicrophoneTrack]);

  // Press `M` anywhere outside an input to toggle mute cleanly.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (event.key.toLowerCase() === 'm') {
        event.preventDefault();
        handleMicToggle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleMicToggle]);

  const handleTokenWillExpire = useCallback(async () => {
    if (!onTokenWillExpire || !joinedUID) return;
    try {
      // RTC and RTM renew independently, but the quickstart fetches both in one request.
      const { rtcToken, rtmToken } = await onTokenWillExpire(
        joinedUID.toString(),
      );
      await client?.renewToken(rtcToken);
      await rtmClient.renewToken(rtmToken);
    } catch (error) {
      console.error('Failed to renew Agora token:', error);
    }
  }, [client, onTokenWillExpire, joinedUID, rtmClient]);

  useClientEvent(client, 'token-privilege-will-expire', handleTokenWillExpire);

  const handleEndConversation = useCallback(async () => {
    if (messageList.length > 0 && !showSummary) {
      setShowSummary(true);
      return;
    }
    onEndConversation();
  }, [messageList.length, showSummary, onEndConversation]);

  const agentDisplayName = saathiVoice === 'male' ? 'हथाई राम' : 'ज्ञानू बाई';

  const summaryPlainText = useMemo(() => {
    return messageList
      .map((m) => `${String(m.uid) === agentUID ? agentDisplayName : 'आप'}: ${m.text?.trim() || ''}`)
      .filter((line) => !line.endsWith(': '))
      .join('\n\n');
  }, [messageList, agentUID, agentDisplayName]);

  const handleCopySummary = useCallback(async () => {
    if (!summaryPlainText) return;
    try {
      await navigator.clipboard.writeText(summaryPlainText);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // Ignore clipboard denials.
    }
  }, [summaryPlainText]);

  const handleDownloadSummary = useCallback(() => {
    if (!summaryPlainText) return;
    const blob = new Blob([`${agentDisplayName} बातचीत\n${'─'.repeat(28)}\n\n${summaryPlainText}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${saathiVoice === 'male' ? 'hathai-ram' : 'gyanu-bai'}-chat-${new Date().toISOString().slice(0, 10)}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }, [summaryPlainText, agentDisplayName, saathiVoice]);

  const formattedElapsed = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:${String(elapsedSeconds % 60).padStart(2, '0')}`;

  return (
    <>
    <QuickstartConversationLayout
      saathiVoice={saathiVoice}
      saathiLanguage={saathiLanguage}
      elapsedSeconds={elapsedSeconds}
      theme={theme}
      onThemeChange={onThemeChange}
      headerAction={
        <button
          type="button"
          onClick={() => setShowWebResearch(true)}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#e5c579]/75 bg-[#fff6df]/12 px-3 text-xs font-bold text-[#fff8eb] shadow-sm transition hover:bg-[#fff6df]/22"
          aria-label="ताज़ा वेब खोज खोलें"
          title="Google Search से ताज़ा जानकारी खोजें"
        >
          <Globe size={15} className="text-[#f7cf73]" aria-hidden="true" />
          <span className="hidden sm:inline">वेब खोज</span>
        </button>
      }
      statusPanel={
        <ConnectionStatusPanel
          connectionState={connectionState}
          connectionSeverity={connectionSeverity}
          connectionIssues={connectionIssues}
          isOpen={isConnectionDetailsOpen}
          onToggle={() => setIsConnectionDetailsOpen((open) => !open)}
        />
      }
      pipelineMetrics={<QuickstartPipelineMetrics metrics={agentMetrics} model={model} />}
      transcriptPanel={
        <QuickstartTranscriptPanel
          messageList={messageList}
          currentInProgressMessage={currentInProgressMessage}
          agentUID={agentUID}
          agentName={agentDisplayName}
          stalledNotice={transcriptStalled}
        />
      }
      visualizer={
        <div
          className="relative flex h-full min-h-0 w-full flex-col items-center justify-center px-1 sm:px-2"
          role="region"
          aria-label="AI Saathi live avatar"
        >
          <SaathiAvatar
            voice={saathiVoice}
            agentState={agentState}
            isAgentConnected={isAgentConnected}
            connectionState={connectionState}
            voiceLevel={agentVoiceLevel}
            audioTrack={agentAudioTrack}
            spokenText={latestAgentSpokenText}
          />
          {remoteUsers.map((user) => (
            <div key={user.uid} className="hidden">
              <RemoteUser user={user} />
            </div>
          ))}
        </div>
      }
      controls={
        <div className="flex flex-col items-center gap-2">
          <div
            className="royal-controls mx-auto flex w-fit items-center gap-3 rounded-full border border-[#d9b968] bg-[linear-gradient(135deg,#781e2c,#581421)] px-4 py-2 shadow-[0_14px_34px_rgba(93,34,42,0.24)]"
            role="group"
            aria-label="Audio controls"
          >
            <div className="conversation-mic-host flex items-center justify-center">
              <MicButtonWithVisualizer
                isEnabled={isEnabled}
                setIsEnabled={setIsEnabled}
                track={localMicrophoneTrack}
                onToggle={handleMicToggle}
                className="overflow-visible"
                aria-label={isEnabled ? 'Mute microphone' : 'Unmute microphone'}
                enabledColor="#e5bc62"
                disabledColor="#c88175"
              />
            </div>
            <MicrophoneSelector localMicrophoneTrack={localMicrophoneTrack} />
            <span className="hidden pr-1 text-xs font-semibold text-[#f3dfb8] sm:inline">
              {isEnabled ? 'माइक चालू' : 'माइक बंद'}
            </span>
          </div>
          <p className="royal-muted-ink text-[11px] font-medium">
            शॉर्टकट: <kbd className="rounded border border-[#d8c094] bg-[#fdf3de] px-1.5 py-0.5 text-[10px] font-bold text-[#6c2632]">M</kbd> से माइक म्यूट/अनम्यूट करें
          </p>
          {idleWarningVisible && !quotaBusyNotice && (
            <p className="rounded-full border border-[#f2c464]/75 bg-[#520d1a]/85 px-3 py-1 text-[11px] font-semibold text-[#ffe8b3] shadow-sm">
              सा, 2 मिनट शांत रहने पर कॉल अपने-आप रुक सकती है — कुछ बोलें या बातचीत समाप्त कर फिर जोड़ें।
            </p>
          )}
          {isAutoRetryingModel && (
            <p className="rounded-full border border-[#f2c464]/80 bg-[#520d1a]/90 px-3.5 py-1.5 text-[11px] font-semibold text-[#ffe8b3] shadow-md">
              ✦ दूसरी वॉइस लाइन से अपने-आप जोड़ रहे हैं सा…
            </p>
          )}
          {quotaBusyNotice && (
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#e5c579] bg-[#fff8ea]/95 px-3.5 py-2 text-center shadow-lg">
              <span className="text-xs font-semibold text-[#5c2028]">
                अभी वॉइस लाइन पर थोड़ी भीड़ है सा — तब तक वेब खोज से पूछें या फिर जुड़ें।
              </span>
              <button
                type="button"
                onClick={() => setShowWebResearch(true)}
                className="rounded-lg bg-[#741d2b] px-2.5 py-1 text-[11px] font-bold text-[#fff8eb] transition hover:bg-[#581522]"
              >
                वेब खोज खोलें
              </button>
              <button
                type="button"
                onClick={() => {
                  triedModelsRef.current.clear();
                  setQuotaBusyNotice(false);
                  void attemptQuotaFailover();
                }}
                className="rounded-lg border border-[#d6b779] bg-white px-2.5 py-1 text-[11px] font-bold text-[#5c2028] transition hover:bg-[#fff0d0]"
              >
                फिर प्रयास करें
              </button>
            </div>
          )}
        </div>
      }
      onEndConversation={handleEndConversation}
    />

    <WebResearchPanel
      isOpen={showWebResearch}
      onClose={() => setShowWebResearch(false)}
      language={saathiLanguage}
      voice={saathiVoice}
    />
    {showSummary && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#320c14]/55 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="saathi-summary-title"
      >
        <div className="animate-fade-up w-full max-w-md rounded-3xl border-2 border-[#d9b968] bg-[linear-gradient(160deg,#fffdf8,#f5e4c3)] p-6 text-center shadow-[0_28px_70px_rgba(40,10,16,0.38)]">
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full border border-[#d9b968] bg-[#741d2b] text-2xl text-[#ffe7a6] shadow-md" aria-hidden="true">
            ✦
          </div>
          <h2 id="saathi-summary-title" className="font-display text-3xl text-[#54202a]">
            पधारो, फिर मिलस्यां!
          </h2>
          <p className="mt-1 text-sm text-[#765f4d]">आपकी इस बातचीत का संक्षिप्त सारांश</p>

          <div className="mt-5 grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-2xl border border-[#e3cba0] bg-[#fffaf0] p-3">
              <p className="text-lg font-bold tabular-nums text-[#741d2b]">{formattedElapsed}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-[#846f5c]">समय</p>
            </div>
            <div className="rounded-2xl border border-[#e3cba0] bg-[#fffaf0] p-3">
              <p className="text-lg font-bold tabular-nums text-[#741d2b]">{messageList.length}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-[#846f5c]">कुल संवाद</p>
            </div>
            <div className="rounded-2xl border border-[#e3cba0] bg-[#fffaf0] p-3">
              <p className="text-base font-bold text-[#741d2b]">
                {saathiLanguage === 'marwadi' ? 'मारवाड़ी' : 'हिन्दी'}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-[#846f5c]">
                {saathiVoice === 'male' ? 'हथाई राम' : 'ज्ञानू बाई'}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={handleCopySummary}
              className="rounded-xl border border-[#d6b779] bg-[#fffaf0] px-4 py-2 text-xs font-bold text-[#5d262b] transition hover:bg-[#fff0d0]"
            >
              {copiedSummary ? 'कॉपी हो गया ✓' : 'संवाद कॉपी करें'}
            </button>
            <button
              type="button"
              onClick={handleDownloadSummary}
              className="rounded-xl border border-[#d6b779] bg-[#fffaf0] px-4 py-2 text-xs font-bold text-[#5d262b] transition hover:bg-[#fff0d0]"
            >
              .txt डाउनलोड करें
            </button>
          </div>

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => setShowSummary(false)}
              className="flex-1 rounded-xl border border-[#d6b779] bg-white/80 py-2.5 text-sm font-semibold text-[#5e3838] transition hover:bg-white"
            >
              बात जारी रखें
            </button>
            <button
              type="button"
              onClick={onEndConversation}
              className="flex-1 rounded-xl bg-[#741d2b] py-2.5 text-sm font-bold text-[#fff8eb] shadow-md transition hover:bg-[#581522]"
            >
              होम पर लौटें
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
