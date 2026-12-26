// Connects the two browsers. Pages send taps and voice clips with POST;
// the server pushes state and "say" lines back over Server-Sent Events.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import * as agent from './agent/index.js';
import { think } from './ai/live-mode.js';
import { followUps } from './ai/claude.js';
import { understand } from './ai/fixed-mode.js';
import { buttonsFor, looksAsked, mentions, quickSay, quickSlot } from './ai/quick.js';
import { liveRest, lookAtSent, lookLive } from './ai/photo.js';
import { tts, hear, record, VOICE_PROVIDERS, CLIPS } from './ai/voice.js';
import { placeName, roadRoute } from './road-route.js';
import { retellReady, setupRetell, attachRetell } from './retell.js';
import { saveCall, recentCalls } from './db.js';
import * as auth from './auth.js';
import * as pin from './pin.js';
import { fromElsewhere, levelOf, mayOpen, ROUTES, SAFE_HEADERS } from './access.js';
import { addressOf, guessGuard } from './guesses.js';
import { phoneLink } from './phone-address.js';
import qrcode from 'qrcode-generator';
import { makeDesks } from './desks.js';
import { problem } from './log.js';

const PORT = process.env.PORT || 3000;
// One failed request in the background (a voice, a map, a database row) must never end every call.
process.on('unhandledRejection', (e) => console.error('unhandled:', problem(e ?? {})));

// Every call that has not ended, by the phone it came from, oldest first.
const calls = new Map();
const inOrder = () => agent.byNeed([...calls.values()], Date.now());
// Each operator has a desk (desks.js). The calls nobody has are offered on the free ones, the most urgent first
// (agent/urgency.js).
const desks = makeDesks({
  line: inOrder,
  empty: agent.newState,
  goneMs: Number(process.env.DESK_GONE_MS) || 15e3, // a reload or a short loss of signal is over sooner
  silentMs: Number(process.env.DESK_SILENT_MS) || 90e3, // behind other tabs, a browser may let a page check in only once a minute
});
// Where nobody signs in there is one desk from the start. A second one is opened by name: /operator.html?desk=2
const SHARED = { key: '', name: 'Demo desk' };
if (!auth.required) desks.open(SHARED.key, SHARED.name);
const DESK_NAME = /^[\w-]{1,20}$/;
const MOST_NAMED = 20;
// Whose desk a request is about: the signed-in operator's, else the one named in the browser's cookie, else the shared one.
function deskKeyOf(cookies, operator) {
  if (operator) return { key: `operator ${operator}`, name: operator, operator };
  const name = cookies?.match(/(?:^|; )desk=([\w-]{1,20})(?=;|$)/)?.[1];
  return name ? { key: `desk ${name}`, name: `Desk ${name}` } : SHARED;
}
function deskOf({ key, name, operator = null }) {
  if (!desks.find(key) && key.startsWith('desk ') && desks.all().length > MOST_NAMED)
    throw Object.assign(Error('Too many desks are open.'), { status: 503 });
  const desk = desks.open(key, name);
  desk.operator = operator;
  if (!desk.pages.size) desk.leftAt = Date.now(); // it just asked for something
  return desk;
}
const isShown = (call) => desks.all().some((desk) => desk.call === call);
// The operator of this desk is talking on it. Until Accept a desk only shows a call.
const talking = (desk) => desks.holds(desk) && agent.onTheLine(desk.call);
// A phone without a call gets an empty one that nobody keeps, so its taps cannot reach anyone else's.
const callOf = (phone) => calls.get(phone) ?? agent.newState();
const SERVER = randomUUID(); // new at every start, so a page can tell a call that ended from one this server never knew
const hasEnded = (call) => ![...calls.values()].includes(call);
// Which phone is asking: a random cookie from /config, so a reloaded page finds its own call again.
// A browser that keeps no cookies sends the same id by hand. '' is nobody: it never has a call.
const phoneOf = (req) =>
  req.headers.cookie?.match(/(?:^|; )phone=([\w-]{36})(?=;|$)/)?.[1] ??
  [req.headers['x-phone'], new URL(req.url, 'http://x').searchParams.get('phone')].find((id) =>
    /^[\w-]{36}$/.test(id),
  ) ??
  '';

// What one visitor may use up. Far more than a real demo needs, so nobody calling for help ever meets them.
const MOST_CALLS = 60; // open at once
const MOST_PAGES = 300; // phones' pages with live updates
const MOST_A_MINUTE = 300; // requests from one phone in a call: a page checks in every few seconds
const MOST_PLACES = 30; // place names looked up for one call: the free service asks for light use
const MOST_PHOTO_CHECKS = 10; // photos of one call shown to the AI; the operator still gets every photo
const used = new WeakMap(); // by call: { minute, requests, places, photos }
const usedBy = (call) => {
  if (!used.has(call)) used.set(call, { minute: 0, requests: 0, places: 0, photos: 0 });
  return used.get(call);
};
function tooMany(call) {
  const use = usedBy(call);
  const minute = Math.floor(Date.now() / 60e3);
  if (use.minute !== minute) Object.assign(use, { minute, requests: 0 });
  return ++use.requests > MOST_A_MINUTE;
}
// Room for one more call. When all places are taken, a call that nobody is behind any more makes way: its phone is
// gone or never opened the page. A caller who is there, and a call on a desk, are never put out.
function makeRoom() {
  if (calls.size < MOST_CALLS) return;
  const here = new Set(clients.values());
  const left = [...calls].find(([phone, call]) => !isShown(call) && (call.contact === 'lost' || !here.has(phone)));
  if (!left) throw Object.assign(Error('All lines are busy. Try again.'), { status: 503 });
  const [phone, call] = left;
  if (call.contact === 'lost') archive(call); // someone was there once; a flood of empty calls is not kept
  keepCrewCard(call); // its crew link closes with it
  closeFamilyLink(call);
  clearTimeout(waitTimers.get(call));
  clearTimeout(replyTimers.get(call)?.timer);
  calls.delete(phone);
}

const waitTimers = new WeakMap(); // by call
// 'retell': Retell carries the call's audio (retell.js); the others: we make each clip and the browser plays it.
const VOICES = retellReady() ? ['retell', ...VOICE_PROVIDERS] : VOICE_PROVIDERS;
// VOICE in .env picks the starting voice (e.g. azure for testing, to save Retell credits).
let voice = VOICES.includes(process.env.VOICE) ? process.env.VOICE : VOICES[0]; // switchable from the operator page
let retell = null; // the live Retell call: { line, turn, desk } while connected
let retellFor = null; // who is calling Retell now: { desk, id, at }, id: the call they want to answer
let retellAgent = null; // filled in once the tunnel and agent are ready
// live: the AI plans every reply; code speaks the facts (agent.composeReply). fixed: only the set sentences.
const MODES = ['live', 'fixed'];
let mode = 'live';
const clients = new Map(); // each open page: the phone it is, or the desk it shows
const proofPages = new Map(); // open pages of The Proof (agent/proof.js), with the key of their desk: they only read, and are no desk
const photos = new WeakMap(); // the photo of each call, by its state: gone from memory when the call is

// Calls that have ended, newest first, with their facts and log. The city view's list gets the summary only;
// the facts and the log go only to a signed-in operator who opens the call.
const history = [];
function detail(call) {
  const { id, startedAt, answeredAt, status, facts, location, flags, log } = call;
  const coarse = (n) => Math.round(n * 100) / 100;
  return {
    id,
    startedAt,
    answeredAt,
    status,
    type: facts.emergency_type,
    point: location ? [coarse(location.lat), coarse(location.lng)] : null,
    flags: flags.length,
    operator: acceptedBy.get(call) ?? null,
    facts,
    log,
  };
}
const summary = ({ facts, log, ...rest }) => rest;
// Crew links: a long random key per call opens that call's crew card without signing in, so the operator can send
// it to the crew's own phones. It keeps working after the call closes, with the card as it was then.
const crewKeys = new WeakMap(); // by call: its key
const crewLive = new Map(); // by key: the call, while it goes on
const crewKept = new Map(); // by key: the card of a call that closed
// The operator ends a call to take the next one, often while the crew is still on the road. So when help was approved,
// the crew's link keeps the photo this long after the call. When help arrived it goes at once.
const CREW_PHOTO_MS = Number(process.env.CREW_PHOTO_MS) || 30 * 60e3;
const crewPhotos = new Map(); // by key: { id, jpeg, timer }, in memory only
function dropCrewPhoto(key) {
  clearTimeout(crewPhotos.get(key)?.timer);
  crewPhotos.delete(key);
  const card = crewKept.get(key);
  if (card) card.photo = card.photoMark = null;
}
function crewKeyOf(call) {
  if (!crewKeys.has(call)) {
    crewKeys.set(call, randomUUID());
    crewLive.set(crewKeys.get(call), call);
  }
  return crewKeys.get(call);
}
const crewCardOf = (key) =>
  crewLive.has(key) ? agent.handover(crewLive.get(key), Date.now()) : (crewKept.get(key) ?? null);
