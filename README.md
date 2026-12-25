<p align="center">
  <img src="docs/images/banner.png" alt="Bin Bole: get help without saying a word. Team Combobulator, HackX 6." width="100%">
</p>

# Bin Bole

Calling for help means talking. Bin Bole makes the call for people who can't.

The person taps pictures on their phone. An AI agent speaks to the emergency operator in Urdu, explains what happened, and answers the operator's questions. When it doesn't know something, it asks the person with more pictures. It never guesses: code checks every sentence before it is spoken, and a fact reaches the operator only if the person tapped it.

This is a prototype built for HackX 6. The call runs between two browsers, not over a phone line. It never contacts 1122 or 15, and the ambulance is simulated.

## Contents

1. [The promise the design is built around](#1-the-promise-the-design-is-built-around)
2. [System overview](#2-system-overview)
3. [Technology](#3-technology)
4. [Repository layout](#4-repository-layout)
5. [The four layers](#5-the-four-layers)
6. [The call: state and lifecycle](#6-the-call-state-and-lifecycle)
7. [One operator turn](#7-one-operator-turn)
8. [The safety gate](#8-the-safety-gate)
9. [Facts, sentences and measurements](#9-facts-sentences-and-measurements)
10. [How the browsers and the server talk](#10-how-the-browsers-and-the-server-talk)
11. [The voice](#11-the-voice)
12. [What runs on the phone](#12-what-runs-on-the-phone)
13. [Several callers at once](#13-several-callers-at-once)
14. [Access control and abuse limits](#14-access-control-and-abuse-limits)
15. [Data and privacy](#15-data-and-privacy)
16. [HTTP interface](#16-http-interface)
17. [When something fails](#17-when-something-fails)
18. [Configuration](#18-configuration)
19. [Run it](#19-run-it)
20. [Tests](#20-tests)
21. [Deployment](#21-deployment)
22. [Why it is built this way](#22-why-it-is-built-this-way)
23. [Known limits](#23-known-limits)
24. [More documentation](#24-more-documentation)

## 1. The promise the design is built around

**The AI may not state a fact.** A wrong floor or an invented injury can cost a life, so the language model is never trusted with facts:

- The model only **names** which confirmed facts to say (`floor`, `breathing`). Code speaks the fixed Urdu sentence for the answer the person tapped.
- The model's own words pass only if every phrase is on a list of harmless phrases. One phrase off the list and all of its own words are dropped. The facts are still spoken.
- Anything a sensor guesses (a smoke alarm heard, a fall felt, something seen by the camera) is told in a fixed sentence that ends in "not confirmed". It never becomes a fact.
- Help is approved only by the human operator. The phone's screen text is written by code, so it cannot promise help that nobody approved.

Every other decision in this repository follows from that.

## 2. System overview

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

The pieces:

| Piece | Where | Role |
| --- | --- | --- |
| Caller's phone | `public/user/` | Shows pictures, sends taps. Runs the sensors. Decides nothing. |
| Operator's desk | `public/operator/` | Hears the agent, speaks or types questions, approves help. Decides nothing about what the agent says. |
| Server | `server.js` | Holds every call in memory, routes requests, checks access, pushes state. |
| Rules | `agent/` | What may be said, asked and decided. Pure functions over the call state. No AI, no network. |
| Outside services | `ai/` | Speech, planning, vision. Whatever they return goes through `agent/`. |
| Dashboards | `public/dashboard/` | Landing page, demo start, the Proof page, city overview. |

## 3. Technology

| Area | Choice |
| --- | --- |
| Runtime | Node.js 22 or newer, ES modules, no framework and no build step |
| Server | Node's own `http` module in one file, `server.js` |
| Pages | Plain HTML, CSS and scripts. Page scripts are not modules: they share one global scope per page |
| Live updates | Server-Sent Events (`GET /events`) from server to pages, plain `POST` from pages to server |
| Planner | Claude Sonnet through `@anthropic-ai/sdk`, with Gemini as the backup after 2.5 seconds |
| Hearing the operator | Azure Speech, live in the operator's browser through Microsoft's Speech SDK |
| Voice | ElevenLabs, Azure neural voice, Uplift or Gemini voice, chosen on the desk. Retell as an alternative carrier |
| Vision | Gemini for boxes on the camera picture; CLIP ViT-B/32 on the phone as a second opinion |
| Map | Leaflet with OpenStreetMap tiles; routes from the public OSRM service |
| Storage | Calls in progress: memory only. Ended calls and operator accounts: Supabase (Postgres) |
| Tests | Node's built-in test runner, `node --test`, 38 test files |
| Formatting | Prettier |
| Hosting | Azure App Service, Linux, one instance |

Runtime dependencies, all six: `@anthropic-ai/sdk`, `leaflet`, `microsoft-cognitiveservices-speech-sdk`, `qrcode-generator`, `retell-client-js-sdk`, `ws`. The last two are used only for the Retell voice.

## 4. Repository layout

```
server.js            the HTTP server: routes, call state, timers, live updates
access.js            who may open which address: the one list of every route
auth.js              operator sign-in: Supabase checks the password, the server signs its own cookie
pin.js               the demo PIN and the code a phone scans
guesses.js           slows down guessing of the PIN or a password
db.js                saves ended calls to Supabase, reads them for the dashboard
db/schema.sql        the one table, calls
retell.js            the Retell voice: tunnel, agent setup, WebSocket
road-route.js        the simulated ambulance's way along real roads (OSRM)
phone-address.js     the laptop's Wi-Fi address, for opening the app on a real phone
log.js               one-line error text

agent/               the rules. No AI and no network, so all of it is tested
  facts.js           the questions, the allowed answers, every fixed Urdu sentence
  call.js            one call: what is known, what to ask next, what to say
  safety-gate.js     checks the AI's plan and builds what is spoken
  manner.js          how it is said: pleas after urgent news, variation, the feeling of each sentence
  urgency.js         who is answered first when several people call
  handover.js        the crew card, built from taps only
  proof.js           finds the tap behind each spoken fact
  family.js          what the family's link shows, and when it may be sent
  pictures.js        the picture library's names: the only pictures a question may use

ai/                  the outside services. Decides nothing
  prompts.js         every instruction given to a model
  live-mode.js       plans a reply: Claude first, Gemini as backup
  fixed-mode.js      backup mode: only sorts the question into a topic
  quick.js           recognises the common questions by their words, with no AI
  claude.js          the Claude requests: plan, follow-up questions, sorting
  gemini.js          the Gemini request, and the race between two models
  photo.js           boxes on the camera picture, and questions a photo raises
  voice.js           Urdu speech from four services, and the saved clips

public/
  user/              the caller's phone
  operator/          the operator's desk, the crew card, the sign-in page
  shared/            used by both: live updates, map, pictures, icons, the guide character
  dashboard/         landing page, demo start, the Proof, city overview
  brand/             logo and fonts
  pictures/          the question pictures (ARASAAC)

test/                38 test files, run with npm test
tools/               phone-link.js (HTTPS for a real phone), invention-check.js (asks the real AI leading questions)
docs/                feature reference, architecture notes, deploy, setup, status
video/               the launch film, rendered from code
voices/              a few committed voice clips
```

Naming rules: a file's name says what is inside, in lowercase with hyphens. Files that belong together share a name (`user.html`, `user.js`, `user.css`). A test is named after what it tests.

## 5. The four layers

Each layer has one rule, written at the top of its folder's README.

| Layer | Rule | Consequence |
| --- | --- | --- |
| `agent/` | No AI and no network | Every rule is a pure function of the call state, so it is tested without a server, a browser or a key |
| `ai/` | Decides nothing | A model's output is a plan. It is never spoken or shown until `agent/` has checked it |
| `server.js` | Connects, and owns time | Timers, queues, access checks and delivery live here, and call `agent/` for every decision |
| `public/` | Decides nothing | Pages draw the state they are sent and post what was tapped or said |

Pages get the whole call again after every change (`view()` in `server.js` spreads the call state and adds what code derives from it: the screen line, whether the camera is allowed, whether the phone must stay dark). A page never has to keep its own copy in step.

## 6. The call: state and lifecycle

A call is one plain object (`newState` in `agent/call.js`). The server keeps one per phone.

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> preparing: medical or accident, the first pictures are asked
    idle --> ringing: fire, danger, or a call the phone placed after a fall
    preparing --> ringing: answered, skipped, a life-threatening answer, or 30 s
    ringing --> active: the operator accepts
    active --> approved: the operator approves help
    active --> rejected: the operator rejects
    rejected --> approved: new information, the operator changes their mind
    approved --> [*]: resolved or ended
    active --> [*]: ended
    rejected --> [*]: ended
```

The main fields:

| Field | Holds |
| --- | --- |
| `status` | `idle`, `preparing`, `ringing`, `active`, `approved` or `rejected` |
| `facts` | What the person tapped, by slot (`emergency_type`, `floor`, `breathing` and so on) |
| `location` | `{ lat, lng, accuracy, confirmed }`. GPS alone is unconfirmed until the person presses the tick |
| `pending`, `asks`, `skipped`, `ranOut` | The picture question on screen, what the operator is waiting for, what was not known, what timed out |
| `plan`, `own`, `asked` | Questions suggested to the operator: ready ones, the AI's own, and those already used |
| `answers` | Answers to the operator's own questions, kept with the question so nothing is asked twice |
| `changed`, `setAside`, `last`, `changing` | Corrections: what was changed after the operator heard it, and facts set aside when the kind of emergency changed |
| `message` | The operator's own words shown on the phone, and whether they were read |
| `photo`, `photoAsks` | The photo of the call and the questions it raises |
| `help` | The simulated ambulance: start, route, start time, duration |
| `contact`, `seenAt`, `missed`, `stillThere` | Whether the phone is here, quiet or lost |
| `alarm`, `fall` | Measurements by the phone. Never facts |
| `wasDanger`, `scanning` | It was once a danger call; answers are being picked by blink or one touch |
| `log` | The call as text: `{ who, text }`, with the taps behind each spoken line |

Timing that shapes a call:

| What | Value | Where |
| --- | --- | --- |
| Longest wait before a medical or accident call rings | 30 s | `PREPARE_MS` in `agent/call.js` |
| Time to answer a picture question | 20 s, or 60 s when answers light up one by one | `ANSWER_WAIT_MS`, `SCAN_WAIT_MS` |
| "Are you with us?" after help is approved | after 30 s without a touch | `STAY_MS` |
| A changed answer is told | after 1.2 s, doubling up to 5 s if it keeps changing | `SETTLE_MS` in `server.js` |
| A less urgent caller counts as urgent | after 5 minutes of waiting | `LONG_WAIT_MS` in `agent/urgency.js` |
| The phone calls by itself after a fall | 30 s without a touch | `FALL_WAIT_MS` in `public/user/user.js` |

## 7. One operator turn

A turn has three steps: hear, understand, check and speak.

```mermaid
sequenceDiagram
    participant O as Operator's desk
    participant S as server.js
    participant Q as ai/quick.js
    participant P as Planner (Claude, then Gemini)
    participant G as agent/safety-gate.js
    participant V as ai/voice.js
    participant U as Caller's phone

    O->>S: POST /ask, the words Azure heard
    S->>Q: is this a common question?
    alt recognised by its words
        Q-->>S: the slot, no AI needed
    else anything else
        S->>P: words, conversation, confirmed facts, what is on the phone
        P-->>S: a plan: facts to say, small talk, questions to ask
    end
    S->>G: composeReply(state, plan)
    G-->>S: the checked reply, and any picture question
    S-->>U: SSE: the picture question
    S->>V: one clip for the whole reply
    V-->>O: SSE: the line and its audio
    U->>S: POST /tap, the answer
    S-->>O: SSE: the fixed sentence for that answer
```

**1. Hear.** Azure turns the operator's speech into text inside the operator's page while they speak. A pause of 0.7 s ends the turn and the text is posted. If live listening cannot start, the page cuts a clip at each pause and the server transcribes it.

**2. Understand.** Three paths, cheapest first (`handleQuestion` in `server.js`):

- **Talk to the agent itself** ("hello?", "who is this?", "hold on"): `quickSay` in `ai/quick.js` matches the words and a set line answers. No AI.
- **The questions every operator asks** (floor, people, injuries, breathing): `quickSlot` matches the words in Urdu script and Roman Urdu. No AI. A wrong match can only ask a standard picture question; it cannot state anything.
- **Anything else** goes to the planner (`ai/live-mode.js`). With a Claude key, Claude is asked first. If it has not answered in 2.5 s, Gemini is asked too and the first plan wins. If neither answers in 8 s, the fixed sentences are used.

The planner returns a plan, not a reply:

| Field | What it is |
| --- | --- |
| `heard` | What the operator said, in Urdu script |
| `slot` | What was asked about, so code can answer or ask even if the model forgot to |
| `facts` | The **names** of confirmed facts to say now |
| `talk` | The model's own few words around them |
| `say` | A set line by name, or `summary` for every fact |
| `ask` | Picture questions to put to the person |
| `recall` | Earlier answers to tell again, by number |
| `repeat` | The operator repeated the question that is still on the phone |
| `show` | Pictures and answer buttons for a question of the operator's own |

**3. Check and speak.** `composeReply` in `agent/safety-gate.js` builds the reply from the plan (next section). The server makes one audio clip for the whole reply and pushes the line to the desk.

**A tap needs no AI at all.** It is validated against the allowed answers and spoken as its fixed sentence. A life-threatening tap (not breathing properly, unconscious, heavy bleeding) cuts in at once with "please listen now", even while the agent is talking.

**The opening is not written by a model either.** Code joins the fixed sentences into flowing ones of up to three facts (`situation` in `agent/call.js`), so the call starts the instant the operator accepts.

**Two modes**, switchable on the desk:

| Mode | Who writes the words |
| --- | --- |
| `live` (default) | The model picks the facts and writes the small talk; code speaks the facts and checks the rest |
| `fixed` | The model only sorts the question into a slot; every sentence is fixed |

## 8. The safety gate

`agent/safety-gate.js` sits between every model and the operator.

- **Facts.** For each name in `plan.facts`, code looks up the person's answer and speaks its fixed sentence from `FACT` in `agent/facts.js`. A fact the person never tapped has no sentence to speak.
- **The model's own words (`talk`).** Each sentence is split at commas and at "کہ". Every piece must match an entry in `PHRASES` word for word. A list of allowed words was not enough: harmless words combine into claims, so whole phrases are listed. Left out on purpose: agreeing, "help is coming", how the person feels, any count, name or advice.
- **Leading questions.** "They're on the fifth floor, right?" cannot be agreed with. A sentence that states something must be about the agent itself.
- **Questions.** The operator is told exactly what the person is being asked, and "I am asking them" is said only when a picture question really goes out. At most three picture questions per operator turn.
- **Questions the model writes.** One short Urdu question, pictures only from the picture library (`agent/pictures.js`), answer labels of one or two words. The label is spoken as the person's choice, so it may not be a sentence.
- **When the talk is blocked** the facts are still spoken, and the desk's log shows a shield on that line.

`factsIn` reads the facts back out of a spoken line. The server uses that to record what the operator actually heard, and the [Proof page](docs/features.md#24-the-proof) uses it to show each spoken fact beside the tap it came from (`agent/proof.js`).

`tools/invention-check.js` asks the real model leading questions and counts how often words of its own reach the operator.

## 9. Facts, sentences and measurements

**Slots.** Everything the person can say is a slot with a closed list of answers (`QUESTIONS` in `agent/facts.js`): the kind of emergency, floor, number of people, who needs help, conscious, breathing, bleeding, injured, trapped, age group, the kind of fire, illness, accident or danger, whether the attacker is near, a weapon, a safe place. Some slots belong to one emergency only.

**Sentences.** Each answer has exactly one Urdu sentence (`FACT`). Set lines for the agent itself are in `SAY` and `LINES`. Corrections have their own (`CHANGED`).

**Three kinds of information, kept apart:**

| Kind | Source | How the operator hears it |
| --- | --- | --- |
| Fact | A tap by the person | Its fixed sentence, marked "From taps" on the desk |
| Answer to the operator's own question | A tap on a button made for that question | The question as shown and the button pressed, never the model's reading of it |
| Measurement | The phone's sensors or a model looking at a photo | A fixed sentence ending in "not confirmed". It never fills in the incident card |

**Corrections.** Only the person changes an answer. A change on the "change it" screen is told as a correction ("earlier it was told that..., that is not right"); a news button pressed later is told as news, because things may have got worse. The desk reports each line as it starts to play (`POST /told`), so only what was really heard is corrected.

**The crew card** (`agent/handover.js`) is built by code from the taps alone. It lists what was confirmed, what could not be answered and what nobody asked, with measurements as warnings.

## 10. How the browsers and the server talk

- **Pages to server:** plain `POST` requests with JSON. No WebSocket and no WebRTC in the built-in call.
- **Server to pages:** one Server-Sent Events stream per page (`GET /events`). Two event types: `state` (the whole call) and `say` (a line to speak, with its audio address).
- **Nothing is lost on a bad signal.** `deliver` in `public/shared/shared.js` retries a tap until the server has it. The phone posts `/here` every few seconds, so a frozen connection is noticed within about 15 seconds and the operator is told the phone is quiet or lost.
- **Identity without sign-in.** `/config` gives each phone a random cookie. A browser that keeps no cookies sends the same id by hand. A phone sees and changes only its own call.
- **A page can tell a restart from an ended call:** the server sends a new id at every start.

## 11. The voice

`ai/voice.js` turns one Urdu reply into one audio clip.

- **Providers:** ElevenLabs, Azure (`ur-PK` neural voices), Uplift and Gemini's voice model. One is chosen on the desk. Only the chosen voice speaks: a call that changes voice halfway sounds broken, so if it fails, the operator's browser reads the line in its own voice.
- **Saved clips.** Every clip is saved in `.voice-cache/` under a hash of the voice and the words. The set lines are recorded once before the first call, so they play at once and cost nothing after that.
- **Pieces.** A reply is cut into the longest runs of sentences already recorded; only new words wait for the service.
- **Feeling.** `moodOf` in `agent/manner.js` says how each sentence feels (urgent, firm, pleading, worried, warm, relieved). ElevenLabs gets it as a direction, Azure as pitch, loudness and pace. Only the tone changes, never the words.
- **The desk's queue** (`public/operator/operator-audio.js`) plays one line at a time, the most important first: who is calling, what can kill, what the operator asked, the kind of emergency, other news. An urgent line cuts off ordinary news, which follows if it is still true. A line whose fact was corrected before its turn is not said.
- **Talking over the agent** pauses it. Words make it an interruption; a noise in the room only pauses.

**Retell as another carrier.** With Voice set to `retell`, Retell hears the operator, handles turn-taking and speaks. It never decides what is said: in its "custom LLM" mode it asks this server for every reply over a WebSocket (`/llm-websocket`), and the same agent and gate write it. Taps and urgent news are sent as interruptions. Details are in [docs/retell.md](docs/retell.md).

## 12. What runs on the phone

Some things are measured on the phone itself. None of them is trusted as a fact.

| Sensor | File | What it detects | What leaves the phone | How it is told |
| --- | --- | --- | --- | --- |
| Motion | `public/user/fall.js` | Going down fast for 0.15 s, a stop of 1.3 g or more, then about 2 s of stillness; or a knock of 2.5 g and stillness | Only "a fall was felt" | "Their phone felt a jolt like a hard fall. Not confirmed." With no touch for 30 s, the phone places the call itself and says so |
| Microphone | `public/user/alarm.js` | The repeating 3 kHz beeps of a common smoke or CO alarm | Only "an alarm was heard" | "Their phone hears what sounds like an alarm. Not confirmed." |
| Camera, live | `public/user/camera.js`, `ai/photo.js` | Gemini draws boxes around what looks wrong | Small pictures to Gemini while the camera is open; not kept | Nothing until a photo is sent |
| Camera, second opinion | `public/user/sight.js`, `sight-worker.js` | CLIP ViT-B/32 looks at each box. It must agree and be at least 60% sure | Nothing: it runs on the phone | "This is the camera's guess, not confirmed" |
| Camera stabiliser | `public/user/steady.js` | Follows the whole picture so marks stay on the scene | Nothing | Not told |
| Front camera | `public/user/disguise.js` | A thumbs-up, held, turns the screen into a working calculator and back | Nothing | Not told |
| Blink or one touch | `public/user/scanning.js` | Answers light up one at a time and one signal picks | Only the answer picked | As any tap |

A fall with nobody answering is the one case where a call starts without a tap. The call then has no kind: the operator hears only what the phone felt, the desk shows "Hard fall, felt by the phone", and the phone asks "what happened?" when the person can answer (`kindUnknown` in `agent/call.js`).

**Danger calls** change the phone's behaviour everywhere: the screen goes dark, nothing vibrates, the microphone and the guide stay off, no notice lights the screen, and the operator is told not to call back (`staysSilent` in `agent/call.js`, `public/user/silent-mode.js`).

## 13. Several callers at once

There is one operator and one call on the desk at a time. Others wait, can already answer pictures, and ring in turn.

The order is fixed rules on what each person tapped (`agent/urgency.js`), with no AI:

| Level | When |
| --- | --- |
| Critical | Not breathing normally or drowning first; then unconscious, heavy bleeding, trapped in a fire or collapse, attacker near, a gun or knife |
| Urgent | Everything else, also when questions went unanswered |
| Less urgent | Only when the answers say so |

Of two alike, the one who waited longer goes first. An unanswered question never makes a call less urgent, and nothing a sensor guesses changes the order. A new call never replaces the one ringing on the desk.

## 14. Access control and abuse limits

**One list.** `access.js` names every address the server answers and who may open it. An address that is not listed does not exist, and the server refuses to start if a route is missing from the list.

| Level | Who |
| --- | --- |
| `anyone` | No PIN and no sign-in: the landing page, the PIN form, sign-in |
| `caller` | A phone that scanned the code on the host's screen. Reaches only its own call |
| `staff` | The demo's host (the PIN) or a signed-in operator: the desk, the crew card, the Proof |
| `account` | A signed-in operator only: every call, and the operator accounts |

- **The demo PIN** (`pin.js`, `DEMO_PIN`) is checked on every request, so nothing that spends credits works without it. A phone never types it: it scans a code that is valid for 10 minutes and gets the caller's app only, for 12 hours. Cookies are HMAC-signed with a key the server already holds, never with the PIN alone.
- **Operator sign-in** (`auth.js`): Supabase checks the email and password once; then the server's own signed cookie holds for 12 hours and survives a deploy.
- **Guessing** (`guesses.js`): five tries, then a minute's wait that doubles with every further mistake, up to an hour, counted per address.
- **Other websites** cannot press a button here: requests are checked against the browser's `Sec-Fetch-Site` header, and pages may only be framed by this site.
- **Crew and family links** carry a long random key of their own and open one page for one call.
- **Limits** in `server.js`: 60 open calls, 300 open pages, 300 requests a minute from one phone, 30 camera looks and 10 photo checks per call, 30 place lookups per call.

## 15. Data and privacy

| Data | Where it is kept | For how long |
| --- | --- | --- |
| A call in progress | Server memory | Until it ends or the server restarts |
| The photo of a call | Server memory | That call only |
| An ended call | Supabase table `calls` | Kept: the emergency, a place rounded to about 1 km, confirmed facts, the log, the operator's email |
| Voice clips | `.voice-cache/` on the server | Kept; they hold only the agent's sentences |
| Sensor readings | The phone | Never sent; only the result is |

What goes to outside services: the operator's speech to Microsoft (Azure), the operator's words and the call's facts to Anthropic and Google, camera pictures to Google, the sentences to speak to the chosen voice service, and a place rounded to about 100 m to the OSRM routing service. On a Retell call the operator's voice also goes through Retell.

The family's link never says what happened, and it does not exist in a danger call: the attacker may be family (`agent/family.js`).

This is fine for a demo with staged emergencies. It is not ready for real calls.

## 16. HTTP interface

Every route, with who may call it (from `access.js`).

**Caller's phone**

| Route | Does |
| --- | --- |
| `GET /config` | Allowed emergencies, picture answers, voices, modes. Sets the phone's cookie |
| `GET /events` | Live updates for this phone's own call |
| `POST /start` | Starts a call: the emergency, the place, and whether the phone placed it after a fall |
| `POST /tap` | A confirmed fact, checked against the allowed values |
| `POST /skip` | "Don't know" to the question on screen |
| `POST /reply` | The answer to the operator's own question. Carries the question, so it cannot count for another |
| `POST /read` | The operator's message was seen |
| `POST /location` | A place found after the call started, or a corrected pin |
| `POST /flag` | Marks another person on the map |
| `POST /look` | A small camera picture; answers with the boxes. Not kept |
| `POST /photo` | The photo, with the flag's place and the boxes |
| `POST /heard` | The phone heard an alarm's beeps |
| `POST /fell` | The phone felt a hard fall during a call |
| `POST /scanning` | Answers are being picked by blink or one touch |
| `POST /here`, `POST /alive` | The phone is still there; the person touched it |
| `GET /photo/<id>.jpg` | The photo of the call in progress |

**Operator's desk**

| Route | Does |
| --- | --- |
| `GET /events` | Live updates: the call, who is waiting, lines to speak |
| `POST /accept`, `POST /pick` | Picks up the ringing call, or chooses another caller before pickup |
| `POST /ask` | The operator's words as text: heard live or typed |
| `POST /talk` | One turn as audio: the backup when live listening cannot start |
| `POST /suggestion` | Puts a suggested question on the phone |
| `POST /told` | The desk began to say a line |
| `POST /outdated` | The desk left out a line because its fact was corrected first |
| `POST /decision` | Approves or rejects help |
| `POST /noted` | The crew was told what changed after approval |
| `POST /resolve` | Help arrived |
| `POST /reset` | Ends the call on the desk; the most urgent caller rings next |
| `POST /voice`, `POST /mode` | Chooses the voice, and `live` or `fixed` |
| `GET /speech-token` | A ten-minute pass for Azure's live listening. The key stays on the server |
| `GET /handover` | The crew card's data |
| `GET /audio/<id>.mp3` | A reply's audio |

**Everyone and the dashboards**

| Route | Does |
| --- | --- |
| `GET /launch`, `POST /pin`, `GET /join/<code>` | The demo's start: the PIN, and the code a phone scans |
| `POST /login`, `GET /logout` | Operator sign-in |
| `GET /crew/<key>`, `GET /family/<key>` | The crew card and the family's page, each by its own key |
| `GET /proof` | The Proof: each spoken fact beside its tap |
| `GET /dashboard/activity`, `GET /dashboard/call` | Recent calls, and one call's details |
| `GET` / `POST /dashboard/operators`, `POST /dashboard/operators/remove` | Operator accounts |
| `WS /llm-websocket/<call>` | Retell asks for each reply |

## 17. When something fails

| If this fails | Then |
| --- | --- |
| The planner is slow | A second model is asked after 2.5 s. After 8 s the fixed sentences are used |
| The planner's words are blocked | The facts are still spoken; the log shows a shield |
| The chosen voice | The operator's browser reads the line in its own voice |
| Retell or its tunnel | Switch Voice on the desk: the built-in call takes over |
| GPS | The call starts without a place; the person can tap the map |
| The operator's microphone | The call is still answered, and the operator can type |
| The connection | Both pages say so and keep retrying. Taps are sent once the signal is back |
| The person does not answer | The question is skipped after 20 s and the operator is told they could not answer |
| The phone goes away | The operator hears that the phone is quiet, then lost, as measured |
| The route service | No ambulance is drawn |
| Supabase | The call still runs; saving is skipped |
| The camera models | The camera works without boxes |

## 18. Configuration

On a laptop the settings are in `.env` (never committed; start from `.env.example`). On the host they are environment variables.

| Name | Needed | Notes |
| --- | --- | --- |
| `DEMO_PIN` | On any shared host | 3 to 8 digits. Without it nothing is locked and anyone with the link can spend credits |
| `GEMINI_API_KEY` | Yes | Planner backup, camera, last-resort voice |
| `ANTHROPIC_API_KEY`, `CLAUDE_MODEL` | For the best planner | With a key, Claude plans and Gemini is the backup |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`, `AZURE_VOICE` | Yes | Hears the operator live; also the free Urdu voice |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL` | Optional | The most natural Urdu voice |
| `UPLIFTAI_API_KEY`, `UPLIFTAI_VOICE_ID` | Optional | Pakistani voices; a small free plan |
| `VOICE` | Optional | Starting voice: `retell`, `uplift`, `azure`, `elevenlabs` or `gemini` |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | Optional | All three: operators sign in and ended calls are saved. Unset: the desk is open and nothing is saved |
| `RETELL_API_KEY`, `RETELL_PUBLIC_KEY`, `RETELL_VOICE`, `RETELL_VOICE_MODEL` | Optional | The Retell voice. Needs `cloudflared` on a laptop |
| `PUBLIC_HOST`, `RETELL_AGENT_ID` | Hosted Retell only | The server's address and the one agent to reuse |
| `GEMINI_MODELS`, `VISION_MODELS`, `TTS_VOICE`, `TTS_MODELS`, `BRAIN` | Optional | Model choices; defaults are in the code |
| `STAY_MS` | Optional | Shows "are you with us?" sooner in a demo |
| `VOICE_CACHE` | Optional | Another folder for saved clips; tests use it |
| `PORT` | Optional | Default 3000 |

The full table with defaults is in [docs/setup-and-demo.md](docs/setup-and-demo.md#settings).

## 19. Run it

The hosted demo is private: every call spends the team's voice and AI credits.

```sh
npm install
cp .env.example .env    # then add your own keys
npm start               # http://localhost:3000
```

| Page | Address |
| --- | --- |
| Landing page | `/` |
| Start of the demo (PIN, code to scan) | `/launch.html` |
| Caller's phone | `/user.html` |
| Operator's desk | `/operator.html` |
| Both side by side | `/demo.html` |
| The Proof | `/proof` |
| City overview | `/dashboard/admin.html` |

**On a real phone.** Browsers allow the camera, microphone, GPS and motion sensors only over HTTPS. In a second terminal:

```sh
npm run phone
```

It puts HTTPS in front of the app with a certificate made fresh each time, and prints an address for a phone on the same Wi-Fi. The phone warns that the connection is not private; for this address that is expected.

**Tuning the sensors on a real phone:** `user.html?motion` shows what the motion sensor reads, and `user.html?hand` shows what the hand-sign camera sees.

## 20. Tests

```sh
npm test          # node --test "test/*.test.js"
npm run format    # prettier
```

38 test files, about 365 tests, with no outside service: the rules in `agent/` are pure functions, page scripts are loaded the way a browser loads them, and server tests start the real server with made-up voice and road services.

| Area | Files | What they prove |
| --- | --- | --- |
| The gate | `safety-gate`, `gate-holes`, `invention`, `proof` | Invented or twisted facts are blocked, and ordinary small talk passes. A fact counts as traced only when that answer is really in the call |
| The call | `call`, `conversation`, `custom`, `message`, `wrong-tap`, `contact`, `awake-caller` | Nothing unconfirmed is said, no question is lost, a correction is told truthfully, silence is told as measured |
| The server | `server`, `edge-cases`, `connections`, `access`, `pin`, `pin-accounts`, `login`, `admin` | No caller is asked before pickup or after the end, two callers never mix, a bad signal loses nothing, every address has a rule |
| Sensing | `fall`, `alarm`, `photo`, `sight`, `steady`, `camera-models`, `disguise`, `scanning` | Walking is not a fall, other sounds are not an alarm, and what a camera sees is asked, never stated |
| The phone | `picture-questions`, `pictures`, `calm-taps`, `comfort`, `guide`, `language`, `family`, `page-scripts` | Kind words never promise help early, every Urdu line has its Punjabi, two page scripts never clash on a name |
| Order and voice | `urgency`, `voice`, `voice-service` | The most urgent goes first, and a busy voice service loses no line |

## 21. Deployment

- **Where:** Azure App Service, Linux, Node 22, plan Basic B1, one instance, Always on. Start command `npm start`.
- **What goes up:** the committed files of `main` and the runtime packages, without `test/` and `docs/`.
- **`main` is the live app.** Work happens on branches and reaches `main` by pull request.
- **One instance only.** Calls in progress live in memory, so a second instance would not know about the call, and a deploy or restart ends every call in progress. Never deploy during a demo.
- **Automatic deploy** (`.github/workflows/azure.yml`) runs the tests and deploys on every push to `main`. It is prepared but not active: it is skipped until the repository has the three `AZURE_` variables.
- `vercel.json` only forwards a Vercel address to the Azure app. The server cannot run on Vercel: it needs one process that stays up for the event stream and the calls in memory.

Steps, checks after a deploy and rollback are in [docs/deploy.md](docs/deploy.md).

## 22. Why it is built this way

| We chose | Instead of | Because |
| --- | --- | --- |
| Hear, think, check, speak as separate steps | One speech-to-speech model | A speech-to-speech model speaks before code can see its words. Separate steps let code check every sentence first |
| The model plans, code states the facts | Letting the model write the reply | Facts stay word for word. The model still follows the conversation and phrases the small talk |
| Whole phrases on the allowed list | A list of allowed words | Allowed words combine into claims |
| Common questions matched by their words | Asking the model every time | They are answered in under a second and need no quota |
| A backup model after 2.5 s | One model | Model speed swung from 0.6 s to 33 s in our tests |
| Urgent taps skip the model | Letting the model phrase them | "I can't breathe" must cut in at once |
| One chosen voice | A chain of backup voices | A call that changes voice halfway sounds broken |
| Retell only carries sound | Retell's own model writing replies | Its custom-LLM mode asks our server for every reply, so the gate still checks each sentence |
| Server-Sent Events and plain POST | WebSockets or a framework | Fewer moving parts, and a page that reconnects gets the whole call again |
| The whole state on every update | Sending changes | Two pages can never drift apart |
| Calls in memory, one process | A database for live calls | Simple and fast for one operator; the cost is the one-instance rule |
| Sensors checked on the phone | Sending audio or motion to a server | The readings never leave the phone, and it works on a weak signal |
| Plain Node, six dependencies | Next.js, Socket.io | Less to break in a short build |

## 23. Known limits

- **Not a phone call.** Two browsers stand in for the caller and the operator. No telecom link exists.
- **One operator.** Several people can call, and they are taken one at a time.
- **Calls in progress are lost on a restart.**
- **The gate leans towards blocking.** A harmless phrase that is not on the list gets the model's own words dropped, so that reply sounds plainer.
- **The model is sometimes slow.** A question that needs it takes 1 to 3 seconds, and we saw spikes far beyond that on free tiers.
- **Sensors are simple.** The fall and alarm checks are threshold rules, not trained models, and are not tuned on many phones. A web page senses only while it is open with the screen on.
- **The camera cannot tell a real scene from a picture of one.**
- **The urgency rules are ours**, not an official triage scale, and no dispatcher has checked them.
- **The Punjabi caller screen** has not been checked by a native speaker.
- **Privacy** is good enough for staged demos only: see [section 15](#15-data-and-privacy).

The full list is in [docs/project-status.md](docs/project-status.md).

## 24. More documentation

| Document | What is in it |
| --- | --- |
| [docs/features.md](docs/features.md) | Every feature: what each side sees and hears, why, how it works, where to change it |
| [docs/architecture.md](docs/architecture.md) | The first architecture notes and diagrams |
| [docs/setup-and-demo.md](docs/setup-and-demo.md) | Running a demo, every setting, how to add a picture question |
| [docs/deploy.md](docs/deploy.md) | The Azure host, deploying by hand, checks and rollback |
| [docs/retell.md](docs/retell.md) | The Retell voice |
| [docs/project-status.md](docs/project-status.md) | What is done, and what does not work well yet |
| [docs/print/](docs/print/bin-bole-architecture.pdf) | Printable diagrams |
| [agent/](agent/README.md), [ai/](ai/README.md), [public/](public/README.md), [test/](test/README.md) | One table per folder: what each file does |

## Team Combobulator

Saad Anjum, Saifullah Amjad, Muhammad Azmeer and Haroon Maqbool, for HackX 6.

<sub>Question pictures by Sergio Palao for [ARASAAC](https://arasaac.org), property of the Government of Aragón, [CC BY-NC-SA](https://creativecommons.org/licenses/by-nc-sa/4.0/), some of them changed: [details](public/pictures/README.md).</sub>

<sub>This is a prototype. It never contacts 1122 or 15: the call runs between two browsers, and the ambulance is simulated.</sub>
