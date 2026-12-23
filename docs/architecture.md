# Architecture

How the parts work together, and why we built it this way. For what each feature does, see [features.md](features.md).

- [The parts](#the-parts)
- [One call, message by message](#one-call-message-by-message)
- [Server routes](#server-routes)
- [Why this design](#why-this-design)

## The parts

```mermaid
flowchart LR
    U["User's phone<br/>public/user/user.html"] -- "taps" --> S["server.js<br/>one live call"]
    O["Operator's desk<br/>public/operator/operator.html"] -- "speech" --> S
    S -- "live updates" --> U
    S -- "live updates, voice" --> O
    S --> T["ai/live-mode.js<br/>hears and plans the reply"]
    T --> G["agent/safety-gate.js<br/>only tapped facts pass"]
    G --> V["ai/voice.js<br/>speaks Urdu"]
    V --> S
```

**Each turn is one AI call.** Gemini (free tier) gets:

- the operator's audio;
- the conversation so far;
- the confirmed facts, as exact Urdu sentences;
- the call status, and any question still waiting for the user's answer.

It returns:

| Field   | What it is                                                                   |
| ------- | ---------------------------------------------------------------------------- |
| `heard` | What the operator said, in Urdu script                                       |
| `facts` | The names of the confirmed facts to say now. Code speaks each one's sentence |
| `talk`  | Its own few words around them (greeting, "one moment", "I don't know that")  |
| `ask`   | A picture question to put to the user, or none                               |
| `slot`  | What was asked, so code can answer or ask even if the AI forgot to           |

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

**How the browsers talk:** pages send actions with plain `POST` requests. The server pushes updates back with Server-Sent Events (`GET /events`). There is no WebSocket library, no WebRTC and no phone line. The operator page detects speech in the browser by watching the microphone level. When the operator pauses for 0.9 s, the clip is uploaded.

## One call, message by message

```mermaid
sequenceDiagram
    participant U as User phone
    participant S as Server
    participant G as Gemini
    participant O as Operator browser

    U->>S: tap Fire, confirm the place
    S-->>O: status: ringing
    O->>S: Accept (mic turns on)
    S->>G: write the opening line
    S-->>O: spoken: "I am an AI, the voice of someone who cannot speak. There is a fire. Their location is on the map."
    O->>S: "Kitne log hain wahan?" (just speaks, pause ends the turn)
    S->>G: audio + conversation + confirmed facts
    G-->>S: say "I'm asking them right now how many people are there", ask = people_count
    Note over S: gate passes (only safe words, and a question is going out)
    S-->>U: picture question: how many people
    S-->>O: spoken: the reply
    U->>S: tap 3 people
    S->>G: "the user just tapped: there are three people"
    S-->>O: spoken: "Wahan teen log hain."
    U->>S: tap: not breathing properly
    S-->>O: cuts in: "Please listen now. They are not breathing properly." (fixed sentence, no AI delay)
    O->>S: Approve help
    S-->>U: ambulance on the map
```

**What happens when things go wrong:**

- **The user taps "don't know", or doesn't answer within 20 seconds.** If the operator was waiting for it, the agent says "They could not answer that question just now. Please stay with them." The next question then comes up.
- **Gemini fails or is too slow (over 8 s).** The agent falls back to the fixed sentences. If nothing was heard, it asks the operator to repeat.

## Server routes

| Route                      | From       | Does                                                           |
| -------------------------- | ---------- | -------------------------------------------------------------- |
| `GET /events`              | both pages | Live updates (state, and lines to speak)                       |
| `GET /config`              | both pages | Allowed emergencies, picture answers, voices, modes            |
| `POST /start`              | user       | Starts a call: emergency type and GPS                          |
| `POST /accept`             | operator   | Picks up; the agent opens the call                             |
| `POST /location`           | user       | GPS found after the call started, or a confirmed/corrected pin |
| `POST /tap`                | user       | A confirmed fact (validated against the allowed values)        |
| `POST /skip`               | user       | "Don't know" to the picture question on screen                 |
| `POST /look`               | user       | A small camera picture; answers with the AI's boxes. Not kept  |
| `POST /photo?x=&y=&marks=` | user       | A photo, with the flag's place and the boxes, from 0 to 1      |
| `POST /read`               | user       | The user has seen the operator's message                       |
| `GET /photo/<id>.jpg`      | both pages | The photo of the call in progress                              |
| `POST /flag`               | dashboard  | Marks another person on the map, or moves or removes that mark |
| `GET /dashboard/activity`  | dashboard  | Recent calls for the city view: rough place, no transcript     |
| `POST /talk`               | operator   | One turn of the operator's speech (audio)                      |
| `POST /ask`                | operator   | A typed question, for testing without a microphone             |
| `POST /decision`           | operator   | Approve or reject help                                         |
| `POST /mode`               | operator   | `live` or `fixed`                                              |
| `POST /voice`              | operator   | `uplift` / `azure` / `gemini`                                  |
| `POST /reset`              | operator   | New call                                                       |
| `GET /audio/<id>.mp3`      | operator   | A reply's audio, served from memory                            |

## Why this design

We researched the options in a separate report, "Urdu voice agent model choice" (not in this repo yet). The short version:

| We chose                                          | Instead of                                                                   | Because                                                                                                                                                                                                    |
| ------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hear → think → check → speak**                  | One speech-to-speech model (Gemini Live, OpenAI Realtime, ElevenLabs Agents) | A speech-to-speech model speaks before our code can see its words. With separate steps, code checks every sentence first. That check is the core promise: no invented facts.                               |
| **The AI plans and chats, code states the facts** | Only fixed sentences                                                         | Fixed sentences sounded like a recording. The AI follows the conversation and phrases the small talk, while facts stay word for word. That keeps the safety promise, and `fixed` mode remains as a backup. |
| **Gemini hears and replies in one call**          | Transcribe first, then a second AI                                           | One call instead of two is faster (about 1–3 s per turn on the free tier).                                                                                                                                 |
| **A backup Gemini model after 2.5 s**             | One model                                                                    | Free-tier speed swung from 0.6 s to 33 s in our tests. The backup is only asked when the first model is slow, so quota isn't doubled.                                                                      |
| **Uplift voice, Azure as backup**                 | Azure only                                                                   | Azure's `ur-PK` voice sounded robotic to us. Uplift's Pakistani voice sounds human. Azure takes over automatically if Uplift fails.                                                                        |
| **Urgent taps skip the AI**                       | Let the AI phrase them                                                       | "I can't breathe" must cut in instantly, so it uses a fixed sentence.                                                                                                                                      |
| **Hands-free mic, two browsers**                  | Hold-to-talk, or a real phone call                                           | Feels like a real call, with no telecom setup. The browser's echo cancellation and a higher threshold while the AI speaks stop the agent from hearing itself.                                              |
| **Gemini / Claude over Qalb**                     | Qalb (Urdu 8B model)                                                         | Qalb is text-only and scored below 35% on an independent Urdu benchmark (Gemini Flash: 90%). Good for a "local model" slide, not for the live agent.                                                       |
| **Plain Node, no framework**                      | Next.js / Socket.io                                                          | Fewer moving parts to break during a 1.5-day build. Two dependencies: Leaflet for the map, and `@anthropic-ai/sdk` only for the optional Claude mode.                                                      |
