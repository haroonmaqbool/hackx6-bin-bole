# Retell voice (branch `retell`)

Retell carries the call's audio: it hears the operator, handles turn-taking and interruptions, and speaks Urdu in an ElevenLabs voice. **It never decides what is said.** For every turn it asks our server over a WebSocket (Retell's "custom LLM" mode). Our agent and the safety gate write the words, exactly as in the built-in call.

```
Operator browser ══ Retell Web SDK (audio) ══▶ Retell ══ WebSocket ══▶ server.js (agent + gate)
User phone ──────── taps (POST /tap) ────────────────────────────────▶ server.js ──▶ Retell cuts in
```

## Setup (once)

1. Install cloudflared: `brew install cloudflared`.
2. In `.env`, set `RETELL_API_KEY` (Settings → API Keys) and `RETELL_PUBLIC_KEY` (Settings → API Keys → Public Keys, with `localhost` allowed).
3. Run `npm start`. It opens a free Cloudflare tunnel, creates the "Bin Bole" agent the first time (its id is saved in `.retell-agent`), and points the agent at the tunnel. Look for `retell: agent … reached at https://…`.

## Use

Open http://localhost:3000/operator.html. With **Voice** set to `retell` (the default when the keys are set), press **Accept** and allow the microphone. Just speak.

- **Operator turns:** Retell turns the speech into text, and `handleQuestion` answers it as usual. The reply goes back as that turn's response.
- **Taps, timeouts and urgent news:** sent as an `agent_interrupt`, so the agent speaks at once. Urgent news cuts in even mid-turn.
- **Built-in call:** switch Voice to `uplift` or `azure` to use it as before. It's the backup if Retell or the tunnel fails.

## Settings

| Name                 | Default                                                                                                                                                  | Notes                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `RETELL_VOICE`       | `11labs-Samad` (we use `openai-Monika` in `.env`; `openai-Aabha` only works with OpenAI's gpt-live models, which Retell doesn't allow with a custom LLM) | Any voice id from Retell's voice list. Urdu speaks only on ElevenLabs `eleven_v3`, OpenAI or Fish Audio voices |
| `RETELL_VOICE_MODEL` | `eleven_v3`                                                                                                                                              |                                                                                                                |

The agent can also be changed in the Retell dashboard (Agents → Bin Bole), but `npm start` resets the fields in `AGENT` in `retell.js`.

## Hosting (Render or Railway, not Vercel)

Vercel runs short functions per request: no WebSocket server, no live `/events` stream, no call kept in memory. This server needs one process that stays up.

1. New web service from this repo and branch. Build: `npm ci`. Start: `node server.js` (there is no `.env` on a host, so not `npm start`). Node 22.
2. Set the `.env` values as environment variables, plus `RETELL_AGENT_ID` (the id in `.retell-agent`). Render and Railway give their own address to the server, so no tunnel opens; elsewhere set `PUBLIC_HOST`.
3. In Retell, add the host's domain to the public key's allowed domains.
4. Only one server at a time: each start points the Retell agent at itself, so a laptop running `npm start` takes the calls away from the host.

Render's free plan sleeps after 15 minutes without visits and takes about a minute to wake: open the page before a demo.

## Limits

- **New address each start.** The tunnel address changes every time, and the agent is updated to match. A named tunnel or a hosted server would keep one address.
- **Public key only allows `localhost`.** Run the operator page on the laptop itself; add domains to the public key for anything else.
- **Free credits.** Retell bills per minute, and the free credits cover roughly an hour or two of calls. A call ends after 15 seconds of silence and after 10 minutes at most, so a forgotten one costs little. Test with `VOICE=azure` in `.env`.
- **Urdu hearing and voice quality.** Retell's speech recognition is set to `accurate` and its Urdu code is `ur-IN`. Test both with a Lahori speaker.
