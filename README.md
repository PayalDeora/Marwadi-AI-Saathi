# AI Saathi — Hathai Ram & Gyanu Bai

[![Live Demo](https://img.shields.io/badge/Live%20Demo-marwadi--ai--saathi.vercel.app-8C191D?style=for-the-badge&logo=vercel)](https://marwadi-ai-saathi.vercel.app)

> **खम्मा घणी सा! पधारो म्हारे मारवाड़!**
> A royal Rajasthani real-time voice AI experience featuring **Hathai Ram** and **Gyanu Bai** — two authentic Jodhpuri Marwadi AI companions with 60fps lip-sync avatars, live Google Search–grounded web research, and a glowing Mehrangarh Fort interface.

**Live Site:** [https://marwadi-ai-saathi.vercel.app](https://marwadi-ai-saathi.vercel.app) · *Crafted with pride by **Payal Deora**.*

---

## Meet the Two Jodhpuri AI Companions

| Persona | Voice | Personality & Style |
| --- | --- | --- |
| **Hathai Ram (`हथाई राम`)** | `Algenib` *(deep, resonant baritone)* | Warm, witty, respectful *chai-thadi* & village *chabutra* companion from Jodhpur. Addresses users as *sa* / *hukum*, shares 6 authentic Marwari *kahawatein* (proverbs), keeps technical/core answers crystal clear, and brings local Jodhpuri warmth (Mirchi Bada, Mawa Kachori, Kaylana, Ghanta Ghar). |
| **Gyanu Bai (`ज्ञानू बाई`)** | `Aoede` *(warm, soft, polite female)* | Graceful, polite, sharp-witted, and well-organized Blue City *Baisa/Bhabhi* (*chaabi ro guchho*). Leads with her name in her intro, speaks authentic Jodhpuri grammar (*hoon/hyun*, *dyunla/lyunla*, *koni*, *kain*, *atthhe*, *केड़ो*, *किण बात माथे*), and shares 5 practical Marwari *kahawatein*. |

Both companions support **Marwadi** and **Hindi** (and adapt smoothly to **Hinglish** or **English**), follow a **clarity-first** approach for coding/research/writing tasks, and enforce strict **safety, privacy, and respectful pause guardrails** (no adult/explicit content, no abuse or hate speech, no confidential data handling such as OTPs/passwords/bank IDs, calm redirection on boundaries, and distress/helpline support).

---

## Highlights & Features

- **Grand Velvet Curtain Welcome:** Draws rich red velvet drapes immediately on load with sweeping golden spotlights, rising saffron/gold sparkles, a **Payal Deora** creator medallion, and Hathai Ram's trimmed studio-recorded welcome (`"खम्मा घणी सा! पधारो म्हारे मारवाड़!"`, `public/greeting-male.wav`) synced to the curtain parting.
- **Persistent Mehrangarh Fort Theme System:** A full-bleed sunset photograph of **Mehrangarh Fort & Jaswant Thada** stays visible behind both the welcome screen and the live call stage across three switchable royal themes:
  - **रॉयल संध्या (`sunset`)** — twilight magenta, plum & golden glow
  - **सिंदूरी बंधेज (`bandhani`)** — warm crimson glaze with delicate bandhani motifs
  - **मोर पन्ना (`emerald`)** — jewel-tone peacock emerald with mirrorwork accents
- **Real-Time 60fps Lip-Sync Vector Avatars:** Custom flat-vector Rajasthani man and woman avatars (`components/RajasthaniAvatarSvg.tsx` & `lib/lip-sync.ts`) combining passive Web Audio FFT formant analysis on the remote Agora audio track with Devanagari/Latin viseme cues, natural blinking, eye gaze shifts, brow lifts, mustache articulation, and jhumka sway.
- **Live Web Research (`वेब खोज`):** Built-in side drawer (`components/WebResearchPanel.tsx`) backed by `POST /api/web-research` using **Gemini 2.5 Flash + Google Search grounding** (`tools: [{ google_search: {} }]`). Returns concise answers with clickable verified source links, optional character-matched read-aloud (`सुनें`), and `BLOCK_LOW_AND_ABOVE` safety filtering.
- **Thoughtful Call Experience:**
  - Live transcript rail with search, turn counter, `A-`/`A+` text sizing, smart auto-scroll, copy, and `.txt` export (`hathai-ram-chat-*.txt` / `gyanu-bai-chat-*.txt`).
  - Live call timer, `M` keyboard mute shortcut, end-of-call summary modal, and proactive 95-second idle warning ahead of Gemini Live's 120-second inactivity timeout.
  - Collapsible model & thinking-level drawer (`models/gemini-live-1` default, plus `models/gemini-live-duplex-1`, `gemini-4-live`, `models/gemini-3.8-live`, and `models/gemini-3.8-live-extended-thinking`).
  - Interactive greeting starter chips under the avatar card on the landing screen.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS
- **Real-Time Voice & Messaging:** Agora RTC (`agora-rtc-react`, `agora-rtc-sdk-ng`), Agora RTM (`agora-rtm`), `agora-agent-client-toolkit`, `agora-agent-uikit`, `agora-agents`
- **AI & Live Search:** Google Gemini Live MLLM (`models/gemini-live-1` default) + Gemini 2.5 Flash with Google Search grounding (`/api/web-research`)
- **Typography & Design:** *Yatra One*, *Noto Sans Devanagari*, *Plus Jakarta Sans*, custom Rajasthani SVG motifs (`ToranGarland`, `HangingLantern`, `MehrabCrown`, `CornerLotus`)

---

## How It Works

```text
Browser (Next.js)
  ├─► GET  /api/generate-agora-token  ──► Issues Agora RTC + RTM tokens
  ├─► Joins Agora RTC & subscribes to RTM
  ├─► POST /api/invite-agent          ──► Starts Gemini Live MLLM agent (Hathai Ram / Gyanu Bai)
  ├─► Live audio streams over RTC     ──► Drives 60fps FFT + viseme lip-sync
  ├─► Transcripts, state & metrics    ──► Arrive in real time over RTM
  ├─► POST /api/web-research          ──► Gemini 2.5 Flash + Google Search grounding (citations + safety filter)
  └─► POST /api/stop-conversation     ──► Stops the managed agent session
```

### Key Files

| Path | Purpose |
| --- | --- |
| `lib/agent-persona.ts` | Personas, greetings, voices (`Algenib` / `Aoede`), Jodhpuri language rules, proverbs & safety guardrails |
| `lib/lip-sync.ts` | Passive Web Audio FFT analyser + Devanagari/Latin viseme lip-sync engine |
| `components/LandingPage.tsx` | Velvet curtain intro, studio WAV greeting sync, session bootstrap & theme wrapper |
| `components/QuickstartPreCallCard.tsx` | Hero landing screen, avatar selector, starter chips, theme switcher & model settings |
| `components/ConversationComponent.tsx` | Live Agora RTC/RTM session, transcripts, timer, idle warning & summary modal |
| `components/RajasthaniAvatarSvg.tsx` | Animated vector avatars for Hathai Ram and Gyanu Bai |
| `components/WebResearchPanel.tsx` | Live Google Search research drawer with citations and audio read-aloud |
| `components/RajasthaniMotifs.tsx` | Toran garlands, lanterns, corner lotuses, Mehrab crown & Mehrangarh Fort showcase |
| `app/api/invite-agent/route.ts` | Starts the managed Agora Gemini Live MLLM session |
| `app/api/web-research/route.ts` | Server-side Google Search–grounded Q&A endpoint with safety filtering |
| `public/greeting-male.wav` | Studio-generated Hathai Ram (`Algenib`) curtain welcome audio |
| `public/mehrangarh-fort.jpg` | Full-bleed Mehrangarh Fort & Jaswant Thada sunset backdrop |

---

## Prerequisites

- **Node.js 22+** and **[pnpm](https://pnpm.io/)**
- An **Agora** project with App ID and App Certificate ([Agora Console](https://console.agora.io/))
- A **Google API key** with access to Gemini Live and Gemini 2.5 Flash ([Google AI Studio](https://aistudio.google.com/))

---

## Local Setup

```bash
git clone https://github.com/PayalDeora/Marwadi-AI-Saathi.git
cd Marwadi-AI-Saathi
pnpm install
cp .env.local.example .env.local
pnpm dev
```

Fill in `.env.local` before running:

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_AGORA_APP_ID` | Agora App ID |
| `NEXT_AGORA_APP_CERTIFICATE` | Agora App Certificate *(server-side only)* |
| `GOOGLE_API_KEY` | Google Gemini API key *(server-side only)* |

Open `http://localhost:3000`. *(Note: browsers may block un-interacted autoplay on a brand-new tab; click anywhere or allow **Sound** in site settings for `localhost:3000` to hear Hathai Ram immediately on refresh.)*

---

## Verification

```bash
pnpm run lint
pnpm run typecheck
pnpm run verify:api
pnpm run build
```

---

## Deployment

- **Vercel (recommended free option):** Import your GitHub repository into Vercel and configure the three environment variables above. The repo includes `vercel.json`.
- **Google Cloud Run:** Includes a multi-stage `Dockerfile`, `.dockerignore`, and `.gcloudignore` (excluding `.env*`, `node_modules/`, and `.next/`). Remember that `NEXT_PUBLIC_AGORA_APP_ID` is baked in at build time, while `NEXT_AGORA_APP_CERTIFICATE` and `GOOGLE_API_KEY` are runtime environment variables.

---

## Credits & License

- **Created & customized by:** **Payal Deora**
- **Built on:** Agora Conversational AI (`agora-gemini-mllm-nextjs`) & Google Gemini Live
- **License:** [MIT](./LICENSE)
