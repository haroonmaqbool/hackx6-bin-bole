# test: the safety checks

Run `npm test`. One file for each part of `agent/`.

| File | What it proves |
|---|---|
| `call.test.js` | Nothing unconfirmed is said, and no question is lost |
| `safety-gate.test.js` | Invented facts are blocked, and kind words are not |
| `photo.test.js` | What the AI sees in a photo is asked, never stated |
| `comfort.test.js` | The phone's words are kind and true: it never claims an answer or help too early |
| `alarm.test.js` | The phone hears a smoke alarm's beeps, and not other sounds |
| `server.test.js` | Nobody is asked or answered before the operator picks up or after the call ends. Two callers at once never mix or end each other's call |
| `desks.test.js` | Several operators: one call has one operator, nobody hears another's caller, and a call whose operator disappears is taken over |
| `urgency.test.js` | The most urgent caller goes first, silence is never good news, and nobody waits for ever |
| `family.test.js` | The family's link shows only how far help is, and never exists in danger from a person |
| `voice-service.test.js` | A busy voice service: at most three clips asked for at once, and no line is lost |
| `conversation.test.js` | What the operator hears is true at that moment: a lost phone, the same question twice, noise, echo and pictures that look alike |
| `camera-models.test.js` | The camera has a working backup, and never uses up the quota that understands the operator |
| `guide.test.js` | The guide's flag stands exactly on the place, and she smiles at the end only when she may |
| `access.test.js` | Who may open each address, guessing, floods, and requests from other websites |
| `edge-cases.test.js` | Two things at the same moment, a phone with a bad signal, and requests that make no sense |
| `contact.test.js` | Silence is told as what the phone measured, and while help is on the way the phone asks if they are still there |
| `proof.test.js` | A fact counts as traced only when that answer is really in the call |
| `fake-services.js` | Made-up voice and road services for `edge-cases.test.js` |
| `helpers.js` | Sets up a call for a test |
