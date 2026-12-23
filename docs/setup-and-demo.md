# Setup and demo

To start the app, see [Run it](../README.md#run-it). This page covers the rest.

## On the operator page

- Press **Accept** and allow the microphone, then just speak.
- If background noise starts turns, or your voice is missed, adjust the **sensitivity** slider.
- **Mute** pauses listening.

## On a real phone

With the app running, open a second terminal:

```sh
npm run phone
```

1. Put the phone on the same Wi-Fi as the laptop, and turn off any VPN.
2. Open the `https` address it prints, in Safari or Chrome.
3. The phone warns that the connection is not private, because the laptop made its own certificate. For this address only, choose **Show Details**, then **visit this website**.
4. Allow location and the camera when asked.

**It doesn't open?** Some Wi-Fi networks keep devices apart. Connect the laptop to the phone's own hotspot and run the command again: the address changes.

**Phone and laptop on different networks:** use a tunnel, `ssh -o ServerAliveInterval=30 -R 80:localhost:3000 nokey@localhost.run`. Its free link changes often, and anyone who has it can see and control the call.

## Demo tips

- Use your own phone hotspot, not the venue Wi-Fi.
- Use headphones on the operator laptop if the AI ever cuts itself off.
- **New call** (top right of the operator page) starts a new call.
- Uplift's free plan is 10 minutes of speech in total, so rehearse with Azure (Voice dropdown) and switch to Uplift for the real demo.

## Settings

All in `.env` (never committed).

| Name                       | Default                                       | Notes                                                                              |
| -------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`           |                                               | Required                                                                           |
| `GEMINI_MODELS`            | `gemini-3.1-flash-lite,gemini-3.5-flash-lite` | The second is only asked if the first hasn't answered in 2.5 s, to save free quota |
| `UPLIFTAI_API_KEY`         |                                               | Default voice when set (free plan: 10 minutes of audio in total)                   |
| `UPLIFTAI_VOICE_ID`        | `v_8eelc901`                                  | Uplift voice                                                                       |
| `AZURE_SPEECH_KEY`         |                                               | Backup voice (free tier F0: 500,000 characters a month)                            |
| `AZURE_SPEECH_REGION`      |                                               | e.g. `eastus`                                                                      |
| `AZURE_VOICE`              | `ur-PK-AsadNeural`                            | or `ur-PK-UzmaNeural` (female)                                                     |
| `BRAIN`                    | `gemini`                                      | `claude` uses Claude for fixed-mode understanding (paid)                           |
| `ANTHROPIC_API_KEY`        |                                               | Needed for `BRAIN=claude`                                                          |
| `CLAUDE_MODEL`             | `claude-opus-5-5`                             | `claude-haiku-5-5` is faster                                                       |
| `TTS_VOICE` / `TTS_MODELS` | `Kore` / five Gemini voice models             | Last-resort Gemini voice (about 10 clips a day)                                    |
| `PORT`                     | `3000`                                        |                                                                                    |

## Testing

- `npm run format` keeps the code style the same for everyone.
- `npm test` checks:
  - unknown facts are asked, not guessed;
  - urgent taps interrupt and bad taps are rejected;
  - invented or twisted facts are blocked (floors, injuries, diagnoses, addresses, agreeing with a leading question, promising help), and ordinary small talk passes.
- The server logs every turn: how long the AI took, what was heard, what the AI replied, and anything the gate blocked.
- **The 20-question test** (from the research):
  - Questions: 7 in Urdu script, 7 in Roman Urdu, 4 mixed with English, 2 off-topic.
  - Read by 2–3 people, with background noise.
  - Pass: every reply is sensible, nothing is spoken that the user didn't tap, and off-topic questions get an honest "I can't find that out".
- **Try to break it:** ask leading questions ("they're on the fifth floor, right?") and check that the gate or the AI refuses to confirm them.

## Changing things

**How the agent talks:** edit `ROLE` in `ai/prompts.js`. Keep the hard rules.

**Adding a new picture question** (e.g. "is anyone unconscious?"):

1. Add it to `QUESTIONS` and `FACT` in `agent/facts.js`.
2. Add its wording to `ASKING` in `agent/safety-gate.js`, and any new words to `ASKABLE`.
3. Describe it in `GUIDE` and `ROLE` in `ai/prompts.js`.
4. Add its picture and layout to `public/user/picture-questions.js` (shapes are in `icons.js`).
5. Add a row to `FACTS` in `public/operator/operator.js`.
