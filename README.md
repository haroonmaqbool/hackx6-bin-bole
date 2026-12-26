<p align="center">
  <img src="docs/images/banner.png" alt="Bin Bole: get help without saying a word. Team Combobulator, HackX 6." width="100%">
</p>

# Bin Bole

Calling for help means talking. Bin Bole makes the call for people who can't.

The person taps pictures on their phone. An AI agent speaks to the emergency operator in Urdu, explains what happened, and answers the operator's questions. When it doesn't know something, it asks the person with more pictures. It never guesses: code checks every sentence before it is spoken, and a fact reaches the operator only if the person tapped it.

This is a prototype built for HackX 6. The call runs between two browsers. It never contacts 1122 or 15, and the ambulance is simulated.

## The one rule

**The AI may not state a fact.** A wrong floor or an invented injury can cost a life, so the language model is never trusted with facts:

- The model only **names** which confirmed facts to say (`floor`, `breathing`). Code speaks the fixed Urdu sentence for the answer the person tapped.
- The model's own words pass only if every phrase is on a list of harmless phrases. One phrase off the list and all of its own words are dropped. The facts are still spoken.
- Anything a sensor guesses (a smoke alarm heard, a fall felt, something seen by the camera) is told in a fixed sentence that ends in "not confirmed". It never becomes a fact.
- Help is approved only by the human operator.

## How it fits together

```mermaid
flowchart LR
    subgraph Phone["Caller's phone (browser)"]
      UI["Pictures, map, camera"]
      SENS["On-device sensing<br/>fall, alarm, hand sign, vision"]
    end
    subgraph Server["server.js (one Node process)"]
      ST["Call state<br/>one call per phone, in memory"]
      AG["agent/<br/>rules, no AI, no network"]
      GATE["agent/safety-gate.js"]
      AI["ai/<br/>planner, vision, voice"]
    end
    subgraph Desk["Operator's desk (browser)"]
      MIC["Microphone<br/>Azure live speech-to-text"]
      SPK["Voice queue and log"]
    end
    UI -- "POST: taps, place, photo" --> ST
    SENS -- "POST: measurements" --> ST
    MIC -- "POST /ask: the operator's words" --> ST
    ST --> AG
    AG --> AI
    AI -- "a plan, never a fact" --> GATE
    GATE -- "checked sentences" --> AI
    AI -- "audio clip" --> SPK
    ST -- "SSE /events: whole call state" --> UI
    ST -- "SSE /events: state and lines to say" --> SPK
    AI -.-> EXT["Claude, Gemini, Azure Speech,<br/>ElevenLabs, Uplift, OSRM"]
    ST -.-> DB["Supabase<br/>ended calls, operator accounts"]
```

Four layers, one rule each:

| Layer | Rule | What it means |
| --- | --- | --- |
| `agent/` | No AI and no network | Every rule is a pure function of the call state, so all of it is tested |
| `ai/` | Decides nothing | A model's output is a plan. It is never spoken or shown until `agent/` has checked it |
| `server.js` | Connects, and owns time | Call state, timers, access checks and live updates. It calls `agent/` for every decision |
| `public/` | Decides nothing | Pages draw the state they are sent and post what was tapped or said |

Pages post actions with plain `POST` and get the whole call back over one Server-Sent Events stream, so the phone and the desk always show the same call.

## One operator turn

```mermaid
sequenceDiagram
    participant O as Operator's desk
    participant S as server.js
    participant P as Planner (Claude, Gemini as backup)
    participant G as agent/safety-gate.js
    participant U as Caller's phone

    O->>S: POST /ask, the words Azure heard
    S->>P: words, conversation, confirmed facts
    P-->>S: a plan: facts to say, small talk, questions to ask
    S->>G: composeReply(state, plan)
    G-->>S: the checked reply, and any picture question
    S-->>O: SSE: the line and its audio
    S-->>U: SSE: the picture question
    U->>S: POST /tap, the answer
    S-->>O: SSE: the fixed sentence for that answer
```

1. **Hear.** Azure turns the operator's speech into text in the operator's browser.
2. **Understand.** Common questions (floor, people, breathing) are matched by their words with no AI. Anything else goes to the planner, which returns a plan, not a reply.
3. **Check and speak.** The gate builds the reply: fixed sentences for the facts, the model's small talk only if every phrase is allowed. One audio clip is made and played on the desk.

