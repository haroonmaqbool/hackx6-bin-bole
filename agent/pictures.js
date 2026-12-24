// The picture library: every picture a question may show, by name. The files are in public/pictures, and
// index.json there lists them with the ARASAAC pictogram each was made from.
// The AI chooses from these names (ai/claude.js, ai/live-mode.js), so it can never put an unclear sign on the phone.
import { readFileSync } from 'node:fs';

export const PICTURES = Object.keys(
  JSON.parse(readFileSync(new URL('../public/pictures/index.json', import.meta.url), 'utf8')),
);
// Plain colours need no drawing: clothes, a bag, a door.
export const COLOURS = ['🔴', '🟠', '🟡', '🟢', '🔵', '🟣', '🟤', '⚫', '⚪'];

const known = new Set(PICTURES);
// Emoji still pass: a model without a fixed list may send one, and it beats an empty answer.
export const isPicture = (s) =>
  typeof s === 'string' && (known.has(s) || (s.length <= 12 && /^\p{Extended_Pictographic}/u.test(s)));
