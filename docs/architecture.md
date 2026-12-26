# Architecture

How the parts work together, and why we built it this way. For what each feature does, see [features.md](features.md).

- [The parts](#the-parts)
- [Retell: another way to carry the audio](#retell-another-way-to-carry-the-audio)
- [One call, message by message](#one-call-message-by-message)
- [Server routes](#server-routes)
- [Why this design](#why-this-design)

## The parts

```mermaid
flowchart LR
    U["User's phone<br/>public/user/user.html"] -- "taps" --> S["server.js<br/>one call per phone"]
    O["Operator's desk<br/>public/operator/operator.html"] -- "speech" --> S
    S -- "live updates" --> U
    S -- "live updates, voice" --> O
    S --> T["ai/quick.js, ai/live-mode.js<br/>understand and plan the reply"]
    T --> G["agent/safety-gate.js<br/>only tapped facts pass"]
    G --> V["ai/voice.js<br/>speaks Urdu"]
    V --> S
    G -. "with the Retell voice" .-> R["retell.js<br/>Retell speaks and hears"]
    R -.-> O
```

**A turn has three steps.**

1. **Hear.** Azure turns the operator's speech into text while they speak (with the Retell voice, Retell does).
2. **Understand.** The questions every operator asks (floor, people, injuries, breathing and so on) are recognised by their words in `ai/quick.js`, with no AI. Anything else goes to the planner: Claude Sonnet, with Gemini asked too if Claude is slow.
3. **Check and speak.** The gate builds the reply and the voice says it.

The planner gets:

- the operator's words;
- the conversation so far;
- the confirmed facts, as exact Urdu sentences;
- the call status, and any question still waiting for the user's answer.

It returns:

| Field    | What it is                                                                   |
| -------- | ---------------------------------------------------------------------------- |
| `heard`  | What the operator said, in Urdu script                                       |
| `facts`  | The names of the confirmed facts to say now. Code speaks each one's sentence |
| `talk`   | Its own few words around them (greeting, "one moment", "I don't know that")  |
| `ask`    | The picture questions to put to the user: none, one or several               |
| `recall` | Answers the user already gave on a screen of words, to tell again, by number |
| `say`    | A set line about the agent or the call, by name, or `summary` for every fact |
| `repeat` | True when the operator repeats the question still waiting on the phone       |
| `slot`   | What was asked, so code can answer or ask even if the AI forgot to           |

**The gate** (`agent.composeReply`) builds what is spoken:

- **Facts** come word for word from the sentences in `agent/facts.js`, and only if the user tapped them.
- **The AI's own words** may use only words on a safe list. Any other word, a number, a yes or no, or a denial blocks them. A lie nobody thought of is blocked too, because its words aren't on the list.
- **Questions:** the operator is told exactly what the user is being asked, and "I'm asking them" is only said when a picture question is really going out.
- **The user's phone line** is written by code (`agent.screenLine`), so it can't say help is coming before approval.

When the AI's words are blocked, the facts are still spoken and the operator log shows a line with a shield. To let the agent say a new word, add it to `SMALL_TALK` in `agent/safety-gate.js` and check that it can't carry a fact.

**Instructions** (`slot` is `instruction`) go to the user's phone in the operator's own words. Code answers the operator, and says "seen" only after the user taps.

**The ambulance** follows real roads. After approval, `road-route.js` sends two places, rounded to about 100 m, to the free OSRM service. If it finds no route, no ambulance is drawn.

**Two modes**, switchable from the operator page (Agent dropdown):

| Mode             | Who writes the words                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| `live` (default) | The AI chooses the facts and writes the small talk; code speaks the facts and checks the rest                        |
| `fixed`          | The AI only sorts the question into a slot; code answers with one of the fixed sentences. A safe backup for the demo |

**More than one caller:** `/config` gives each phone a random cookie (a browser that keeps none sends the same id by hand), and the server keeps one call per phone. A phone sees and changes only its own call. Callers who wait can already answer pictures.

**More than one operator:** each signed-in operator has a desk (`desks.js`). A call nobody has is offered on every free desk; **Accept** claims it, and only the first one gets it. From then on only that desk hears it, asks, decides and ends it. See [features §21b](features.md#21b-several-operators).

**How the browsers talk:** pages send actions with plain `POST` requests. The server pushes updates back with Server-Sent Events (`GET /events`). In the built-in call there is no WebRTC and no phone line: Azure turns the operator's speech into text inside the operator page while they speak, and after a 0.7 s pause the text is posted. If that cannot start, the page watches the microphone level and uploads a clip at each 0.9 s pause. Each reply is made as one clip, so the voice carries on through its sentences.

## Retell: another way to carry the audio

With **Voice** set to `retell`, [Retell](retell.md) carries the call's sound instead of our own microphone check and clips. It hears the operator, handles turn-taking and interruptions, and speaks the Urdu. **It never decides what is said.**

```mermaid
flowchart LR
    O["Operator's browser<br/>Retell Web SDK"] == "audio" ==> R["Retell"]
    R == "WebSocket: what the operator said" ==> S["server.js<br/>agent and gate"]
    S == "the checked words" ==> R
    U["User's phone"] -- "taps" --> S
```

- **Each turn:** Retell turns the operator's speech into text and asks our server for the reply over a WebSocket (`/llm-websocket`, Retell's "custom LLM" mode). The same agent and gate write it, as in the built-in call.
- **Taps, timeouts and urgent news** are sent as an interruption, so the agent speaks at once. Urgent news cuts in even mid-turn.
- **Reaching the laptop:** `npm start` opens a free Cloudflare tunnel and points the Retell agent at it. On a host with its own address no tunnel is needed.
- **Cost:** Retell bills per minute. A call ends after 15 s of silence and after 10 minutes at most. Test with `VOICE=azure`.
- **Backup:** switch Voice to `azure` or `uplift` and the built-in call takes over.

Setup, settings and hosting are in [retell.md](retell.md).

## One call, message by message

```mermaid
sequenceDiagram
    participant U as User phone
    participant S as Server
    participant G as AI planner
    participant O as Operator browser

    U->>S: tap Fire, confirm the place
    S-->>O: status: ringing
    O->>S: Accept (mic turns on)
    Note over S: the opening is fixed sentences, no AI to wait for
    S-->>O: spoken: "Assalam o alaikum. I am an AI, the voice of someone who cannot speak. There is a fire. Their location is on the map. They need your help."
    O->>S: "Kitne log hain wahan?" (just speaks, Azure turns it into text in the browser)
    Note over S: a common question, recognised by its words, so no AI is needed
    S-->>U: picture question: how many people
    S-->>O: spoken: "One moment, I am asking them how many people are there."
    U->>S: tap 3 people
    S-->>O: spoken: "Wahan teen log hain." (fixed sentence, no AI)
    O->>S: "Aas paas koi khirki hai?"
    S->>G: the words + conversation + confirmed facts
    G-->>S: a question for the person, with a window picture and yes / no
    Note over S: the gate lets the AI state nothing itself
    S-->>U: the operator's own words, the picture, yes / no
    S-->>O: spoken: "Your question is on their phone. I will tell you when they answer."
    U->>S: tap: not breathing properly
    S-->>O: cuts in: "Please listen now. They are not breathing properly." (fixed sentence, no AI delay)
    O->>S: Approve help
    S-->>U: ambulance on the map
```

**Before it rings:** a medical or accident call first shows its opening picture questions (status `preparing`). It rings once they are answered or skipped, at once on a life-threatening answer, and after 30 seconds at the latest. Fire and danger ring straight away. The opening then tells the answers in flowing sentences of up to three facts, built from the same fixed words (`situation` in `agent/call.js`).

**What happens when things go wrong:**

- **The user taps "don't know", or doesn't answer within 20 seconds.** If the operator was waiting for it, the agent says "They could not answer that question just now. Please stay with them." The next question then comes up.
- **The planner fails or is slow.** Gemini is asked when Claude has not answered in 2.5 s. If neither answers in 8 s, the agent falls back to the fixed sentences. If nothing was heard, it asks the operator to repeat.

## Server routes

| Route                      | From       | Does                                                                                                   |
| -------------------------- | ---------- | ------------------------------------------------------------------------------------------------------ |
| `GET /events`              | both pages | Live updates (state, and lines to speak)                                                               |
| `GET /config`              | both pages | Allowed emergencies, picture answers, voices, modes, and the Retell agent to call                      |
| `POST /start`              | user       | Starts a call: emergency type and GPS. It rings once the first pictures are answered                   |
| `POST /accept`             | operator   | Picks up; the agent opens the call                                                                     |
| `POST /location`           | user       | GPS found after the call started, or a confirmed/corrected pin                                         |
| `POST /tap`                | user       | A confirmed fact (validated against the allowed values)                                                |
| `POST /told`               | operator   | The desk began to say a line: only what was heard needs correcting later                               |
| `POST /noted`              | operator   | The operator told the crew what changed after help was approved                                        |
| `POST /skip`               | user       | "Don't know" to the picture question on screen                                                         |
| `POST /look`               | user       | A small camera picture; answers with the AI's boxes. Not kept                                          |
| `POST /photo?x=&y=&marks=` | user       | A photo, with the flag's place and the boxes, from 0 to 1                                              |
| `POST /read`               | user       | The user has seen the operator's message. Sends the lines, so a newer one is not counted as seen       |
| `POST /reply`              | user       | The user's answer to the operator's own question. Sends the question, so it cannot count for another   |
| `GET /speech-token`        | operator   | A ten-minute pass for Azure's live listening. The key stays on the server                              |
| `GET /photo/<id>.jpg`      | both pages | The photo of the call in progress; with a crew link's key also up to 30 minutes after an approved call |
| `POST /flag`               | dashboard  | Marks another person on the map, or moves or removes that mark                                         |
| `GET /dashboard/activity`  | dashboard  | Recent calls for the city view: rough place, no transcript                                             |
| `POST /talk`               | operator   | One turn of the operator's speech as audio: the backup when live listening cannot start                |
| `POST /ask`                | operator   | The operator's words as text: heard live by Azure, or typed                                            |
| `POST /decision`           | operator   | Approve or reject help                                                                                 |
| `POST /here`               | user       | The phone is still there: sent every 4 s, so a frozen connection is noticed within about 15 s          |
| `POST /login`              | operator   | Email and password, or an invite link's token and a new password; sets the sign-in cookie              |
| `GET /logout`              | operator   | Signs out                                                                                              |
| `POST /mode`               | operator   | `live` or `fixed`                                                                                      |
| `POST /voice`              | operator   | `retell` / `uplift` / `azure` / `elevenlabs` / `gemini` (those with a key)                             |
| `POST /reset`              | operator   | Ends the call on the desk (End call, New call). The caller who waited longest comes next               |
| `GET /audio/<id>.mp3`      | operator   | A reply's audio                                                                                        |
| `WS /llm-websocket/<call>` | Retell     | One Retell call: each operator turn comes in, the checked reply goes back                              |
| `GET /retell-sdk.mjs`      | operator   | Retell's browser SDK, from `node_modules`                                                              |

## Why this design

We researched the options in a separate report, "Urdu voice agent model choice" (not in this repo yet). The short version:

| We chose                                                      | Instead of                                                                   | Because                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hear → think → check → speak**                              | One speech-to-speech model (Gemini Live, OpenAI Realtime, ElevenLabs Agents) | A speech-to-speech model speaks before our code can see its words. With separate steps, code checks every sentence first. That check is the core promise: no invented facts.                                                                                                        |
| **The AI plans and chats, code states the facts**             | Only fixed sentences                                                         | Fixed sentences sounded like a recording. The AI follows the conversation and phrases the small talk, while facts stay word for word. That keeps the safety promise, and `fixed` mode remains as a backup.                                                                          |
| **Azure hears, then a text model plans**                      | One model that hears and replies                                             | The words are ready the moment the operator stops, the common questions need no AI at all, and Claude Sonnet plans the rest in one to three seconds.                                                                                                                                |
| **A backup model after 2.5 s**                                | One model                                                                    | Model speed swung from 0.6 s to 33 s in our tests. Gemini is only asked when Claude is slow or fails, so nothing is paid twice.                                                                                                                                                     |
| **Retell carries the sound, our code still writes the words** | Retell's own AI writing the replies                                          | Retell gives natural turn-taking, interruptions and a more human Urdu voice. In its "custom LLM" mode it asks our server for every reply, so the gate still checks each sentence.                                                                                                   |
| **One chosen voice, switchable on the page**                  | A chain of backup voices                                                     | ElevenLabs sounds the most human in Urdu and is the voice for the demo. Azure's `ur-PK` voice sounded robotic to us but is free, so it is the one for testing. A call that changes voice halfway sounds broken, so if the chosen voice fails the operator's browser reads the line. |
| **Urgent taps skip the AI**                                   | Let the AI phrase them                                                       | "I can't breathe" must cut in instantly, so it uses a fixed sentence.                                                                                                                                                                                                               |
| **Hands-free mic, two browsers**                              | Hold-to-talk, or a real phone call                                           | Feels like a real call, with no telecom setup. The browser's echo cancellation and a higher threshold while the AI speaks stop the agent from hearing itself.                                                                                                                       |
| **Gemini / Claude over Qalb**                                 | Qalb (Urdu 8B model)                                                         | Qalb is text-only and scored below 35% on an independent Urdu benchmark (Gemini Flash: 90%). Good for a "local model" slide, not for the live agent.                                                                                                                                |
| **Plain Node, no framework**                                  | Next.js / Socket.io                                                          | Fewer moving parts to break during a 1.5-day build. Five dependencies: Leaflet for the map, `@anthropic-ai/sdk` for the planner, Microsoft's Speech SDK for live listening, and Retell's browser SDK and `ws` only for the Retell voice.                                            |
