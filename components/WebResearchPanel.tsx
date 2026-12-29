'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Globe, Loader2, Search, ShieldCheck, Volume2, VolumeX, X } from 'lucide-react';
import type { SaathiLanguage, SaathiVoice } from '@/types/conversation';

type Source = { title: string; url: string };

type WebResearchPanelProps = {
  isOpen: boolean;
  onClose: () => void;
  language: SaathiLanguage;
  voice: SaathiVoice;
};

export function WebResearchPanel({ isOpen, onClose, language, voice }: WebResearchPanelProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const stopSpeech = useCallback(() => {
    if (utteranceRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    utteranceRef.current = null;
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(id);
    }
    stopSpeech();
  }, [isOpen, stopSpeech]);

  useEffect(() => stopSpeech, [stopSpeech]);

  const handleSearch = async (e?: React.FormEvent, presetQuery?: string) => {
    e?.preventDefault();
    const q = (presetQuery ?? query).trim();
    if (!q || loading) return;
    if (presetQuery) setQuery(presetQuery);
    stopSpeech();
    setLoading(true);
    setError(null);
    setAnswer(null);
    setSources([]);

    try {
      const res = await fetch('/api/web-research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, language, voice }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'इंटरनेट खोज पूरी नहीं हो पाई।');
      } else {
        setAnswer(data.answer || '');
        setSources(Array.isArray(data.sources) ? data.sources : []);
      }
    } catch {
      setError('नेटवर्क समस्या — कृपया दोबारा कोशिश करें।');
    } finally {
      setLoading(false);
    }
  };

  const handleSpeakAnswer = () => {
    if (!answer || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (isSpeaking) {
      stopSpeech();
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(answer.replace(/[*#_`]/g, ''));
      utterance.lang = 'hi-IN';
      const voices = synth.getVoices();
      const hindi = [...voices]
        .filter((v) => v.lang.toLowerCase().startsWith('hi'))
        .sort((a, b) => Number(b.localService) - Number(a.localService));
      const namedFemale = hindi.find((v) =>
        /swara|heera|kalpana|lekha|ananya|neerja|kavya|meera|aditi|priya|google\s*हिन्दी|female|woman/i.test(v.name),
      );
      const nonMale = hindi.find(
        (v) => !/madhur|hemant|rishi|prabhat|aarav|vikram|ravi|deepak|\bmale\b|\bman\b/i.test(v.name),
      );
      const preferred =
        voice === 'male'
          ? hindi.find((v) => /madhur|hemant|rishi|prabhat|aarav|vikram|ravi|deepak|\bmale\b|\bman\b/i.test(v.name)) ??
            hindi.find((v) => !/swara|heera|kalpana|lekha|ananya|neerja|female|woman/i.test(v.name)) ??
            hindi[0]
          : namedFemale ?? nonMale ?? hindi[0];
      if (preferred) utterance.voice = preferred;
      utterance.rate = voice === 'male' ? 0.86 : 0.92;
      utterance.pitch = voice === 'male' ? 0.55 : namedFemale ? 1.06 : 1.32;
      utteranceRef.current = utterance;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => {
        utteranceRef.current = null;
        setIsSpeaking(false);
      };
      utterance.onerror = () => {
        utteranceRef.current = null;
        setIsSpeaking(false);
      };
      synth.resume?.();
      synth.speak(utterance);
    } catch {
      setIsSpeaking(false);
    }
  };

  if (!isOpen) return null;

  const agentName = voice === 'female' ? 'ज्ञानू बाई' : 'हथाई राम';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-end bg-[#280710]/45 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="लाइव इंटरनेट खोज"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-[1.75rem] border-2 border-[#e5bd67] bg-[#fffaf0] text-[#4c2328] shadow-[0_28px_70px_rgba(24,4,12,0.45)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#e4cf9f] bg-[linear-gradient(112deg,#520d1a,#8c191d)] px-5 py-3.5 text-[#fff6e0]">
          <div className="flex items-center gap-2.5">
            <Globe size={18} className="text-[#f7cf73]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg leading-none">ताज़ा वेब खोज</h2>
              <p className="mt-1 text-[11px] text-[#f5d89a]">
                {agentName} के साथ Google Search लाइव जवाब
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full border border-[#e5bd67]/50 bg-white/10 text-[#fff6e0] transition hover:bg-white/20"
            aria-label="वेब खोज बंद करें"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSearch} className="border-b border-[#ecdcb8] bg-[#fdf3de] p-4">
          <div className="flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="दुनिया या भारत का कोई भी ताज़ा सवाल पूछें..."
              maxLength={500}
              className="min-w-0 flex-1 rounded-xl border border-[#d6b779] bg-white px-3.5 py-2.5 text-sm text-[#4a2026] placeholder:text-[#9c826b] focus:border-[#741d2b] focus:outline-none focus:ring-2 focus:ring-[#741d2b]/15"
            />
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[linear-gradient(135deg,#8d2634,#5c1421)] px-4 py-2.5 text-sm font-bold text-[#fff8eb] shadow-sm transition hover:brightness-110 disabled:opacity-55"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
              खोजें
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {['Who is the current US President?', 'आज भारत की बड़ी ख़बरें', 'Jodhpur weather today'].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => handleSearch(undefined, sample)}
                className="rounded-full border border-[#dcc28b] bg-white/85 px-2.5 py-1 text-[11px] font-semibold text-[#6b2f35] transition hover:border-[#741d2b] hover:bg-[#f8e7e2]"
              >
                {sample}
              </button>
            ))}
          </div>
        </form>

        <div className="flex-1 overflow-y-auto p-4 text-sm leading-relaxed">
          {loading && (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-center text-[#784836]">
              <Loader2 size={24} className="animate-spin text-[#8c191d]" />
              <p className="font-semibold">
                {voice === 'female'
                  ? 'एक पल रुको सा, ज्ञान री तिजोरी खोल के ताज़ा ख़बर ढूंढूं हूं...'
                  : 'थोड़ा सबर रखो हुकुम, ख़बरां खंघालूं हूं...'}
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#e3a7a2] bg-[#fff0ef] p-3.5 text-xs font-semibold text-[#8c201d]">
              {error}
            </div>
          )}

          {!loading && !error && !answer && (
            <div className="rounded-2xl border border-dashed border-[#d9be82] bg-[#fdf6e7] p-4 text-center text-xs text-[#6f523d]">
              <Globe size={22} className="mx-auto mb-2 text-[#a66e24]" aria-hidden="true" />
              <p className="font-semibold text-[#54202a]">
                दुनिया भर के ताज़ा सवालों के लिए सुरक्षित Google Search
              </p>
              <p className="mt-1">
                अभद्र, अश्लील या गोपनीय (OTP, पासवर्ड, बैंक जानकारी) सवाल अपने-आप रोक दिए जाते हैं।
              </p>
            </div>
          )}

          {answer && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#e4cf9f] bg-white p-4 shadow-sm">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#9a6324]">
                    {agentName} का ताज़ा जवाब
                  </span>
                  <button
                    type="button"
                    onClick={handleSpeakAnswer}
                    className="inline-flex items-center gap-1 rounded-full border border-[#d6b779] bg-[#fdf3de] px-2.5 py-1 text-[11px] font-bold text-[#6c222e] transition hover:bg-[#f2dfb7]"
                  >
                    {isSpeaking ? <VolumeX size={12} /> : <Volume2 size={12} />}
                    {isSpeaking ? 'रोकें' : 'सुनें'}
                  </button>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-7 text-[#3f1c21]">{answer}</p>
              </div>

              {sources.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold text-[#784b2e]">विश्वसनीय वेब स्रोत:</p>
                  <ul className="space-y-1.5">
                    {sources.map((src) => (
                      <li key={src.url}>
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#e5d2a7] bg-[#fdf6e7] px-3 py-2 text-xs font-semibold text-[#6b2029] transition hover:border-[#741d2b] hover:bg-[#f8e7e2]"
                        >
                          <span className="truncate">{src.title}</span>
                          <ExternalLink size={12} className="shrink-0 opacity-75" aria-hidden="true" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 border-t border-[#ebd9b1] bg-[#fdf3de] px-4 py-2 text-[11px] font-medium text-[#75563d]">
          <ShieldCheck size={13} className="shrink-0 text-[#1d6e52]" aria-hidden="true" />
          <span>सुरक्षित खोज चालू · अभद्र या संवेदनशील सामग्री फिल्टर की जाती है</span>
        </div>
      </div>
    </div>
  );
}
