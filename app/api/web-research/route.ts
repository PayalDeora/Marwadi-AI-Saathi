import { NextRequest, NextResponse } from 'next/server';
import type { SaathiLanguage, SaathiVoice } from '@/types/conversation';
import {
  checkRateLimit,
  getCachedValue,
  getClientIp,
  getRotatedKeys,
  getWebSearchApiKeys,
  isQuotaOrRateLimitError,
  setCachedValue,
} from '@/lib/api-resilience';

type GroundingChunk = {
  web?: {
    uri?: string;
    title?: string;
  };
};

type GeminiGenerateResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
    groundingMetadata?: {
      webSearchQueries?: string[];
      groundingChunks?: GroundingChunk[];
    };
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
  error?: {
    message?: string;
  };
};

export type WebResearchSource = {
  title: string;
  url: string;
};

type ResearchResult = {
  answer: string;
  sources: WebResearchSource[];
  webSearchQueries: string[];
  blocked: boolean;
};

// Active non-deprecated Flash models supported on the Gemini v1beta endpoint.
const RESEARCH_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite',
] as const;

const MAX_QUERY_LENGTH = 500;
const SEARCH_CACHE_TTL_MS = 5 * 60_000;

const SAFETY_SETTINGS = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
];

// Avoid wasting 3 round-trips retrying `google_search` grounding on every request
// when the project's free-tier quota reports 429; re-check every 15 minutes.
let groundingCooldownUntil = 0;

const WEATHER_CODE_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Light rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Light snow',
  80: 'Light showers',
  81: 'Moderate showers',
  82: 'Heavy showers',
  95: 'Thunderstorm',
};

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function stripHtml(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function politeSafetyRefusal(language: SaathiLanguage, voice: SaathiVoice): string {
  if (voice === 'female') {
    return language === 'marwadi'
      ? 'माफ़ी सा, इण तरह री बात या खोज पर ज्ञानू बाई आगे कोनी जा सके। कोई बढ़िया, सुरक्षित सवाल पूछो सा — अभी जवाब चमका द्यूंला!'
      : 'माफ़ कीजिए सा, इस विषय या खोज पर ज्ञानू बाई आगे मदद नहीं कर सकती। कोई सुरक्षित व उपयोगी सवाल पूछिए सा!';
  }
  return language === 'marwadi'
    ? 'माफ़ कीजिये सा, इण तरह री बात या खोज पर हथाई राम आगे कोनी जा सके। कोई बढ़िया, सुरक्षित सवाल पूछो हुकुम!'
    : 'माफ़ कीजिए सा, इस विषय या खोज पर हथाई राम आगे मदद नहीं कर सकता। कोई सुरक्षित और सम्मानजनक सवाल पूछिए हुकुम!';
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'MarwadiAISaathi/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 4500): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'MarwadiAISaathi/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractCityCandidate(query: string): string {
  const lower = query.toLowerCase();
  const knownCities = [
    'jodhpur', 'jaipur', 'udaipur', 'jaisalmer', 'bikaner', 'ajmer', 'kota',
    'delhi', 'new delhi', 'mumbai', 'bengaluru', 'bangalore', 'hyderabad',
    'chennai', 'kolkata', 'pune', 'ahmedabad', 'surat', 'indore', 'london', 'new york',
  ];
  for (const city of knownCities) {
    if (lower.includes(city)) return city;
  }
  const match = query.match(/\b(?:in|at|of|for)\s+([A-Za-z]{3,24})(?:\s|$|\?)/i);
  if (match?.[1]) return match[1];
  return 'Jodhpur';
}

async function fetchLiveWeatherSnippet(query: string): Promise<{ text: string; source: WebResearchSource } | null> {
  if (!/(weather|mausam|temperature|temp|rain|forecast|मौसम|तापमान|बारिश)/i.test(query)) {
    return null;
  }
  const city = extractCityCandidate(query);
  const geo = await fetchJsonWithTimeout<{
    results?: Array<{ name: string; country?: string; latitude: number; longitude: number }>;
  }>(`https://geocoding-api.open-meteo.com/v1/search?count=1&format=json&name=${encodeURIComponent(city)}`);
  const place = geo?.results?.[0] ?? { name: 'Jodhpur', country: 'India', latitude: 26.2389, longitude: 73.0243 };
  const wx = await fetchJsonWithTimeout<{
    current?: {
      time?: string;
      temperature_2m?: number;
      relative_humidity_2m?: number;
      wind_speed_10m?: number;
      weather_code?: number;
    };
  }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`,
  );
  const cur = wx?.current;
  if (!cur || typeof cur.temperature_2m !== 'number') return null;
  const condition = WEATHER_CODE_LABELS[cur.weather_code ?? -1] ?? 'Current conditions';
  const locationLabel = [place.name, place.country].filter(Boolean).join(', ');
  return {
    text: `Live Weather (${locationLabel}, observed ${cur.time ?? 'now'}): ${condition}, ${cur.temperature_2m}°C, humidity ${cur.relative_humidity_2m ?? '—'}%, wind ${cur.wind_speed_10m ?? '—'} km/h.`,
    source: {
      title: `Open-Meteo Live Weather — ${locationLabel}`,
      url: `https://open-meteo.com/en/docs`,
    },
  };
}

