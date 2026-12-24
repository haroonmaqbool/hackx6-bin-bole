# test: the safety checks

Run `npm test`. One file for each part of `agent/`.

| File | What it proves |
|---|---|
| `call.test.js` | Nothing unconfirmed is said, and no question is lost |
| `manner.test.js` | It never sounds like a recording, and manner never adds a fact |
| `second-look.test.js` | Slips of the AI seen in real test calls are caught, and good plans are left alone |
| `voice-service.test.js` | A busy, slow or broken voice service: the operator still hears a natural voice |
| `offline.test.js` | With no AI at all, hundreds of ways a dispatcher asks still reach the phone as the right pictures |
| `safety-gate.test.js` | Invented facts are blocked, and kind words are not |
| `photo.test.js` | What the AI sees in a photo is asked, never stated |
| `comfort.test.js` | The phone's words are kind and true: it never claims an answer or help too early |
| `alarm.test.js` | The phone hears a smoke alarm's beeps, and not other sounds |
| `server.test.js` | Nobody is asked or answered before the operator picks up or after the call ends. Two callers at once never mix or end each other's call |
| `helpers.js` | Sets up a call for a test |
