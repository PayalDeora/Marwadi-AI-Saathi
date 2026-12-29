'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Check, Copy, Download, Search, X } from 'lucide-react';

type TranscriptMessage = {
  turn_id?: string | number;
  uid: number;
  text?: string;
  createdAt?: number;
};

type QuickstartTranscriptPanelProps = {
  messageList: TranscriptMessage[];
  currentInProgressMessage: TranscriptMessage | null;
  agentUID: string;
  agentName?: string;
  stalledNotice?: boolean;
};

function formatMessageTime(createdAt?: number) {
  if (!createdAt) return null;
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(createdAt));
}

function buildPlainTranscript(
  messages: TranscriptMessage[],
  agentUID: string,
  agentName: string,
) {
  return messages
    .map((m) => {
      const who = String(m.uid) === agentUID ? agentName : 'आप';
      const time = formatMessageTime(m.createdAt);
      return `${time ? `[${time}] ` : ''}${who}: ${m.text?.trim() || ''}`;
    })
    .filter((line) => !line.endsWith(': '))
    .join('\n\n');
}

const FONT_SIZES = ['text-sm leading-6', 'text-base leading-7', 'text-lg leading-8'] as const;

export function QuickstartTranscriptPanel({
  messageList,
  currentInProgressMessage,
  agentUID,
  agentName = 'Saathi',
  stalledNotice = false,
}: QuickstartTranscriptPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fontStep, setFontStep] = useState(1);
  const [copied, setCopied] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);

  const allMessages = useMemo(
    () =>
      currentInProgressMessage
        ? [...messageList, currentInProgressMessage]
        : messageList,
    [currentInProgressMessage, messageList],
  );

  const messages = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return allMessages;
    return allMessages.filter((m) => (m.text ?? '').toLowerCase().includes(trimmed));
  }, [allMessages, query]);

  useEffect(() => {
    if (!autoScroll) return;
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, autoScroll]);

  const handleScroll = () => {
    const node = scrollRef.current;
    if (!node) return;
    const distanceFromBottom = node.scrollHeight - node.scrollTop - node.clientHeight;
    setAutoScroll(distanceFromBottom < 72);
  };

  const jumpToBottom = () => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
    setAutoScroll(true);
  };

  const handleCopy = async () => {
    const content = buildPlainTranscript(allMessages, agentUID, agentName);
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard denials gracefully.
    }
  };

  const handleDownload = () => {
    const content = buildPlainTranscript(allMessages, agentUID, agentName);
    if (!content) return;
    const blob = new Blob([`${agentName} बातचीत\n${'─'.repeat(28)}\n\n${content}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ai-saathi-chat-${new Date().toISOString().slice(0, 10)}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      className="relative flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[1.75rem] border border-[#d9b968] bg-[#fffaf0] shadow-[0_20px_55px_rgba(93,34,42,0.1)]"
      aria-label="Transcription panel"
    >
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#ead8b5] bg-[linear-gradient(115deg,#fff5df,#fffaf0)] px-3 py-2.5 sm:px-5 sm:py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#e4cb8e] bg-[#741d2b] text-[#ffe6a5] shadow-sm"
            aria-hidden="true"
          >
            ✦
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-display text-lg leading-tight text-[#54202a]">बातां की पोटली</h2>
              {allMessages.length > 0 && (
                <span className="rounded-full bg-[#f3e4c7] px-2 py-0.5 text-[11px] font-bold text-[#741d2b]">
                  {allMessages.length}
                </span>
              )}
            </div>
            <p className="truncate text-xs text-[#806c57]">यहाँ आपकी बात लाइव दिखेगी</p>
          </div>
        </div>

        {/* Utility toolbar */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setFontStep((s) => Math.max(0, s - 1))}
            disabled={fontStep === 0}
            className="grid h-8 w-8 place-items-center rounded-lg border border-[#e4d2ad] bg-white/80 text-xs font-bold text-[#5d3336] transition hover:bg-[#f6e8d5] disabled:opacity-40"
            title="छोटा फ़ॉन्ट"
            aria-label="Decrease transcript font size"
          >
            A-
          </button>
          <button
            type="button"
            onClick={() => setFontStep((s) => Math.min(FONT_SIZES.length - 1, s + 1))}
            disabled={fontStep === FONT_SIZES.length - 1}
            className="grid h-8 w-8 place-items-center rounded-lg border border-[#e4d2ad] bg-white/80 text-xs font-bold text-[#5d3336] transition hover:bg-[#f6e8d5] disabled:opacity-40"
            title="बड़ा फ़ॉन्ट"
            aria-label="Increase transcript font size"
          >
            A+
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen((open) => !open);
              if (searchOpen) setQuery('');
            }}
            className={`grid h-8 w-8 place-items-center rounded-lg border transition ${
              searchOpen
                ? 'border-[#741d2b] bg-[#741d2b] text-[#fff8eb]'
                : 'border-[#e4d2ad] bg-white/80 text-[#5d3336] hover:bg-[#f6e8d5]'
            }`}
            title="खोजें"
            aria-label="Search transcript"
          >
            <Search size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleCopy}
            disabled={allMessages.length === 0}
            className="grid h-8 w-8 place-items-center rounded-lg border border-[#e4d2ad] bg-white/80 text-[#5d3336] transition hover:bg-[#f6e8d5] disabled:opacity-40"
            title={copied ? 'कॉपी हो गया' : 'कॉपी करें'}
            aria-label="Copy transcript"
          >
            {copied ? <Check size={14} className="text-[#2f713e]" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={allMessages.length === 0}
            className="grid h-8 w-8 place-items-center rounded-lg border border-[#e4d2ad] bg-white/80 text-[#5d3336] transition hover:bg-[#f6e8d5] disabled:opacity-40"
            title="डाउनलोड करें (.txt)"
            aria-label="Download transcript"
          >
            <Download size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Expandable search bar */}
      {searchOpen && (
        <div className="flex items-center gap-2 border-b border-[#ead8b5] bg-[#fffdf7] px-4 py-2">
          <Search size={14} className="shrink-0 text-[#9c7b4a]" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="बातचीत में शब्द खोजें…"
            className="w-full bg-transparent text-sm text-[#4c2b2c] placeholder:text-[#9c8b78] focus:outline-none"
            autoFocus
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded p-0.5 text-[#8a6f56] hover:bg-[#f3e5cf]"
              aria-label="Clear search"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Messages area */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-[radial-gradient(ellipse_at_top,#fffdf8,#faf1df)] px-4 py-5 sm:px-5"
      >
        {messages.length === 0 ? (
          <div className="flex h-full min-h-52 flex-col items-center justify-center px-5 text-center text-[#786653]">
            <span
              className="mb-3 grid h-14 w-14 place-items-center rounded-full border border-[#e7d2a4] bg-[#fffaf0] text-2xl text-[#a87b27] shadow-sm"
              aria-hidden="true"
            >
              ❧
            </span>
            <p className="text-base font-bold text-[#6b3c3c]">
              {query ? 'कोई संदेश नहीं मिला' : 'बोलना शुरू करें सा'}
            </p>
            <p className="mt-1 max-w-[18rem] text-sm leading-6">
              {query
                ? 'कोई दूसरा शब्द खोजकर देखें।'
                : 'आपकी बात कहीं सहेजी नहीं जाएगी—बस इस बातचीत में लाइव दिखेगी।'}
            </p>
            {!query && (
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {['“खम्मा घणी सा”', '“आज रो दिन केड़ो रह्यो?”', '“एक कहानी सुनाओ”'].map((tip) => (
                  <span
                    key={tip}
                    className="rounded-full border border-[#e4cfa4] bg-[#fffaf0] px-2.5 py-1 text-xs font-medium text-[#7c5636]"
                  >
                    {tip}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          messages.map((message, index) => {
            const isAgent = String(message.uid) === agentUID;
            const isStreaming =
              currentInProgressMessage !== null &&
              message === currentInProgressMessage;
            const label = isAgent ? agentName : 'आप';
            const text = message.text?.trim();
            const time = formatMessageTime(message.createdAt);

            return (
              <article
                key={`${message.turn_id ?? message.uid}-${index}`}
                className={`animate-fade-up flex flex-col ${isAgent ? 'items-start' : 'items-end'}`}
              >
                <div
                  className={`mb-1 flex items-center gap-2 px-1 text-xs font-semibold ${
                    isAgent ? 'text-[#873b34]' : 'text-[#806c57]'
                  }`}
                >
                  <span>{isAgent ? '✦ ' : ''}{label}</span>
                  {time && <span className="font-normal text-[#968674]">{time}</span>}
                  {isStreaming && (
                    <span className="inline-flex items-center gap-0.5 text-[#a97626]" aria-label="typing">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b58129]" />
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b58129] [animation-delay:120ms]" />
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b58129] [animation-delay:240ms]" />
                    </span>
                  )}
                </div>
                <div
                  className={`max-w-[92%] whitespace-pre-wrap rounded-2xl border px-4 py-3 shadow-[0_3px_10px_rgba(93,34,42,0.05)] ${FONT_SIZES[fontStep]} ${
                    isAgent
                      ? 'rounded-tl-sm border-[#e6d2a8] bg-[#fffdf8] text-[#4d2d37]'
                      : 'rounded-tr-sm border-[#7d2935] bg-[linear-gradient(135deg,#7e2231,#641826)] text-[#fff8eb]'
                  }`}
                >
                  {text || '…'}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Gentle notice if live audio plays while upstream transcript packets stall */}
      {stalledNotice && (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 border-t border-[#e5c985] bg-[#fff4d6] px-4 py-2 text-[11px] font-medium leading-4 text-[#6d3e14]"
        >
          आवाज़ आ रही है, पर लाइव टेक्स्ट अटका हुआ है — कनेक्शन री-सिंक हो रहा है। यदि नए संदेश न दिखें तो कॉल समाप्त कर फिर शुरू करें।
        </div>
      )}

      {/* Floating jump-to-latest button */}
      {!autoScroll && messages.length > 0 && (
        <button
          type="button"
          onClick={jumpToBottom}
          className="absolute bottom-4 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[#d6b672] bg-[#741d2b] px-3.5 py-1.5 text-xs font-bold text-[#fff8eb] shadow-lg transition hover:bg-[#581522]"
        >
          <ArrowDown size={13} aria-hidden="true" /> नए संदेश
        </button>
      )}
    </section>
  );
}
