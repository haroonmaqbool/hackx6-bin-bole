# agent: the rules

What may be said, asked and decided. **No AI and no network here**, so all of it is tested.

| File | What it does |
|---|---|
| `facts.js` | The questions, the allowed answers, and every fixed Urdu sentence |
| `pictures.js` | The names in the picture library, the only pictures a question may use |
| `call.js` | One call: what is known, what to ask next, what to say |
| `safety-gate.js` | Blocks anything the AI writes that isn't harmless small talk |
| `urgency.js` | Who is answered first when several people call at once |
| `family.js` | What the family's link shows, and when it may be sent |
| `proof.js` | Finds the tap behind each fact that was spoken, for [the Proof](../docs/features.md#24-the-proof) |
| `index.js` | Lets other files import all of the above from one place |

Features here: [location](../docs/features.md#2-location), [the gate](../docs/features.md#4-the-gate-no-invented-facts), [approval](../docs/features.md#11-approval-and-the-ambulance).
