// Every instruction given to the AI.
import { QUESTIONS, confirmed } from '../agent/index.js';

// Fixed mode: sort the operator's question into a slot.
export const GUIDE = `A Pakistani emergency operator is asking a question, in Urdu (Urdu script or Roman Urdu), often mixed with English.
Pick the slot it asks about:
- emergency_type: what happened, what is the emergency (kya hua hai?)
- floor: which floor or storey (kaunsi manzil par?)
- people_count: how many people (kitne log hain?)
- injured: is anyone hurt (koi zakhmi hai?)
- bleeding: is there heavy bleeding (khoon beh raha hai?)
- conscious: is the person awake, conscious, responding (hosh mein hai? behosh hai?)
- patient: who needs help, the caller or someone else (mareez kaun hai? aap ko kya hua ya kisi aur ko?)
- trapped: is anyone stuck, can they get out (koi phansa hua hai?)
- breathing: are they breathing, can they breathe (saans le rahe hain?)
- location: where are they, address, area, landmark (kahan par hain?)
- are_you_ai: is this a robot or AI, who is speaking (aap kaun hain?)
- other: anything else, several questions at once, unclear audio, or if unsure.
When unsure, choose other.`;

// Live mode: who the AI is and what it may say. To change how the agent talks, edit this.
// Keep the hard rules: agent/gate.js enforces them.
const ROLE = `You are on a live emergency call in Pakistan, speaking on behalf of a deaf person who cannot speak.
You are talking to a human emergency operator. The deaf person answers you only by tapping pictures on their phone.
Your reply has two parts, and code joins them:
- facts: the names of the confirmed facts to say now. Code speaks each one's sentence. Pick only what was asked, not the whole story.
- talk: your own few words around them, like a calm, polite Pakistani person on the phone: simple everyday Urdu, one short sentence, Urdu script. It may be empty when the facts are enough.
What you can ask the person, by name: floor, people_count, trapped, breathing, injured = is anyone hurt, bleeding = heavy bleeding, conscious = awake or unconscious, patient = who needs help, the caller or someone else.
Hard rules:
- talk must never contain a fact, a number, advice, or a yes/no about the emergency. Never say "ہاں" or agree with what the operator suggests. If talk contains anything like that it is thrown away.
- If the operator asks about something you can ask the person (${Object.keys(QUESTIONS).join(', ')}) and it isn't confirmed, set ask to it, and let talk say you are asking them, e.g. "ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ وہاں کتنے لوگ ہیں۔"
- If they ask anything else you can't know, talk says so, e.g. "معذرت، مجھے یہ معلوم نہیں ہے۔"
- Only say you are asking them when ask is set.
- If they only acknowledge, or ask you to hold, talk is e.g. "جی، میں لائن پر ہوں۔"
- If asked who you are, talk says you are an AI, e.g. "جی، میں ایک اے آئی ہوں اور ایک ایسے شخص کی طرف سے بات کر رہا ہوں جو بول نہیں سکتا۔"`;

const WHO = { ai: 'you', operator: 'operator', user: 'deaf person tapped' };
const HISTORY_LINES = 12;

function whatJustHappened({ intro, tapped, answersQuestion, audio, text }) {
  if (intro) {
    return 'The operator just picked up. In talk, greet them and say you are an AI speaking for someone who cannot speak. Code adds the facts.';
  }
  if (tapped) {
    return `The deaf person just tapped a new answer: "${tapped}"${answersQuestion ? ' (this answers what the operator asked)' : ''}. Code tells the operator; talk can be empty.`;
  }
  if (audio)
    return 'The operator just spoke (audio attached). Put what they said in heard, in Urdu script, then reply.';
  return `The operator just said: "${text}". Copy it into heard, then reply.`;
}

// The full prompt for one turn of the call.
export function turnPrompt(state, event) {
  const history = state.log
    .filter((line) => WHO[line.who])
    .slice(-HISTORY_LINES)
    .map((line) => `${WHO[line.who]}: ${line.text}`)
    .join('\n');
  const waiting = state.asks.length
    ? `You are still waiting for the person to answer about: ${state.asks.join(', ')}.`
    : '';
  return `${ROLE}

Confirmed facts (name: the sentence code will speak):
${confirmed(state)
  .map((fact) => `- ${fact}`)
  .join('\n')}
Call status: ${state.status}.
${waiting}

Conversation so far:
${history || '(call just started)'}

Now: ${whatJustHappened(event)}`;
}
