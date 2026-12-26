# Setup and demo

The app runs on Azure: see [deploy.md](deploy.md) for how it gets there. This page covers the rest.

## Start the demo

1. Open the landing page and press **Try the full demo**.
2. Enter the PIN (`DEMO_PIN`). That browser stays unlocked for 12 hours, until you sign out.
3. Scan the code with a phone. The caller's app opens there, and the operator desk opens on the laptop by itself.

The same screen has links to the desk, the city dashboard, and both sides on one screen. For another phone, choose **Settings → Show the phone code** on the desk.

**On a laptop** the code appears only while `npm run phone` is running: see [On a real phone](#on-a-real-phone).

## On the operator page

- The demo PIN opens the desk. Without it, **sign in** at `/login.html` with an operator account: see [features §18](features.md#18-operator-sign-in-and-saved-calls) for how to invite one.
- Press **Accept** and allow the microphone, then just speak. **Hearing: …** shows your words as they are heard.
- If the AI seems to hear itself, or your voice is missed while it speaks, adjust the **sensitivity** slider.
- **Mute** (or the M key) switches the microphone off: nothing said in the room reaches the listening service.
- **A second caller** needs a second phone, or a private browser window: two tabs in one browser count as the same phone. The desk shows "1 waiting", and that call rings when the first one ends. With several waiting, the most urgent rings first.
- **A second operator** signs in with another account on another laptop. Without accounts, open `/operator.html?desk=2` there: see [features §21b](features.md#21b-several-operators).
- **End call** hangs up: the AI stops mid-sentence and the phone shows the call has ended.
- **Settings → Voice** picks who speaks. `retell` is a full voice call with its own listening (see [retell.md](retell.md)); the others use the built-in call.
- **Settings → Play the AI's voice**: turn it off for a quiet desk. The AI's words still appear in the log.

## On a real phone

Scan the code on the demo screen (above) and allow location and the camera when asked. Any network works.

**If the Azure host is down**, run the app on the laptop (`npm start`) and open a second terminal:

```sh
npm run phone
```

1. Put the phone on the same Wi-Fi as the laptop, and turn off any VPN.
2. Scan the code at http://localhost:3000/launch.html, or open the `https` address the command prints and enter the PIN.
3. The phone warns that the connection is not private, because the laptop made its own certificate. For this address only, choose **Show Details**, then **visit this website**.
4. Allow location and the camera when asked.

**It doesn't open?** Some Wi-Fi networks keep devices apart. Connect the laptop to the phone's own hotspot and run the command again: the address changes.

**Phone and laptop on different networks:** use a tunnel, `ssh -o ServerAliveInterval=30 -R 80:localhost:3000 nokey@localhost.run`. Its free link changes often, and anyone who has it can see and control the call.

## Demo tips

- Use your own phone hotspot, not the venue Wi-Fi.
- Use headphones on the operator laptop if the AI ever cuts itself off.
- **New call** (top right of the operator page) starts a new call.
- ElevenLabs bills per character and Uplift's free plan is 10 minutes of speech in total. Rehearse with `azure` in the Voice dropdown, which is free, and switch to `elevenlabs` for the real demo.
- Do not deploy or change a setting in Azure during a demo: the app restarts and the call ends.
- Retell is switched off on the Azure host. It only works from a laptop: see [retell.md](retell.md).

## Settings

On the Azure host they are in the portal (see [deploy.md](deploy.md#settings)). On a laptop they are in `.env` (never committed).

| Name                                                                | Default                                       | Notes                                                                                                             |
| ------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `DEMO_PIN`                                                          |                                               | 3 to 8 digits. Without it nothing is locked and anyone with the link can spend credits. Longer is harder to guess |
| `GEMINI_API_KEY`                                                    |                                               | Required                                                                                                          |
| `GEMINI_MODELS`                                                     | `gemini-3.1-flash-lite,gemini-3.5-flash-lite` | The second is only asked if the first hasn't answered in 2.5 s, to save free quota                                |
| `VISION_MODELS`                                                     | three, in `ai/photo.js`                       | The camera. The third also understands the operator, so the camera takes at most 15 looks a day from it           |
| `CAMERA_PER_MINUTE`                                                 | `10`                                          | The camera's requests a minute to each model. Keep it below Google's limit for your key; a paid key allows more   |
| `UPLIFTAI_API_KEY`                                                  |                                               | First built-in voice when set (free plan: 10 minutes of audio in total)                                           |
| `UPLIFTAI_VOICE_ID`                                                 | `v_8eelc901`                                  | Uplift voice                                                                                                      |
| `AZURE_SPEECH_KEY`                                                  |                                               | Hears the operator, and the free `azure` voice (tier F0)                                                          |
| `AZURE_SPEECH_REGION`                                               |                                               | e.g. `eastus`                                                                                                     |
| `AZURE_VOICE`                                                       | `ur-PK-AsadNeural`                            | or `ur-PK-UzmaNeural` (female)                                                                                    |
| `ELEVENLABS_API_KEY`                                                |                                               | Optional built-in voice (free plan: 10,000 characters a month)                                                    |
| `ELEVENLABS_VOICE_ID`                                               | `nPczCjzI2devNBz1zQrb` (Brian)                | Voice Library voices, such as Faraz, need a paid plan                                                             |
| `ELEVENLABS_MODEL`                                                  | `eleven_v3`                                   | For facts. Lines with a feeling always use `eleven_v4`                                                            |
| `VOICE`                                                             | the first one with a key                      | Starting voice: `retell`, `uplift`, `azure`, `elevenlabs` or `gemini`. Use `azure` for testing                    |
| `RETELL_API_KEY` / `RETELL_PUBLIC_KEY`                              |                                               | Both set: `retell` becomes the default voice. Needs `cloudflared`. See [retell.md](retell.md)                     |
| `RETELL_VOICE` / `RETELL_VOICE_MODEL`                               | `11labs-Samad` / `eleven_v3`                  | The voice Retell speaks in                                                                                        |
| `PUBLIC_HOST` / `RETELL_AGENT_ID`                                   |                                               | Only on a hosted server: its address, and the one agent to reuse                                                  |
| `BRAIN`                                                             | `gemini`                                      | `claude` uses Claude for fixed-mode understanding (paid)                                                          |
| `ANTHROPIC_API_KEY`                                                 |                                               | With a key, Claude plans the replies in `live` mode and Gemini is its backup. Also needed for `BRAIN=claude`      |
| `CLAUDE_MODEL`                                                      | `claude-sonnet-5-6`                           | Fixed mode: `claude-opus-5-5`                                                                                     |
| `TTS_VOICE` / `TTS_MODELS`                                          | `Kore` / five Gemini voice models             | Last-resort Gemini voice (about 10 clips a day)                                                                   |
| `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY` |                                               | All three: the operator signs in and ended calls are saved. Unset: the desk is open and nothing is saved          |
| `PORT`                                                              | `3000`                                        |                                                                                                                   |

## Testing

- `npm run format` keeps the code style the same for everyone.
- `npm test` checks:
  - unknown facts are asked, not guessed;
  - urgent taps interrupt and bad taps are rejected;
  - the call rings once the first pictures are answered, and the opening is built from fixed sentences;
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