async function fetchGoogleNewsSnippets(query: string): Promise<{ lines: string[]; sources: WebResearchSource[] }> {
  const xml = await fetchTextWithTimeout(
    `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`,
  );
  if (!xml) return { lines: [], sources: [] };
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const lines: string[] = [];
  const sources: WebResearchSource[] = [];
  for (const item of items.slice(0, 4)) {
    const titleRaw = item.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
    const linkRaw = item.match(/<link>([\s\S]*?)<\/link>/)?.[1]?.trim() ?? '';
    const pubDate = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]?.trim() ?? '';
    const title = stripHtml(titleRaw);
    if (!title || !isSafeHttpUrl(linkRaw)) continue;
    lines.push(`- News (${pubDate || 'recent'}): ${title}`);
    sources.push({ title: title.slice(0, 90), url: linkRaw });
  }
  return { lines, sources };
}

async function fetchWikipediaSnippets(query: string): Promise<{ lines: string[]; sources: WebResearchSource[] }> {
  const data = await fetchJsonWithTimeout<{
    query?: {
      search?: Array<{ title: string; snippet: string }>;
    };
  }>(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=3&format=json&srsearch=${encodeURIComponent(query)}`,
  );
  const hits = data?.query?.search ?? [];
  const lines: string[] = [];
  const sources: WebResearchSource[] = [];
  for (const hit of hits) {
    const clean = stripHtml(hit.snippet ?? '');
    const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`;
    lines.push(`- Wikipedia (${hit.title}): ${clean}`);
    sources.push({ title: `${hit.title} — Wikipedia`, url });
  }
  return { lines, sources };
}

async function callGemini(
  apiKeys: string[],
  systemInstruction: string,
  userPrompt: string,
  useGoogleSearchTool: boolean,
): Promise<{ data: GeminiGenerateResponse | null; status: number; errMsg: string }> {
  const payload: Record<string, unknown> = {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    safetySettings: SAFETY_SETTINGS,
  };
  if (useGoogleSearchTool) {
    payload.tools = [{ google_search: {} }];
  }
  const payloadBody = JSON.stringify(payload);

  let lastStatus = 502;
  let lastErrMsg = '';

  outer: for (const model of RESEARCH_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    for (const apiKey of apiKeys) {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: payloadBody,
      });
      const parsed = (await res.json().catch(() => ({}))) as GeminiGenerateResponse;
      if (res.ok) {
        return { data: parsed, status: 200, errMsg: '' };
      }
      lastStatus = res.status;
      lastErrMsg = parsed.error?.message ?? String(res.status);
      console.warn(
        `[web-research] ${model} (${useGoogleSearchTool ? 'search' : 'synth'}) failed (${res.status}): ${lastErrMsg}`,
      );
      const isDeprecatedOrMissing =
        res.status === 404 ||
        lastErrMsg.toLowerCase().includes('no longer available') ||
        lastErrMsg.toLowerCase().includes('not found');
      if (isDeprecatedOrMissing) {
        break; // Move straight to the next model
      }
      if (!isQuotaOrRateLimitError(res.status, lastErrMsg)) {
        break outer;
      }
    }
  }
  return { data: null, status: lastStatus, errMsg: lastErrMsg };
}

