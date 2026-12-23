# Features

What each feature does, why it exists, and which files to open to change it.

New here? Read [One call, start to finish](#one-call-start-to-finish) first, then only the feature you need.

| #   | Feature                                                                      | Main file                                                          |
| --- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | [Pick the emergency](#1-pick-the-emergency)                                  | `public/user/user.js`                                              |
| 2   | [Location](#2-location)                                                      | `agent/call.js`, `public/shared/map.js`                            |
| 3   | [The spoken call](#3-the-spoken-call)                                        | `ai/live-mode.js`                                                  |
| 4   | [The gate: no invented facts](#4-the-gate-no-invented-facts)                 | `agent/safety-gate.js`                                             |
| 5   | [Picture questions](#5-picture-questions)                                    | `public/user/picture-questions.js`                                 |
| 6   | [One-tap updates](#6-one-tap-updates)                                        | `public/user/user.js`                                              |
| 7   | [Guidance and the call as text](#7-guidance-and-the-call-as-text)            | `agent/call.js`, `public/user/user.js`                             |
| 8   | [Silent mode](#8-silent-mode)                                                | `public/user/silent-mode.js`                                       |
| 9   | [The operator's desk](#9-the-operators-desk)                                 | `public/operator/operator.js`                                      |
| 10  | [Hands-free listening and the voice](#10-hands-free-listening-and-the-voice) | `public/operator/operator-audio.js`, `ai/voice.js`                 |
| 11  | [Approval and the ambulance](#11-approval-and-the-ambulance)                 | `agent/call.js`                                                    |
| 12  | [When something fails](#12-when-something-fails)                             | several                                                            |
| 13  | [Camera](#13-camera)                                                         | `public/user/camera.js`, `public/shared/rescuer.js`, `ai/photo.js` |
| 14  | [Dashboard](#14-dashboard)                                                   | `public/dashboard/`                                                |

## 13. Camera

**What the user sees:** a camera button on the call's map. They point the phone and tap where help is needed. A small rescuer walks there and plants a flag, which stays on its spot as the phone moves. The round button takes the photo, the tick sends it.

**What the operator sees:** the photo with the same flag, beside the map, marked "Not checked". Clicking it makes it larger.

**Why:** some things are quicker to show than to answer. HackX's own example, Mamdani, uses a phone camera and a small character in the same way.

**How it works:**

- The AI looks at the photo only to choose which picture question to ask next, two at most. What it sees is never told to the operator, so the rule "only what the user tapped" still holds.
- The button is hidden for Danger, and for Fire unless the person is trapped. Nobody should stop to take photos while escaping or hiding.
- Nothing leaves the phone before the tick. The server keeps the photo in memory for that call only. The AI look sends it to Google's free Gemini service, so use only staged scenes in the demo.
- Without a camera or permission, it opens the phone's own camera app.

**Change it:** who may take a photo is `mayPhotograph` in `agent/call.js`; what the AI looks for is `PHOTO_PROMPT` in `ai/prompts.js`; the character is `public/shared/rescuer.js`.

## 14. Dashboard

**What it is:** a second, larger-screen design of the app, on the same call and the same rules.

| Page          | Address                    |
| ------------- | -------------------------- |
| Landing page  | `/home`                    |
| Caller        | `/dashboard/`              |
| Operator      | `/dashboard/operator.html` |
| City overview | `/dashboard/admin.html`    |

**What it adds:** the caller can mark other people who need help on the map, and the city overview shows reports over time. The overview opens on sample data, labelled as such, and never holds transcripts or exact places.

**Not there yet:** silent mode and the camera exist only on the main pages, so show those from `/demo.html`.

## How files are named

- **The name says what is inside**, in lowercase with hyphens: `safety-gate.js`, `picture-questions.js`.
- **Files that belong together share a name:** `user.html`, `user.js` and `user.css`.
- **`shared`** means both pages use it.
- **A test is named after what it tests:** `safety-gate.js` is tested by `safety-gate.test.js`.

## One call, start to finish

1. The user taps an emergency and confirms the place on the map. The phone "rings" at the operator's desk.
2. For medical and accident calls, the phone already asks the first picture questions while it rings.
3. The operator accepts. The agent says it is an AI, what happened, where, and everything tapped so far.
4. The operator asks something, by voice or typing.
5. If the user has tapped the answer, the agent says it. If not, the question appears on the phone as pictures.
6. The user taps. The agent tells the operator.
7. The operator approves help, and both maps show it on the way.

Each step sends the whole call to both pages again, so they always show the same thing.

---

## 1. Pick the emergency

**What the user sees:** four large signs: fire, medical, accident, danger.

**Why:** in a panic, or for someone who can't read, one picture must be enough. Each colour keeps its meaning through the whole call.

**How it works:** a tap opens the map to confirm. Nothing is sent until the user presses the tick.

**Change it:** the list is `EMERGENCIES` in `agent/facts.js`; the labels are `KINDS` in `public/user/user.js`; the colours are in `public/shared/shared.css`.

## 2. Location

**What the user sees:** a map with a pin. They can drag it or tap somewhere else, before or during the call.

**Why:** the place is the most important fact of the call, and GPS can be wrong by a whole street.

**How it works:**

- GPS places the pin, but it counts as **unconfirmed** until the user presses the tick. The operator sees and hears the difference.
- GPS never moves a pin the user confirmed.
- No GPS? The call starts anyway, and the place can follow later.
- Moving a confirmed pin by more than 25 metres is announced to the operator.

**Change it:** the rules are `setLocation` in `agent/call.js`; the drawing is `public/shared/map.js`.

## 3. The spoken call

**What the operator hears:** a calm Urdu voice that answers their questions.

**Why:** an operator can take the call as they take any other. Nothing to install or learn.

**How it works:** there are two modes, switched at the top of the operator's page.

| Mode    | The AI does                                                                 | Use it                                    |
| ------- | --------------------------------------------------------------------------- | ----------------------------------------- |
| `live`  | Understands the question, picks which facts to say, adds a few polite words | Normally                                  |
| `fixed` | Only sorts the question into a topic; every sentence is fixed               | If the free AI service is slow on the day |

**How it sounds:** warm and caring, like a family member who stays calm. It thanks the operator, asks them to stay, and says it cares. It never says how the person feels ("they are terrified"), because nobody tapped that, and it never panics, because the operator must trust it. The user's phone is warm too: "we are with you".

**Change it:** the AI's tone is in `ai/prompts.js`; the fixed sentences are `LINES` in `agent/facts.js`.

## 4. The gate: no invented facts

**What it does:** stops the AI from telling the operator anything the user did not tap.

**Why:** a wrong floor or a made-up injury can cost a life. This is the project's main promise.

**How it works:**

- The AI only **names** a fact, such as `floor`. Code speaks the fixed sentence for the tapped answer.
- The AI's own words may only use a short list of harmless words. One word outside the list, and all of its words are dropped. The facts are still spoken.
- Agreeing with a leading question ("they're on the fifth floor, right?") is blocked too.

**Change it:** the sentences are in `agent/facts.js`; the word lists are in `agent/safety-gate.js`. Before adding a word, check that it can't carry a fact.

## 5. Picture questions

**What the user sees:** one question at a time, full screen. "Which floor?" is a building; "how many people?" shows people.

**Why:** the user can't hear the operator and may not read.

**How it works:**

- The operator's questions come first, then the first things a dispatcher needs (medical and accident calls only). Fire and danger ask nothing on their own: getting out or staying hidden comes first.
- The question on screen never changes until it is answered, so a tap can't land on the wrong one.
- "Don't know" is always there. After 20 seconds without an answer, the question is skipped.

**Change it:** follow "Adding a new picture question" in the [setup guide](setup-and-demo.md#changing-things).

## 6. One-tap updates

**What the user sees:** three buttons that fit the emergency, plus the location button. A white frame means it was sent.

**Why:** things get worse during a call, and the user can't interrupt by speaking.

**How it works:** not breathing properly, unconscious and heavy bleeding are life-threatening. They cut in at once with "please listen now", even while the agent is talking.

**Change it:** the buttons are `UPDATES_FOR` in `public/user/user.js`; what counts as life-threatening is `LIFE_THREAT` in `agent/facts.js`.

## 7. Guidance and the call as text

**What the user sees:** large pictures of what is happening or what to do, with a short line such as "we are with you", and the last things said on the call as text.

**Why:** the user can't hear the call. Without this they would not know if anyone answered.

**How it works:**

- In a fire, it shows get low, run, door. Someone who tapped "trapped" is not told to leave.
- Code writes the line, not the AI, so it can never promise help that nobody has approved.

**Made to calm:**

- Three steps (call, talk, help) show how far the call is, so the user is never left guessing.
- The rescuer keeps them company and waves when the call is answered and when help is approved.
- A soft light swells and fades at the pace of calm breathing. It never says "breathe": that is the wrong word for someone who can't.
- The call ends with a kind line instead of a sudden first screen.
- The words are kind but never promise help before it is approved (`test/comfort.test.js`).
- In a Danger call the rescuer, the moving light and the goodbye are off, to keep the screen dark.

**Change it:** the line is `screenLine` in `agent/call.js`; the text of the call is `lastLines` in `public/user/user.js`.

## 8. Silent mode

**What the user sees:** choosing **danger** turns the phone dark, with a hide button at the bottom.

**Why:** someone hiding from an attacker can be found by a bright screen, a buzz, or a ringing phone.

**How it works:**

- The screen and the map go dark, and the phone never vibrates.
- **Hide** makes the screen black, as if switched off. The call goes on.
- Quick taps on the black screen do nothing. **Press and hold** brings the app back. Three quick taps show a faint reminder.
- Nothing lights up a hidden screen: not a question, a lost connection, or the end of the call.
- The operator is told, by voice and on screen, not to call the phone back.

**Limits:** a web page can't mute the phone's own ringtone or lower its brightness setting. Questions still time out after 20 seconds while the screen is hidden; the operator can ask again.

**Change it:** behaviour in `public/user/silent-mode.js`, look in `public/user/silent-mode.css`, the operator's warning in `openingFacts` in `agent/call.js`.

## 9. The operator's desk

**What the operator sees:** the conversation as text, a card with every fact, the map, and the approve button, all on one screen.

**Why:** the operator decides in seconds and should never have to scroll or remember.

**How it works:** a fact is "Not known", "Asking", or the user's answer. Life-threatening answers are red.

**Change it:** the card is `FACTS` in `public/operator/operator.js`.

## 10. Hands-free listening and the voice

**What the operator does:** just speaks. A short pause ends their turn, and speaking over the agent stops it, like on a real call.

**How it works:**

- Listening is a loudness check in the browser. The sensitivity slider sets how loud counts as speech.
- The voice tries the chosen service first, then the others: Uplift, Azure, Gemini, and last the browser's own voice.

**Change it:** listening and playback are in `public/operator/operator-audio.js`; the voice services are in `ai/voice.js`.

## 11. Approval and the ambulance

**What happens:** only the operator can approve help. After that, both pages show an ambulance moving to the pin.

**Why:** the phone must never promise help that nobody has sent.

**Limits:** the ambulance is a simulation for the demo, and the operator's page says so.

**Change it:** `sendHelp` and `screenLine` in `agent/call.js`.

## 12. When something fails

| If this fails                | Then                                                                                          |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| The AI is slow               | A second model is asked after 2.5 seconds. Each gets 8 seconds; then a fixed sentence is used |
| A voice service              | The next one speaks                                                                           |
| GPS                          | The call starts without it; the user can tap the map                                          |
| The microphone               | The call is still answered, and the operator can type                                         |
| The connection to the server | Both pages say so and keep retrying (a hidden screen stays black)                             |