function keepCrewCard(call, outcome) {
  const key = crewKeys.get(call);
  if (!key) return;
  crewLive.delete(key);
  crewKept.set(key, { ...agent.handover(call, Date.now()), closed: true });
  if (call.photo && call.status === 'approved' && outcome !== 'resolved') {
    const timer = setTimeout(dropCrewPhoto, CREW_PHOTO_MS, key).unref();
    crewPhotos.set(key, { id: call.photo.id, jpeg: photos.get(call), timer });
  } else dropCrewPhoto(key);
  // ponytail: the last 200 closed cards, in memory only; a restart forgets them. Save with the call if crews need longer.
  if (crewKept.size > 200) {
    const [oldest] = crewKept.keys();
    dropCrewPhoto(oldest);
    crewKept.delete(oldest);
  }
}
// Family links work the same way, with a key of their own, and show only how far help is (agent/family.js).
const familyKeys = new WeakMap(); // by call: its key
const familyLive = new Map(); // by key: the call, while it goes on
const familyKept = new Map(); // by key: how it ended
const familyOpened = new WeakSet(); // calls whose link was opened, so the caller knows that the message was seen
function familyLinkOf(call) {
  if (!call.id || !agent.mayTellFamily(call)) return null;
  if (!familyKeys.has(call)) {
    familyKeys.set(call, randomUUID());
    familyLive.set(familyKeys.get(call), call);
  }
  return `/family/${familyKeys.get(call)}`;
}
function familyStatus(key, phone) {
  const call = familyLive.get(key);
  if (!call) return familyKept.get(key) ?? null;
  // Only the page itself asks this, not a chat app making a preview. The caller trying the link is not family.
  if (!familyOpened.has(call) && calls.get(phone) !== call) {
    familyOpened.add(call);
    publish();
  }
  return agent.familyCard(call, Date.now());
}
function closeFamilyLink(call, outcome = 'ended') {
  const key = familyKeys.get(call);
  if (!key) return;
  familyLive.delete(key);
  familyKept.set(key, agent.familyCard(call, Date.now(), outcome));
  if (familyKept.size > 200) familyKept.delete(familyKept.keys().next().value); // in memory only, like the crew cards
}
// Every call is kept, however it ends: End call, Resolve, or the server stopping with the call still going (stop).
function archive(call, outcome) {
  if (!call.id) return;
  const item = { ...detail(call), endedAt: Date.now() };
  if (outcome) item.status = outcome;
  else if (['active', 'ringing', 'preparing'].includes(item.status)) item.status = 'ended';
  history.unshift(item);
  history.length = Math.min(history.length, 100);
  const iso = (ms) => (ms ? new Date(ms).toISOString() : null);
  return saveCall({
    id: item.id,
    started_at: iso(item.startedAt),
    answered_at: iso(item.answeredAt),
    ended_at: iso(item.endedAt),
    status: item.status,
    emergency_type: item.type ?? null,
    point: item.point,
    flags: item.flags,
    facts: item.facts,
    log: item.log,
    operator: item.operator,
  }).catch((e) => console.error(e.message)); // a lost row must never hold up the next call
}
// Who accepted each call: kept off the call itself, which is also sent to the caller's phone.
const acceptedBy = new WeakMap();
// The dashboard's history picks up where the last run left off.
recentCalls()
  .then((rows) => history.push(...rows.filter((r) => !history.some((h) => h.id === r.id))))
  .catch((e) => console.error(e.message));

const sendTo = (client, event, data) => client.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
// elapsed, not a clock time: the phones' clocks may disagree with the server's.
const view = (call) => {
  // Everyone on duty is with someone else. With no operator there at all, that would not be true.
  const present = desks.all().filter((desk) => desks.isHere(desk) || desks.all().length === 1);
  const busy = present.length > 0 && !present.some((desk) => desk.call === call);
  const line = call.status === 'idle' ? { icons: [], text: '' } : agent.screenLine(call, busy);
  return {
    ...call,
    server: SERVER,
    help: call.help && { ...call.help, elapsed: Date.now() - call.help.startedAt },
    screen: line.text,
    screenIcons: line.icons,
    stillThere: agent.stayScreen(call), // the phone asks whether they are with us: { at, picture, text }
    stays: agent.staysWith(call), // the phone keeps its screen awake for that
    camera: agent.mayPhotograph(call),
    matters: agent.factsThatMatter(call),
    silent: agent.staysSilent(call),
  };
};
// The area each call comes from, by name, looked up once per place (about 100 m).
const places = new WeakMap(); // by call: { at, name }
function namePlace(call) {
  const at = call.location && `${call.location.lat.toFixed(3)},${call.location.lng.toFixed(3)}`;
  if (!at || places.get(call)?.at === at || usedBy(call).places >= MOST_PLACES) return;
  usedBy(call).places += 1;
  const place = { at, name: places.get(call)?.name ?? null }; // the old name stays until the new one is known
  places.set(call, place);
  placeName(call.location).then((name) => {
    if (!name || places.get(call) !== place || hasEnded(call)) return;
    place.name = name;
    publish();
  });
}
// Everyone who is calling, the most urgent first, for the operator to choose from: what happened, where, how long ago,
// how urgent and why. A call another operator has is not listed.
const incoming = (desk) =>
  desks.free(desk).map((call) => ({
    id: call.id,
    type: kindOf(call),
    status: call.status,
    waited: Date.now() - call.startedAt,
    location: call.location,
    place: places.get(call)?.name ?? null,
    level: agent.urgencyOf(call, Date.now()).level,
    why: agent.urgencyOf(call, Date.now()).why,
    dropped: desks.wasDropped(call), // its operator disappeared
  }));
const familyFor = (call) => {
  const link = familyLinkOf(call);
  return link && { link, opened: familyOpened.has(call) };
};
const kindOf = (call) => (agent.kindUnknown(call) ? 'fall' : call.facts.emergency_type);
// A phone sees its own call and nothing about the others or about the operators. The operator also sees who is waiting,
// and may choose among them until a call is picked up (canPick).
const viewForPhone = (phone) => ({ ...view(callOf(phone)), family: familyFor(callOf(phone)) });
function viewForDesk(desk) {
  const { call } = desk;
  const mine = desks.holds(desk);
  return {
    ...view(call),
    // Help was approved, and then its operator disappeared: here it rings until someone takes it over.
    ...(call.status === 'approved' && !mine && { status: 'ringing' }),
    crewLink: call.id ? `/crew/${crewKeyOf(call)}` : null,
    waiting: desks
      .free()
      .filter((other) => other !== call)
      .map((other) => ({ id: other.id, type: kindOf(other), level: agent.urgencyOf(other, Date.now()).level })),
    incoming: incoming(desk),
    canPick: !mine,
    suggestions: mine ? agent.suggestions(call) : [],
    moved: desk.moved, // the call that was here and went to another operator: { id, by }
    team: desks
      .onDuty()
      .filter((other) => other !== desk)
      .map((other) => ({ name: other.name, type: desks.holds(other) ? kindOf(other.call) : null })),
  };
}
const viewFor = (page) => (typeof page === 'string' ? viewForPhone(page) : viewForDesk(page));
// The Proof: when each line was written, what a spoken one held, and when the operator knew what and where. Kept off
// the call, so it is neither saved nor sent to the caller's phone.
const writtenAt = new WeakMap(); // by line of the log
const saidWith = new WeakMap(); // by line of the log: its facts (factsNow)
const knewAt = new WeakMap(); // by call: { what, where }
function knew(call, about) {
  if (!knewAt.has(call)) knewAt.set(call, {});
  knewAt.get(call)[about] ??= Date.now();
}
function proofOf(call) {
  const log = call.log.map((line) => ({ ...line, at: writtenAt.get(line), said: saidWith.get(line) }));
  return agent.proof({ ...call, log }, knewAt.get(call));
}
function logSaid(call, entry, facts) {
  call.log.push(entry);
  writtenAt.set(entry, Date.now()); // now: the next update waits until its clip is made
  saidWith.set(entry, facts);
}
// The call of the viewer's own desk, or the one that ended there last (lastProof), until another is picked up. A projector
// signed in as nobody in particular has no calls: it shows the newest call of any desk.
function proofNow(key) {
  const own = desks.find(key);
  if (own && desks.holds(own)) return proofOf(own.call);
  if (own?.lastProof) return own.lastProof.proof;
  const talks = desks.all().filter(desks.holds);
  if (talks.length) return proofOf(talks.reduce((a, b) => (b.call.answeredAt > a.call.answeredAt ? b : a)).call);
  const ended = desks.all().flatMap(({ lastProof }) => lastProof ?? []);
  if (ended.length) return ended.reduce((a, b) => (b.at > a.at ? b : a)).proof;
  return proofOf(own?.call ?? agent.newState());
}
const sendProof = () => {
  for (const [page, key] of proofPages) sendTo(page, 'proof', proofNow(key));
};
// Every change passes through here, so this is where a prepared call starts to ring.
const publish = () => {
  for (const call of calls.values())
    for (const line of call.log) if (!writtenAt.has(line)) writtenAt.set(line, Date.now());
  desks.seat();
  for (const desk of desks.all()) if (desks.holds(desk) && desk.call.location) knew(desk.call, 'where');
  for (const call of calls.values()) if (agent.readyToCall(call, Date.now() - call.startedAt)) call.status = 'ringing';
  // The opening is recorded while the phone rings, so it starts the moment the operator accepts.
  if (voice === 'elevenlabs')
    for (const call of new Set(desks.all().map((desk) => desk.call)))
      if (call.status === 'ringing')
        agent
          .situationParts(call)
          .filter(Boolean)
          .forEach((part) => tts(part, voice));
  for (const call of calls.values()) {
    planFollowUps(call);
    armReplyTimer(call);
    namePlace(call);
  }
  for (const [client, page] of clients) sendTo(client, 'state', viewFor(page));
  sendProof();
};

// The clips of a call are made at the same time but reach the desk in the order they were said: a slow old line must
// never come after the news that replaced it. An urgent line does not wait for clips still being made. Two urgent
// lines are both heard. A line that was overtaken comes after the urgent one, if what it says is still true.
// What is heard first is decided on the desk (speaker in operator-audio.js), which knows what is playing. For that each
// line is sent with its place: first (who is calling, and why), urgent, reply (the operator is waiting for it) or none.
const voices = new WeakMap(); // by call: { last, cuts, urgent, cutBy, urgentAt, facts, unheard, unbegun, told }
function voiceOf(call) {
  if (!voices.has(call))
    voices.set(call, {
      last: Promise.resolve(),
      cuts: 0,
      urgent: 0,
      urgentAt: -Infinity,
      facts: new Map(), // by line: the answers in it
      unheard: new Map(), // by line: its place in the log, until the desk begins to say it
      unbegun: new Map(), // urgent lines, by line: { line, contact }, until a desk begins to say them (sayUnbegun)
      told: {},
    });
  return voices.get(call);
}
const LISTEN_AGAIN_MS = 8000; // "please listen now" is said once for urgent news that comes together
const isReply = { reply: true };
// The answers in a line, with their values when it was said: facts by slot, answers on a screen of words by number.
// about: the one the line is about, when its words alone do not show it ("they said yes").
const factsNow = (call, slots, text, about) =>
  Object.fromEntries(
    [
      ...slots.filter((slot) => slot in call.facts),
      ...call.answers.flatMap(({ line }, i) => (text.includes(line) ? [i] : [])),
      ...(about === undefined ? [] : [about]),
    ].map((key) => [key, agent.valueOf(call, key)]),
  );

