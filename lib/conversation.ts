import {
  type AgentTranscription,
  TurnStatus,
  type TranscriptHelperItem,
  type UserTranscription,
} from 'agora-agent-client-toolkit';
import { type IMessageListItem } from 'agora-agent-uikit';

// Fixes compacted punctuation emitted by some TTS/ASR providers where sentence-ending
// characters run directly into the next word (e.g. "Hello.World" → "Hello. World").
export function normalizeTranscriptSpacing(text: string): string {
  return text
    .replace(/([.!?])([A-Za-z])/g, '$1 $2')
    .replace(/,([A-Za-z])/g, ', $1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Agora timestamps vary by source: some RTM payloads use Unix-seconds while
// RTC events use milliseconds. Values already above 1e12 are milliseconds; others need scaling.
export function normalizeTimestampMs(timestamp: number): number {
  if (!Number.isFinite(timestamp)) return Date.now();
  return timestamp > 1e12 ? timestamp : timestamp * 1000;
}

// Safely extract display text from a raw transcription payload whether it arrives
// as `text`, `content`, or an array of word segments (`words`).
export function extractTranscriptText(payload: Record<string, unknown>): string {
  if (typeof payload.text === 'string' && payload.text.trim().length > 0) {
    return payload.text;
  }
  if (typeof payload.content === 'string' && payload.content.trim().length > 0) {
    return payload.content;
  }
  if (Array.isArray(payload.words)) {
    return payload.words
      .map((entry) => {
        if (entry && typeof entry === 'object' && typeof (entry as { word?: unknown }).word === 'string') {
          return (entry as { word: string }).word;
        }
        return '';
      })
      .join('');
  }
  return '';
}

export type TranscriptItem = TranscriptHelperItem<Partial<UserTranscription | AgentTranscription>>;

// Merge AgoraVoiceAI's transcript items with a raw RTM fallback list so dropped,
// missing-turn_id, or post-reconnect RTM transcription events never vanish from chat.
export function mergeTranscriptWithFallback(
  primary: TranscriptItem[],
  fallback: TranscriptItem[],
): TranscriptItem[] {
  if (fallback.length === 0) return primary;
  if (primary.length === 0) return fallback;

  const merged = primary.map((item) => ({ ...item }));

  for (const fb of fallback) {
    const fbText = typeof fb.text === 'string' ? fb.text.trim() : '';
    if (!fbText) continue;

    // 1. Exact turn match by uid + finite turn_id (and stream_id when both present).
    const matchIndex = merged.findIndex((item) => {
      if (String(item.uid) !== String(fb.uid)) return false;
      const sameTurn =
        Number.isFinite(Number(item.turn_id)) &&
        Number.isFinite(Number(fb.turn_id)) &&
        Number(item.turn_id) === Number(fb.turn_id);
      if (!sameTurn) return false;
      if (item.stream_id !== undefined && fb.stream_id !== undefined) {
        return item.stream_id === fb.stream_id;
      }
      return true;
    });

    if (matchIndex >= 0) {
      const existing = merged[matchIndex];
      const existingText = typeof existing.text === 'string' ? existing.text.trim() : '';
      // Prefer the fallback only when it carries strictly fuller text or a newer timestamp.
      const fbNewer =
        typeof fb._time === 'number' &&
        (typeof existing._time !== 'number' || fb._time >= existing._time);
      if (fbText.length > existingText.length || (fbNewer && fbText !== existingText && fbText.length >= existingText.length)) {
        merged[matchIndex] = {
          ...existing,
          text: fb.text,
          _time: fb._time ?? existing._time,
          status: fb.status ?? existing.status,
        };
      }
      continue;
    }

    // 2. Guard against duplicates when AgoraVoiceAI synthesized a different turn_id
    //    (e.g., missing turn_id on upstream payload) with identical speaker + text.
    const sameTextRecent = merged.some((item) => {
      if (String(item.uid) !== String(fb.uid)) return false;
      const existingText = typeof item.text === 'string' ? item.text.trim() : '';
      return existingText === fbText;
    });
    if (!sameTextRecent) {
      merged.push(fb);
    }
  }

  return merged.sort((a, b) => {
    const ta = typeof a._time === 'number' ? normalizeTimestampMs(a._time) : 0;
    const tb = typeof b._time === 'number' ? normalizeTimestampMs(b._time) : 0;
    if (ta !== tb) return ta - tb;
    return (Number(a.turn_id) || 0) - (Number(b.turn_id) || 0);
  });
}

// Adapts a toolkit TranscriptHelperItem to the shape expected by agora-agent-uikit.
// `status` is cast via `unknown` because the two packages define structurally
// equivalent TurnStatus enums that TypeScript won't narrow across package boundaries.
// `_time` may arrive in seconds or milliseconds depending on the event source.
export function toMessageListItem(
  item: TranscriptHelperItem<Partial<UserTranscription | AgentTranscription>>,
): IMessageListItem {
  return {
    turn_id: item.turn_id,
    uid: Number(item.uid) || 0,
    text: typeof item.text === 'string' ? item.text : '',
    status: item.status as unknown as IMessageListItem['status'],
    createdAt:
      typeof item._time === 'number'
        ? normalizeTimestampMs(item._time)
        : undefined,
  };
}

// uid="0" is the toolkit's sentinel for local-user speech. Without remapping it to
// the actual RTC UID, the transcript panel renders the user's speech on the agent's side.
// Also normalises punctuation spacing so all turns display consistently.
export function normalizeTranscript(
  transcript: TranscriptHelperItem<Partial<UserTranscription | AgentTranscription>>[],
  localUID: string,
) {
  return transcript.map((item) => {
    const remappedUID = item.uid === '0' ? localUID : item.uid;
    const normalizedText =
      typeof item.text === 'string'
        ? normalizeTranscriptSpacing(item.text)
        : item.text;
    return { ...item, uid: remappedUID, text: normalizedText };
  });
}

// Returns completed and interrupted turns for the message history list.
// IN_PROGRESS turns are intentionally excluded — they are rendered separately
// as a streaming partial bubble via getCurrentInProgressMessage.
// INTERRUPTED turns must be included: if the agent's first turn is cut off and
// omitted, messageList stays empty and the first interrupted turn is never shown.
export function getMessageList(
  transcript: TranscriptHelperItem<Partial<UserTranscription | AgentTranscription>>[],
) {
  return transcript
    .filter((item) => item.status !== TurnStatus.IN_PROGRESS)
    .map(toMessageListItem);
}

// Returns the latest active in-progress turn, or null when none exists.
// Iterating from the end prevents an orphaned earlier IN_PROGRESS turn from
// blocking newer streaming updates.
export function getCurrentInProgressMessage(
  transcript: TranscriptHelperItem<Partial<UserTranscription | AgentTranscription>>[],
) {
  for (let i = transcript.length - 1; i >= 0; i -= 1) {
    if (transcript[i].status === TurnStatus.IN_PROGRESS) {
      return toMessageListItem(transcript[i]);
    }
  }
  return null;
}
