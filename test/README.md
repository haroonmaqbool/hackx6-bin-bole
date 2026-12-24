# test: the safety checks

Run `npm test`. One file for each part of `agent/`.

| File | What it proves |
|---|---|
| `call.test.js` | Nothing unconfirmed is said, and no question is lost |
| `scenarios.test.js` | Hundreds of ways a dispatcher asks are understood without the AI, answers raise the right follow-ups, and whole calls run to the end |
| `safety-gate.test.js` | Invented facts are blocked, and kind words are not |
| `photo.test.js` | What the AI sees in a photo is asked, never stated |
| `comfort.test.js` | The phone's words are kind and true: it never claims an answer or help too early |
| `alarm.test.js` | The phone hears a smoke alarm's beeps, and not other sounds |
| `server.test.js` | Only the caller's phone and signed-in operators see a call, nobody's words are logged, a resolved call leaves only its summary, and strange requests do not stop the server |
| `helpers.js` | Sets up a call for a test |
