# The Proof page: design

**Why:** judges, and later a supervisor, will ask how we know the AI does not make things up. This page answers it for the call they just heard.

**For whom:** the room at the final, now. A supervisor checking a call afterwards, later. Never the operator during a call: the desk already has what they need.

**What it shows** at `/proof`, a page of its own with no buttons and no link in the admin menu:

- the seconds from the caller's first tap until the operator began to hear what happened, with the place on the desk;
- each fact the AI spoke, beside the tap it came from, with its picture and time;
- in red, what the safety check stopped, and why;
- "Demo call", always.

It stays on the screen after the call, until another call is picked up.

**Rules**

- The demo PIN or an operator's sign-in opens it. The address alone opens nothing.
- It only reads. The server sends it what it shows and nothing else: no coordinates, photo, crew link or conversation of the operator.
- Nothing more is saved about a call. The times are kept in memory only.
- It never claims more than it checked: "every recognised fact", and lines without one are counted on the page.

**Approaches**

- **A small page of its own (picked).** Clear on a projector, and cannot get in the operator's way.
- The proof inside admin Sessions, for any past call. The real use for a supervisor, but weak on a stage. A next step.
- Both now. More than there is time to rehearse.

**Built from** `bin-bole-the-proof.patch`, without its buttons, test results, admin link and load-test tool. The matching moves from the page to `agent/proof.js`, so the page gets less data and the times do not depend on when it was opened.

**Steps:** matching and its tests; the server's feed, times and address, with access tests; the page; docs; one whole call in a browser.
