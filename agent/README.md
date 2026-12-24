# agent: the rules

What may be said, asked and decided. **No AI and no network here**, so all of it is tested.

| File | What it does |
|---|---|
| `facts.js` | The questions, the allowed answers, and every fixed Urdu sentence |
| `pictures.js` | The names in the picture library, the only pictures a question may use |
| `scenarios.js` | The question book: more questions with their pictures, and what each answer leads to |
| `next.js` | What to ask next, from the book: the desk's suggestions, and follow-ups without the AI |
| `manner.js` | How it is said: varied wording, a kind word where it fits, and the feeling in the voice |
| `call.js` | One call: what is known, what to ask next, what to say |
| `safety-gate.js` | Blocks anything the AI writes that isn't harmless small talk |
| `index.js` | Lets other files import all of the above from one place |

Features here: [location](../docs/features.md#2-location), [the gate](../docs/features.md#4-the-gate-no-invented-facts), [approval](../docs/features.md#11-approval-and-the-ambulance).
