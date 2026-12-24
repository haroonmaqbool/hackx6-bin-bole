# ai: the outside services

Talks to Gemini, Azure, Uplift and Claude. **Decides nothing:** what it returns goes through `agent/`.

| File | What it does |
|---|---|
| `prompts.js` | Every instruction given to the AI, and its tone |
| `live-mode.js` | Normal mode: hears the operator and plans the reply |
| `fixed-mode.js` | Backup mode: only sorts the question into a topic |
| `photo.js` | Looks at a photo and picks which questions to ask |
| `second-look.js` | Catches the AI's known slips before anything is said |
| `offline.js` | When the AI cannot be reached: what the operator said, from word lists |
| `voice.js` | Urdu speech: Uplift, then Azure, then Gemini |
| `gemini.js` | The request to Gemini, and the race between two models |
| `claude.js` | Optional and paid: Claude for the backup mode |

Features here: [the spoken call](../docs/features.md#3-the-spoken-call), [the voice](../docs/features.md#10-hands-free-listening-and-the-voice).
