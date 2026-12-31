import { createHmac } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  Agent,
  Area,
  AgoraClient,
  GeminiLive,
  GeminiLiveDuplex,
  GeminiLiveModels,
  GeminiThinkingLevels,
  type GeminiThinkingLevel,
  type LlmTool,
} from 'agora-agents';
import { ClientStartRequest, AgentResponse, type SaathiLanguage } from '@/types/conversation';
import { DEFAULT_AGENT_UID } from '@/lib/agora';
import { getSaathiGreeting, getSaathiInstructions, SAATHI_VOICES } from '@/lib/agent-persona';
import {
  checkRateLimit,
  getClientIp,
  getGoogleApiKeys,
  getRotatedKeys,
  isQuotaOrRateLimitError,
} from '@/lib/api-resilience';
import {
  DEFAULT_MODEL,
  GEMINI_LIVE_1_MODEL,
  GEMINI_LIVE_DUPLEX_1_MODEL,
  GEMINI_4_LIVE_MODEL,
  GEMINI_38_LIVE_MODEL,
  GEMINI_38_LIVE_EXTENDED_THINKING_MODEL,
  SUPPORTED_MODELS,
  isSupportedModel,
  supportsThinkingLevel,
} from '@/lib/gemini-live-models';

function isSupportedThinkingLevel(value: unknown): value is GeminiThinkingLevel {
  return typeof value === 'string' && (GeminiThinkingLevels as readonly string[]).includes(value);
}

// agentUid identifies the AI in the RTC channel — must match the client default.
const agentUid = String(DEFAULT_AGENT_UID);

// Gemini Live 1 is the companion default. Gemini Live 1 (GeminiLiveModels.Live1),
// gemini-4-live, models/gemini-3.8-live and
// models/gemini-3.8-live-extended-thinking are also accepted through the
// request's `model` field. Duplex 1 uses the separate GeminiLiveDuplex vendor
// (vendor gemini_duplex, Interactions URL, server VAD, all set by the SDK).
// The other four follow the GA Gemini MLLM path: the SDK
// sends the same body shape (advanced_features.enable_mllm, never mllm.enable,
// which suppresses RTM message.metrics; default URL, selected preset voice,
// language conditioning, default audio scenario) and picks the endpoint from
// the model name alone. The route never overrides the URL or headers.
const SDK_MODELS = {
  [GEMINI_LIVE_1_MODEL]: GeminiLiveModels.Live1,
  [GEMINI_4_LIVE_MODEL]: GeminiLiveModels.Live4,
  [GEMINI_38_LIVE_MODEL]: GeminiLiveModels.Live38,
  [GEMINI_38_LIVE_EXTENDED_THINKING_MODEL]: GeminiLiveModels.Live38ExtendedThinking,
} as const;

