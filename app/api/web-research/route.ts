import { createHmac } from 'node:crypto';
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

const RESEARCH_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'] as const;
const MAX_QUERY_LENGTH = 500;
const SEARCH_CACHE_TTL_MS = 5 * 60_000;

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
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

function getExpectedToolSignature(): string | null {
  const secret = process.env.NEXT_AGORA_APP_CERTIFICATE;
  if (!secret) return null;
  return createHmac('sha256', secret).update('saathi-search-web-live').digest('hex').slice(0, 24);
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
      mode?: unknown;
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
    const isVoiceTool = body.mode === 'tool';
    const personaName = voice === 'female' ? 'Gyanu Bai (ज्ञानू बाई)' : 'Hathai Ram (हथाई राम)';

    // Return instant cached answer for repeated questions (zero API quota used).
    const cacheKey = `${isVoiceTool ? 'tool' : 'ui'}:${language}:${voice}:${query.toLowerCase()}`;
    const cached = getCachedValue<{
      answer: string;
      sources: WebResearchSource[];
      webSearchQueries: string[];
      blocked: boolean;
    }>(cacheKey);
    if (cached) {
      return NextResponse.json({ ...cached, cached: true });
    }

    // Separate generous bucket for verified Agora voice-agent tool calls so
    // cloud-originated tool calls never get throttled by end-user IP limits.
    const expectedSig = getExpectedToolSignature();
    const providedSig = request.headers.get('x-saathi-tool-sig');
    const isTrustedToolCall = Boolean(expectedSig && providedSig && providedSig === expectedSig);
    const ip = getClientIp(request.headers);
    const rate = isTrustedToolCall
      ? checkRateLimit('research:voice-tool', 60, 60_000)
      : checkRateLimit(`research:${ip}`, 15, 60_000);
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

    const langHint = isVoiceTool
      ? 'Respond in crisp, factual Hindi/English (plain readable points, no fluff) so the live voice companion can smoothly share it aloud in its own Marwadi/Hindi style.'
      : language === 'marwadi'
        ? 'Reply in clear, easy-to-read Hindi/Hinglish with a light warm Jodhpuri Marwadi intro and outro (using "सा", "हुकुम", "केड़ो", never "कैसो"). Keep facts crystal clear.'
        : 'Reply in clear, respectful Hindi (matching the language of the user query if they wrote in English), with light warmth ("सा" / "जी"). Keep facts crystal clear.';

    const systemInstruction = [
      `You are ${personaName} from Jodhpur, using live Google Search to answer ANY global, local, business, place, news, or factual query accurately — like ChatGPT/Gemini with live web search.`,
      langHint,
      'FORMAT & DETAILS TO INCLUDE (ONLY WHEN PUBLICLY AVAILABLE & VERIFIED IN SEARCH RESULTS):',
      '- Start with a brief, clear summary (2–4 crisp lines).',
      '- If the user asks about a business, restaurant, hotel, hospital, college, office, tourist place, creator, or organization, also list these verified public details cleanly (omit any item that is not confirmed in search results):',
      '  • Address / Location',
      '  • Phone / Helpline Number',
      '  • Timings / Opening Hours (if relevant)',
      '  • Official Website URL',
      '  • Official Social Media Handles / Links (Instagram, X/Twitter, YouTube, LinkedIn, Facebook)',
      '- For breaking news, weather, sports, or current officeholders, include the relevant date/year.',
      'SAFETY, PRIVACY & ANTI-DOXXING (STRICT): Strictly refuse adult/explicit/NSFW content, vulgarity, abuse, hate speech, harassment, violence, self-harm encouragement, illegal acts, scams, or confidential/private data (OTPs, passwords, PINs, Aadhaar/PAN, bank details, API keys, or private individuals\' personal phone numbers / home addresses / private records). Share contact details ONLY for public businesses, official organizations, helplines, and public pages.',
      'If a request crosses any safety or ethics line, respond ONLY with a calm, dignified, non-preachy 1-line refusal in character and pivot to a safe topic.',
      'Never invent, guess, or fabricate phone numbers, addresses, handles, facts, or URLs. Rely strictly on verified search results.',
    ].join('\n');

    const payloadBody = JSON.stringify({
      system_instruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: query }],
        },
      ],
      tools: [{ google_search: {} }],
      safetySettings: [
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
      ],
    });

    let data: GeminiGenerateResponse | null = null;
    let lastStatus = 502;
    let lastErrMsg = '';

    outer: for (const model of RESEARCH_MODELS) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      for (const apiKey of apiKeys) {
        const geminiResponse = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: payloadBody,
        });

        const parsed = (await geminiResponse.json().catch(() => ({}))) as GeminiGenerateResponse;
        if (geminiResponse.ok) {
          data = parsed;
          break outer;
        }

        lastStatus = geminiResponse.status;
        lastErrMsg = parsed.error?.message ?? String(geminiResponse.status);
        console.warn(`[web-research] ${model} failed (${geminiResponse.status}): ${lastErrMsg}`);
        const isDeprecatedOrMissing =
          geminiResponse.status === 404 ||
          lastErrMsg.toLowerCase().includes('no longer available') ||
          lastErrMsg.toLowerCase().includes('not found');
        if (!isQuotaOrRateLimitError(geminiResponse.status, lastErrMsg) && !isDeprecatedOrMissing) {
          break outer;
        }
        if (isDeprecatedOrMissing) {
          break; // Try the next model immediately instead of retrying the same deprecated model.
        }
      }
    }

    if (!data) {
      const isQuota = isQuotaOrRateLimitError(lastStatus, lastErrMsg);
      return NextResponse.json(
        {
          error: isQuota
            ? 'अभी वेब खोज पर बहुत भीड़ है सा — कृपया 1 मिनट बाद फिर प्रयास करें।'
            : lastErrMsg || 'Live web search is temporarily unavailable.',
        },
        { status: isQuota ? 429 : 502 },
      );
    }

    const candidate = data.candidates?.[0];
    if (
      data.promptFeedback?.blockReason ||
      !candidate ||
      candidate.finishReason === 'SAFETY' ||
      candidate.finishReason === 'PROHIBITED_CONTENT'
    ) {
      return NextResponse.json({
        answer: politeSafetyRefusal(language, voice),
        sources: [],
        webSearchQueries: [],
        blocked: true,
      });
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

    const resultPayload = {
      answer,
      sources,
      webSearchQueries: candidate.groundingMetadata?.webSearchQueries ?? [],
      blocked: false,
    };
    setCachedValue(cacheKey, resultPayload, SEARCH_CACHE_TTL_MS);

    return NextResponse.json(resultPayload);
  } catch (error) {
    console.error('Unexpected web research error:', error);
    return NextResponse.json(
      { error: 'Unable to complete web search right now. Please try again.' },
      { status: 500 },
    );
  }
}