// Only a call that an operator has is spoken, and only at that desk. What a waiting caller taps is told at the pickup.
const greeting = new WeakSet(); // calls whose opening is still being made: news waits for it, or the operator never hears who is calling
async function speak(
  call,
  lines,
  urgent = false,
  { first = false, last = false, reply = false, corrects, about } = {},
) {
  const desk = desks.holderOf(call);
  if (!desk) return;
  const onRetell = retell?.desk === desk;
  const said = voiceOf(call);
  if (urgent) {
    if (Date.now() - said.urgentAt < LISTEN_AGAIN_MS) lines = lines.filter((line) => line !== agent.URGENT);
    said.urgentAt = Date.now();
  }
  // One clip per reply, so the voice carries on through the sentences instead of stopping after each.
  // Gemini's free voice keeps one saved clip per sentence (about 10 new ones a day).
  if (voice !== 'gemini' || onRetell) lines = [agent.natural(call, lines.join(' '))]; // in words that fit the moment
  if (onRetell) {
    // Retell speaks it. During the operator's turn the words are the answer to that turn;
    // otherwise (a tap, a timeout, urgent news) the agent cuts in at once.
    for (const text of lines) {
      const from = agent.factsIn(call, text);
      const facts = factsNow(call, from, text, about);
      logSaid(call, { who: 'ai', text, from }, facts);
      Object.assign(said.told, facts);
      if ('emergency_type' in facts) knew(call, 'what');
    }
    const text = lines.join(' ');
    if (retell.turn && !urgent) retell.turn.push(text);
    else retell.line.interrupt(text);
    return publish();
  }
  const cutsIn = urgent && !greeting.has(call);
  const overtakes = cutsIn && !said.urgent; // else another urgent line is still being made: this one follows it
  const before = overtakes ? null : said.last;
  if (overtakes) said.cuts += 1;
  const { cuts } = said;
  let heard;
  said.last = new Promise((done) => (heard = done));
  if (cutsIn) said.urgent += 1;
  if (overtakes) said.cutBy = said.last;
  try {
    for (const text of lines) {
      const from = agent.factsIn(call, text);
      const facts = factsNow(call, from, text, about);
      const entry = { who: 'ai', text, from };
      logSaid(call, entry, facts);
      const audio = await tts(text, voice, agent.moodOf);
      await before;
      if (said.cuts !== cuts) {
        await said.cutBy;
        if (stillTrue(call, facts).length < Object.keys(facts).length) {
          entry.unsaid = true; // the desk shows that it was not spoken
          return void sayRest(call, facts);
        }
      }
      if (desks.holderOf(call) !== desk) return; // it ended, or another operator has it now
      const id = randomUUID();
      if (Object.keys(facts).length) {
        said.facts.set(id, facts);
        said.unheard.set(id, entry);
      }
      const line = { id, text, audio, first, last, urgent, reply, facts, corrects };
      if (urgent) said.unbegun.set(id, { line, contact: call.contact });
      for (const [client, page] of clients)
        if (page === desk || (typeof page === 'string' && callOf(page) === call)) sendTo(client, 'say', line);
    }
  } finally {
    if (cutsIn) said.urgent -= 1;
    heard();
  }
  publish();
}

// A desk that was cut off gets the urgent lines that no desk began to say, if they are still true.
function sayUnbegun(client, desk) {
  if (!desks.holds(desk)) return;
  const { call } = desk;
  const unbegun = voices.get(call)?.unbegun ?? new Map();
  for (const [id, { line, contact }] of unbegun) {
    const keys = Object.keys(line.facts);
    // Without a fact in it, the line is about the phone: gone, quiet or back.
    const holds = keys.length ? stillTrue(call, line.facts).length === keys.length : call.contact === contact;
    if (holds) sendTo(client, 'say', line);
    else unbegun.delete(id);
  }
}

// A line is left out when one of its facts was corrected before it was heard. What is still true in it is said.
const stillTrue = (call, facts) => Object.keys(facts).filter((key) => agent.valueOf(call, key) === facts[key]);
async function sayRest(call, facts) {
  const rest = stillTrue(call, facts).filter((key) => facts[key] !== null);
  const lineOf = (key) => call.answers[key]?.line ?? agent.sentence(call, key);
  if (rest.length) await speak(call, [rest.map(lineOf).join(' ')]);
}

// An answer that changed. Both screens show it at once. The voice waits a moment, longer each time the same answer
// changes, so someone who goes back and forth is told about once, and not at all if they end where they began.
const SETTLE_MS = 1200;
const MOST_SETTLE_MS = 5000;
const CALM_AGAIN_MS = 10000; // a change this long after the last one is no longer back and forth
const settling = new WeakMap(); // by call: by slot or answer number, { timer, was, times, at, fixed, live }
const isSettling = (call, key) => !!settling.get(call)?.get(String(key))?.timer;
function answerChanged(call, key, was, fixed) {
  if (!settling.has(call)) settling.set(call, new Map());
  const all = settling.get(call);
  if (!all.has(String(key))) all.set(String(key), { times: 0 });
  const change = all.get(String(key));
  if (Date.now() - change.at > CALM_AGAIN_MS) change.times = 0;
  change.at = Date.now();
  if (change.timer) clearTimeout(change.timer);
  else Object.assign(change, { was, fixed: false });
  change.fixed ||= fixed;
  change.live = agent.onTheLine(call); // before that, the opening tells the new answer
  const wait = fixed ? Math.min(MOST_SETTLE_MS, SETTLE_MS * 2 ** change.times) : 0; // news is told at once
  change.times += 1;
  change.timer = setTimeout(() => {
    change.timer = null;
    tellChange(call, key, change);
  }, wait);
  publish();
}

// The operator hears one line, from what they last heard to what is true now.
async function tellChange(call, key, { was, fixed, live }) {
  if (hasEnded(call) || (key in agent.QUESTIONS && !agent.fits(key, call.facts.emergency_type))) return;
  const now = agent.valueOf(call, key);
  const { told } = voiceOf(call);
  if (was !== now) {
    const about = call.answers[key] ? `answer to "${call.answers[key].question}"` : key;
    call.log.push({ who: 'user', text: `${about}: ${now ?? "don't know"} (was ${was ?? "don't know"})` });
  }
  const approved = call.status === 'approved' ? (call.approvedOn?.[key] ?? null) : null;
  const late = approved !== null && approved !== now; // help was approved on something else
  // What they heard about the wrong emergency goes with it.
  // So does "it is me who needs help", once someone is unconscious.
  const clash = key === 'conscious' && agent.cannotBoth({ patient: told.patient, conscious: now });
  const gone = key === 'emergency_type' ? agent.notFitting(told, now) : clash ? { patient: told.patient } : {};
  // Nothing heard yet: the old line is left out when its turn comes. Taken back before that: the desk's text had shown it.
  const heard = told[key] ?? approved ?? (now === null || Object.keys(gone).length ? was : null);
  if (heard === now || !live) {
    if (heard === now) delete call.changed[key];
    return publish();
  }
  const leftDanger = key === 'emergency_type' && heard === 'violence';
  const urgent = late || leftDanger || agent.isUrgent(key, now);
  let line;
  if (heard === null) line = call.answers[key]?.line ?? agent.sentence(call, key);
  else {
    for (const slot of Object.keys(gone)) delete told[slot];
    line = agent.changeLine(call, key, heard, { fixed, gone });
    call.changed[key] = { was: heard, late };
  }
  publish();
  const opener = [...(urgent ? [agent.URGENT] : []), ...(late ? [agent.AFTER_APPROVAL] : [])];
  if (late) line = line.replace(`${agent.CORRECTION} `, ''); // "one thing has changed" says it already
  await speak(call, [...opener, line], urgent, { reply: true, corrects: heard !== null, about: key });
}

// The user doesn't know, or ran out of time: tell the operator if they were waiting, and move on.
async function skipQuestion(call, timedOut = false) {
  if (timedOut) agent.missed(call);
  const say = agent.skip(call, timedOut);
  armWaitTimer(call);
  publish();
  if (say.length) await speak(call, say, false, isReply);
  if (timedOut) await tellContact(call);
}

// The caller went quiet, their phone went away, or they are back: the operator hears it at once.
async function tellContact(call) {
  const before = call.contact;
  const asking = call.pending;
  const { say, urgent } = agent.checkContact(call, Date.now());
  if (call.contact === before) return;
  if (call.pending !== asking) armWaitTimer(call); // a question that ran out of time is asked once more
  const words = { quiet: 'not answering, not touched', lost: 'disconnected', here: 'in contact again' };
  call.log.push({ who: 'user', text: `phone: ${words[call.contact]}` });
  publish();
  if (say.length) await speak(call, say, urgent);
}
// A phone that went away is noticed without anyone tapping.
setInterval(() => [...calls.values()].forEach(tellContact), 3000).unref();

// Help is on the way and nobody asks anything now, so the phone asks whether they are still with us (agent.stayOn).
// One that goes unanswered counts like an unanswered question: after two the operator hears it (tellContact).
const STAY_MS = Number(process.env.STAY_MS) || agent.STAY_MS; // shorter to show it in a demo
const stayTimers = new WeakMap(); // by call
function armStay(call) {
  clearTimeout(stayTimers.get(call));
  if (call.status !== 'approved' || hasEnded(call)) return;
  const timeUp = async () => {
    if (hasEnded(call)) return;
    const unanswered = agent.stayOn(call, Date.now());
    if (unanswered) call.log.push({ who: 'user', text: 'phone: asked if they are still there, no answer' });
    armStay(call);
    publish();
    if (unanswered) await tellContact(call);
  };
  stayTimers.set(call, setTimeout(timeUp, call.stillThere ? agent.answerWait(call) : STAY_MS));
}
// The user did something by hand: they are there, and the wait starts again. Returns whether the phone was asking.
function handTouched(call) {
  const asked = !!call.stillThere;
  agent.touched(call);
  armStay(call);
  return asked;
}

