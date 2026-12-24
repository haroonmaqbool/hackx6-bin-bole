# Project status

What is done, what is not, and what we know does not work well yet.

## Round 1 promises

The eleven items we promised to show:

| #   | Item                                                          | Status                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Picture-based emergency selection with visual confirmation    | Done                                                                                                                                                                                                                                     |
| 2   | Picture telling the user to get out if they can               | Done: for fire, get low, run, door                                                                                                                                                                                                       |
| 3   | Location found and confirmed on the Lahore map                | Done: GPS or a tapped pin, confirmed and correctable; operator sees GPS accuracy and whether it is confirmed                                                                                                                             |
| 4   | AI explains the emergency in spoken Urdu and says it is an AI | Done: live voice                                                                                                                                                                                                                         |
| 5   | AI understands the operator's spoken Urdu questions           | Done: hands-free mic, or a Retell voice call                                                                                                                                                                                             |
| 6   | AI asks the user with a picture when it doesn't know          | Done: floor, people, who needs help, conscious, breathing, heavy bleeding, injured, trapped, and the question book (`agent/scenarios.js`) with follow-ups. For medical and accident calls the first ones are asked before the call rings |
| 7   | Check that only confirmed facts are spoken                    | Done: `composeReply`: the AI can't write a fact, tested by `npm test`                                                                                                                                                                    |
| 8   | Urgent "I can't breathe" interrupts                           | Done                                                                                                                                                                                                                                     |
| 9   | Sound recognition for a smoke alarm                           | Done for the common 3 kHz beeping alarms: the phone listens during the call and the operator hears it as "not confirmed". Not tested with a real alarm yet                                                                               |
| 10  | Incident card filled in by the AI                             | Done: basic                                                                                                                                                                                                                              |
| 11  | Operator approval, status and simulated help on the map       | Done: simulated ambulance moves to the flag on both maps after approval                                                                                                                                                                  |

## What is live

The call is a real conversation, not a script: what is said depends on what the person tapped and what the operator asks.

| Part                                         | How                                                                                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hearing the operator                         | Azure turns the speech into text as it is spoken; a recorded clip is the backup. With the Retell voice, Retell does it                                       |
| What the agent says                          | The facts are fixed sentences. Common questions are recognised by their words; for anything else the AI plans the reply. The opening is fixed sentences only |
| The agent's voice                            | Retell on a Retell call, otherwise the chosen voice: ElevenLabs on the hosted app. A reply is one clip                                                       |
| Picture questions                            | The AI decides when to ask, and the user's phone shows them straight away                                                                                    |
| The user's screen                            | Code picks pictograms and a short Urdu line from the call's state, and the call is shown as text                                                             |
| Urgent interruption, incident card, approval | Live                                                                                                                                                         |

## Known limits

- **The AI is sometimes slow.** A reply to a common question starts in under a second. A question that needs the AI takes 1–3 s, and new words take the voice a few seconds more. On the free tier we saw spikes to 33 s and "model overloaded" errors. A backup model and the 8 s cutoff (then the fixed sentences) hide most of this.
- **The gate leans towards blocking.** A harmless word that isn't on the safe list gets the AI's own words dropped, so that reply sounds plainer.
- **Voice quota.** ElevenLabs bills per character and Uplift's free plan is 10 minutes in total. If the chosen voice fails, the operator's browser reads the line in its own voice.
- **Retell costs per minute.** The free credits cover roughly an hour or two of calls, so testing uses Azure. It needs a tunnel (a new address each start) or a hosted server, and only one server can take its calls at a time.
- **Retell's Urdu is not tested with a Lahori speaker yet.** Its only Urdu code is `ur-IN`.
- **A loud room.** Azure may pick up other people's speech as the operator's. Use headphones, and set the sensitivity slider so the AI does not hear itself.
- **The map needs internet.** Tiles come from OpenStreetMap's public server. Without them the pin and coordinates still work on a blank map.
- **The ambulance is simulated.** It follows real roads for a minute and a half, from a made-up start point.
- **One call at a time.** The server keeps a single call in memory (fine for the demo).
- **Privacy.** The operator's speech goes to Microsoft (Azure), their words to Anthropic, camera pictures to Google and the sentences to speak to ElevenLabs. Google's free tier may use requests to improve its products. On a Retell call the operator's voice and the spoken sentences also go through Retell. Fine for a demo with fake emergencies, not for real calls.

## Next steps

**Build order** (from the team brief; stop wherever time runs out):

1. Done: Judge asks a question and the AI answers in Urdu (live conversation)
2. Done: Pictures, confirmed summary and location (and map)
3. Done: AI asks the user when it doesn't know
4. Done: Lahore map with the flag and moving ambulance (Leaflet + OpenStreetMap) (character not done)
5. Done: Smoke-alarm detection in the browser (a check for the beep pattern, `public/user/alarm.js`), spoken as "not confirmed"
6. Extras: small dashboard, special-needs picture, linking reports from the same place

**Open decisions**

- **Which voice for the demo?** ElevenLabs (Faraz) on the hosted app is the plan; `azure` is the free voice for rehearsals. Still to do: a blind listening test with a Lahori listener, against Uplift, Azure Asad and Azure Uzma.
- **Live or fixed for the judges?** Live by default. Keep `fixed` ready in case the AI is slow on the day.

**Ownership** (from the team brief)

| Person | Owns                                                   |
| ------ | ------------------------------------------------------ |
| A      | Urdu speech in and out (`ai/`)                         |
| B      | The agent and the confirmed-facts gate (`agent/`)      |
| C      | Backend and connecting the two phones (`server.js`)    |
| D      | Picture screens, map, character and slides (`public/`) |
