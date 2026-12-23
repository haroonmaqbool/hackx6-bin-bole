# public: the two pages

Shows the call and sends what people tap or say. **Decides nothing.** Plain scripts, no build step.

**The user's phone**

| File | What it does |
|---|---|
| `user.html`, `user.js`, `user.css` | The page: pick, confirm the place, follow the call |
| `picture-questions.js` | The full-screen picture questions |
| `silent-mode.js`, `silent-mode.css` | The dark, silent phone for someone hiding |
| `camera.js`, `camera.css` | The camera: tap to place the flag, take the photo, send it |

**The operator's desk**

| File | What it does |
|---|---|
| `operator.html`, `operator.js`, `operator.css` | The page: conversation, facts, map, approval |
| `operator-audio.js` | The agent's voice, and hands-free listening |

**Used by both**

| File | What it does |
|---|---|
| `shared.js`, `shared.css` | Live updates, colours, type |
| `map.js` | The map, the pin and the ambulance |
| `icons.js` | The pictograms (Font Awesome Free, CC BY 4.0) |
| `rescuer.js`, `rescuer.css` | The character who plants the flag |
| `demo.html` | Phone and operator side by side |

**`dashboard/`** is a second design of these pages, with a landing page and a city overview. See [Dashboard](../docs/features.md#14-dashboard).