// A question in words (the operator's, or the AI's own) gets the same time as a picture question, then counts
// as unanswered. One timer for each question: publish calls this on every change, and a question already
// being timed keeps its time.
const replyTimers = new WeakMap(); // by call: { message, timer }
function armReplyTimer(call) {
  const message = call.message?.answers && !call.message.read ? call.message : null;
  const armed = replyTimers.get(call);
  if (armed?.message === message) return;
  clearTimeout(armed?.timer);
  const timeUp = async () => {
    if (call.message !== message || message.read || hasEnded(call)) return;
    if (call.contact === 'lost' || agent.heldBack(call)) {
      replyTimers.delete(call); // nobody can see it: its time starts again, until the phone is back
      return armReplyTimer(call);
    }
    agent.missed(call);
    const say = agent.reply(call, null);
    call.log.push({ who: 'user', text: 'answer: none in time' });
    armWaitTimer(call); // the picture question behind it can be seen now
    publish();
    if (say.length) await speak(call, say, false, isReply);
    await tellContact(call);
  };
  replyTimers.set(call, { message, timer: message && setTimeout(timeUp, agent.answerWait(call)) });
}

// If the user never answers, say so instead of leaving the operator hanging.
// A question behind a message cannot be seen, so it is not counted as unanswered. Its time starts again when the
// message is gone. If that message is an instruction nobody ticks, the operator still hears there is no answer.
function armWaitTimer(call) {
  clearTimeout(waitTimers.get(call));
  const slot = call.pending;
  if (!slot || hasEnded(call)) return;
  const ask = () => {
    if (call.pending !== slot) return;
    if (call.contact === 'lost' || agent.heldBack(call)) return armWaitTimer(call); // nobody can see it yet
    if (!call.message || call.message.read) return skipQuestion(call, true);
    if (!call.message.answers && call.asks.includes(slot)) return speak(call, [agent.LINES.noAnswer]);
  };
  waitTimers.set(call, setTimeout(ask, agent.answerWait(call)));
}

// Live mode: the AI plans the reply and agent.composeReply builds what is spoken from it.
// If the AI fails or is slow, fall back to the fixed sentences.
// The microphone also hears the room. "Please repeat" is said once; until something is understood again the
// desk only shows it. Otherwise the agent apologises to every passing voice, and to its own from the speaker.
async function notUnderstood(call, { spoken }) {
  const again = spoken && call.unclear;
  call.unclear = true;
  if (!again) await speak(call, [agent.LINES.repeat], false, isReply);
}

async function live(desk, event, fallback) {
  const { call } = desk;
  try {
    const r = await think(call, event);
    if (desks.holderOf(call) !== desk) return {}; // it ended or changed hands while the AI was thinking
    if (r.sound === 'noise') return r; // nobody spoke: say nothing
    if (r.sound === 'unclear') {
      await notUnderstood(call, { spoken: true });
      return { ...r, unclear: true };
    }
    if (r.heard && !event.intro && !event.slot) call.log.push({ who: 'operator', text: r.heard });
    const nothing = !r.facts.length && !r.ask.length && !r.recall.length && ['other', 'statement'].includes(r.slot);
    if (r.say === 'unclear' && nothing) {
      publish();
      await notUnderstood(call, event);
      return { ...r, unclear: true };
    }
    call.unclear = false;
    // A ready question that is not for this emergency ("is the car on fire?" in an accident, "are you outside?"
    // in a fire) is not refused: the operator's own words go to the phone, below as yes/no if those can answer it.
    if (agent.QUESTIONS[r.slot] && !agent.fits(r.slot, call.facts.emergency_type) && r.heard) r.slot = 'custom';
    // "How many are trapped?" is not "is anyone trapped?": a yes/no question would lose the number.
    if (agent.QUESTIONS[r.slot]?.[0] === 'yes' && buttonsFor(r.heard ?? '') === 'number')
      [r.ask, r.slot] = [r.ask.filter((slot) => slot !== r.slot), 'custom'];
    // Facts the operator heard before are told again only if their words name them (composeReply).
    r.mentioned = r.facts.filter((slot) => mentions(slot, r.heard ?? ''));
    // A ready picture question beats a screen of the AI's own for the same thing: its answer is a fixed sentence.
    // ponytail: so "how many people, and what colour is the car?" asks only the first; the operator asks the
    // second again. Queue the second screen if operators do ask two such things at once.
    const named = r.ask.find((slot) => agent.fits(slot, call.facts.emergency_type));
    if (r.slot === 'custom' && named) r.slot = named;
    // Already answered on the phone: the answer is told again, and the question is not sent again.
    if (r.slot === 'custom' && agent.recalled(call, r.recall).length) r.slot = 'other';
    // The AI picked a line about itself or the call ("they cannot speak", "I can't ask for a name"): the
    // operator was talking to it, so their words are not put on the person's phone as a question.
    if (r.slot === 'custom' && (agent.SAY[r.say] || r.say === 'summary') && r.say !== 'grateful') r.slot = 'other';
    // The operator repeated the question the person is still looking at: it stays as it is.
    const stillWaiting = r.repeat && call.message?.answers && !call.message.read;
    const show = agent.cleanShow(r.show, r.slot === 'custom');
    // The AI drew no usable answers for an open question: yes and no under it would mean nothing.
    if (r.slot === 'custom' && !stillWaiting && show.answers === 'yes_no') {
      const buttons = buttonsFor(r.heard);
      if (buttons === 'number') show.answers = 'number';
      if (!buttons) Object.assign(r, { slot: 'other', say: 'cannot_ask' });
    }
    if (['instruction', 'custom'].includes(r.slot) && !stillWaiting && !event.intro && !event.slot) {
      agent.passOn(call, r.heard, show);
      publish(); // the user reads it at once; the voice follows
    }
    const { say, asks, blocked } = agent.composeReply(call, r, event);
    if (blocked) {
      console.log("  gate blocked the AI's own words");
      call.log.push({ who: 'gate', text: r.talk, why: blocked }); // shown to the operator: what was stopped
    }
    for (const slot of asks) agent.askUser(call, slot);
    armWaitTimer(call);
    publish(); // the picture reaches the phone now; the voice follows when its clip is ready
    await speak(call, [say], false, isReply);
    return r;
  } catch (e) {
    console.error('think failed:', problem(e));
    await speak(call, fallback(), false, isReply);
    return {};
  }
}

// Whenever something new is known, Claude thinks of what the operator could ask next: ready picture questions, and
// questions of its own for exactly this situation (agent.wantsPlan decides when). They are buttons on the operator's
// screen and reach the phone only when pressed. Nobody waits for this, and the call goes on without it.
const planning = new WeakSet();
function planFollowUps(call) {
  if (planning.has(call) || !agent.wantsPlan(call)) return;
  planning.add(call);
  call.plannedWith = agent.learned(call);
  const knew = { ...call.facts };
  followUps(call)
    .then(({ ask, own }) => {
      if (hasEnded(call)) return;
      agent.planQuestions(call, ask, own, knew);
      publish();
    })
    .catch((e) => console.error('no suggestions:', problem(e)))
    .finally(() => planning.delete(call));
}

