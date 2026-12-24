# Project status

What is done, what is not, and what we know does not work well yet.

## Round 1 promises

The eleven items we promised to show:

| #   | Item                                                          | Status                                                                                                                                                                     |
| --- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Picture-based emergency selection with visual confirmation    | Done                                                                                                                                                                       |
| 2   | Picture telling the user to get out if they can               | Done: for fire, get low, run, door                                                                                                                                         |
| 3   | Location found and confirmed on the Lahore map                | Done: GPS or a tapped pin, confirmed and correctable; operator sees GPS accuracy and whether it is confirmed                                                               |
| 4   | AI explains the emergency in spoken Urdu and says it is an AI | Done: live voice                                                                                                                                                           |
| 5   | AI understands the operator's spoken Urdu questions           | Done: hands-free mic, or a Retell voice call                                                                                                                               |
| 6   | AI asks the user with a picture when it doesn't know          | Done: floor, people, who needs help, conscious, breathing, heavy bleeding, injured, trapped. For medical and accident calls the first ones are asked before the call rings |
| 7   | Check that only confirmed facts are spoken                    | Done: `composeReply`: the AI can't write a fact, tested by `npm test`                                                                                                      |
| 8   | Urgent "I can't breathe" interrupts                           | Done                                                                                                                                                                       |
| 9   | Sound recognition for a smoke alarm                           | Not started                                                                                                                                                                |
| 10  | Incident card filled in by the AI                             | Done: basic                                                                                                                                                                |
| 11  | Operator approval, status and simulated help on the map       | Done: simulated ambulance moves to the flag on both maps after approval                                                                                                    |

## What is live

Everything in the call is live. Nothing is pre-recorded.

| Part                                         | How                                                                                                                                                                    |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hearing the operator                         | Gemini hears each real audio clip. With the Retell voice, Retell turns the speech into text                                                                            |
| What the agent says                          | Planned fresh by the AI each turn; the facts in it are fixed sentences. The opening is fixed sentences only                                                            |
| The agent's voice                            | Each reply is spoken fresh when it is said: by Retell on a Retell call, otherwise by Uplift, Azure or ElevenLabs as one clip, kept in memory only, never saved to disk |
| Picture questions                            | The AI decides when to ask, and the user's phone shows them straight away                                                                                              |
| The user's screen                            | Code picks pictograms and a short Urdu line from the call's state, and the call is shown as text                                                                       |
| Urgent interruption, incident card, approval | Live                                                                                                                                                                   |

## Known limits

- **The free tier is sometimes slow.** A turn normally takes 1–3 s to write plus about 1.5 s to speak. We saw spikes to 33 s and "model overloaded" errors. Racing two models and the 8 s cutoff (then the fixed sentences) hide most of this.
- **The gate leans towards blocking.** A harmless word that isn't on the safe list gets the AI's own words dropped, so that reply sounds plainer.
- **Voice quota.** Uplift's free plan is 10 minutes in total and ElevenLabs' is 10,000 characters a month; Azure is the automatic backup.
- **Retell costs per minute.** The free credits cover roughly an hour or two of calls, so testing uses Azure. It needs a tunnel (a new address each start) or a hosted server, and only one server can take its calls at a time.
- **Retell's Urdu is not tested with a Lahori speaker yet.** Its only Urdu code is `ur-IN`.
- **Speech detection is a simple level check.** In a loud room, raise the threshold (sensitivity slider) or use headphones.
- **The map needs internet.** Tiles come from OpenStreetMap's public server. Without them the pin and coordinates still work on a blank map.
- **The ambulance is simulated.** It follows real roads for a minute and a half, from a made-up start point.
- **One call at a time.** The server keeps a single call in memory (fine for the demo).
- **Privacy.** Google's free tier may use requests to improve its products. On a Retell call the operator's voice and the spoken sentences also go through Retell. Fine for a demo with fake emergencies, not for real calls.

## Next steps

**Build order** (from the team brief; stop wherever time runs out):

1. Done: Judge asks a question and the AI answers in Urdu (live conversation)
2. Done: Pictures, confirmed summary and location (and map)
3. Done: AI asks the user when it doesn't know
4. Done: Lahore map with the flag and moving ambulance (Leaflet + OpenStreetMap) (character not done)
5. Smoke-alarm detection in the browser (MediaPipe audio classifier), spoken as "not confirmed"
6. Extras: small dashboard, special-needs picture, linking reports from the same place

**Open decisions**

- **Which voice for the demo?** Retell (`openai-Monika` in our `.env`) is the plan, with Azure as the backup. Still to do: a blind listening test with a Lahori listener, against Uplift, Azure Asad and Azure Uzma.
- **Live or fixed for the judges?** Live by default. Keep `fixed` ready in case the free tier is slow on the day.

**Ownership** (from the team brief)

| Person | Owns                                                   |
| ------ | ------------------------------------------------------ |
| A      | Urdu speech in and out (`ai/`)                         |
| B      | The agent and the confirmed-facts gate (`agent/`)      |
| C      | Backend and connecting the two phones (`server.js`)    |
| D      | Picture screens, map, character and slides (`public/`) |