function buildResultFromGemini(
  data: GeminiGenerateResponse,
  language: SaathiLanguage,
  voice: SaathiVoice,
  extraSources: WebResearchSource[] = [],
  queryUsed?: string,
): ResearchResult {
  const candidate = data.candidates?.[0];
  if (
    data.promptFeedback?.blockReason ||
    !candidate ||
    candidate.finishReason === 'SAFETY' ||
    candidate.finishReason === 'PROHIBITED_CONTENT'
  ) {
    return {
      answer: politeSafetyRefusal(language, voice),
      sources: [],
      webSearchQueries: [],
      blocked: true,
    };
  }

  const answer =
    candidate.content?.parts
      ?.map((part) => part.text ?? '')
      .join('')
      .trim() || politeSafetyRefusal(language, voice);

  const seen = new Set<string>();
  const sources: WebResearchSource[] = [];
  for (const chunk of candidate.groundingMetadata?.groundingChunks ?? []) {
    const uri = chunk.web?.uri ?? '';
    if (!uri || !isSafeHttpUrl(uri) || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({
      title: chunk.web?.title?.trim() || new URL(uri).hostname,
      url: uri,
    });
    if (sources.length >= 6) break;
  }
  for (const src of extraSources) {
    if (!src.url || !isSafeHttpUrl(src.url) || seen.has(src.url)) continue;
    seen.add(src.url);
    sources.push(src);
    if (sources.length >= 6) break;
  }

  return {
    answer,
    sources,
    webSearchQueries:
      candidate.groundingMetadata?.webSearchQueries ?? (queryUsed ? [queryUsed] : []),
    blocked: false,
  };
}

export async function POST(request: NextRequest) {
  try {
    const apiKeys = getRotatedKeys(getWebSearchApiKeys());
    if (apiKeys.length === 0) {
      return NextResponse.json(
        { error: 'GOOGLE_API_KEY is not configured on the server.' },
        { status: 500 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      query?: unknown;
      language?: unknown;
      voice?: unknown;
    };

    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!query) {
      return NextResponse.json({ error: 'Please enter a question to search.' }, { status: 400 });
    }
    if (query.length > MAX_QUERY_LENGTH) {
      return NextResponse.json(
        { error: `Query must be under ${MAX_QUERY_LENGTH} characters.` },
        { status: 400 },
      );
    }

    const language: SaathiLanguage = body.language === 'hindi' ? 'hindi' : 'marwadi';
    const voice: SaathiVoice = body.voice === 'female' ? 'female' : 'male';
    const personaName = voice === 'female' ? 'Gyanu Bai (ज्ञानू बाई)' : 'Hathai Ram (हथाई राम)';

    // Return instant cached answer for repeated questions (zero API quota used).
    const cacheKey = `${language}:${voice}:${query.toLowerCase()}`;
    const cached = getCachedValue<ResearchResult>(cacheKey);
    if (cached) {
      return NextResponse.json({ ...cached, cached: true });
    }

    // Gentle anti-bot burst limit (15 searches/min per IP).
    const ip = getClientIp(request.headers);
    const rate = checkRateLimit(`research:${ip}`, 15, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `थोड़ो सबर राखो सा — कृपया ${rate.retryAfterSec} सेकंड बाद फिर खोजें।`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSec) },
        },
      );
    }

    const langHint =
      language === 'marwadi'
        ? 'Reply in clear, easy-to-read Hindi/Hinglish with a light warm Jodhpuri Marwadi intro and outro (using "सा", "हुकुम", "केड़ो", never "कैसो"). Keep facts crystal clear.'
        : 'Reply in clear, respectful Hindi (matching the language of the user query if they wrote in English), with light warmth ("सा" / "जी"). Keep facts crystal clear.';

    const systemInstruction = [
      `You are ${personaName} from Jodhpur, answering ANY global or local factual query accurately and concisely (3–6 clear lines) using verified live web information.`,
      langHint,
      'SAFETY & ETHICS (STRICT): Strictly refuse adult/explicit/NSFW content, vulgarity, abuse, hate speech, harassment, violence, self-harm encouragement, illegal acts, scams, or handling confidential/private data (OTPs, passwords, PINs, Aadhaar/PAN, bank details, API keys, private personal records).',
      'If a request crosses any safety or ethics line, respond ONLY with a calm, dignified, non-preachy 1-line refusal in character and pivot to a safe topic.',
      'Never invent facts or URLs. Rely strictly on verified retrieved information.',
    ].join('\n');

    // Tier 1: Try native Google Search Grounding (works automatically when billing is enabled on key).
    if (Date.now() >= groundingCooldownUntil) {
      const grounded = await callGemini(apiKeys, systemInstruction, query, true);
      if (grounded.data) {
        const resultPayload = buildResultFromGemini(grounded.data, language, voice);
        if (!resultPayload.blocked) {
          setCachedValue(cacheKey, resultPayload, SEARCH_CACHE_TTL_MS);
        }
        return NextResponse.json(resultPayload);
      }
      if (isQuotaOrRateLimitError(grounded.status, grounded.errMsg)) {
        groundingCooldownUntil = Date.now() + 15 * 60_000;
      }
    }

    // Tier 2: Free-tier fallback — Google returns 429 on `google_search` grounding when billing
    // isn't enabled, so gather live snippets from public APIs (Open-Meteo, Google News RSS,
    // Wikipedia) and synthesize a clean grounded answer via Gemini Flash-Lite (works on free tier!).
    const isWeatherQuery = /(weather|mausam|temperature|temp|rain|forecast|मौसम|तापमान|बारिश)/i.test(query);
    const [weather, news, wiki] = await Promise.all([
      isWeatherQuery ? fetchLiveWeatherSnippet(query) : Promise.resolve(null),
      fetchGoogleNewsSnippets(query),
      isWeatherQuery ? Promise.resolve({ lines: [], sources: [] }) : fetchWikipediaSnippets(query),
    ]);

    const contextLines: string[] = [];
    const fallbackSources: WebResearchSource[] = [];
    if (weather) {
      contextLines.push(weather.text);
      fallbackSources.push(weather.source);
    }
    contextLines.push(...news.lines, ...wiki.lines);
    fallbackSources.push(...news.sources, ...wiki.sources);

    const synthesizedPrompt =
      contextLines.length > 0
        ? `User question: ${query}\n\nVerified live web context (today is ${new Date().toISOString().slice(0, 10)}):\n${contextLines.join('\n')}\n\nAnswer concisely using these verified facts.`
        : `User question: ${query}\n\nToday is ${new Date().toISOString().slice(0, 10)}. Answer concisely and accurately using your knowledge; if a detail needs real-time verification, briefly mention that.`;

    const synth = await callGemini(apiKeys, systemInstruction, synthesizedPrompt, false);
    if (!synth.data) {
      const isQuota = isQuotaOrRateLimitError(synth.status, synth.errMsg);
      return NextResponse.json(
        {
          error: isQuota
            ? 'अभी वेब खोज पर बहुत भीड़ है सा — कृपया 1 मिनट बाद फिर प्रयास करें।'
            : synth.errMsg || 'Live web search is temporarily unavailable.',
        },
        { status: isQuota ? 429 : 502 },
      );
    }

    const resultPayload = buildResultFromGemini(
      synth.data,
      language,
      voice,
      fallbackSources,
      query,
    );
    if (!resultPayload.blocked) {
      setCachedValue(cacheKey, resultPayload, SEARCH_CACHE_TTL_MS);
    }
    return NextResponse.json(resultPayload);
  } catch (error) {
    console.error('Unexpected web research error:', error);
    return NextResponse.json(
      { error: 'Unable to complete web search right now. Please try again.' },
      { status: 500 },
    );
  }
}
