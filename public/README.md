# public: what people see

Shows the call and sends what people tap or say. **Decides nothing.** Plain scripts, no build step.

| Folder | What is inside |
|---|---|
| [`user/`](user) | The phone of the person who can't speak |
| [`operator/`](operator) | The operator's desk |
| [`shared/`](shared) | Used by both: map, pictures, colours, live updates |
| [`brand/`](brand) | The logo and the fonts (Gabarito, Manrope, Noto Nastaliq Urdu) |
| [`dashboard/`](dashboard) | Landing page and city overview. See [their section](../docs/features.md#14-landing-page-and-city-overview) |
| `demo.html` | Phone and operator side by side |

**user/**

| File | What it does |
|---|---|
| `user.html`, `user.js`, `user.css` | The page: pick, confirm the place, follow the call |
| `picture-questions.js` | The full-screen picture questions |
| `silent-mode.js`, `silent-mode.css` | The dark, silent phone for someone hiding |
| `every-screen.css` | The sizes for short, narrow and sideways phones and for tablets. Loaded last |
| `camera.js`, `camera.css` | The camera: tap to place the flag, take the photo, send it |
| `alarm.js` | Listens for a smoke alarm during the call |

**operator/**

| File | What it does |
|---|---|
| `operator.html`, `operator.js`, `operator.css` | The page: conversation, facts, map, approval |
| `operator-audio.js` | The agent's voice, and hands-free listening |
| `small-screens.css` | The desk and the crew card on a phone or in a narrow window |

**shared/**

| File | What it does |
|---|---|
| `shared.js`, `shared.css` | Live updates, colours, type |
| `motion.js`, `motion.css` | Shared timing, entrances and button feedback. Load before screen-specific scripts and styles. |
| `map.js` | The map, the pin and the ambulance |
| `pictures.js` | Draws a picture from the [picture library](pictures) by name, and fetches them all ahead |
| `icons.js` | The pictograms (Font Awesome Free, CC BY 4.0) |
| `drawings.js` | The four emergencies as road signs, made from `icons.js` |
| `rescuer.js`, `rescuer.css` | The character who plants the flag |
