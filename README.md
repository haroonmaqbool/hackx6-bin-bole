# Bin Bole (بن بولے)

**Get help without saying a word.**
HackX 2026 · Team Combobulator (hackx6) · Saad Anjum, Saifullah Amjad, Muhammad Azmeer, Haroon Maqbool

A person who can't speak, sign or read taps pictures on a phone. An AI agent talks to the emergency operator **in spoken Urdu** on their behalf. It answers the operator's questions, asks the user with pictures when it doesn't know something, and passes on changes as they happen. It only ever states facts the user has confirmed, and a human operator approves every dispatch.

> The prototype never contacts 1122 or 15. The "call" runs between two browsers, and a judge plays the operator.

---

## Contents

1. [What we are building](#what-we-are-building)
2. [Architecture](#architecture)
3. [How one call works](#how-one-call-works)
4. [Why this design](#why-this-design)
5. [What is live and what isn't](#what-is-live-and-what-isnt)
6. [Status against Round 1](#status-against-round-1)
7. [Run it](#run-it)
8. [Code map](#code-map)
9. [Settings](#settings)
10. [Testing](#testing)
11. [Known limits](#known-limits)
12. [Next steps and open decisions](#next-steps-and-open-decisions)

---

## What we are building

| Who | What they see | What they do |
|---|---|---|
| **User** (deaf, speech-disabled, or can't talk right now) | Large pictures only, no reading needed | Taps the emergency, confirms location, answers picture questions, taps changes ("I can't breathe") |
| **AI agent** | Both sides | Speaks Urdu to the operator, understands their spoken Urdu questions, asks the user with pictures, fills in the incident card |
| **Operator** (a judge in the demo) | Live conversation, incident card, approve/reject | Asks questions by holding a talk button, then approves or rejects help |

The agent's rules, enforced by code, not by prompting:

1. It says it is an AI.
2. It only states facts the user tapped. Anything else it asks the user, or says they could not answer.
3. Urgent taps ("I can't breathe") interrupt whatever it is saying.
4. Sounds the phone hears (e.g. a smoke alarm) are reported as "not confirmed" (planned).
5. The user is never told help is coming until the operator approves.

---

## Architecture

```
┌──────────────────────┐                                   ┌──────────────────────────┐
│   USER PHONE         │                                   │   OPERATOR BROWSER        │
│   public/user.html   │                                   │   public/operator.html    │
│                      │   POST /start /tap                │                           │
│  pictures, ✔ / ✖,    │ ────────────────┐   ┌──────────── │  hold-to-talk (POST /talk)│
│  picture questions   │                 ▼   ▼             │  typed test (POST /ask)   │
│                      │          ┌─────────────────┐      │  accept, approve/reject   │
│                      │ ◀─ SSE ─ │    server.js    │ ─ SSE ▶  plays voice clips,      │
└──────────────────────┘  state   │ (one live call) │ state│  shows log + card         │
                                  └───────┬─────────┘ +say └──────────────────────────┘
                                          │
                 ┌────────────────────────┼─────────────────────────┐
                 ▼                        ▼                         ▼
        ┌─────────────────┐     ┌──────────────────┐      ┌──────────────────┐
        │   speech.js     │     │    agent.js       │      │   speech.js      │
        │ UNDERSTAND      │     │ DECIDE (no AI)    │      │ SPEAK (Azure     │
        │ Gemini: audio → │ ──▶ │ slot + confirmed  │ ──▶  │ ur-PK voice,     │
        │ transcript+slot │     │ taps → sentence   │      │ live)            │
        └─────────────────┘     │ or picture question│      └──────────────────┘
                                └──────────────────┘
```

**Three layers, each replaceable on its own:**

| Layer | File | Job | Uses AI? |
|---|---|---|---|
| Understand | `speech.js` | Turn the operator's voice into one **slot** (what they are asking about) | Yes: Gemini (default) or Claude |
| Decide | `agent.js` | Answer from confirmed facts, or ask the user, or refuse | **No.** Plain code, so it can't invent anything |
| Speak | `speech.js` | Say the Urdu sentence to the operator | Text-to-speech: Azure's Pakistani voice (live), or Gemini's free voice as a fallback |

**The slots** the operator's questions are sorted into:
`emergency_type`, `floor`, `people_count`, `injured`, `trapped`, `breathing`, `location`, `are_you_ai`, `other`.
"other" catches anything we can't ask with pictures, unclear audio, or several questions at once.

**How the browsers talk:** pages send actions with plain `POST` requests. The server pushes updates back with Server-Sent Events (`GET /events`). No WebSocket library, no WebRTC, no phone line. Only small messages travel; the operator's voice is a short clip uploaded when the talk button is released.

---

## How one call works

```mermaid
sequenceDiagram
    participant U as User phone
    participant S as Server
    participant G as Gemini
    participant O as Operator browser

    U->>S: tap 🔥, confirm ✔ (+ GPS)
    S-->>O: status: ringing
    O->>S: Accept
    S-->>O: 🔊 "I am an AI speaking for someone who can't speak. There is a fire. Location sent."
    O->>S: 🎤 "Kaunsi manzil par hain?" (hold to talk)
    S->>G: audio clip
    G-->>S: slot = floor
    Note over S: floor not confirmed yet → ask, don't guess
    S-->>U: picture question: building floors
    S-->>O: 🔊 "One moment, I am asking them with a picture."
    U->>S: tap floor 2
    S-->>O: 🔊 "They are on the second floor."
    U->>S: tap 🫁✖ (can't breathe)
    S-->>O: ⛔ stop current audio, 🔊 "Urgent: they are having trouble breathing."
    O->>S: Approve help
    S-->>U: 🚑 ➡️ 🚩
```

If the user doesn't answer a picture question within 20 seconds, the agent says "They could not answer that question." If Gemini doesn't answer within 8 seconds, or nothing was heard, the agent says "Sorry, I didn't understand. Please repeat."

---

## Why this design

We researched the options in a separate report, "Urdu voice agent model choice" (not in this repo yet). The short version:

| We chose | Instead of | Because |
|---|---|---|
| **Separate steps** (understand → decide → speak) | One live voice model (Gemini Live, OpenAI Realtime, ElevenLabs Agents) | A live voice model speaks before our code can check its words. Separate steps let code approve every sentence, which is the core promise: no invented facts. |
| **The AI only picks a slot; code picks the words** | Letting the AI write its own Urdu | The AI cannot invent a floor or a symptom, because every sentence is filled from the user's taps. A judge can test this live. |
| **Gemini hears and understands in one call** | Transcribe first, then a second AI | One call instead of two is faster. Gemini sometimes writes the transcript in Hindi or Roman script, but still picks the right slot from the audio. |
| **A backup Gemini model after 2.5 s** | One model | Free-tier speed swung from 0.6 s to 33 s in our tests. The backup is only asked when the first is slow, so quota isn't doubled. |
| **Hold-to-talk, two browsers** | A real phone call | No telecom setup, and room noise between questions isn't picked up. |
| **Gemini / Claude over Qalb** | Qalb (Urdu 8B model) | Qalb is text-only and scored below 35% on an independent Urdu benchmark (Gemini Flash: 90%). Good for a "local model" slide, not the live brain. |
| **Plain Node, no framework** | Next.js / Socket.io | Fewer moving parts to break during a 1.5-day build. One dependency (`@anthropic-ai/sdk`, only for the optional Claude mode). |

---

## What is live and what isn't

| Part | Live? |
|---|---|
| User taps reaching the operator | **Live** |
| Understanding the operator's spoken Urdu | **Live**: Gemini hears each real clip (0.6–1.9 s typical) |
| Deciding the answer, asking the user with pictures | **Live**: decided fresh from the user's taps every time |
| Urgent interruption | **Live** |
| Incident card and approval | **Live** |
| **The AI's Urdu voice** | **Live** with Azure's Pakistani voice `ur-PK-AsadNeural`: each sentence is synthesised on demand in about 1–2 s, then reused when the same sentence comes up again. The server synthesises all 31 sentences at start, so the demo never waits. |

What the agent *says* is still one of 31 fixed sentences filled from the user's taps; that is the safety rule, not a voice limit.

Without an Azure key, the app falls back to Gemini's free voice, which allows only about **10 clips a day per model**, so those clips are saved in `voices/` and committed.

---

## Status against Round 1

The eleven items we promised to show:

| # | Item | Status |
|---|---|---|
| 1 | Picture-based emergency selection with visual confirmation | ✅ |
| 2 | Picture telling the user to get out if they can | ✅ (fire: 🏃 🚪) |
| 3 | Location found and confirmed on the Lahore map | 🟡 GPS captured and sent; **no map yet** |
| 4 | AI explains the emergency in spoken Urdu and says it is an AI | ✅ (live Azure voice) |
| 5 | AI understands the operator's spoken Urdu questions | ✅ |
| 6 | AI asks the user with a picture when it doesn't know | ✅ floor, people, injured, trapped, breathing |
| 7 | Check that only confirmed facts are spoken | ✅ enforced in `agent.js`, tested by `npm test` |
| 8 | Urgent "I can't breathe" interrupts | ✅ |
| 9 | Sound recognition for a smoke alarm | ❌ not started |
| 10 | Incident card filled in by the AI | ✅ basic |
| 11 | Operator approval, status and simulated help on the map | 🟡 approval and status work; **no map or moving help** |

---

## Run it

Needs Node 20+ and a Gemini API key (free tier works).

```sh
npm install
cp .env.example .env      # put your GEMINI_API_KEY in .env
npm start
```

Open on the laptop:

- User: http://localhost:3000/user.html
- Operator: http://localhost:3000/operator.html

**On phones:** browsers only allow the microphone and GPS over HTTPS. Run a tunnel and open the https link it prints:

```sh
npx localtunnel --port 3000
# or: cloudflared tunnel --url http://localhost:3000
```

**Demo tips:** use your own phone hotspot, not the venue Wi-Fi. Click once on the operator page before the demo so the browser allows sound. Reset (top right of the operator page) starts a new call.

---

## Code map

```
agent.js          Every sentence the agent can say, the slots, and the rules. No AI.
agent.test.js     Proves nothing unconfirmed is ever said (npm test).
speech.js         Gemini/Claude understanding + Urdu voice (Azure live, Gemini fallback).
server.js         HTTP routes, Server-Sent Events, the 20 s answer timer, records missing clips on start.
public/user.html      The user's picture app.
public/operator.html  The operator's screen: talk button, conversation log, incident card.
voices/           Saved voice clips. Gemini .wav clips are committed (slow to make on the free tier); Azure .mp3 clips are git-ignored and remade on start.
```

**Server routes**

| Route | From | Does |
|---|---|---|
| `GET /events` | both pages | Live updates (state, and lines to speak) |
| `GET /config` | user page | Allowed emergencies and picture answers |
| `POST /start` | user | Starts a call: emergency type and GPS |
| `POST /accept` | operator | Picks up; the agent introduces the emergency |
| `POST /tap` | user | A confirmed fact (validated against the allowed values) |
| `POST /talk` | operator | A voice clip of the operator's question |
| `POST /ask` | operator | A typed question, for testing without a microphone |
| `POST /decision` | operator | Approve or reject help |
| `POST /voice` | operator | Switch the voice (azure / uplift / gemini) to compare them |
| `POST /reset` | operator | New call |

**Changing what the agent says:** edit the Urdu sentences in `agent.js`. With Azure, the new sentence is spoken straight away.

**Adding a new question** (e.g. "is anyone unconscious?"): add it to `QUESTIONS` and `FACT` in `agent.js`, describe it in the guide in `speech.js`, give it an icon in `user.html`, and add a row in `operator.html`.

---

## Settings

All in `.env` (never committed).

| Name | Default | Notes |
|---|---|---|
| `GEMINI_API_KEY` | | Required |
| `GEMINI_MODELS` | `gemini-3.1-flash-lite,gemini-3.5-flash-lite` | The second is only asked if the first hasn't answered in 2.5 s, to save free quota |
| `BRAIN` | `gemini` | `claude` to use Claude for understanding (paid) |
| `ANTHROPIC_API_KEY` | | Needed for `BRAIN=claude` |
| `CLAUDE_MODEL` | `claude-opus-5-5` | `claude-haiku-5-5` is faster |
| `AZURE_SPEECH_KEY` | | Turns on the live Azure voice (free tier F0) |
| `AZURE_SPEECH_REGION` | | e.g. `eastus` |
| `AZURE_VOICE` | `ur-PK-AsadNeural` | or `ur-PK-UzmaNeural` (female) |
| `UPLIFTAI_API_KEY` | | Adds Uplift AI as a second voice (free plan: 10 minutes of audio in total; clips are saved and reused) |
| `UPLIFTAI_VOICE_ID` | `v_8eelc901` | Uplift voice |
| `TTS_VOICE` | `Kore` | Gemini fallback voice. Changing it re-records every clip |
| `TTS_MODELS` | five Gemini voice models | Tried in order; a model is skipped once its daily free quota is used |
| `PORT` | `3000` | |

---

## Testing

- `npm test` checks the agent logic: unknown facts are asked, not guessed; urgent taps interrupt; bad taps are rejected; every sentence the agent says is one that can be pre-recorded.
- The server logs how long each understanding call took and which model answered.
- **Tonight's 20-question test** (from the research): 7 questions in Urdu script, 7 in Roman Urdu, 4 mixed with English, 2 off-topic, read by 2–3 people with background noise. Pass: at least 18/20 right slots, off-topic lands on "other", nothing spoken that the user didn't tap.
- **Voice check:** a Lahori listener rates the 31 sentences in Asad and Uzma's voices; fix any wording that sounds wrong in `agent.js`.

---

## Known limits

- **Free tier is slow sometimes.** Understanding normally takes 0.6–1.9 s, but we saw spikes to 33 s and "model overloaded" errors. Racing two models and the 8 s cutoff hide most of this.
- **Voice quota.** Azure's free tier covers 500,000 characters a month (thousands of calls). The Gemini fallback allows about 10 clips a day per model.
- **One call at a time.** The server keeps a single call in memory (fine for the demo).
- **Privacy.** Google's free tier may use requests to improve its products. Fine for a demo with fake emergencies, not for real calls.
- **Transcript script.** Gemini sometimes writes the operator's words in Hindi or Roman script in the log. The meaning is still understood.

---

## Next steps and open decisions

**Build order** (from the team brief; stop wherever time runs out):

1. ~~Judge asks one question and the AI answers in Urdu~~ ✅
2. ~~Pictures, confirmed summary and location~~ ✅ (map still to do)
3. ~~AI asks the user when it doesn't know~~ ✅
4. Lahore map with the character, flag and moving ambulance (Leaflet + OpenStreetMap)
5. Smoke-alarm detection in the browser (MediaPipe audio classifier), spoken as "not confirmed"
6. Extras: small dashboard, special-needs picture, linking reports from the same place

**Open decisions**

- ~~**Live voice?**~~ Done: Azure `ur-PK-AsadNeural`. Still worth a blind listening test against Uzma and Uplift AI.
- **Fixed sentences or AI-written ones?** AI-written Urdu sounds more natural, but then "never invents a fact" depends on a code check of every sentence rather than being impossible.
- **Gemini or Claude for understanding?** Decide from the 20-question test.

**Ownership** (from the team brief)

| Person | Owns |
|---|---|
| A | Urdu speech in and out (`speech.js`, `voices/`) |
| B | The agent and the confirmed-facts check (`agent.js`) |
| C | Backend and connecting the two phones (`server.js`) |
| D | Picture screens, map, character and slides (`public/`) |
