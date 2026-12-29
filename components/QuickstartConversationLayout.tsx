'use client';

import type { ReactNode } from 'react';
import { AudioLines, Clock, PhoneOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SaathiLanguage, SaathiTheme, SaathiVoice } from '@/types/conversation';
import { ToranGarland } from './RajasthaniMotifs';

const THEME_SWATCHES: { id: SaathiTheme; label: string; color: string }[] = [
  { id: 'sunset', label: 'रॉयल संध्या', color: '#D91B5C' },
  { id: 'bandhani', label: 'सिंदूरी बंधेज', color: '#B8291E' },
  { id: 'emerald', label: 'मोर पन्ना', color: '#176B3C' },
];

type QuickstartConversationLayoutProps = {
  statusPanel: ReactNode;
  headerAction?: ReactNode;
  pipelineMetrics: ReactNode;
  transcriptPanel: ReactNode;
  visualizer: ReactNode;
  controls: ReactNode;
  onEndConversation: () => void;
  saathiVoice: SaathiVoice;
  saathiLanguage?: SaathiLanguage;
  elapsedSeconds?: number;
  theme?: SaathiTheme;
  onThemeChange?: (theme: SaathiTheme) => void;
};

function formatDuration(totalSeconds: number) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function QuickstartConversationLayout({
  statusPanel,
  headerAction,
  pipelineMetrics,
  transcriptPanel,
  visualizer,
  controls,
  onEndConversation,
  saathiVoice,
  saathiLanguage = 'marwadi',
  elapsedSeconds = 0,
  theme = 'sunset',
  onThemeChange,
}: QuickstartConversationLayoutProps) {
  return (
    <div className="royal-conversation-shell flex min-h-0 w-full max-w-full min-w-0 flex-1 flex-col overflow-x-hidden text-left">
      <header className="royal-conversation-header relative flex w-full min-w-0 shrink-0 flex-col gap-2.5 border-b border-[#d9b968] px-3.5 py-3 md:min-h-[76px] md:flex-row md:items-center md:justify-between md:px-6 md:py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-[#e9ce83] bg-[#fff5da]/12 text-[#f6d98d] shadow-inner sm:h-11 sm:w-11">
            <AudioLines size={19} aria-hidden="true" />
          </div>
          <div className="flex min-w-0 flex-col justify-center gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate font-display text-xl leading-none tracking-tight text-[#fff8eb] sm:text-2xl">
                AI Saathi <span className="text-[#efcf83]">✦</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#e5c983]/55 bg-[#470e18]/50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#ffe9b3]">
                <Clock size={11} aria-hidden="true" />
                {formatDuration(elapsedSeconds)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-[#dfc27c]/60 bg-[#fff6df]/10 px-2 py-0.5 text-[11px] font-semibold text-[#fff1c9]">
                {saathiLanguage === 'marwadi' ? 'मारवाड़ी' : 'हिन्दी'}
              </span>
              <span className="rounded-full border border-[#dfc27c]/60 bg-[#fff6df]/10 px-2 py-0.5 text-[11px] font-semibold text-[#fff1c9]">
                {saathiVoice === 'male' ? 'हथाई राम' : 'ज्ञानू बाई'}
              </span>
              {pipelineMetrics}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 md:pr-1">
          {onThemeChange && (
            <div
              className="hidden items-center gap-1 rounded-full border border-[#e5c579]/55 bg-[#36080f]/55 px-2 py-1 sm:inline-flex"
              role="group"
              aria-label="बैकग्राउंड थीम"
            >
              {THEME_SWATCHES.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  title={sw.label}
                  aria-label={sw.label}
                  aria-pressed={sw.id === theme}
                  onClick={() => onThemeChange(sw.id)}
                  className={`h-4 w-4 rounded-full border transition ${
                    sw.id === theme
                      ? 'scale-110 border-white ring-2 ring-[#f5ce75]'
                      : 'border-[#e8cc8c]/60 opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: sw.color }}
                />
              ))}
            </div>
          )}
          {headerAction}
          {statusPanel}
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 rounded-xl border-[#e5c579] bg-[#fff6df]/12 px-3 text-xs font-bold text-[#fff8eb] shadow-sm transition hover:bg-[#a62d38] hover:text-white sm:h-10 sm:gap-2 sm:px-4 sm:text-sm"
            onClick={onEndConversation}
            aria-label="बातचीत खत्म करें"
            title="बातचीत खत्म करें"
          >
            <PhoneOff size={14} aria-hidden="true" />
            <span className="hidden sm:inline">बातचीत खत्म करें</span>
            <span className="sm:hidden">समाप्त</span>
          </Button>
        </div>
      </header>
      <ToranGarland className="-mt-px w-full shrink-0 overflow-hidden opacity-85" />

      <div className="flex min-h-0 w-full max-w-full min-w-0 flex-1 flex-col gap-4 px-3 pb-6 pt-3 sm:px-4 md:px-6 lg:flex-row lg:gap-6 lg:pb-5">
        <aside className="order-2 h-[24rem] min-h-0 w-full min-w-0 shrink-0 lg:order-1 lg:h-full lg:w-[27rem] xl:w-[30rem]">
          {transcriptPanel}
        </aside>

        <main className="order-1 flex min-h-0 w-full min-w-0 flex-1 flex-col lg:order-2">
          <div className="royal-conversation-stage flex min-h-0 flex-1 flex-col pb-1 pt-1 md:pb-2">
            <div className="flex min-h-0 flex-1 items-center justify-center">
              {visualizer}
            </div>
            <div className="shrink-0 pt-3.5">{controls}</div>
          </div>
        </main>
      </div>
    </div>
  );
}
