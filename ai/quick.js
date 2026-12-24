// The reflex before the AI: the questions every operator asks are recognised by their words, with no
// request to anyone, so the picture reaches the phone at once. Anything else goes to the AI.
// The whole question must be one of these forms: a keyword inside another question ("aag kahan lagi hai?",
// "floor par paani hai?") is a different question, and answering it from the keyword was a wrong answer.
// ponytail: Roman Urdu and Urdu script forms. Add spellings as operators use them.
const FORMS = {
  floor: /^(kaun ?si|konsi|kis|کون ?سی|کونسی|کس) (manzil|floor|منزل|فلور)( (par|pe|پر))?$/,
  people_count: /^(kitn[eay]+ (log|loug|afrad|banday)|کتنے (لوگ|افراد|بندے))$/,
  injured: /^((koi )?zakhmi|(کوئی )?زخمی)$/,
  bleeding: /^(kh[ou]+n (beh|nikal) raha|خون (بہہ|بہ|نکل) رہا)$/,
  conscious: /^(hosh mein|be ?hosh|ہوش میں|بے ?ہوش)$/,
  trapped: /^((koi )?phans[ae] hu[ae]|(کوئی )?پھنس[اے] ہو[ائے]+)$/,
  breathing: /^(saa?ns le rah[ea]|سانس لے رہ[اے])$/,
  location: /^((kahan|kidhar)( (par|pe))?|address|(کہاں|کدھر)( پر)?)$/,
};
const WHAT_HAPPENED = /^(kya (hua|masla)|کیا (ہوا|مسئلہ))$/;
const ENDING = / (hai|hain|hay|hy|ho|ہے|ہیں|ہو)$/; // "...hain?" asks the same as without it
const OPENING = /^(kya|wo|woh|aap|wahan|andar|کیا|وہ|آپ|وہاں|اندر) /;

// For when the AI is not there: is this a question, or something to tell the person?
export const looksAsked = (text) =>
  /\?|؟|\b(kya|kaun|kon|kitn|kahan|kidhar|kis|kaisa)\b|کیا|کون|کتن|کہاں|کدھر|کس/.test(text.toLowerCase());

export function quickSlot(text) {
  let said = text
    .toLowerCase()
    .replace(/[?؟.!۔،,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  while (ENDING.test(said)) said = said.replace(ENDING, '');
  if (WHAT_HAPPENED.test(said)) return 'emergency_type';
  while (OPENING.test(said)) said = said.replace(OPENING, '');
  return Object.keys(FORMS).find((slot) => FORMS[slot].test(said)) ?? null;
}