// The desk's microphone can hear the AI's own voice from the speaker. Words that are mostly what it just said are not a turn.
// Only for a recorded clip: live words are checked on the desk (operator-audio.js), which knows when the AI was speaking,
// so an operator who repeats a fact to be sure is still answered.
function isEcho(call, text) {
  const split = (t) =>
    t
      .replace(/[۔؟،!?.:]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  const words = split(text);
  if (words.length < 6) return false; // a short question shares too many everyday words with what was said
  const said = new Set(
    call.log
      .filter((l) => l.who === 'ai')
      .slice(-3)
      .flatMap((l) => split(l.text)),
  );
  return words.filter((w) => said.has(w)).length / words.length >= 0.85;
}

// Words count only on a call that was picked up: the microphone may still hear the room before and after it.
const NO_CALL = { error: 'No call on the line, so nobody was asked.' };

// The AI failed or was too slow, but the operator's words were heard: show them on the phone as they
// are, a question with yes and no under it. Saying "I couldn't hear you" would be untrue.
function showWords(call, text) {
  call.log.push({ who: 'operator', text });
  const asked = looksAsked(text);
  const answers = asked && buttonsFor(text);
  if (asked && !answers) return [agent.LINES.other]; // an open question, and no AI to draw its answers
  agent.passOn(call, text, agent.cleanShow({ answers }, asked));
  armReplyTimer(call);
  publish();
  return [agent.messageLine(call)];
}

async function handleQuestion(desk, input) {
  if (!talking(desk)) return NO_CALL;
  const { call } = desk;
  if (input.audio) {
    const text = await hear(input); // Azure, with its key: then the clip is handled as typed words
    if (desks.holderOf(call) !== desk) return NO_CALL; // it ended while the clip was being heard
    if (text === '') return { sound: 'noise' };
    if (text && isEcho(call, text)) return { sound: 'noise' };
    if (text) input = { text, spoken: true };
  }
  // What operators say to the agent itself (hello? who is this? hold on) has a set answer: no AI, no wait.
  const chat = input.text && quickSay(input.text);
  const quick = input.text && quickSlot(input.text);
  if (chat || quick) call.unclear = false;
  if (chat) {
    console.log(`quick -> ${chat.say ?? chat.slot}`);
    call.log.push({ who: 'operator', text: input.text });
    await speak(call, [agent.composeReply(call, chat).say], false, isReply);
    return { text: input.text, slot: chat.slot };
  }
  // The questions every operator asks need no AI: recognised by their words, answered or asked at once.
  if (quick) {
    console.log(`quick -> ${quick}`);
    call.log.push({ who: 'operator', text: input.text });
    const { say, ask } = agent.composeReply(call, { talk: '', facts: [quick], ask: null, slot: quick });
    if (ask) agent.askUser(call, ask);
    armWaitTimer(call);
    publish();
    await speak(call, [say], false, isReply);
    return { text: input.text, slot: quick };
  }
  if (mode === 'live') {
    const r = await live(desk, input, () => (input.text ? showWords(call, input.text) : [agent.LINES.repeat]));
    armWaitTimer(call);
    return { text: r.heard, slot: r.slot, sound: r.sound, unclear: r.unclear };
  }
  const understood = await understand(input);
  if (desks.holderOf(call) !== desk) return NO_CALL;
  const { transcript, sound } = understood;
  // Not sorted (the AI failed), but heard: the words go to the phone, never "please repeat".
  const slot = understood.slot ?? (transcript && (looksAsked(transcript) ? 'custom' : 'instruction'));
  if (sound === 'noise') return { sound };
  call.log.push({ who: 'operator', text: transcript || '(unclear)' });
  if (slot === 'instruction') agent.passOn(call, transcript);
  const answers = slot === 'custom' && buttonsFor(transcript); // no AI pictures here: yes and no, or a number
  if (answers) agent.passOn(call, transcript, agent.cleanShow({ answers }, true));
  publish();
  if (slot === 'custom' && !answers) {
    await speak(call, [agent.LINES.other], false, isReply);
    return { text: transcript, slot: 'other' };
  }
  // No answer in time, or nothing heard: ask to repeat rather than guess.
  await speak(call, slot && transcript ? agent.answer(call, slot).say : [agent.LINES.repeat], false, isReply);
  armWaitTimer(call);
  return { text: transcript, slot };
}

// The live camera asks what the AI sees. The picture is looked at and forgotten: not kept, not shown to anyone.
// The answer is { looked, marks, id } or, when the AI could not look, { looked: false, wait }: ask again after so many
// ms. Finding nothing and not looking are different things, and the phone must know which it was.
const MOST_LOOKS = 30; // per call, to protect the quota
const BUSY_MS = 1500; // another phone's picture is being looked at
const TROUBLE_MS = 5000; // after an error
const looks = new WeakMap(); // by call: { used, seen }, seen: what was found in the last few pictures
const looksOf = (call) => {
  if (!looks.has(call)) looks.set(call, { used: 0, seen: [] });
  return looks.get(call);
};
let looking = false;
async function lookForProblems(call, jpeg) {
  if (jpeg.toString('hex', 0, 3) !== 'ffd8ff') throw new agent.Refused('Not a JPEG photo');
  const mine = looksOf(call);
  const notNow = (wait) => ({ looked: false, marks: [], wait });
  if (mine.used >= MOST_LOOKS || !agent.mayPhotograph(call)) return notNow(60e3);
  if (looking) return notNow(BUSY_MS);
  if (liveRest()) return notNow(liveRest());
  mine.used += 1;
  looking = true;
  try {
    const found = { id: randomUUID(), ...(await lookLive(jpeg)) };
    mine.seen = [...mine.seen, found].slice(-3);
    return { looked: true, id: found.id, marks: found.marks };
  } catch (e) {
    console.error('camera not understood:', problem(e));
    return notNow(Math.max(TROUBLE_MS, liveRest())); // the camera works without the AI
  } finally {
    looking = false;
  }
}

function readMarks(text) {
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}

// Once help is approved and the place is known, find the way by road and let the ambulance set off.
const routing = new WeakSet(); // calls whose way is being looked up
async function dispatchHelp(call) {
  if (routing.has(call) || hasEnded(call) || !agent.canSendHelp(call)) return;
  const place = call.location;
  routing.add(call);
  const route = await roadRoute(agent.ambulanceStart(call), place).finally(() => routing.delete(call));
  if (hasEnded(call)) return;
  if (call.location !== place) return dispatchHelp(call); // it changed meanwhile: look again
  agent.sendHelp(call, Date.now(), route);
  publish();
}

const PLACE_WAIT_MS = 6000; // the AI needs 3 to 5 seconds for a photo
// The user's photo goes to the operator as it is. The AI looks at it only to choose the next picture question, and to mark
// the place if nobody has.
async function receivePhoto(call, jpeg, flag) {
  if (jpeg.toString('hex', 0, 3) !== 'ffd8ff') throw new agent.Refused('Not a JPEG photo');
  // No flag at all: they showed no place. '' is a mistake, and Number('') is 0.
  const at = (side) => (flag.has(side) ? Number(flag.get(side) || NaN) : undefined);
  const say = agent.addPhoto(call, {
    id: randomUUID(),
    x: at('x'),
    y: at('y'),
    marks: readMarks(flag.get('marks')),
    region: readMarks(flag.get('region')),
    sees: flag.get('sees'),
    match: Number(flag.get('match')),
  });
  photos.set(call, jpeg);
  const seen = call.photo.sees
    ? `, looks like: ${call.photo.sees}${call.photo.match ? ` ${call.photo.match}%` : ''} (not confirmed)`
    : '';
  const { x, region } = call.photo;
  const flagged =
    x === undefined ? 'no place marked' : region && !region.manual ? 'place marked by the camera' : 'with a flag';
  const entry = { who: 'user', text: `photo: sent, ${flagged}${seen}` };
  call.log.push(entry);
  publish();
  // look: this very picture was looked at by the live camera, so the AI is not asked again.
  const known = looksOf(call).seen.find(({ id }) => id === flag.get('look'));
  const mayLook = !known && (usedBy(call).photos += 1) <= MOST_PHOTO_CHECKS;
  const finding = known || !mayLook ? Promise.resolve(known ?? { marks: [], ask: [] }) : lookAtSent(jpeg);
  const { id } = call.photo;
  const marking = finding
    .then(({ marks, ask }) => {
      if (hasEnded(call)) return;
      const asking = call.pending;
      agent.askAboutPhoto(call, ask);
      if (call.pending !== asking) armWaitTimer(call);
      if (agent.markPhoto(call, id, marks)) entry.text = 'photo: sent, place marked by the camera';
      publish();
    })
    .catch((e) => console.error('photo not understood:', problem(e)));
  if (x !== undefined || !mayLook) return void (say.length && (await speak(call, say)));

  // Sent before the AI had found anything: someone in panic presses at once. The operator has the photo already. The AI
  // looks at it now, and the voice waits a moment for that, so that it can say that a place is marked.
  // Not waited for: the phone must not think that its photo was lost, and send it again.
  Promise.race([marking, new Promise((done) => setTimeout(done, PLACE_WAIT_MS))])
    .then(() => say.length && call.photo?.id === id && speak(call, agent.photoNews(call)))
    .catch((e) => console.error('photo not told:', problem(e)));
}

// The operator takes the call their desk shows. The first one to press gets it: nothing here waits for anything.
function answerCall(desk, operator) {
  const { call } = desk;
  if (!desks.claim(desk, call)) return;
  if (operator) acceptedBy.set(call, operator);
  if (call.status !== 'approved') call.status = 'active'; // taken over from an operator who disappeared: still approved
  call.answeredAt ??= Date.now();
  publish();
  greeting.add(call);
  // Fixed words: no AI to wait for, and always the same greeting. Its first sentence is always recorded, so it is
  // heard at once while the rest, which depends on what was tapped, is still being made.
  // Each part is its own clip: most are recorded sentences, so the operator never waits in silence for one long clip.
  if (retell?.desk === desk) {
    greeting.delete(call);
    return speak(call, [agent.situation(call)]);
  }
  // The first two say who is calling and what happened: nothing comes before them. The last one gives the operator
  // the turn, so what is tapped meanwhile comes before it.
  const parts = agent
    .situationParts(call)
    .filter(Boolean)
    .map((part, i, all) => speak(call, [part], false, { first: i < 2, last: i === all.length - 1 }));
  // Once the desk has every part, it puts urgent news in the right place itself. A slow voice holds it up only so long.
  const longest = new Promise((done) => setTimeout(done, Number(process.env.GREETING_MS ?? 9000)));
  Promise.race([Promise.allSettled(parts), longest]).then(() => greeting.delete(call));
  return parts.at(-1);
}

// One turn of a Retell call: run the operator's words through the same agent, collect what it says,
// and send that back as this turn's reply (empty if it stays quiet).
const retellDesks = new WeakMap(); // by line: the desk whose call it carries
async function retellTurn(line, id, run) {
  const turn = [];
  retell = { line, turn, desk: retellDesks.get(line) };
  try {
    await run();
  } catch (e) {
    console.error('retell turn:', problem(e));
  }
  if (retell?.turn === turn) retell.turn = null;
  line.respond(id, turn.join(' '));
}

// An operator who disappeared gives the call back, so another one takes it. The next one is told everything from the
// beginning, so what the last one had heard no longer counts.
const canAnswer = (desk) => !desks.holds(desk) && ['ringing', 'preparing', 'approved'].includes(desk.call.status);
function giveBackCalls() {
  const left = desks.giveBack();
  for (const call of left) {
    if (call.status === 'active') call.status = 'ringing';
    call.unclear = false;
    voices.delete(call);
    greeting.delete(call);
    call.log.push({ who: 'user', text: 'desk: the operator was disconnected, the call is back in the line' });
  }
  return left.length > 0;
}
let onDuty = '';
setInterval(() => {
  const now = desks
    .onDuty()
    .map(({ key }) => key)
    .join('\n'); // everyone's desk shows who is on duty
  if (giveBackCalls() || now !== onDuty) publish();
  onDuty = now;
}, 1000).unref();

const RETELL_DIAL_MS = 20e3; // connecting takes a few seconds; after this the line is free again
const LONGEST_WORDS = 2000; // letters in one typed question: it is shown on the phone and sent to the AI

// Each route gets the body, then the call of the phone that sent it. The operator's routes get their desk
// instead of that phone's call (staff), and use the call on it.
const routes = {
  // fall: the phone felt a hard fall just before (true), or nobody touched it after one and it calls by itself ('auto').
  'POST /start': ({ emergency_type, scanning, fall, ...location }, _, phone) => {
    if (!agent.EMERGENCIES.includes(emergency_type)) throw new agent.Refused('Unknown emergency');
    if (calls.has(phone)) return publish(); // pressed twice: the call it has goes on
    makeRoom();
    const call = agent.newState();
    Object.assign(call, { id: randomUUID(), startedAt: Date.now(), flags: [], nextFlag: 1 });
    agent.seen(call, Date.now()); // a phone that is gone before its first check-in is noticed too
    call.scanning = scanning === true; // set before the first question, so it gets the longer time
    agent.tap(call, 'emergency_type', emergency_type); // validates the value
    if (fall === 'auto' || fall === true) call.fall = { at: Date.now(), auto: fall === 'auto', tapped: false };
    try {
      agent.setLocation(call, location);
    } catch {} // no usable location must never stop the call
    call.status = 'preparing';
    agent.nextQuestion(call);
    calls.set(phone || randomUUID(), call); // help must never fail for want of an id
    setTimeout(publish, agent.PREPARE_MS); // ring by then, answered or not
    armWaitTimer(call);
    const where = call.location ? ', location shared' : '';
    if (call.fall?.auto)
      call.log.push({ who: 'user', text: `phone: placed the call itself after a hard fall${where}` });
    else call.log.push({ who: 'user', text: `emergency: ${emergency_type}${where}` });
    if (call.fall && !call.fall.auto) call.log.push({ who: 'user', text: 'phone: felt a hard fall (not confirmed)' });
    // The phone confirms the place on its map before it calls, and sends both together.
    if (call.location?.confirmed) call.log.push({ who: 'user', text: 'location confirmed on the map' });
    publish();
  },
  // The operator chooses whom to take. Only until a call is picked up: nobody is left in the middle of one.
  'POST /pick': ({ id }, desk) => {
    const call = [...calls.values()].find((waiting) => waiting.id === id);
    if (!call || desks.holds(desk)) return;
    if (desks.holderOf(call)) return { taken: desks.holderOf(call).name };
    Object.assign(desk, { call, moved: null });
    publish();
  },
  // The operator may pick up while the caller is still answering the first pictures: nobody is made to wait.
  // id: the call the operator was looking at, so a late press cannot answer the next caller.
  // taken: another operator was faster.
  'POST /accept': ({ id }, desk, _, operator) => {
    const wanted = id && [...calls.values()].find((call) => call.id === id);
    const holder = wanted && desks.holderOf(wanted);
    if (holder && holder !== desk) return { taken: holder.name };
    if ((id && id !== desk.call.id) || !canAnswer(desk)) return;
    return answerCall(desk, operator);
  },
  // The desk is about to call Retell, which carries one call at a time. busy: another desk is using it.
  'POST /retell': ({ id }, desk) => {
    const calling = retellFor && Date.now() - retellFor.at < RETELL_DIAL_MS;
    if ((retell && retell.desk !== desk) || (calling && retellFor.desk !== desk)) return { busy: true };
    retellFor = { desk, id: id ?? desk.call.id, at: Date.now() };
  },
  // The desk's page is still there: sent every few seconds.
  'POST /beat': (_, desk) => {
    desk.beatAt = Date.now();
  },
  // A caller can mark other people without changing the dispatch location.
  'POST /flag': ({ session, id, remove, lat, lng }, call) => {
    if (!session || call.id !== session || call.status === 'rejected') throw new agent.Refused('Session closed');
    const flag = call.flags.find((f) => f.id === id);
    if (id != null && !flag) throw new agent.Refused('Flag no longer exists');
    if (remove) {
      if (!flag) throw new agent.Refused('Select a flag');
      call.flags = call.flags.filter((f) => f !== flag);
    } else {
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
        throw new agent.Refused('Invalid point');
      if (!flag && call.flags.length >= 20) throw new agent.Refused('Flag limit reached');
      if (flag) Object.assign(flag, { lat, lng });
      else call.flags.push({ id: call.nextFlag++, lat, lng });
    }
    call.log.push({
      who: 'user',
      text: `Person ${id ?? call.nextFlag - 1} · ${remove ? 'flag removed' : flag ? 'flag moved' : 'flag added'}`,
    });
    publish();
  },
  'POST /location': async (location, call) => {
    if (location.session && location.session !== call.id) throw new agent.Refused('Session closed');
    if (call.status === 'idle') return;
    const say = agent.setLocation(call, location);
    if (location.confirmed) handTouched(call); // a pin set by hand; GPS alone is not a touch
    if (location.confirmed) call.log.push({ who: 'user', text: 'location confirmed on the map' });
    if (agent.helpIsOff(call)) call.help = null; // the place moved, by a pin or a better GPS fix: find a new way there
    dispatchHelp(call);
    publish(); // the map moves at once; the voice follows
    if (say.length) await speak(call, say);
  },
  // fixed: changed on the screen for that, so the old answer was wrong. value null: they don't know after all.
  'POST /tap': async ({ slot, value, fixed }, call) => {
    const before = agent.valueOf(call, slot);
    const { say, urgent, reply, corrects, fresh } = agent.tap(call, slot, value);
    if (corrects || isSettling(call, slot)) {
      armWaitTimer(call);
      return answerChanged(call, slot, before, fixed === true);
    }
    // The same button pressed again and again is one piece of news, so it is one line in the call.
    if (before !== value || fresh) call.log.push({ who: 'user', text: `${slot}: ${value}` });
    armWaitTimer(call); // clears the timer once the pending question is answered
    if (!say.length) return publish();
    // A tap is a fixed sentence, so it is spoken at once: the AI has nothing to add to it.
    publish();
    await speak(call, say, urgent, { reply });
  },
  'POST /skip': ({ slot }, call) => {
    if (slot === call.pending) return skipQuestion(call);
  }, // the user tapped "don't know"
  'POST /alive': () => {}, // any touch on the phone during a call (see TOUCHES)
  // The phone is still there: sent every few seconds, without anyone touching it.
  'POST /here': async ({ hidden, camera, changing }, call) => {
    agent.seen(call, Date.now(), hidden);
    const wasHeld = agent.heldBack(call);
    const wasChanging = call.changing;
    call.aiming = camera === true;
    call.changing = changing === true;
    if (wasChanging !== call.changing) publish(); // the operator sees that an answer may be about to change
    if (wasHeld && !agent.heldBack(call)) {
      armWaitTimer(call); // what was held back shows now, with its full time
      clearTimeout(replyTimers.get(call)?.timer); // or the old one still ends the question at its first deadline
      replyTimers.delete(call);
      armReplyTimer(call);
    }
    await tellContact(call);
  },
  // The phone heard the beeps of an alarm (public/user/alarm.js). Told as heard, never as a fire.
  'POST /heard': async (_, call) => {
    const say = agent.heardAlarm(call, Date.now());
    if (!call.alarm || call.alarm.told) return;
    call.alarm.told = true;
    call.log.push({ who: 'user', text: 'phone: hears an alarm (not confirmed)' });
    publish();
    if (say.length) await speak(call, say);
  },
  // The phone felt a hard knock and then stillness during the call (public/user/fall.js). Told as felt, never as a fall.
  'POST /fell': async (_, call) => {
    if (call.fall) return; // once: the opening or an earlier line told it already
    const say = agent.felt(call, Date.now());
    if (!call.fall) return; // no call
    call.log.push({ who: 'user', text: 'phone: felt a hard fall (not confirmed)' });
    publish();
    if (say.length) await speak(call, say);
  },
  // Answers light up one by one, and a blink or one touch picks (public/user/scanning.js).
  'POST /scanning': async ({ on }, call) => {
    if (call.status === 'idle') return;
    const say = agent.setScanning(call, on);
    call.log.push({ who: 'user', text: `answering: ${on ? 'by blinking or one touch' : 'by tapping'}` });
    armWaitTimer(call); // the question on the screen gets the new time
    publish();
    if (say.length) await speak(call, say);
  },
  // spoken: heard by the desk's microphone, so it may be the room and not the operator.
  'POST /ask': ({ text = '', spoken }, desk) => {
    if (typeof text !== 'string') throw new agent.Refused('No words');
    if (text.length > LONGEST_WORDS) throw new agent.Refused('Too long. Ask one thing at a time.');
    if (!text.trim() && spoken !== true) return {}; // Enter in an empty box is not a question
    return handleQuestion(desk, { text: text.trim(), spoken: spoken === true });
  },
  // The operator pressed a question the AI suggested. It goes to the phone as their own, without another look by the AI.
  'POST /suggestion': ({ id, slot, question }, desk) => {
    const { call } = desk;
    if (!talking(desk) || id !== call.id) return;
    call.log.push({ who: 'operator', text: agent.takeSuggestion(call, { slot, question }) });
    armWaitTimer(call);
    publish();
  },
  // id: the call the operator was looking at, so a late press cannot decide the next one.
  'POST /decision': ({ approve, id }, desk) => {
    const { call } = desk;
    if (typeof approve !== 'boolean') throw new agent.Refused('Approve or reject?');
    if (!desks.holds(desk) || !agent.canDecide(call) || (id && id !== call.id)) return;
    call.status = approve ? 'approved' : 'rejected';
    if (approve) call.approvedOn ??= agent.valuesNow(call);
    if (!approve) return closeCall(desk, call.id); // no help is coming: the call ends, and is kept as rejected
    dispatchHelp(call);
    armStay(call); // from here nobody asks them anything: the phone stays with them
    publish();
  },
  // The desk left out a line because one of its facts was corrected before it was heard. Two desks may both say so.
  'POST /outdated': ({ id }, desk) => {
    if (!desks.holds(desk)) return;
    const { call } = desk;
    const said = voices.get(call);
    const left = said?.facts.get(id);
    said?.unbegun.delete(id);
    if (!said?.facts.delete(id)) return;
    const entry = said.unheard.get(id); // none if they heard its beginning before something urgent cut it off
    if (entry) entry.unsaid = true;
    publish();
    return sayRest(call, left);
  },
  // The desk began to say this line: only what was heard needs correcting later.
  'POST /told': ({ id }, desk) => {
    if (!desks.holds(desk)) return;
    const { call } = desk;
    const said = voices.get(call);
    const facts = said?.facts.get(id);
    Object.assign(said?.told ?? {}, facts);
    said?.unheard.delete(id);
    said?.unbegun.delete(id);
    if (facts && 'emergency_type' in facts) {
      knew(call, 'what');
      sendProof();
    }
  },
  // The operator has seen that something changed after they approved help.
  'POST /noted': ({ key, id }, desk) => {
    const { call } = desk;
    if (!desks.holds(desk) || (id && id !== call.id) || !Object.hasOwn(call.changed, key)) return;
    call.changed[key].noted = true;
    call.log.push({ who: 'operator', text: 'Seen: changed after approval' });
    publish();
  },
  // The user has seen the operator's message. lines: what was on their screen.
  'POST /read': async ({ lines }, call) => {
    if (!call.message || call.message.read) return;
    const say = agent.readMessage(call, lines);
    if (!call.message.read) return publish(); // more arrived meanwhile: their phone shows it
    call.log.push({ who: 'user', text: 'message: seen' });
    armWaitTimer(call); // the question behind it gets its full time
    publish();
    if (say.length) await speak(call, say, false, isReply);
  },
  // The user tapped an answer under the operator's own question (null: they don't know).
  // question, label: the one they were looking at, and the words on the button.
  // change: the number of an earlier answer that this one replaces.
  'POST /reply': async ({ value, question, label, change }, call) => {
    if (change !== undefined) {
      const was = agent.changeAnswer(call, change, value ?? null, { question, label });
      if (was !== agent.valueOf(call, change)) return answerChanged(call, change, was, true);
      return publish();
    }
    const { message } = call;
    if (!agent.canReply(call, value, question, label)) return publish(); // their phone shows the question that is open now
    const say = agent.reply(call, value ?? null, { tapped: true, question });
    const tapped =
      value == null
        ? "don't know"
        : (message.options[value]?.label ?? (message.answers === 'number' ? ['1', '2', '3', '4+'][value] : value));
    call.log.push({ who: 'user', text: `answer to "${message.lines.at(-1)}": ${tapped}` });
    publish();
    const about = value == null ? undefined : call.last;
    if (say.length) await speak(call, say, false, { ...isReply, about });
  },
  'POST /voice': ({ provider }) => {
    if (VOICES.includes(provider)) voice = provider;
    return { voice };
  },
  'POST /mode': ({ mode: m }) => {
    if (MODES.includes(m)) mode = m;
    return { mode };
  },
  // The call on the desk ends and the most urgent caller comes next.
  // id: the call the operator meant, so a second press cannot end the next one.
  'POST /reset': ({ id }, desk) => closeCall(desk, id),
  // Help arrived.
  'POST /resolve': ({ id }, desk) => {
    if (desks.holds(desk) && agent.canResolve(desk.call)) closeCall(desk, id, 'resolved');
  },
  // Operator accounts (auth.js). Anyone signed in may add or remove one, but not their own.
  'GET /dashboard/operators': () => auth.operators(),
  'POST /dashboard/operators': ({ email, password }) => auth.addOperator(email, password),
  'POST /dashboard/operators/remove': ({ id }, _, __, operator) => auth.removeOperator(id, operator),
};
function closeCall(desk, id, outcome) {
  const { call } = desk;
  if (id && id !== call.id) return;
  if (call.answeredAt) desk.lastProof = { at: Date.now(), proof: { ...proofOf(call), over: true } };
  keepCrewCard(call, outcome);
  closeFamilyLink(call, outcome);
  archive(call, outcome);
  clearTimeout(waitTimers.get(call));
  clearTimeout(replyTimers.get(call)?.timer);
  clearTimeout(stayTimers.get(call));
  for (const [phone, open] of calls) if (open === call) calls.delete(phone);
  publish(); // the next caller comes to this desk (desks.seat)
}

// A request's fields. Anything that is not a JSON object is the sender's mistake.
async function readFields(req, limit) {
  let body;
  try {
    body = JSON.parse((await readBody(req, limit)).toString() || '{}');
  } catch (e) {
    if (e instanceof SyntaxError) throw new agent.Refused('unreadable data');
    throw e;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new agent.Refused('unreadable data');
  return body;
}

// A deploy, a restart or a crash stops the server: the calls still going are saved first, as ended.
// A second Ctrl-C does not wait.
async function stop(code) {
  const saving = Promise.all([...calls.values()].map((call) => archive(call)));
  await Promise.race([saving, new Promise((done) => setTimeout(done, 4000))]); // the host waits only a few seconds
  process.exit(code); // also stops the Retell tunnel (retell.js)
}
process.once('SIGTERM', () => stop(0));
process.once('SIGINT', () => stop(0));
process.on('uncaughtException', (e) => {
  console.error('crashed:', problem(e));
  stop(1);
});

function readBody(req, limit = 5e6) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) (reject(Object.assign(Error('body too large'), { status: 413 })), req.destroy());
      else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const TYPES = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  ttf: 'font/ttf',
  svg: 'image/svg+xml',
  png: 'image/png',
  webp: 'image/webp',
  json: 'application/json',
};