function resolveToolBaseUrl(): string {
  const explicit = process.env.AGENT_TOOL_BASE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit && explicit.startsWith('https://')) {
    return explicit.replace(/\/+$/, '');
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.replace(/\/+$/, '')}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL.replace(/\/+$/, '')}`;
  }
  // Agora cloud servers cannot reach localhost, so fall back to the public HTTPS deployment.
  return 'https://marwadi-ai-saathi.vercel.app';
}

function buildLiveWebSearchTool(
  appCertificate: string,
  language: SaathiLanguage,
  voice: 'male' | 'female',
): LlmTool {
  const toolSig = createHmac('sha256', appCertificate)
    .update('saathi-search-web-live')
    .digest('hex')
    .slice(0, 24);
  const endpoint = `${resolveToolBaseUrl()}/api/web-research`;

  return {
    type: 'function',
    function: {
      name: 'search_web_live',
      description:
        'Search the live internet using Google Search for real-time news, current leaders, weather, sports, prices, businesses, restaurants, hotels, hospitals, colleges, tourist places, public phone numbers, addresses, opening hours, official websites, and official social media handles.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description:
              'Clear, focused search query (e.g. "Janta Sweet Home Jodhpur address phone number website Instagram" or "current US President 2026" or "Jodhpur weather today").',
          },
        },
        required: ['query'],
      },
    },
    execution: { mode: 'sync' },
    server: {
      method: 'POST',
      url: endpoint,
      headers: {
        'Content-Type': 'application/json',
        'x-saathi-tool-sig': toolSig,
      },
      body: {
        query: '{{args.query}}',
        language,
        voice,
        mode: 'tool',
      },
      timeout_ms: 15000,
    },
  };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export async function POST(request: NextRequest) {
  try {
    // --- 1. Parse request ---

    const body: ClientStartRequest = await request.json();
    const {
      requester_id,
      channel_name,
      model: selectedModel = DEFAULT_MODEL,
      thinking_level,
      saathi_language = 'marwadi',
      saathi_voice = 'male',
    } = body;

    // Validate required env vars on first request so misconfiguration surfaces
    // with a clear error message rather than a silent failure.
    const appId = requireEnv('NEXT_PUBLIC_AGORA_APP_ID');
    const appCertificate = requireEnv('NEXT_AGORA_APP_CERTIFICATE');
    const apiKeys = getRotatedKeys(getGoogleApiKeys());
    if (apiKeys.length === 0) {
      throw new Error('Missing required environment variable: GOOGLE_API_KEY');
    }

    // Gentle anti-bot burst guard (never interrupts active calls or normal users).
    const ip = getClientIp(request.headers);
    const rate = checkRateLimit(`invite:${ip}`, 8, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `थोड़ो सबर राखो सा — बहुत तेज़ कोशिश हो रही है। ${rate.retryAfterSec} सेकंड बाद फिर प्रयास करें।`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSec) },
        },
      );
    }

    if (!channel_name || !requester_id) {
      return NextResponse.json(
        { error: 'channel_name and requester_id are required' },
        { status: 400 },
      );
    }
    if (saathi_language !== 'marwadi' && saathi_language !== 'hindi') {
      return NextResponse.json({ error: 'saathi_language must be marwadi or hindi' }, { status: 400 });
    }
    if (saathi_voice !== 'male' && saathi_voice !== 'female') {
      return NextResponse.json({ error: 'saathi_voice must be male or female' }, { status: 400 });
    }
    const language = saathi_language as SaathiLanguage;
    if (!isSupportedModel(selectedModel)) {
      return NextResponse.json(
        { error: `Unsupported model. Supported models: ${SUPPORTED_MODELS.join(', ')}` },
        { status: 400 },
      );
    }
    // Unset means "model default": the SDK omits mllm.params.thinking_level.
    if (thinking_level !== undefined && !isSupportedThinkingLevel(thinking_level)) {
      return NextResponse.json(
        { error: 'thinking_level must be low, medium, or high' },
        { status: 400 },
      );
    }

    if (thinking_level !== undefined && !supportsThinkingLevel(selectedModel)) {
      return NextResponse.json(
        { error: `thinking level is not supported by ${selectedModel}` },
        { status: 400 },
      );
    }

    // --- 2. Build and start the agent ---

    // AgentSession detects the Gemini model and selects the
    // correct endpoint automatically.
    // area: change to Area.EU or Area.AP for European or Asia-Pacific deployments.
    const client = new AgoraClient({
      area: Area.US,
      appId,
      appCertificate,
    });

    // Seamless key + model failover so temporary quota spikes on one key or
    // model bucket don't block visitors from starting a conversation.
    const candidateModels =
      selectedModel === GEMINI_LIVE_DUPLEX_1_MODEL
        ? [selectedModel]
        : [
            selectedModel,
            ...[GEMINI_38_LIVE_MODEL, GEMINI_4_LIVE_MODEL, GEMINI_LIVE_1_MODEL].filter(
              (m) => m !== selectedModel,
            ),
          ];

    let agentId: string | null = null;
    let modelUsed = selectedModel;
    let lastError: unknown = null;

    const liveSearchTool = buildLiveWebSearchTool(appCertificate, language, saathi_voice);

    outer: for (const candidateModel of candidateModels) {
      const candidateThinking = supportsThinkingLevel(candidateModel)
        ? thinking_level
        : undefined;

      for (const apiKey of apiKeys) {
        try {
          const agent = new Agent({
            client,
            // Same as the original recipe: RTM carries transcripts (Agora toolkit),
            // state, latency metrics, and errors to the browser.
            parameters: {
              data_channel: 'rtm',
              enable_error_message: true, // emits AGENT_ERROR payloads
              enable_metrics: true, // emits AGENT_METRICS latency payloads
            },
          })
            .withAdvancedFeatures({ enable_rtm: true })
            .withTools(true)
            .withMllm(
              candidateModel === GEMINI_LIVE_DUPLEX_1_MODEL
                ? new GeminiLiveDuplex({
                    apiKey,
                    instructions: getSaathiInstructions(language, saathi_voice),
                    greetingMessage: getSaathiGreeting(language, saathi_voice),
                    googleSearch: true,
                    ...(candidateThinking !== undefined && { thinkingLevel: candidateThinking }),
                  })
                : new GeminiLive({
                    apiKey,
                    model: SDK_MODELS[candidateModel],
                    // Give both voice choices Indian-language conditioning so the
                    // prompt's conversational Marwadi isn't pushed toward en-US.
                    voice: SAATHI_VOICES[saathi_voice],
                    additionalParams: { language: 'hi-IN' },
                    // Persona (see lib/agent-persona.ts).
                    instructions: getSaathiInstructions(language, saathi_voice),
                    greetingMessage: getSaathiGreeting(language, saathi_voice),
                    ...(candidateThinking !== undefined && { thinkingLevel: candidateThinking }),
                    // Live Google Search REST tool so both agents autonomously search
                    // the internet (brief summary, phone, address, website, socials).
                    tools: [liveSearchTool],
                    // MLLM has no ASR stage, so these flags are the only source of
                    // transcript events for the browser transcript panel.
                    transcribeAgent: true,
                    transcribeUser: true,
                  }),
            );

          // remoteUids restricts the agent to only process audio from this user
          const session = agent.createSession({
            channel: channel_name,
            agentUid,
            remoteUids: [requester_id],
          });

          agentId = await session.start();
          modelUsed = candidateModel;
          break outer;
        } catch (err) {
          lastError = err;
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(`[invite-agent] start failed on ${candidateModel}: ${msg}`);
          // Safety net: if a model variant rejects inline REST tools, retry once
          // without tools so the live voice call still connects seamlessly.
          if (
            candidateModel !== GEMINI_LIVE_DUPLEX_1_MODEL &&
            /tool|enable_tools|function_call/i.test(msg)
          ) {
            try {
              const fallbackAgent = new Agent({
                client,
                parameters: {
                  data_channel: 'rtm',
                  enable_error_message: true,
                  enable_metrics: true,
                },
              })
                .withAdvancedFeatures({ enable_rtm: true })
                .withMllm(
                  new GeminiLive({
                    apiKey,
                    model: SDK_MODELS[candidateModel],
                    voice: SAATHI_VOICES[saathi_voice],
                    additionalParams: { language: 'hi-IN' },
                    instructions: getSaathiInstructions(language, saathi_voice),
                    greetingMessage: getSaathiGreeting(language, saathi_voice),
                    ...(candidateThinking !== undefined && { thinkingLevel: candidateThinking }),
                    transcribeAgent: true,
                    transcribeUser: true,
                  }),
                );
              agentId = await fallbackAgent.createSession({
                channel: channel_name,
                agentUid,
                remoteUids: [requester_id],
              }).start();
              modelUsed = candidateModel;
              break outer;
            } catch (fallbackErr) {
              lastError = fallbackErr;
            }
          }
          if (!isQuotaOrRateLimitError(null, msg)) {
            // Non-quota error (e.g., invalid Agora cert or bad channel): try remaining keys once, else stop.
            if (apiKey === apiKeys[apiKeys.length - 1]) break outer;
          }
        }
      }
    }

    if (!agentId) {
      const rawMsg = lastError instanceof Error ? lastError.message : 'Failed to start conversation';
      const isQuota = isQuotaOrRateLimitError(null, rawMsg);
      return NextResponse.json(
        {
          error: isQuota
            ? 'अभी साथी से बहुत सारे लोग एक साथ जुड़े हैं — कृपया थोड़ी देर बाद फिर कोशिश करें या "वेब खोज" का उपयोग करें।'
            : rawMsg,
        },
        { status: isQuota ? 429 : 500 },
      );
    }

    return NextResponse.json({
      agent_id: agentId,
      create_ts: Math.floor(Date.now() / 1000),
      state: 'RUNNING',
      model_used: modelUsed,
    } as AgentResponse);
  } catch (error) {
    console.error('Error starting conversation:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to start conversation',
      },
      { status: 500 },
    );
  }
}