A tap needs no AI at all. A life-threatening tap (not breathing, unconscious, heavy bleeding) cuts in at once, even while the agent is talking.

## What the phone senses

All of it runs on the phone, and none of it is trusted as a fact.

| Sensor | Detects | The operator hears |
| --- | --- | --- |
| Motion (`fall.js`) | A fast drop, a hard stop, then stillness. With no touch for 30 s the phone places the call itself | "Their phone felt a jolt like a hard fall. Not confirmed." |
| Microphone (`alarm.js`) | The repeating beeps of a smoke or CO alarm | "Their phone hears what sounds like an alarm. Not confirmed." |
| Camera (`camera.js`, `sight.js`) | Claude boxes what looks wrong; CLIP on the phone gives a second opinion | "This is the camera's guess, not confirmed." |
| Front camera (`disguise.js`) | A thumbs-up turns the screen into a working calculator and back | Nothing |
| Blink or one touch (`scanning.js`) | Answers light up one by one and one signal picks | As any tap |

In a danger call the phone goes dark and silent, and the operator is told not to call back.

## More that is built in

- **Several callers.** They wait in line and ring in order of urgency, by fixed rules on what each tapped (`agent/urgency.js`).
- **Corrections.** A changed answer is told as a correction, and only if the operator really heard the old one.
- **Crew card.** Built by code from the taps alone: confirmed, unanswered, never asked (`agent/handover.js`).
- **The Proof page.** Each spoken fact beside the tap it came from (`/proof`).
- **Urdu or Punjabi** under every picture.
- **Access.** Every address is listed in `access.js` with who may open it. The demo is locked by a PIN; a phone joins by scanning a code.

## Technology

| Area | Choice |
| --- | --- |
| Runtime | Node.js 22, ES modules, no framework and no build step |
| Pages | Plain HTML, CSS and scripts |
| Live updates | Server-Sent Events and plain `POST` |
| Planner | Claude Sonnet, with Gemini as backup |
| Hearing the operator | Azure Speech, live in the browser |
| Voice | ElevenLabs, Azure, Uplift or Gemini, chosen on the desk; Retell as another carrier |
| Vision | Claude on the server, CLIP ViT-B/32 and MediaPipe on the phone |
| Map | Leaflet, OpenStreetMap, OSRM routes |
| Storage | Live calls in memory; ended calls and operator accounts in Supabase |
| Hosting | Azure App Service, one instance |

## Repository layout

```
server.js     the HTTP server: routes, call state, timers, live updates
access.js     who may open which address
agent/        the rules: facts, the call, the safety gate, urgency, the crew card
ai/           outside services: planner, vision, voice
public/       user/ (the phone), operator/ (the desk), dashboard/, shared/
test/         38 test files
docs/         feature reference, setup, deploy
```

## Run it

```sh
npm install
cp .env.example .env    # then add your own keys
npm start               # http://localhost:3000
npm run phone           # in a second terminal: HTTPS for a real phone on the same Wi-Fi
```

| Page | Address |
| --- | --- |
| Start of the demo | `/launch.html` |
| Caller's phone | `/user.html` |
| Operator's desk | `/operator.html` |
| Both side by side | `/demo.html` |
| The Proof | `/proof` |

Settings are explained in [docs/setup-and-demo.md](docs/setup-and-demo.md#settings).

## Tests

```sh
npm test
```

38 test files, about 365 tests, with no outside service. They prove that invented facts are blocked, nothing unconfirmed is said, two callers never mix, and walking is not a fall.

## More documentation

| Document | What is in it |
| --- | --- |
| [docs/features.md](docs/features.md) | Every feature: what each side sees and hears, and how it works |
| [docs/architecture.md](docs/architecture.md) | Architecture notes and diagrams |
| [docs/setup-and-demo.md](docs/setup-and-demo.md) | Running a demo and every setting |
| [docs/deploy.md](docs/deploy.md) | The Azure host |
| [docs/retell.md](docs/retell.md) | The Retell voice |

## Team Combobulator

Saad Anjum, Saifullah Amjad, Muhammad Azmeer and Haroon Maqbool, for HackX 6.

<sub>Question pictures by Sergio Palao for [ARASAAC](https://arasaac.org), property of the Government of Aragón, [CC BY-NC-SA](https://creativecommons.org/licenses/by-nc-sa/4.0/), some of them changed: [details](public/pictures/README.md).</sub>
