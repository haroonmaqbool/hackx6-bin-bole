<p align="center">
  <img src="docs/images/banner.png" alt="Bin Bole: get help without saying a word. Team Combobulator, HackX 6." width="100%">
</p>

Calling for help means talking. Bin Bole makes the call for people who can't.

They tap a picture. An AI phones the operator, explains the emergency in spoken Urdu, and answers questions. If it doesn't know something, it asks the person with more pictures. It never guesses.

<p align="center">
  <img src="docs/images/user-phone.png" alt="The phone: choosing an emergency, during a call, a picture question, and silent mode" width="100%">
</p>

## What it does

- **[Pictures, not words.](docs/features.md#1-pick-the-emergency)** Four signs to start a call, and [picture questions](docs/features.md#5-picture-questions) during it.
- **[A real conversation.](docs/features.md#3-the-spoken-call)** The operator just talks, [hands-free](docs/features.md#10-hands-free-listening-and-the-voice), and hears a warm Urdu voice.
- **[No invented facts.](docs/features.md#4-the-gate-no-invented-facts)** The AI can only state what the person tapped. Code checks every sentence before it is spoken.
- **[The right place.](docs/features.md#2-location)** GPS or a pin on the map, confirmed by the person.
- **[Updates in one tap.](docs/features.md#6-one-tap-updates)** "Not breathing properly" interrupts the call at once.
- **[Silent mode.](docs/features.md#8-silent-mode)** A dark, silent phone for someone hiding from danger.
- **[A human decides.](docs/features.md#11-approval-and-the-ambulance)** Help is sent only when the operator approves it.

<p align="center">
  <img src="docs/images/operator-desk.png" alt="The operator's desk: conversation, facts, map and approval" width="100%">
</p>

## Run it

Needs Node 22 and a free [Gemini key](https://aistudio.google.com/apikey).

```sh
npm install
cp .env.example .env      # add your keys
npm start
```

Open http://localhost:3000/demo.html for the phone and the operator side by side.

## Find your way around

```
agent/      the rules: what may be said, asked and decided
ai/         speech and language services
public/     the phone and the operator's desk
test/       safety checks, run with npm test
docs/       how it all works
server.js   connects everything
```

[All features](docs/features.md) · [Architecture](docs/architecture.md) · [Setup and demo](docs/setup-and-demo.md) · [Status and limits](docs/project-status.md)

## Team Combobulator

Saad Anjum, Saifullah Amjad, Muhammad Azmeer and Haroon Maqbool, for HackX 6.

<sub>This is a prototype. It never contacts 1122 or 15: the call runs between two browsers, and the ambulance is simulated.</sub>
