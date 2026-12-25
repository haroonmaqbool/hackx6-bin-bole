<p align="center">
  <img src="docs/images/banner.png" alt="Bin Bole: get help without saying a word. Team Combobulator, HackX 6." width="100%">
</p>

Calling for help means talking. Bin Bole makes the call for people who can't.

They tap a picture. An AI speaks to the operator in Urdu, explains the emergency, and answers questions. For now the call runs between two browsers, not over a phone line. If it doesn't know something, it asks the person with more pictures. It never guesses.

## What it does

- **[Pictures, not words.](docs/features.md#1-pick-the-emergency)** Four signs to start a call, and [picture questions](docs/features.md#5-picture-questions) during it.
- **[A real conversation.](docs/features.md#3-the-spoken-call)** The operator just talks, [hands-free](docs/features.md#10-hands-free-listening-and-the-voice), and hears a warm Urdu voice.
- **[No invented facts.](docs/features.md#4-the-gate-no-invented-facts)** The AI can only state what the person tapped. Code checks every sentence before it is spoken.
- **[The right place.](docs/features.md#2-location)** GPS or a pin on the map, confirmed by the person.
- **[Updates in one tap.](docs/features.md#6-one-tap-updates)** "Not breathing properly" interrupts the call at once.
- **[Show, don't tell.](docs/features.md#13-camera)** Point the camera: a small rescuer finds the danger, marks it with her flag, and the operator sees the photo. A tap corrects her.
- **[Silent mode.](docs/features.md#8-silent-mode)** A dark, silent phone for someone hiding from danger.
- **[A hard fall.](docs/features.md#24-a-hard-fall)** The phone feels it and asks if they are all right. No answer in 30 seconds, and it calls by itself.
- **[A human decides.](docs/features.md#11-approval-and-the-ambulance)** Help is sent only when the operator approves it.

## Run it

The hosted demo is private: every call spends the team's voice and AI credits.

To work on the code you need Node 22 and your own keys: `npm install`, `cp .env.example .env`, `npm start`.

## Find your way around

```
agent/         the rules: what may be said, asked and decided
ai/            speech and language services
public/        the phone and the operator's desk
test/          safety checks, run with npm test
tools/         npm run phone: open the app on a real phone
docs/          how it all works
server.js      connects everything
road-route.js  the ambulance's way along real roads
```

[All features](docs/features.md) · [Architecture](docs/architecture.md) · [Printable diagrams](docs/print/bin-bole-architecture.pdf) · [Setup and demo](docs/setup-and-demo.md) · [Status and limits](docs/project-status.md)

## Team Combobulator

Saad Anjum, Saifullah Amjad, Muhammad Azmeer and Haroon Maqbool, for HackX 6.

<sub>Question pictures by Sergio Palao for [ARASAAC](https://arasaac.org), property of the Government of Aragón, [CC BY-NC-SA](https://creativecommons.org/licenses/by-nc-sa/4.0/), some of them changed: [details](public/pictures/README.md).</sub>

<sub>This is a prototype. It never contacts 1122 or 15: the call runs between two browsers, and the ambulance is simulated.</sub>
