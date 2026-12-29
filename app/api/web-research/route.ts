import { NextRequest, NextResponse } from 'next/server';
import type { SaathiLanguage, SaathiVoice } from '@/types/conversation';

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

const RESEARCH_MODEL = 'gemini-2.5-flash';
const MAX_QUERY_LENGTH = 500;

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

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.GOOGLE_API_KEY;
    if (!apiKey) {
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

    const langHint =
      language === 'marwadi'
        ? 'Reply in clear, easy-to-read Hindi/Hinglish with a light warm Jodhpuri Marwadi intro and outro (using "सा", "हुकुम", "केड़ो", never "कैसो"). Keep facts crystal clear.'
        : 'Reply in clear, respectful Hindi (matching the language of the user query if they wrote in English), with light warmth ("सा" / "जी"). Keep facts crystal clear.';

    const systemInstruction = [
      `You are ${personaName} from Jodhpur, using live Google Search to answer ANY global or local factual query accurately and concisely (3–6 clear lines).`,
      langHint,
      'SAFETY & ETHICS (STRICT): Strictly refuse adult/explicit/NSFW content, vulgarity, abuse, hate speech, harassment, violence, self-harm encouragement, illegal acts, scams, or handling confidential/private data (OTPs, passwords, PINs, Aadhaar/PAN, bank details, API keys, private personal records).',
      'If a request crosses any safety or ethics line, respond ONLY with a calm, dignified, non-preachy 1-line refusal in character and pivot to a safe topic.',
      'Never invent facts or URLs. Rely on verified search results.',
    ].join('\n');

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${RESEARCH_MODEL}:generateContent`;
    const geminiResponse = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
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
      }),
    });

    const data = (await geminiResponse.json()) as GeminiGenerateResponse;

    if (!geminiResponse.ok) {
      console.error('Web research API error:', data.error?.message ?? geminiResponse.status);
      return NextResponse.json(
        { error: data.error?.message ?? 'Live web search is temporarily unavailable.' },
        { status: 502 },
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

    return NextResponse.json({
      answer,
      sources,
      webSearchQueries: candidate.groundingMetadata?.webSearchQueries ?? [],
      blocked: false,
    });
  } catch (error) {
    console.error('Unexpected web research error:', error);
    return NextResponse.json(
      { error: 'Unable to complete web search right now. Please try again.' },
      { status: 500 },
    );
  }
}