// Short addresses for the pages. Everything else is served from its own folder in public/.
const PAGES = {
  '/': 'dashboard/home.html',
  '/user.html': 'user/user.html',
  '/operator.html': 'operator/operator.html',
  '/demo.html': 'demo.html',
  '/crew.html': 'operator/crew.html',
  '/home': 'dashboard/home.html',
  '/launch.html': 'dashboard/launch.html',
  '/login.html': 'operator/login.html',
  '/proof': 'dashboard/proof.html',
  // The landing page and the city view lead to the same two pages: one design for the caller and the operator.
  '/dashboard': 'demo.html',
  '/dashboard/': 'demo.html',
  '/dashboard/index.html': 'demo.html',
  '/dashboard/operator.html': 'operator/operator.html',
};

// The file behind an address, or null. Only these folders and file types can be opened from outside.
function findFile(pathname) {
  if (Object.hasOwn(PAGES, pathname)) return `public/${PAGES[pathname]}`;
  if (/^\/crew\/[\w-]{36}$/.test(pathname)) return 'public/operator/crew.html'; // the page holds nothing: the key is checked by /handover
  if (/^\/family\/[\w-]{36}$/.test(pathname)) return 'public/user/family.html'; // the same: /family-status checks it
  if (/^\/(user|operator|shared|brand|dashboard)\/[\w-]+\.(html|js|css|svg|ttf|webp)$/.test(pathname))
    return `public${pathname}`;
  if (/^\/pictures\/(\w+\.png|index\.json)$/.test(pathname)) return `public${pathname}`;
  if (/^\/leaflet\.(js|css)$/.test(pathname)) return `node_modules/leaflet/dist${pathname}`;
  if (pathname === '/speech-sdk.js')
    return 'node_modules/microsoft-cognitiveservices-speech-sdk/distrib/browser/microsoft.cognitiveservices.speech.sdk.bundle-min.js';
  // Retell's browser SDK, and the one library it needs.
  if (pathname === '/retell-sdk.mjs') return 'node_modules/retell-client-js-sdk/dist/index.modern.mjs';
  if (pathname === '/eventemitter3.mjs') return 'node_modules/eventemitter3/dist/eventemitter3.esm.js';
  if (/^\/audio\/[0-9a-f]{40}\.(wav|mp3)$/.test(pathname)) return `voices/${pathname.slice('/audio/'.length)}`;
  return null;
}

