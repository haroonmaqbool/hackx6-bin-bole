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

// The AI names its pictures as emoji (ai/prompts.js). Where the library has a clear drawing of the same thing,
// that is shown instead: an emoji is small, differs between phones, and some mislead (a pregnant woman for "belly").
const DRAWN = {
  '🧠': 'head',
  '🫀': 'chest',
  '🫁': 'chest',
  '💪': 'arm',
  '🦵': 'leg',
  '🔙': 'back',
  '🦶': 'foot',
  '✋': 'hand',
  '👁': 'eye',
  '👄': 'mouth',
  '🤮': 'vomiting',
  '🔪': 'knife',
  '🔫': 'pistol',
  '🚗': 'car',
  '🏍': 'motorcycle',
  '🚌': 'bus',
  '🚚': 'truck',
  '🔥': 'fire',
  '💨': 'smoke',
  '🚪': 'door',
  '🪟': 'window',
  '🏠': 'house',
  '👨': 'man',
  '👩': 'woman',
  '👶': 'baby',
  '🧒': 'child',
  '👴': 'elderly',
  '👵': 'elderly',
  '👪': 'family',
  '👥': 'people',
  '🩸': 'bleeding',
  '💊': 'pills',
  '🚫': 'none',
  '⬅': 'left',
  '➡': 'right',
  '🍳': 'kitchen',
  '🛏': 'bedroom',
  '🛋': 'living_room',
  '🏥': 'hospital',
  '🚑': 'ambulance',
  '🚓': 'police',
  '🐍': 'snake',
  '🐕': 'dog',
  '⚡': 'electricity',
  '🪜': 'ladder',
  '🏃': 'run',
  '🚶': 'walk',
  '💧': 'water',
  '🌊': 'flood',
  '🏫': 'school',
  '🕌': 'mosque',
  '🏪': 'shop',
  '🌳': 'tree',
  '🔑': 'key',
  '🤒': 'fever',
  '😨': 'scared',
  '💉': 'injection',
};
const ABOUT_BIRTH = /حمل|حاملہ|ولادت|پیدائش|زچگی/;
export function toPicture(icon, label = '') {
  const plain = icon.replace(/\ufe0f/g, '');
  const name = plain === '🤰' ? (ABOUT_BIRTH.test(label) ? 'pregnant' : 'belly') : DRAWN[plain];
  return known.has(name) ? name : icon;
}
