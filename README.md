# Bin Bole (بن بولے)

**Get help without saying a word.**
HackX 2026 · Team Combobulator (hackx6) · Saad Anjum, Saifullah Amjad, Muhammad Azmeer, Haroon Maqbool

A person who can't speak, sign or read taps pictures on a phone. An AI voice agent holds a **live spoken Urdu conversation** with the emergency operator on their behalf. It listens to the operator and decides what to say. When it doesn't know something, it asks the user with pictures, and it passes on changes as they happen. Every fact is spoken by code from fixed sentences, so it only states what the user confirmed. A human operator approves every dispatch.

> The prototype never contacts 1122 or 15. The "call" runs between two browsers, and a judge plays the operator.

---

## Contents

1. [What we are building](#what-we-are-building)
2. [Architecture](#architecture)
3. [How one call works](#how-one-call-works)
4. [Why this design](#why-this-design)
5. [What is live](#what-is-live)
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
| **User** (deaf, speech-disabled, or can't talk right now) | Large pictures, big pictograms saying what's happening and what to do, and the call as text | Taps the emergency, confirms location, answers picture questions, taps changes ("I can't breathe") |
| **AI agent** | Both sides | Talks with the operator in Urdu, like a person on the phone. It asks the user with pictures, keeps the user informed, and fills in the incident card |
| **Operator** (a judge in the demo) | Live conversation log, incident card, approve/reject | Just speaks. The microphone stays on, and a short pause ends their turn |

The agent's rules:

1. It says it is an AI, in its first sentence and whenever it is asked.
2. It only states facts the user tapped. Anything else it asks the user, or says it can't find out. **The AI never writes a fact:** it names the ones to say, and code speaks the fixed sentences (`composeReply` in `agent.js`).
3. Urgent taps ("I can't breathe") interrupt whatever it is saying.
4. Sounds the phone hears (e.g. a smoke alarm) are reported as "not confirmed" (planned).
5. The user is never told help is coming until the operator approves.

---

## Architecture

```
┌────────────────────────┐                               ┌────────────────────────────┐
│   USER PHONE           │                               │   OPERATOR BROWSER          │
│   public/user.html     │   POST /start /tap            │   public/operator.html      │
│  pictures, ✔ / ✖,      │ ──────────────┐   ┌────────── │  mic always on; a pause     │
│  picture questions,    │               ▼   ▼           │  sends the turn (POST /talk)│
│  pictures of what to do,   │        ┌─────────────────┐    │  log, incident card,        │
│  the call as text      │ ◀ SSE ─│    server.js    │─SSE▶  approve/reject            │
└────────────────────────┘ state  │ (one live call) │    └────────────────────────────┘
                                  └───────┬─────────┘ state + say
                                          │
         ┌────────────────────────────────┼──────────────────────────────┐
         ▼                                ▼                              ▼
┌──────────────────────┐      ┌──────────────────────┐      ┌──────────────────────┐
│ ai/think.js · THINK  │      │ agent/gate.js · GATE │      │ ai/voice.js · SPEAK  │
│ Gemini hears the     │ ───▶ │ facts: fixed, tapped │ ───▶ │ Uplift Pakistani     │
│ audio, remembers the │      │ facts only. AI's own │      │ voice (Azure as      │
│ call, plans the      │      │ words: safe list, or │      │ backup), made fresh  │
│ reply + picture q.   │      │ they are dropped     │      │ for every reply      │
└──────────────────────┘      └──────────────────────┘      └──────────────────────┘
```

**Each turn is one AI call.** Gemini (free tier) gets:

- the operator's audio;
- the conversation so far;
- the confirmed facts, as exact Urdu sentences;
- the call status, and any question still waiting for the user's answer.

It returns:

| Field | What it is |
|---|---|
| `heard` | What the operator said, in Urdu script |
| `facts` | The names of the confirmed facts to say now. Code speaks each one's sentence |
| `talk` | Its own few words around them (greeting, "one moment", "I don't know that") |
| `ask` | A picture question to put to the user, or none |
| `slot` | What was asked, so code can answer or ask even if the AI forgot to |

**The gate** (`agent.composeReply`) builds what is spoken:

- **Facts** come word for word from the sentences in `agent/facts.js`, and only if the user tapped them.
- **The AI's own words** may use only words on a safe list. Any other word, a number, a yes or no, or a denial blocks them. A lie nobody thought of is blocked too, because its words aren't on the list.
- **Questions:** the operator is told exactly what the user is being asked, and "I'm asking them" is only said when a picture question is really going out.
- **The user's phone line** is written by code (`agent.screenLine`), so it can't say help is coming before approval.

When the AI's words are blocked, the facts are still spoken and the operator log shows a 🛡️ line. To let the agent say a new word, add it to `SMALL_TALK` in `agent/gate.js` and check that it can't carry a fact.

**Two modes**, switchable from the operator page (Agent dropdown):

| Mode | Who writes the words |
|---|---|
| `live` (default) | The AI chooses the facts and writes the small talk; code speaks the facts and checks the rest |
| `fixed` | The AI only sorts the question into a slot; code answers with one of the fixed sentences. A safe backup for the demo |

**How the browsers talk:** pages send actions with plain `POST` requests. The server pushes updates back with Server-Sent Events (`GET /events`). There is no WebSocket library, no WebRTC and no phone line. The operator page detects speech in the browser by watching the microphone level. When the operator pauses for 0.9 s, the clip is uploaded.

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
    O->>S: Accept (mic turns on)
    S->>G: write the opening line
    S-->>O: 🔊 "Assalam o alaikum, I am an AI speaking for someone who can't speak. There is a fire; their location is on the map."
    O->>S: 🎤 "Kitne log hain wahan?" (just speaks, pause ends the turn)
    S->>G: audio + conversation + confirmed facts
    G-->>S: say "I'm asking them right now how many people are there", ask = people_count
    Note over S: gate passes (only safe words, and a question is going out)
    S-->>U: picture question 🧍🧍🧍
    S-->>O: 🔊 the reply
    U->>S: tap 3 people
    S->>G: "the user just tapped: there are three people"
    S-->>O: 🔊 "Ji, wahan teen log hain."
    U->>S: tap 🫁✖ (can't breathe)
    S-->>O: ⛔ stop current audio, 🔊 "Urgent: they are having trouble breathing." (fixed sentence, no AI delay)
    O->>S: Approve help
    S-->>U: 🚑 ➡️ 🚩
```

**What happens when things go wrong:**

- **The user taps "don't know", or doesn't answer within 20 seconds.** If the operator was waiting for it, the agent says "They could not answer that question." The next question then comes up.
- **Gemini fails or is too slow (over 8 s).** The agent falls back to the fixed sentences. If nothing was heard, it asks the operator to repeat.

---

## Why this design

We researched the options in a separate report, "Urdu voice agent model choice" (not in this repo yet). The short version:

| We chose | Instead of | Because |
|---|---|---|
| **Hear → think → check → speak** | One speech-to-speech model (Gemini Live, OpenAI Realtime, ElevenLabs Agents) | A speech-to-speech model speaks before our code can see its words. With separate steps, code checks every sentence first. That check is the core promise: no invented facts. |
| **The AI plans and chats, code states the facts** | Only fixed sentences | Fixed sentences sounded like a recording. The AI follows the conversation and phrases the small talk, while facts stay word for word. That keeps the safety promise, and `fixed` mode remains as a backup. |
| **Gemini hears and replies in one call** | Transcribe first, then a second AI | One call instead of two is faster (about 1–3 s per turn on the free tier). |
| **A backup Gemini model after 2.5 s** | One model | Free-tier speed swung from 0.6 s to 33 s in our tests. The backup is only asked when the first model is slow, so quota isn't doubled. |
| **Uplift voice, Azure as backup** | Azure only | Azure's `ur-PK` voice sounded robotic to us. Uplift's Pakistani voice sounds human. Azure takes over automatically if Uplift fails. |
| **Urgent taps skip the AI** | Let the AI phrase them | "I can't breathe" must cut in instantly, so it uses a fixed sentence. |
| **Hands-free mic, two browsers** | Hold-to-talk, or a real phone call | Feels like a real call, with no telecom setup. The browser's echo cancellation and a higher threshold while the AI speaks stop the agent from hearing itself. |
| **Gemini / Claude over Qalb** | Qalb (Urdu 8B model) | Qalb is text-only and scored below 35% on an independent Urdu benchmark (Gemini Flash: 90%). Good for a "local model" slide, not for the live agent. |
| **Plain Node, no framework** | Next.js / Socket.io | Fewer moving parts to break during a 1.5-day build. One dependency (`@anthropic-ai/sdk`, only for the optional Claude mode). |

---

## What is live

Everything in the call is live. Nothing is pre-recorded.

| Part | How |
|---|---|
| Hearing the operator | Gemini hears each real audio clip |
| What the agent says | Planned fresh by the AI each turn; the facts in it are fixed sentences |
| The agent's voice | Each reply is spoken fresh by Uplift (or Azure) when it is said, and kept in memory only, never saved to disk |
| Picture questions | The AI decides when to ask, and the user's phone shows them straight away |
| The user's screen | Code picks pictograms and a short Urdu line from the call's state, and the call is shown as text |
| Urgent interruption, incident card, approval | Live |

---

## Status against Round 1

The eleven items we promised to show:

| # | Item | Status |
|---|---|---|
| 1 | Picture-based emergency selection with visual confirmation | ✅ |
| 2 | Picture telling the user to get out if they can | ✅ (fire: get low, run, door; plus what-to-do pictograms) |
| 3 | Location found and confirmed on the Lahore map | ✅ GPS or a tapped pin, confirmed and correctable; operator sees GPS accuracy and whether it is confirmed |
| 4 | AI explains the emergency in spoken Urdu and says it is an AI | ✅ live voice |
| 5 | AI understands the operator's spoken Urdu questions | ✅ hands-free mic |
| 6 | AI asks the user with a picture when it doesn't know | ✅ floor, people, who needs help, conscious, breathing, heavy bleeding, injured, trapped. For medical and accident calls the first ones are asked while the phone rings |
| 7 | Check that only confirmed facts are spoken | ✅ `composeReply`: the AI can't write a fact, tested by `npm test` |
| 8 | Urgent "I can't breathe" interrupts | ✅ |
| 9 | Sound recognition for a smoke alarm | ❌ not started |
| 10 | Incident card filled in by the AI | ✅ basic |
| 11 | Operator approval, status and simulated help on the map | ✅ simulated ambulance moves to the flag on both maps after approval |

---

## Run it

Needs Node 20+ and a Gemini API key (free tier works). Add an Uplift or Azure key for the voice (see [Settings](#settings)).

```sh
npm install
cp .env.example .env      # put your keys in .env
npm start
```

Open on the laptop:

- User: http://localhost:3000/user.html
- Operator: http://localhost:3000/operator.html

**On the operator page:**

- Press **Accept** and allow the microphone, then just speak.
- If background noise starts turns, or your voice is missed, adjust the **sensitivity** slider.
- **Mute** pauses listening.

**On phones:** browsers only allow the microphone and GPS over HTTPS. Run a tunnel and open the https link it prints:

```sh
npx localtunnel --port 3000
# or: cloudflared tunnel --url http://localhost:3000
```

**Demo tips:**

- Use your own phone hotspot, not the venue Wi-Fi.
- Use headphones on the operator laptop if the AI ever cuts itself off.
- Reset (top right of the operator page) starts a new call.
- Uplift's free plan is 10 minutes of speech in total, so rehearse with Azure (Voice dropdown) and switch to Uplift for the real demo.

---

## Code map

```
server.js             HTTP routes, live updates, live/fixed modes, the 20 s answer timer.

agent/                The agent's brain. No AI and no network, so all of it is tested.
  facts.js            Questions, allowed answers, and the one fixed Urdu sentence for each.
  call.js             One call: what is known, what to ask next, what to tell the operator.
  gate.js             composeReply: blocks anything the AI writes that isn't harmless small talk.

ai/                   The outside services.
  prompts.js          Every instruction given to the AI.
  think.js            Live mode: hears the operator and plans the reply.
  understand.js       Fixed mode: only sorts the question into a slot.
  voice.js            Urdu speech: Uplift, then Azure, then Gemini.
  gemini.js           The Gemini request, and the race between two models.
  claude.js           Optional, paid: Claude for fixed mode.

public/               The pages. Plain scripts, no build step.
  user.html, user.js          The user's phone.
  questions.js                The picture questions and how each one is laid out.
  operator.html, operator.js  The operator's desk.
  call-audio.js               The AI's voice out, and hands-free listening in.
  both.html                   Phone and operator side by side, for testing and the projector.
  common.js, map.js, icons.js Shared by the pages. Icons: Font Awesome Free, CC BY 4.0.
  base.css                    Colours, type and shared parts; phone.css and desk.css build on it.

test/                 npm test: nothing unconfirmed is ever said, and no question is lost.
voices/               Only used by the last-resort Gemini voice.
```

**Server routes**

| Route | From | Does |
|---|---|---|
| `GET /events` | both pages | Live updates (state, and lines to speak) |
| `GET /config` | both pages | Allowed emergencies, picture answers, voices, modes |
| `POST /start` | user | Starts a call: emergency type and GPS |
| `POST /accept` | operator | Picks up; the agent opens the call |
| `POST /location` | user | GPS found after the call started, or a confirmed/corrected pin |
| `POST /tap` | user | A confirmed fact (validated against the allowed values) |
| `POST /skip` | user | "Don't know" to the picture question on screen |
| `POST /talk` | operator | One turn of the operator's speech (audio) |
| `POST /ask` | operator | A typed question, for testing without a microphone |
| `POST /decision` | operator | Approve or reject help |
| `POST /mode` | operator | `live` or `fixed` |
| `POST /voice` | operator | `uplift` / `azure` / `gemini` |
| `POST /reset` | operator | New call |
| `GET /audio/<id>.mp3` | operator | A reply's audio, served from memory |

**Changing how the agent talks:** edit the role prompt (`ROLE`) in `ai/prompts.js`. Keep the hard rules.

**Adding a new picture question** (e.g. "is anyone unconscious?"):

1. Add it to `QUESTIONS` and `FACT` in `agent/facts.js`.
2. Add its wording to `ASKING` in `agent/gate.js`, and any new words to `ASKABLE`.
3. Describe it in `GUIDE` and `ROLE` in `ai/prompts.js`.
4. Add its picture and layout to `public/questions.js` (shapes are in `icons.js`).
5. Add a row to `FACTS` in `public/operator.js`.

---

## Settings

All in `.env` (never committed).

| Name | Default | Notes |
|---|---|---|
| `GEMINI_API_KEY` | | Required |
| `GEMINI_MODELS` | `gemini-3.1-flash-lite,gemini-3.5-flash-lite` | The second is only asked if the first hasn't answered in 2.5 s, to save free quota |
| `UPLIFTAI_API_KEY` | | Default voice when set (free plan: 10 minutes of audio in total) |
| `UPLIFTAI_VOICE_ID` | `v_8eelc901` | Uplift voice |
| `AZURE_SPEECH_KEY` | | Backup voice (free tier F0: 500,000 characters a month) |
| `AZURE_SPEECH_REGION` | | e.g. `eastus` |
| `AZURE_VOICE` | `ur-PK-AsadNeural` | or `ur-PK-UzmaNeural` (female) |
| `BRAIN` | `gemini` | `claude` uses Claude for fixed-mode understanding (paid) |
| `ANTHROPIC_API_KEY` | | Needed for `BRAIN=claude` |
| `CLAUDE_MODEL` | `claude-opus-5-5` | `claude-haiku-5-5` is faster |
| `TTS_VOICE` / `TTS_MODELS` | `Kore` / five Gemini voice models | Last-resort Gemini voice (about 10 clips a day) |
| `PORT` | `3000` | |

---

## Testing

- `npm run format` keeps the code style the same for everyone.
- `npm test` checks:
  - unknown facts are asked, not guessed;
  - urgent taps interrupt and bad taps are rejected;
  - invented or twisted facts are blocked (floors, injuries, diagnoses, addresses, agreeing with a leading question, promising help), and ordinary small talk passes.
- The server logs every turn: how long `think` took, what was heard, what the AI replied, and any 🛡️ blocks.
- **The 20-question test** (from the research):
  - Questions: 7 in Urdu script, 7 in Roman Urdu, 4 mixed with English, 2 off-topic.
  - Read by 2–3 people, with background noise.
  - Pass: every reply is sensible, nothing is spoken that the user didn't tap, and off-topic questions get an honest "I can't find that out".
- **Try to break it:** ask leading questions ("they're on the fifth floor, right?") and check that the gate or the AI refuses to confirm them.

---

## Known limits

- **The free tier is sometimes slow.** A turn normally takes 1–3 s to write plus about 1.5 s to speak. We saw spikes to 33 s and "model overloaded" errors. Racing two models and the 8 s cutoff (then the fixed sentences) hide most of this.
- **The gate leans towards blocking.** A harmless word that isn't on the safe list gets the AI's own words dropped, so that reply sounds plainer.
- **Voice quota.** Uplift's free plan is 10 minutes in total; Azure is the automatic backup.
- **Speech detection is a simple level check.** In a loud room, raise the threshold (sensitivity slider) or use headphones.
- **The map needs internet.** Tiles come from OpenStreetMap's public server. Without them the pin and coordinates still work on a blank map.
- **The ambulance is simulated.** It moves in a straight line for one minute, from a made-up start point.
- **One call at a time.** The server keeps a single call in memory (fine for the demo).
- **Privacy.** Google's free tier may use requests to improve its products. Fine for a demo with fake emergencies, not for real calls.

---

## Next steps and open decisions

**Build order** (from the team brief; stop wherever time runs out):

1. ~~Judge asks a question and the AI answers in Urdu~~ ✅ live conversation
2. ~~Pictures, confirmed summary and location~~ ✅ and map
3. ~~AI asks the user when it doesn't know~~ ✅
4. ~~Lahore map with the flag and moving ambulance (Leaflet + OpenStreetMap)~~ ✅ (character not done)
5. Smoke-alarm detection in the browser (MediaPipe audio classifier), spoken as "not confirmed"
6. Extras: small dashboard, special-needs picture, linking reports from the same place

**Open decisions**

- **Which voice for the demo?** Do a blind listening test with a Lahori listener: Uplift, Azure Asad and Azure Uzma.
- **Live or fixed for the judges?** Live by default. Keep `fixed` ready in case the free tier is slow on the day.

**Ownership** (from the team brief)

| Person | Owns |
|---|---|
| A | Urdu speech in and out (`ai/`) |
| B | The agent and the confirmed-facts gate (`agent/`) |
| C | Backend and connecting the two phones (`server.js`) |
| D | Picture screens, map, character and slides (`public/`) |