// Each file is compressed once, not for every visitor: compressing holds up the call while it runs.
const zipped = new Map();
function compressed(key, body) {
  if (!zipped.has(key)) zipped.set(key, gzipSync(body));
  return zipped.get(key);
}

// The code on the host's screen, as one SVG path. Phones cannot open "localhost", so a laptop shows its Wi-Fi address.
async function phoneCode(req) {
  const { host = '' } = req.headers;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host);
  const site = local
    ? await phoneLink()
    : `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${host}`;
  if (!site) return { url: null, local };
  const url = `${site}/${pin.required ? `join/${pin.joinCode()}` : 'user.html'}`;
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return { url, local, size, path };
}

// Every route must say who it is for (access.js): one that was forgotten stops the server here, not in a demo.
for (const route of Object.keys(routes)) if (!Object.hasOwn(ROUTES, route)) throw Error(`${route} is not in access.js`);
const locks = { pin: pin.required, accounts: auth.required };
const signIns = guessGuard();

// Only a page on this site may be sent to after signing in.
const safeNext = (next) => (/^\/(?!\/)[\w./-]*$/.test(next ?? '') ? next : '/operator.html');

// What the user does by hand. Each one shows they are still there.
const TOUCHES = new Set(['/tap', '/skip', '/read', '/reply', '/flag', '/alive', '/scanning', '/photo']);

