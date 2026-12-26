# Features

What each feature does, why it exists, and which files to open to change it.

New here? Read [One call, start to finish](#one-call-start-to-finish) first, then only the feature you need.

| #   | Feature                                                                      | Main file                                                          |
| --- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | [Pick the emergency](#1-pick-the-emergency)                                  | `public/user/user.js`                                              |
| 2   | [Location](#2-location)                                                      | `agent/call.js`, `public/shared/map.js`                            |
| 3   | [The spoken call](#3-the-spoken-call)                                        | `ai/live-mode.js`                                                  |
| 4   | [The gate: no invented facts](#4-the-gate-no-invented-facts)                 | `agent/safety-gate.js`                                             |
| 5   | [Picture questions](#5-picture-questions)                                    | `public/user/picture-questions.js`                                 |
| 6   | [One-tap updates](#6-one-tap-updates)                                        | `public/user/user.js`                                              |
| 7   | [Guidance and the call as text](#7-guidance-and-the-call-as-text)            | `agent/call.js`, `public/user/user.js`                             |
| 8   | [Silent mode](#8-silent-mode)                                                | `public/user/silent-mode.js`                                       |
| 9   | [The operator's desk](#9-the-operators-desk)                                 | `public/operator/operator.js`                                      |
| 10  | [Hands-free listening and the voice](#10-hands-free-listening-and-the-voice) | `public/operator/operator-audio.js`, `ai/voice.js`, `retell.js`    |
| 11  | [Approval and the ambulance](#11-approval-and-the-ambulance)                 | `agent/call.js`                                                    |
| 12  | [When something fails](#12-when-something-fails)                             | several                                                            |
| 13  | [Camera](#13-camera)                                                         | `public/user/camera.js`, `public/shared/rescuer.js`, `ai/photo.js` |
| 14  | [Landing page and city overview](#14-landing-page-and-city-overview)         | `public/dashboard/`                                                |
| 15  | [The operator's instructions](#15-the-operators-instructions)                | `agent/call.js`, `public/shared/operator-message.js`               |
| 16  | [Noise is not speech](#16-noise-is-not-speech)                               | `ai/prompts.js`                                                    |
| 17  | [Smoke alarm](#17-smoke-alarm)                                               | `public/user/alarm.js`                                             |
| 25  | [A hard fall](#25-a-hard-fall)                                               | `public/user/fall.js`                                              |

## 13. Camera

**What the user sees:** a wide "send a photo" button above the news buttons, in the same place for the whole call. Medical and accident calls always have it. A fire has it only once the person says they are trapped (before that they should be getting out), and a danger call never has it. They point the phone, and that is all: **nobody in panic has to mark a place, press the shutter and press send.** As soon as the AI sees something wrong (a person lying down, blood, fire, smoke or a crashed vehicle), the camera keeps that very picture as the photo, with a box around it, and sends it by itself about five seconds later. The send button keeps time with the guide: it fills slowly while she walks in, and the rest once her flag stands and the marked place is lit up, with the rest of the photo darker. A photo taken with the shutter goes the same way: it waits up to seven seconds for the AI to find the place, so that she can come. The tick sends it at once. "Take it again" or the cross stops it. A small guide in green and white comes to the most serious box by herself: she walks in with a worried face, plants her flag on its edge, and walks away. The flag stays. She does not wave or smile here: someone may be hurt. Nobody has to tap. A tap on any box or spot moves the flag exactly there, and the user's own place always wins. Close to the top of the picture there is no room for her, so the flag comes alone. A tap also starts that time again. If the camera finds nothing in two looks, or the AI cannot look, it asks for a tap and keeps looking, and a photo can also go without a flag. The set pictures wait while the camera is open; only what the operator asks may cover it. The round button takes a photo by hand, and that one sends itself after three seconds too: someone in panic presses it and believes that is all. Someone who presses the tick before the AI has answered loses nothing: the photo goes at once, the server lets the AI look at it, and the place is marked on the operator's screen a few seconds later (`markPhoto` in `agent/call.js`). After "take it again" the camera no longer takes photos by itself, since it chose the wrong moment once; boxes and flag then stay on their spot of the scene as the phone moves (`public/user/steady.js`). With reduced motion, the flag and outline appear at once.

**What the operator sees:** the photo beside the map, with the marked area bright and the rest darker. Clicking it makes it larger. When both models see the same thing on that photo, it also shows what it looks like and a percentage, always with "Not confirmed". The percentage is how sure the second model is, not how often it is right.

**What the operator hears:** "They sent a photo, it is on your screen. The flag shows where help is needed." If the camera placed the flag and the second model did not confirm it: "The camera marked a place in it. This is the camera's guess, not confirmed." Without a flag: "They did not mark a place in it." When both models agree: "They have also sent a photo, it is on your screen. Look at the left of their photo" (or middle, or right), what it looks like there, and "This is the camera's guess, not confirmed."

**What the crew sees:** the photo on the crew card with the same marked area as on the desk, and whether the caller or the camera marked it.

**Why:** some things are quicker to show than to answer. HackX's own example, Mamdani, uses a phone camera and a small character in the same way.

**How it works:**

- The boxes are a hint for the eye. What the camera seems to see is told like the smoke alarm: in fixed sentences (`PHOTO_SHOWS` in `agent/facts.js`), always as a guess, and only if both models saw it on the photo that was sent. It never becomes a fact and never fills in the incident card.
- **Two models must agree before the operator hears what a box shows.** Claude draws the boxes (Gemini when Claude is slow or fails, or without a Claude key), and the guide goes to the first one at once. A ready-made vision transformer (CLIP ViT-B/32, not trained by us) then looks closely at each box, on the phone. It must see the same kind of thing and be at least 60% sure. Fire and smoke count as the same, and their scores are added. If it is surer of another box while the guide is still walking, she goes there; a planted flag does not move. If it is unsure, slow or not loaded, the operator hears only that the camera marked a place, as a guess.
- The vision transformer is about 90 MB. It loads only in a call that may use the camera, and not when the browser reports a data-saving connection or one under 1.5 megabits a second (an iPhone reports neither). If it is still loading when the boxes appear, it looks again once it is ready.
- **Measured on a laptop:** we set 139 photos small into a phone-shaped picture of another scene and gave the second model the exact box. It was right on 48 of 49 emergencies, with a wrong flag on 0 of 90 ordinary scenes. That is not 100% in real life: the way of looking was chosen on these same photos, real boxes are less exact, the people lying down look computer-made, and blood was only 6 photos. Not measured on an iPhone yet.
- The same look at the photo also picks up to two picture questions that it raises. Before the pickup they go to the phone; after it the operator gets them as suggestions.
- **Why the photo is the picture the AI looked at:** the answer takes one to two seconds, and by then a shaking hand has moved on. Before, the box was drawn on the moving picture and hidden whenever the scene could not be followed, so the camera seemed to see nothing. On its own picture the box always fits.
- It stops looking as soon as it finds something. After "take it again" it looks again only when the scene could not be followed for four seconds. It looks at most twelve times each time the camera opens. The models that draw the boxes are ready-made ones from Google, not trained by us. If they fail, the camera works without boxes.
- **The AI's quota is saved, so that it is there when it is needed** (`ai/photo.js`, `lookAround` in `camera.js`):
  - One look gives the boxes and the questions. A photo that the live camera has already looked at is not looked at again.
  - After a look without a find the phone waits 2, 3, 5, then 8 seconds. It waits for a steady hand, and looks at an unchanged scene only every 8 seconds.
  - All phones together stay under `CAMERA_PER_MINUTE` requests a minute to each model (10, set it below Google's own limit). The live camera may use 70% of it: the rest is for photos that were sent.
  - A model that says its quota is used up is left alone for at least 30 seconds. The phone is told that the AI could not look, which is not the same as finding nothing.
  - Claude looks first. Gemini joins after three seconds, or at once when Claude fails, and the first answer counts. The limits a minute are Gemini's. If nobody can look, the operator still gets the photo, without a mark.
- **In the dark** the phone's own lamp goes on, where the browser may use it, and stays on until the camera closes.
- **If a phone call or another app takes the camera away**, it opens again by itself when the person is back.
- The button is hidden for Danger, and for Fire unless the person is trapped. Nobody should stop to take photos while escaping or hiding.
- **Privacy:** while the camera is open, a few small pictures go to Anthropic (Claude) to find the boxes, and to Google's Gemini service when Claude is slow or fails. The same for a photo that was sent. They are not kept. The operator sees nothing before the photo is sent, by the tick or when the button is full. The sent photo stays in memory only. It goes when the call ends. If help was approved, the crew's link alone keeps it for up to 30 more minutes, because the operator often ends the call while the crew is still driving; pressing that help arrived deletes it at once, and so does a server restart. Use only staged scenes in the demo.
- Without a camera or permission, it opens the phone's own camera app.

**Change it:** how sure the second model must be is `SURE` in `public/user/sight.js`; who may take a photo is `mayPhotograph` in `agent/call.js`; what the AI looks for, and which questions it may raise, is `FIND_PROMPT` in `ai/prompts.js`; the character is `public/shared/rescuer.js`.

## 14. Landing page and city overview

| Page                | Address                 |
| ------------------- | ----------------------- |
| Landing page        | `/` or `/home`          |
| Start of the demo   | `/launch.html`          |
| Caller's phone      | `/user.html`            |
| Caller and operator | `/dashboard/`           |
| City overview       | `/dashboard/admin.html` |

**The landing page** is one example call: tap the phone, hear the Urdu, approve the help, and the ambulance drives in along real Lahore roads. The roads are `lahore.js`, from OpenStreetMap. The `screen-*.webp` pictures are captures of the app: take new ones when a screen changes.

**The start of the demo:** "Try the full demo" asks for the PIN on the same phone, which then opens out into a code to scan. When a real phone has opened the caller's app, the ambulance drives in and the operator desk opens. The page is `launch.html`, `launch.css` and `launch.js`.

**The PIN** (`pin.js`, set with `DEMO_PIN`) is checked by the server on every request, so nothing that costs credits works without it. The browser that typed it may open everything, without the operator's sign-in. A phone that scanned the code gets the caller's app only, for 12 hours. Each code works for 10 minutes at most. After five wrong PINs or passwords there is a wait, which doubles with each further mistake (`guesses.js`).

**Who may open what** is one list, `access.js`: anyone, a caller's phone, the host or an operator, or only an operator with an account. An address that is not in it does not exist, and the server does not start if a route is missing from it. Another website cannot press a button here or show a page in a frame. One visitor cannot use up the demo: there are limits on open calls, requests, photos checked by the AI and place lookups (`MOST_...` in `server.js`).

**One design:** the demo uses the same phone and operator pages as everywhere else.

**City overview:** for whoever runs the service. Each menu item is a screen of its own:

- **Overview:** everything below on one page.
- **Reports:** how many calls came in, how fast they were answered, and which emergencies they were.
- **Map:** where they happened. Calls close together share one numbered mark. Click the mark to zoom in, or the map to see it full size.
- **Sessions:** the list of calls. It can be filtered and saved as a CSV file.

- **Operators:** the accounts that may sign in. Add one with an email and a password, and it works at once; a removed one is signed out at once.

It opens on the real calls, the latest 100. "Sample data" shows made-up ones, labelled as such. Opening a session shows what the caller told and what was said. Places are rounded to about 1 km.

It shows every call, so the demo PIN does not open it: it needs an operator's own sign-in. Where no accounts are set up, such as on a laptop, the PIN is enough.

**Change it:** `public/dashboard/admin.js` and `admin.css`.

## 15. The operator's instructions

**What the user sees:** when the operator says something like "tell them to come outside", those exact words fill the phone in large text, with one big green tick.

**What the operator hears:** "Your words are on their phone. I will tell you when they have seen them." Then, after the tick: "They have seen your message."

**Why:** in our first real call the agent answered "thank you" to an instruction, and the person never learned about it.

**How it works:** the AI only recognises that it is an instruction. Its words are shown as heard, never reworded or translated. "Seen" is only said after a tap. If a second instruction comes before the tick, both are shown. In Danger the screen stays dark and the phone does not vibrate.

**Change it:** `passOn` and `readMessage` in `agent/call.js`; the screen is `public/shared/operator-message.js`.

## 16. Noise is not speech

**What it does:** noise starts no turn. Azure passes on only words it recognised. When a recorded clip is used instead, the AI first decides whether it holds a human voice: noise gets no answer, and a voice it cannot make out gets "please repeat".

**Why:** in a small test with beeps, hiss and hum, the AI heard full sentences in six recorded clips out of six. After this change, in none.

**Change it:** `LISTEN` in `ai/prompts.js`.

## 17. Smoke alarm

**What the operator hears:** "Their phone hears what sounds like an alarm. This is not confirmed."

**Why:** a deaf person can't hear a smoke alarm, and the operator should know about it.

**How it works:** when the call starts, the phone asks for the microphone and listens for the repeating beeps of a common smoke or carbon monoxide alarm. The sound is checked on the phone and never sent anywhere. It is told once, always as unconfirmed, and then the microphone is let go. Without permission the call goes on as usual. In Danger it never listens, because a permission question could give someone away.

**Limits:** other beepers near 3 kHz, such as an oven timer, sound the same to it. It does not know low-pitched (520 Hz) alarms. Not tested with a real alarm yet.

**Change it:** the pattern is in `public/user/alarm.js`; when it listens is `startListening` in `public/user/user.js`; the sentence is `LINES.alarm` in `agent/facts.js`.

## 18. Operator sign-in and saved calls

**What the operator sees:** a sign-in page before the desk, the crew card and the city dashboard. **Settings → Sign out** on the desk.

**Why:** only staff should hear a call or decide on help. The person calling never signs in. In a demo, the [PIN](#14-landing-page-and-city-overview) opens the same pages without an account, except the accounts themselves and the details of calls.

**The accounts:** each operator has their own, so a call records who accepted it. A call accepted with only the demo PIN has no operator name.

**How it works:** Supabase checks the email and password once; then the server's own signed cookie keeps the operator signed in for 12 hours, also across a deploy. Sign-ups are off: an operator adds another on the city dashboard (**Operators**), or invites them by email from Supabase (**Authentication → Users → Invite user**). When the operator ends a call it is saved to the `calls` table: the emergency, a place rounded to about 1 km, the confirmed facts, the call's log and who accepted it. The city dashboard's history comes back from there after a restart. Only the server reads or writes the table.

**Limits:** without the three Supabase settings (a laptop run, the tests) nobody has to sign in and nothing is saved. A call that ends because the phone left is not saved, only one the operator ends.

**Change it:** sign-in is `auth.js` and the page `public/operator/login.html`; who may open each address is one list in `access.js`; saving is `db.js`; the table is `db/schema.sql`.

## 19. Questions that fit the call

**The operator leads, the AI only suggests.** Until the pickup the person answers the set pictures for their emergency, so the call starts with facts. From then on nothing appears on their phone that the operator did not ask, except the picture they were already looking at.

**What the operator sees:** up to four questions as buttons above the question box ("You could ask"): first the set ones that are still open, such as breathing or bleeding, then the AI's ideas for exactly this situation. A robbery: is there a weapon, how many robbers. A road crash: is fuel leaking. One press puts the question on the phone with its pictures. The AI may not take for granted what nobody tapped.

**What the user sees:** only questions someone is waiting for, with pictures and answer buttons made for them.

**What the operator hears:** every answer, as it comes in. Anything they ask reaches the phone with pictures and answer buttons made for that question, and several things asked in one breath all go out. Nothing is asked twice: an answer already given is told again, also when the operator words the question differently, and a question still on the phone stays there when the operator repeats it.

**Why:** a fixed list can't cover every emergency, and an operator who has to ask twice loses time. The AI used to ask its own questions by itself. That kept a frightened person busy, took over the operator's call, and sometimes asked about things nobody had said.

**How it works:**

- **Ready questions** (`QUESTIONS` in `agent/facts.js`) have their own pictures and one fixed Urdu sentence for each answer. Some belong to one emergency only (`ONLY_IN`).
- **Suggestions:** whenever something new is known and nobody is waiting for an answer, Claude reads the call so far and thinks of up to three next questions, ready ones or its own (`followUps` in `ai/claude.js`, `FOLLOW_UP_PROMPT` in `ai/prompts.js`). Code checks each one: a single short Urdu question, picture answers with labels of one or two words (`planQuestions`, `cleanQuestion`, `cleanShow` in `agent/call.js`). `suggestions` decides what the operator sees, and drops an idea when an answer it was based on is corrected. `takeSuggestion` puts the pressed one on the phone, without another look by the AI.
- **What is spoken:** never the AI's reading of an answer. The operator hears the question exactly as the person saw it and the button they pressed (`ANSWERED` in `agent/facts.js`).
- **Memory:** each answer on a screen of words is kept with its question (`state.answers`). The AI sees the list on every turn and points to an answer by its number (`recall`); code speaks it. Answers given while the phone rang are told in the opening. The operator's card and the crew card show them too.
- **The operator always comes first:** their question or instruction takes the screen from the AI's question, and the AI then plans again with the new answer.

**Limits:** the person cannot type, so a name, a phone number or an exact age cannot be asked: the operator is told so. One screen of the AI's own per operator turn: of two such questions asked at once, the second must be asked again. Without a Claude key only the set questions are suggested.

**Change it:** how many questions is `MOST_EXTRA` and `MOST_PLANNED` in `agent/call.js`; what a dispatcher asks is the guide at the end of `FOLLOW_UP_PROMPT`.

## 20. Talking to the agent

**What the operator hears:** when they talk to the agent itself, it answers like a person on the line would. "Who is this? Which AI?" gets its name and whose voice it is. "Is this a prank?", "why doesn't the patient speak?", "how do you know?", "hello, can you hear me?", "hold on" and "tell me everything again" each get their own answer. What is meant for the caller ("don't be afraid, we are coming", "the police will be there in ten minutes") goes on their phone in the operator's words.

**Why:** an operator who doubts the call, or hears the same stiff line twice, loses time and trust.

**How it works:**

- The answers are set lines (`SAY` in `agent/facts.js`). The AI only picks one by name (`say` in its plan), so each is true of every call and can't carry an invented fact. `summary` makes code say every confirmed fact.
- The commonest ones (a greeting, "who is this?", "hold on", thanks) are recognised by their words and answered without asking the AI (`quickSay` in `ai/quick.js`).
- The voice rises and falls: urgent, firm, pleading, worried, gentle or relieved (`moodOf` in `agent/manner.js`). Urgent news is never on one height: "listen now" is high, the fact after it is low and firm, and the plea is highest. ElevenLabs gets the feeling as a direction it does not read aloud (`DIRECTION` in `ai/voice.js`), Azure as pitch, loudness and pace. Every other fact is said by a plainer, clearer model: the one that acts blurs words such as "medical" and "location" in Urdu. Only the tone changes, never the words, and it never says how the person feels.
- Every set line is short, so the operator is not kept waiting for the end of a sentence. The voice service ignores a speed setting for Urdu, so the operator's browser sets the pace (`paceOf` in `public/operator/operator-audio.js`): urgent news 12% faster, ordinary news as recorded, and a little faster when much is waiting.

**Change it:** the wording is `SAY` and `LINES` in `agent/facts.js`; when each is used is the `say` list in `ROLE` (`ai/prompts.js`).

## 21. Who is answered first

**What the operator sees:** everyone who is calling, the most urgent first. Each has a level and the reason for it: "Critical, Not breathing normally". When a call ends, the most urgent one rings next. Until a call is picked up the operator may choose anyone.

**Why:** the oldest call is not always the one that can't wait.

**How it works:** fixed rules on what each person tapped, with no AI, so the same answers always give the same order.

| Level       | When                                                                                                                                                             |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Critical    | Not breathing normally or drowning (these two first); not conscious, heavy bleeding, trapped in a fire or a collapsed building, attacker near, or a gun or knife |
| Urgent      | Everything else, also when questions were not answered                                                                                                           |
| Less urgent | Only when the answers say so: awake, breathing and not bleeding; nobody hurt or trapped; or in a safe place with the attacker gone                               |

- Of two alike, the one who waited longer goes first. After five minutes a less urgent call counts as urgent, so nobody is passed over for ever. A long wait never goes before a critical call.
- An unanswered question never makes a call less urgent: the person may be unable to answer. Nor does good news once "danger" was changed to something else.
- What the camera or the microphone guesses changes nothing.
- A new call never replaces the one ringing on the desk, so Accept always answers the call it was pressed for.

**Limits:** the rules are ours, not an official triage scale, and no dispatcher has checked them yet.

**Change it:** `CRITICAL`, `CALM` and `LONG_WAIT_MS` in `agent/urgency.js`.

## 21b. Several operators

**What the operators see:** the calls nobody has taken, on every free desk, and at the top who else is on duty and what they are on. The first to press **Accept** gets the call. The other one is told "sana@example.com has taken that call" and sees the next caller.

**Why:** a second caller should not wait while another operator is free.

**How it works:**

- An operator's account is their desk, so two pages of one account show the same call. Two operators need two accounts.
- Only the desk that has a call hears it, and only that desk can ask, approve or end it.
- If an operator disappears for 15 seconds (closed page, signed out) and someone else is on duty, the call goes back in the line, before callers nobody has answered. The next operator hears everything from the beginning. A laptop that froze or lost its signal is noticed after 90 seconds.
- Help that was approved stays approved when the call changes hands.
- With nobody else on duty the call waits for its operator, as before.

**Without accounts** (a laptop, or the demo PIN) everyone shares one desk. For a second one, open `/operator.html?desk=2` in another browser or on another laptop. `?desk=` goes back to the shared one.

**Limits:** no hold and no transfer to a chosen colleague. Voice and mode are shared by all desks. Retell carries one desk's call at a time; the others get the built-in voice.

**Change it:** `desks.js`; the times are `DESK_GONE_MS` and `DESK_SILENT_MS` (milliseconds).

## 22. Tell my family

**What the user sees:** once help is approved, a white button with a family on it. It opens the phone's own share menu with the message already written: they pick a person or a chat and send it. When someone opens the link, the button gets a tick and says "the message was opened". Under it is a box to tick, "send my place too", which is empty at the start of every call.

**What the family sees:** a page with one road on it, from "approved" through "on the way" to "arrived", the ambulance where it is now, about how many minutes are left, and "send a message, don't call".

**Why:** someone who can't speak can't phone home either, and can't know whether anyone at home knows.

**How it works:**

- The link has a long random key of its own. It opens this one page and nothing else, and goes on working after the call, until the server restarts.
- It never says what happened or what was answered: a chat message is easily passed on.
- **It says where only when the person ticks "send my place too".** The message then has one more line, a map link to the exact place their phone gave. The box is empty by default and for every new call, because the message can be passed on and their place is theirs to give. The box is only there when the phone knows the place. The family's page never shows the place, ticked or not.
- **Never in danger from a person.** The attacker may be family. If a call turns into that after the link was sent, the page only says that help is not confirmed. The same when "danger" was changed to something else: the attacker may have changed it.
- "Arrived" is only ever the operator's word (**Resolved**), not the simulated ambulance's.
- We never see whom they choose: the phone's share menu does the sending. A browser without one, or an address without https, opens WhatsApp instead.
- The message and the page say that this is a demo, so that a real family is not frightened. The line is in `public/user/family-message.js` and `public/user/family.html`.

**Limits:** the person must press it themselves, so it does not help someone unconscious. While they are in the chat app a phone may pause our page, and the operator may then hear that the phone is disconnected until they come back.

**Change it:** who may send it and what it shows is `agent/family.js`; the button is `renderFamily` in `public/user/user.js`; the page is `public/user/family.html`.

## 23. A wrong tap

**What the user sees:** the last thing they pressed stays at the top of the screen as its picture, with a "change" button, until the call ends. One tap opens that question again with their old answer outlined, and the next tap puts it right. The button beside it shows every answer so far, the emergency itself included. Nothing asks "are you sure?".

**What the operator hears:** one sentence, the truth first: "I am correcting what I said. The person is unconscious. Earlier it was told that the person is conscious; that is not right." If the operator never heard the old answer, only the new one is said. The desk and the crew card show the new answer with "Changed. Was: …" under it.

**After help was approved** it starts with "Please listen now. After help was approved, one thing has changed", and a red box stays on the desk until the operator presses **Crew told**. The crew card shows it at the top.

**Why:** a shaking hand hits the wrong picture, and a question on every tap would slow down everyone else. Those become automatic too: people press "yes" without reading ([Nielsen Norman Group](https://www.nngroup.com/articles/confirmation-dialog/)). A way back that is always there costs nothing until it is needed.

**How it works:**

- **Only the person changes an answer.** The AI never corrects or guesses one.
- **A mistake and news are not the same.** Changed on this screen, the old answer was wrong. A news button pressed later ("unconscious" after "conscious") may mean that things got worse, so it is told without "that is not right".
- **Back and forth is told once.** Both screens change at once, but the voice waits 1.2 seconds, and longer each time the same answer changes. Someone who ends where they began is not mentioned at all (`answerChanged` in `server.js`).
- **What was heard counts, not what was sent:** the desk reports each line as it starts to play (`POST /told`).
- **Another emergency** sets aside the facts that only fit the old one, such as the kind of accident, and brings them back if the person returns to it. The AI plans its questions again.
- **Danger stays careful.** If danger is changed to something else, the phone stays dark and silent, and the operator is still told not to call back. They hear that the answer was changed, not that the first one was wrong: someone else may have the phone.
- Questions wait while an answer is being changed, and the desk shows "Changing an earlier answer". The screen closes by itself after 15 seconds without a tap.

**Limits:** nobody can cancel the call from the phone, not even someone who opened the app by accident. The operator decides, because a cancel button would also serve an attacker. The phone does not notice a wrong tap by itself: the person has to see it.

**Change it:** the bar and the list are `public/user/my-answers.js`; the sentences are `CHANGED` in `agent/facts.js`; the waiting time is `SETTLE_MS` in `server.js`.

## 24. The Proof

**What the room sees:** `/proof`, a page of its own for the projector. Each fact the AI spoke is shown beside the tap it came from, with its picture and time. What the safety check stopped is red, with the reason. On the left is the time until the operator was told what happened and had the place.

**Why:** "the AI does not invent facts" is easy to say. Here anyone can check it for the call they just heard. Later it is the view for a supervisor who has to look into a call. It is not for the operator, who has the facts on the desk already.

**How it works:**

- Nothing to press. It follows the call on the desk, and keeps the last one on the screen until another is picked up.
- The demo PIN or an operator's sign-in opens it. It only reads, and gets only what it shows: no coordinates, photo or crew link.
- For each fact, code looks for that same answer in the call's own log (`agent/proof.js`). One without a tap is shown as "No tap found" and the heading changes. A place from the phone's GPS is called that, not a tap.
- **The clock** starts when the phone's call reaches the server. It stops when the desk begins to play the sentence that names the emergency (`POST /told`) and has the place.

**Limits:** it checks the facts that code recognises in a sentence. Lines without one are counted at the bottom, not judged. It shows one call, and a restart forgets it.

**Change it:** the matching is `agent/proof.js`, the page `public/dashboard/proof.js` and `proof.css`.

## 25. A hard fall

**What the user sees:** if the phone feels a hard fall while the app is open, a dark screen asks "did you fall?" with a picture, a count from 30, and two large buttons: "I'm fine" and "I need help". The phone buzzes every second. "I'm fine" closes it. "I need help" opens the four emergencies as usual. If nobody touches the phone for 30 seconds, it calls by itself.

**What the operator hears:** on a call the phone placed itself: "This call was placed by their phone. It felt a jolt like a hard fall, and nobody touched the phone for thirty seconds. This is not confirmed." Never "a medical emergency": nobody tapped that. The desk shows **Hard fall, felt by the phone**, and so does the crew card. During a call the person started, or just before it: "Their phone felt a jolt like a hard fall. This is not confirmed." Told once.

**Why:** someone who can't speak can't shout for help either, and someone who has fallen may not reach the phone at all. Phones from Apple and Google do the same for falls and crashes.

**How it works:**

- **The knock, then stillness** (`makeFallDetector` in `public/user/fall.js`): a hard knock (2.5 g), or a softer stop (1.3 g) just after the phone went down fast for 0.15 seconds, then about 2 seconds of lying still. Moving the phone quickly from the head down to the chest and holding it there is felt the same way, which is how to show it without dropping a phone. Walking, running, putting the phone down and catching it again are not falls (`test/fall.test.js`).
- **What happened is asked, not assumed.** The phone's call runs as a medical one, so its news buttons fit someone who fell (breathing, conscious, bleeding), but that kind is never spoken, shown on the desk or offered as a question (`kindUnknown` in `agent/call.js`). The phone asks "what happened?" with the four emergencies; unanswered, it asks again and the silence counts. What they tap is told as news, not as a correction.
- **Where:** the phone starts looking for GPS the moment it feels the fall, so the call has an unconfirmed place.
- **iPhone:** a page feels motion only after the person says yes, and it may ask only after a tap. So the first tap anywhere asks, and if they said no, a small "warn me if I fall" button stays on the first screen. Other phones feel falls from the start.
- The screen is kept awake during the count: a screen that sleeps would stop the count, and the call with it.
- If they had already tapped an emergency and were confirming the place, that call goes after the count, and it says the phone felt a fall.
- In a call it never covers the screen: the operator leads. A note at the top says for five seconds that the phone felt a jolt and the operator has been told. A Danger call stays dark, with no note.

**Limits:** only while the app is open and the screen is on: a web page can't watch in the background. A phone slammed on a table and left there feels the same as a fall, which is what the 30 seconds are for. Before the fall the screen sleeps as usual, and then nothing is felt. The phone asks to share the place as the page opens, because after a fall nobody may be able to say yes; if they said no, the call goes without it. An iPhone can't buzz from a web page, so its count is silent. The numbers are not yet tuned on a real phone: they are at the top of `fall.js`, and `user.html?motion` shows what the phone feels while you tune them.

**Change it:** the numbers are at the top of `public/user/fall.js`; the 30 seconds are `FALL_WAIT_MS` in `public/user/user.js` (and "thirty" in `LINES.fallAuto`); the sentences are `LINES.fall`, `LINES.fallAuto` and `LINES.kindUnknown` in `agent/facts.js`.

## How files are named

- **The name says what is inside**, in lowercase with hyphens: `safety-gate.js`, `picture-questions.js`.
- **Files that belong together share a name:** `user.html`, `user.js` and `user.css`.
- **`shared`** means both pages use it.
- **A test is named after what it tests:** `safety-gate.js` is tested by `safety-gate.test.js`.

## One call, start to finish

1. The user taps an emergency and confirms the place on the map.
2. For medical and accident calls, the phone first asks the opening picture questions. The call "rings" at the operator's desk once they are answered or skipped, at once on a life-threatening answer, and after 30 seconds at the latest. Fire and danger ring straight away.
3. The operator accepts. The agent greets, says it is an AI, then what happened, where, and everything tapped so far, and asks for help.
4. The operator asks something, by voice or typing.
5. If the user has tapped the answer, the agent says it. If not, the question appears on the phone as pictures.
6. The user taps. The agent tells the operator.
7. The operator approves help, and both maps show it on the way.

Each step sends the whole call to both pages again, so they always show the same thing.

---

## 1. Pick the emergency

**What the user sees:** four road signs across the whole screen: fire, medical, accident, danger.

**Why:** in a panic, or for someone who can't read, one picture must be enough. Each colour keeps its meaning through the whole call.

**How it works:** a tap opens the map to confirm. Nothing is sent until the user presses the tick.

**Change it:** the list is `EMERGENCIES` in `agent/facts.js`; the labels are `KINDS` in `public/user/user.js`; the colours are in `public/shared/shared.css`.

## 2. Location

**What the user sees:** a map with a pin. They can drag it or tap somewhere else, before or during the call.

**Why:** the place is the most important fact of the call, and GPS can be wrong by a whole street.

**How it works:**

- GPS places the pin, but it counts as **unconfirmed** until the user presses the tick. The operator sees and hears the difference.
- GPS never moves a pin the user confirmed.
- No GPS? The call starts anyway, and the place can follow later.
- Moving a confirmed pin by more than 25 metres is announced to the operator.

**Change it:** the rules are `setLocation` in `agent/call.js`; the drawing is `public/shared/map.js`.

## 3. The spoken call

**What the operator hears:** a calm Urdu voice that answers their questions.

**Why:** an operator can take the call as they take any other. Nothing to install or learn.

**How it works:** there are two modes, switched at the top of the operator's page.

| Mode    | The AI does                                                                 | Use it                                    |
| ------- | --------------------------------------------------------------------------- | ----------------------------------------- |
| `live`  | Understands the question, picks which facts to say, adds a few polite words | Normally                                  |
| `fixed` | Only sorts the question into a topic; every sentence is fixed               | If the free AI service is slow on the day |

The questions every operator asks (floor, people, injuries, breathing and so on) are recognised by their words and answered straight away. One word the check doesn't know ("how **old** is the injured person?") leaves the question to the AI. Anything else goes to the AI. A tap from the user is always passed on as its fixed sentence.

**The opening** is not written by the AI. Code joins the fixed sentences into flowing ones, up to three facts each ("there was an accident, there is heavy bleeding and two people are there"), so it starts at once and is the same every time.

**How it sounds:** warm and caring, like a family member who stays calm. It thanks the operator, asks them to stay, and says it cares. It never says how the person feels ("they are terrified"), because nobody tapped that, and it never panics, because the operator must trust it. The user's phone is warm too: "we are with you".

**Change it:** the AI's tone is in `ai/prompts.js`; the fixed sentences are `LINES` in `agent/facts.js`; the opening is `situation` and when it rings is `readyToCall` in `agent/call.js`.

## 4. The gate: no invented facts

**What it does:** stops the AI from telling the operator anything the user did not tap.

**Why:** a wrong floor or a made-up injury can cost a life. This is the project's main promise.

**How it works:**

- The AI only **names** a fact, such as `floor`. Code speaks the fixed sentence for the tapped answer.
- The AI's own words may only use a short list of harmless words. One word outside the list, and all of its words are dropped. The facts are still spoken.
- Agreeing with a leading question ("they're on the fifth floor, right?") is blocked too. Harmless words can still agree ("yes, that is the case"), so a sentence that states something must be about the agent itself ("I am on the line").
- An answer picture the AI draws has a name of one or two words, never a sentence, because that name is spoken as the user's choice.

**Change it:** the sentences are in `agent/facts.js`; the word lists are in `agent/safety-gate.js`. Before adding a word, check that it can't carry a fact.

## 5. Picture questions

**What the user sees:** one question at a time, full screen. "Which floor?" is a building; "how many people?" shows people.

**Why:** the user can't hear the operator and may not read.

**How it works:**

- The operator's questions come first, then the first things a dispatcher needs: what kind of emergency it is (chest pain, a road crash, a robbery and so on) and the signs of life. A medical or accident call asks these before it rings; a danger call rings at once and asks while it rings. A fire asks nothing on its own until the person says they are stuck: getting out comes first.
- After that the AI chooses what to ask next (section 19).
- The question on screen never changes until it is answered, so a tap can't land on the wrong one.
- "Don't know" is always there. After 20 seconds without an answer, the question is skipped.

**Change it:** follow "Adding a new picture question" in the [setup guide](setup-and-demo.md#changing-things).

## 6. One-tap updates

**What the user sees:** three buttons that fit the emergency, plus the location button. Each has its word under the picture. A white button with a tick means it was sent.

**When someone taps the same spot again and again:** if the screen changes under the finger, the rest of those taps press nothing (`public/user/calm-taps.js`). A pause of 0.6 s, or a tap somewhere else, counts as usual. The same news pressed many times is sent and logged once.

**When the operator hears many taps:** the desk plays one line at a time, the most important first: who is calling, then what can kill, then what the operator asked, then what kind it is, then other news, and "ask me anything" last (`placeOf` in `public/operator/operator-audio.js`). Urgent lines never cut each other off. An answer that was changed before its turn is not said at all; how a change is told is in [A wrong tap](#21-a-wrong-tap).

On the operator's screen each tap is one line, its sentence with "From taps" under it, and the sentence being said now is green.

**Why:** things get worse during a call, and the user can't interrupt by speaking. The words are there because people misread emergency pictures that stand alone ([UC Berkeley tests](https://www.ischool.berkeley.edu/sites/default/files/sproject_attachments/final_report_56_0.pdf)).

**How it works:** not breathing properly, unconscious and heavy bleeding are life-threatening. They cut in at once with "please listen now", even while the agent is talking.

**Change it:** the buttons are `UPDATES_FOR` in `public/user/user.js`; what counts as life-threatening is `LIFE_THREAT` in `agent/facts.js`.

## 7. Guidance and the call as text

**What the user sees:** large pictures of what is happening or what to do, with a short line such as "we are with you", and the last things said on the call as text.

Three named steps show how far the call is: calling, talking, help. After approval, the minutes until the simulated ambulance arrives are counted down.

**Why:** the user can't hear the call. Without this they would not know if anyone answered.

**How it works:**

- In a fire, it shows get low, run, door. Someone who tapped "trapped" is not told to leave.
- Code writes the line, not the AI, so it can never promise help that nobody has approved.

**Made to calm:**

- Three steps (call, talk, help) show how far the call is, so the user is never left guessing.
- When the call ends, the guide smiles and waves twice, but only if help was approved. If someone can't breathe well, is unconscious, bleeds heavily or is trapped, her face stays serious. If help was not approved, she looks concerned. The note "AI illustration · Unofficial demo" is always under her (`bbEnding` in `public/shared/rescuer.js`, `test/guide.test.js`).
- A soft light swells and fades at the pace of calm breathing. It never says "breathe": that is the wrong word for someone who can't.
- The call ends with a kind line instead of a sudden first screen.
- The words are kind but never promise help before it is approved (`test/comfort.test.js`).
- In a Danger call the guide, the moving light and the goodbye are off, to keep the screen dark.

**Change it:** the line is `screenLine` in `agent/call.js`; the text of the call is `lastLines` in `public/user/user.js`.

## 8. Silent mode

**What the user sees:** choosing **danger** turns the phone dark, with a hide button at the bottom.

**Why:** someone hiding from an attacker can be found by a bright screen, a buzz, or a ringing phone.

**How it works:**

- The screen and the map go dark, and the phone never vibrates.
- **Hide** makes the screen black, as if switched off. The call goes on.
- Quick taps on the black screen do nothing. **Press and hold** brings the app back. Three quick taps show a faint reminder.
- Nothing lights up a hidden screen: not a question, a lost connection, or the end of the call.
- **A hand held up to the front camera** turns the screen into a calculator, and a hand held up again brings the call back. Any hand counts, not one shape of it: on a real phone in a dim room the model found the hand but was seldom sure it was a thumbs-up. The calculator works, so someone who picks up the phone sees nothing odd. The hand must be held up for most of a second, and one long look at it changes the screen once.
- A grey thumb appears on the hide button once the camera is watching, and lights up while a hand is in the picture. Until then the sign does nothing, and the button says in small letters what it is waiting for or why the sign can't be used: the page is not on https, or the camera was not allowed. The hand model is fetched when the page opens, so it is usually there before a call starts.
- The call goes on under the calculator. A small grey dot beside the number means the real screen is waiting for an answer.
- **Press and hold the hide button** also puts the calculator up, and **press and hold the calculator's number** brings the call back. That way needs no camera: it works if the camera was refused, the room is dark, or the connection is too slow to fetch the hand model.
- The hand model runs on the phone. The camera's picture is never sent, kept or shown.
- The operator is told, by voice and on screen, not to call the phone back.

**Limits:** a web page can't mute the phone's own ringtone or lower its brightness setting. Questions still time out after 20 seconds while the screen is hidden; the operator can ask again. The phone asks for the camera at the start of a danger call, and its camera light or dot stays on while it watches for the hand. The hand model is about 18 MB the first time.

**Change it:** behaviour in `public/user/silent-mode.js`, look in `public/user/silent-mode.css`, the operator's warning in `openingFacts` in `agent/call.js`. The calculator and the thumb are in `public/user/disguise.js` and `disguise.css`; the numbers to tune are at the top of the file, and `user.html?hand` shows what the camera sees on a real phone.

## 9. The operator's desk

**What the operator sees:** the conversation as text, a card with every fact, the map, and the approve button, all on one screen.

**Why:** the operator decides in seconds and should never have to scroll or remember.

**How it works:** a fact is "Not known", "Asking", or the user's answer. Life-threatening answers are red. While the caller answers the first pictures the desk shows "Caller is answering". **End call** hangs up, and a switch in Settings turns the AI's sound off, leaving its words in the log.

**Change it:** the card is `FACTS` in `public/operator/operator.js`.

## 10. Hands-free listening and the voice

**What the operator does:** just speaks. A short pause ends their turn, and speaking over the agent stops it, like on a real call.

**How it works:**

- Azure hears the words while they are spoken, through Microsoft's Speech SDK in the browser. A pause of 0.7 s ends the turn and the text goes to the agent. The page shows what is being heard.
- While the agent is speaking, words only count if the operator's own voice was loud, so the agent does not answer itself. The sensitivity slider sets how loud that is.
- The microphone is open only during a call. After the page is reloaded in a call, **Turn on microphone** brings it back. The server also ignores words that arrive when no call was picked up.
- If live listening cannot start, a loudness check cuts a clip at each pause and the server turns the clip into text.
- Only the chosen voice speaks. If it fails, the browser's own voice reads the line. A reply is one clip, so the voice does not stop between sentences.
- **With the Retell voice** none of this runs: Retell hears the operator, takes turns and speaks, and asks our server for the words of every reply. See [retell.md](retell.md).

**Change it:** listening (`listenLive`, `listenHandsFree`) and playback are in `public/operator/operator-audio.js`; the voice services are in `ai/voice.js`; the Retell call is `retell.js`.

## 11. Approval and the ambulance

**What happens:** only the operator can approve help, and only after accepting the call. After that, both pages show an ambulance moving to the pin.

**Why:** the phone must never promise help that nobody has sent.

**Limits:** the ambulance is a simulation for the demo, and the operator's page says so.

**Change it:** `sendHelp` and `screenLine` in `agent/call.js`.

## 11b. Staying with them until help is there

**What happens:** after help is approved nobody asks the person anything, so someone who went still with the page open would never be noticed. Now, after 30 seconds without a touch, the phone shows a full-screen "are you with us?" with a kind picture (three take turns) and one big "I am here" button. Any touch on the phone answers it. If two in a row go unanswered, the operator hears one urgent fixed sentence: they are not answering even when asked, and not touching the phone. It is said once per silence, and when they touch the phone again the operator hears that too. The phone's screen is kept awake meanwhile.

**Why:** the person cannot call out, so silence is the only sign something may be wrong. The AI only reports what the phone measured and never says the person has collapsed: that is for the operator to judge.

**Limits:** not asked in a danger call, for a fire the person should be leaving (unless they tapped "trapped"), while a question with its own timer is on the phone, while the camera is open, while an answer is being changed, or when the page is hidden or the phone is lost. "I am here" taps are not told to the operator. The first ask comes after 30 seconds; set `STAY_MS` (milliseconds) to show it sooner in a demo.

**Change it:** `stayOn`, `stayScreen` and `COMPANY` in `agent/call.js`; `LINES.stillQuiet` in `agent/facts.js`; `armStay` in `server.js`; `#checkIn` in `public/user/`.

## 12. When something fails

| If this fails                | Then                                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| The AI is slow               | A second model is asked after 2.5 seconds. Each gets 8 seconds; then a fixed sentence is used                           |
| A voice service              | The next one speaks                                                                                                     |
| Retell or its tunnel         | Switch Voice to `azure` or `uplift`: the built-in call takes over                                                       |
| A Retell call left open      | It ends after 15 seconds of silence, and after 10 minutes at most                                                       |
| GPS                          | The call starts without it; the user can tap the map                                                                    |
| The microphone               | The call is still answered, and the operator can type                                                                   |
| The connection to the server | Both pages say so and keep retrying (a hidden screen stays black). What the caller taps is sent once the signal is back |