const server = createServer(async (req, res) => {
  const json = (code, data) =>
    res
      .writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      .end(JSON.stringify(data ?? {}));
  const https = req.headers['x-forwarded-proto'] === 'https';
  const secure = https ? '; Secure' : '';
  for (const [name, value] of Object.entries(SAFE_HEADERS)) res.setHeader(name, value);
  if (https) res.setHeader('strict-transport-security', 'max-age=31536000');
  if (!URL.canParse(req.url, 'http://x')) return json(400, { error: 'bad address' }); // such as "//"
  const { pathname, searchParams } = new URL(req.url, 'http://x');
  try {
    // A crew link's key stands in for signing in, for that one call's card and photo only. A family link's: how far help is.
    if (searchParams.has('key') && req.method === 'GET') {
      const key = searchParams.get('key');
      res.setHeader('Cache-Control', 'no-store');
      if (pathname === '/handover') {
        const card = crewCardOf(key);
        return card ? json(200, card) : json(404, { error: 'This crew link is not valid.' });
      }
      if (pathname === '/family-status') {
        const card = familyStatus(key, phoneOf(req));
        return card ? json(200, card) : json(404, { error: 'This link no longer works.' });
      }
      const live = crewLive.get(key);
      const photo = live?.photo ? { id: live.photo.id, jpeg: photos.get(live) } : crewPhotos.get(key);
      if (photo && pathname === `/photo/${photo.id}.jpg`)
        return res.writeHead(200, { 'content-type': 'image/jpeg' }).end(photo.jpeg);
    }
    const operator = auth.operatorOf(req.headers.cookie);
    const role = operator ? 'host' : pin.roleOf(req.headers.cookie);
    const deskKey = deskKeyOf(req.headers.cookie, operator);
    const page = findFile(pathname);
    const level = levelOf(req.method, pathname, { file: page, asUser: searchParams.get('role') === 'user' });
    if (!level) return json(404, { error: 'not found' });
    if ((req.method === 'POST' || pathname === '/logout') && fromElsewhere(req.headers))
      return json(403, { error: 'This came from another site.' });
    // A second desk where nobody signs in: the browser remembers its name.
    // Before the PIN, which would lose it. A name opens nothing.
    if (page === 'public/operator/operator.html' && searchParams.has('desk')) {
      const name = searchParams.get('desk');
      const age = DESK_NAME.test(name) ? 86400 : 0;
      res.setHeader('set-cookie', `desk=${age ? name : ''}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure}`);
      return res.writeHead(302, { location: pathname, 'cache-control': 'no-store' }).end();
    }
    if (!mayOpen(level, { operator, role }, locks)) {
      const needsPin = pin.required && role !== 'host';
      if (page) {
        const door = needsPin ? '/launch.html' : '/login.html';
        return res.writeHead(302, { location: `${door}?next=${encodeURIComponent(pathname)}` }).end();
      }
      return json(401, { error: needsPin ? 'Enter the demo PIN first.' : 'Sign in as an operator first.' });
    }
    if (pathname === '/launch') {
      if (pin.required && role !== 'host') return json(401, { length: pin.LENGTH, wait: pin.waitFor(addressOf(req)) });
      const phones = new Set([...clients.values()].filter((page) => page && typeof page === 'string')).size;
      return json(200, { ...(await phoneCode(req)), phones });
    }
    if (req.method === 'POST' && pathname === '/pin') {
      const { pin: typed, next } = await readFields(req, 1e3);
      if (!pin.required || !pin.check(typed, addressOf(req)))
        return json(401, { error: 'Wrong PIN', wait: pin.waitFor(addressOf(req)) });
      res.setHeader('set-cookie', pin.cookie('host') + secure);
      return json(200, { next: next ? safeNext(next) : null });
    }
    if (pathname.startsWith('/join/')) {
      if (pin.required && !role) {
        if (!pin.mayJoin(pathname.slice('/join/'.length)))
          return res.writeHead(302, { location: '/launch.html?expired=1' }).end();
        res.setHeader('set-cookie', pin.cookie('phone') + secure);
      }
      return res.writeHead(302, { location: '/user.html', 'cache-control': 'no-store' }).end();
    }
    if (req.method === 'POST' && pathname === '/login') {
      const { email, password, token, next } = await readFields(req, 1e4);
      if (!auth.required) return json(401, { error: 'Sign-in is not set up here.' });
      const from = addressOf(req);
      const wait = signIns.waitFor(from);
      if (wait) return json(429, { error: `Too many tries. Wait ${wait} seconds.`, wait });
      signIns.failed(from); // counted before the answer is known, so guesses sent all at once are counted too
      // With token: an invited operator choosing a password from the emailed link.
      const who = token ? await auth.choosePassword(token, password) : await auth.signIn(email, password);
      if (!who)
        return json(401, {
          error: token ? 'This link has expired. Ask for a new invite.' : 'Wrong email or password.',
        });
      signIns.forget(from);
      res.setHeader(
        'set-cookie',
        `op=${auth.pass(who)}; Path=/; Max-Age=${auth.HOURS * 3600}; HttpOnly; SameSite=Lax${secure}`,
      );
      return json(200, { email: who, next: safeNext(next) });
    }
    if (pathname === '/logout') {
      res.setHeader(
        'set-cookie',
        ['op', 'demo'].map((name) => `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`),
      );
      return res.writeHead(302, { location: pin.required ? '/' : '/login.html' }).end();
    }
    if (pathname === '/dashboard/activity') {
      return json(200, [...[...calls.values()].reverse().map(detail), ...history].map(summary));
    }
    // One call, still going or ended, with what the caller told and what was said.
    if (pathname === '/dashboard/call') {
      const found = [...[...calls.values()].map(detail), ...history].find((r) => r.id === searchParams.get('id'));
      return found ? json(200, found) : json(404, { error: 'This call is no longer kept.' });
    }
    if (pathname === '/events') {
      if (searchParams.get('role') === 'proof') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        proofPages.set(res, deskKey.key);
        req.on('close', () => proofPages.delete(res));
        return sendTo(res, 'proof', proofNow(deskKey.key));
      }
      const desk = searchParams.get('role') === 'user' ? null : deskOf(deskKey);
      const mine = desk ? null : phoneOf(req);
      if (!desk && clients.size >= MOST_PAGES) return json(503, { error: 'Too many phones at once.' });
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      clients.set(res, desk ?? mine);
      if (desk)
        Object.assign(desk, { beatAt: null }).pages.add(res); // judged by its check-ins once it sends one
      else callOf(mine).goneAt = null;
      req.on('close', () => {
        clients.delete(res);
        if (desk) {
          desk.pages.delete(res);
          if (!desk.pages.size) desk.leftAt = Date.now();
          return;
        }
        // When the last page of a phone goes, that phone is gone.
        if (![...clients.values()].includes(mine)) callOf(mine).goneAt = Date.now();
      });
      sendTo(res, 'state', viewFor(desk ?? mine));
      return desk ? sayUnbegun(res, desk) : undefined;
    }
    if (pathname === '/speech-token') {
      // A ten-minute pass for Azure's live listening (operator-audio.js): the key itself never reaches the browser.
      const region = process.env.AZURE_SPEECH_REGION || 'eastus';
      const pass =
        process.env.AZURE_SPEECH_KEY &&
        (await fetch(`https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
          method: 'POST',
          headers: { 'Ocp-Apim-Subscription-Key': process.env.AZURE_SPEECH_KEY },
          signal: AbortSignal.timeout(5000),
        }).catch(() => null));
      return pass?.ok ? json(200, { token: await pass.text(), region }) : json(404, { error: 'no live listening' });
    }
    if (pathname === '/handover') {
      return json(200, agent.handover(desks.find(deskKey.key)?.call ?? agent.newState(), Date.now()));
    }
    if (pathname === '/config') {
      const id = phoneOf(req) ? undefined : randomUUID();
      if (id) res.setHeader('set-cookie', `phone=${id}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax${secure}`);
      return json(200, {
        phone: id, // only on a first visit, for a browser that will not keep the cookie
        emergencies: agent.EMERGENCIES,
        questions: agent.QUESTIONS,
        voices: VOICES,
        voice,
        // Only for the desk: with it, anyone could start calls on the team's Retell account.
        retell: retellAgent &&
          mayOpen('staff', { operator, role }, locks) && {
            agentId: retellAgent.agentId,
            publicKey: process.env.RETELL_PUBLIC_KEY,
          },
        modes: MODES,
        mode,
      });
    }
    const phone = phoneOf(req);
    if (level === 'caller' && tooMany(callOf(phone))) return json(429, { error: 'Too many requests. Slow down.' });
    if (req.method === 'POST' && TOUCHES.has(pathname)) {
      if (handTouched(callOf(phone))) publish(); // "are you with us?" is answered: it leaves their screen
      tellContact(callOf(phone));
    }
    if (req.method === 'POST' && pathname === '/talk') {
      const audio = await readBody(req);
      return json(
        200,
        await handleQuestion(deskOf(deskKey), { audio, mime: req.headers['content-type'] || 'audio/webm' }),
      );
    }
    if (req.method === 'POST' && pathname === '/photo')
      return json(200, await receivePhoto(callOf(phone), await readBody(req), searchParams));
    if (req.method === 'POST' && pathname === '/look')
      return json(200, await lookForProblems(callOf(phone), await readBody(req, 1e6)));
    const pictured = [...calls.values()].find(({ photo }) => photo && pathname === `/photo/${photo.id}.jpg`);
    if (pictured)
      return res
        .writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' })
        .end(photos.get(pictured));
    const route = routes[`${req.method} ${pathname}`];
    if (route) {
      const body = await readFields(req, 1e5);
      return json(200, await route(body, level === 'staff' ? deskOf(deskKey) : callOf(phone), phone, operator));
    }

    const clip = CLIPS.get(pathname.match(/^\/audio\/([0-9a-f]{40})\.mp3$/)?.[1]);
    // The same words are always the same clip, so the browser keeps it and never asks twice.
    if (clip)
      return res
        .writeHead(200, { 'content-type': 'audio/mpeg', 'cache-control': 'max-age=31536000, immutable' })
        .end(clip);
    const file = page;
    if (!file) return json(404, { error: 'not found' });
    // Unchanged since the last visit: send nothing. Otherwise text goes out compressed, about a quarter of its size.
    const url = new URL(file, import.meta.url);
    const { mtimeMs, size } = await stat(url);
    const headers = {
      'content-type': TYPES[file.split('.').pop()],
      // The library's pictures do not change: a question must not wait to ask whether they did.
      'cache-control': file.endsWith('.png') ? 'max-age=86400' : 'no-cache',
      etag: `"${mtimeMs.toString(36)}-${size.toString(36)}"`,
    };
    if (req.headers['if-none-match'] === headers.etag) return res.writeHead(304, headers).end();
    const body = await readFile(url);
    if (/\.(html|m?js|css|svg|ttf)$/.test(file) && /\bgzip\b/.test(req.headers['accept-encoding'])) {
      return res
        .writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding' })
        .end(compressed(headers.etag + file, body));
    }
    res.writeHead(200, headers).end(body);
  } catch (e) {
    console.error(`${pathname}:`, problem(e));
    if (res.headersSent) return res.end();
    if (e.code === 'ENOENT') return json(404, { error: 'not found' });
    // Only what was written for the sender is told. The rest can name files, services or accounts: it stays in the log.
    json(e.status ?? 500, { error: e.status < 500 ? e.message : 'Something went wrong. Try again.' });
  }
});

// Retell connects when the operator starts a Retell call. Picking up answers the ringing call.
attachRetell(server, {
  onOpen: (line) => {
    const { desk, id } = retellFor ?? { desk: desks.all()[0] };
    retellFor = null;
    retellDesks.set(line, desk);
    // Another operator may have taken that caller while this was connecting: the next one is never answered by it.
    const wanted = desk && canAnswer(desk) && (!id || id === desk.call.id);
    return retellTurn(line, 0, () => (wanted ? answerCall(desk, desk.operator) : undefined)); // as /accept does
  },
  onTurn: (said, line, id) => {
    const desk = retellDesks.get(line);
    return retellTurn(line, id, () => (said && desk ? handleQuestion(desk, { text: said }) : undefined));
  },
  onClose: (line) => {
    if (retell?.line === line) retell = null;
  },
});

server.listen(PORT, async () => {
  console.log(`User:     http://localhost:${PORT}/user.html\nOperator: http://localhost:${PORT}/operator.html`);
  console.log(
    `Demo:     http://localhost:${PORT}/ (${pin.required ? 'PIN on' : 'no PIN: anyone with the link can call'})`,
  );
  console.log(`agent: ${mode}, voice: ${voice}`);
  if (voice === 'elevenlabs') record(agent.setLines(), agent.moodOf, agent.urgentNews());
  if (auth.required) auth.operators().catch((e) => console.error(e.message)); // who may still sign in
  if (!retellReady()) return;
  try {
    retellAgent = await setupRetell(PORT);
    console.log(`retell: agent ${retellAgent.agentId} reached at https://${retellAgent.host}`);
  } catch (e) {
    console.error('retell not available:', e.message);
    if (voice === 'retell') voice = VOICE_PROVIDERS[0];
  }
});
