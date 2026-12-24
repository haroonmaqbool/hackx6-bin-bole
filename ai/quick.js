// The reflex before the AI: the questions every operator asks are recognised by their words, with no
// request to anyone, so the picture reaches the phone at once. Anything else goes to the AI.
// A wrong match can only ask the user a standard picture question: it can never state a fact.
// ponytail: keyword lists, Roman Urdu and Urdu script. Add spellings as operators use them.
const WORDS = {
  floor: /manzil|floor|منزل|فلور/,
  people_count: /kitn[eay]+ (log|loug|afrad|banday)|کتنے (لوگ|افراد|بندے)/,
  injured: /zakhmi|زخمی/,
  bleeding: /kho+n|khun|خون/,
  conscious: /hosh|ہوش/,
  trapped: /phans|phas[ae]|پھنس/,
  breathing: /saa?ns|سانس/,
  location: /kaha+n|kidhar|address|کہاں|کدھر/,
  emergency_type: /kya hua|kya masla|کیا ہوا|کیا مسئلہ/,
};
// Telling the person to do something ("unko bolo saans lete rahein") is for the AI to sort out.
const TELLING =
  /\b(bol[oe]|bolein|kah[oe]|kahein|keh d|bata ?d|batao|rakh|daba|kar[oe]|karein|band|niklein|nikl[oe])|بول|کہو|کہیں|بتا ?د|بتاؤ|رکھ|دبا|کریں|کرو|نکل/;
const ASKING = /\?|؟|\b(kya|kaun|kon|kitn|kahan|kidhar|kis|kaisa|hai|hain)\b|کیا|کون|کتن|کہاں|کدھر|کس|ہے|ہیں/;

// The same words about something else: blood group, how tall the building is, where the wound or the attacker is.
// A fixed answer would mislead, so these go to the AI.
const HOW_MANY_FLOORS =
  /(kitn[eiay]+|کتنی|کتنے) (manzil|floor|منزل|فلور)[^\s?؟]*(?=[\s?؟]|$)(?!\s+(par|pe|pr|per|پر|پہ)([\s?؟]|$))/;
const SOMETHING_ELSE =
  /group|گروپ|zaroorat|ضرورت|bimari|بیماری|zakhm (kaha|kidhar)|زخم (کہاں|کدھر)|dard|درد|cho[ot]+ |چوٹ|hamla|حملہ|hospital|haspatal|ہسپتال|اسپتال/;

export function quickSlot(text) {
  const said = text.toLowerCase().trim();
  if (said.split(/\s+/).length > 8 || TELLING.test(said) || !ASKING.test(said)) return null;
  if (HOW_MANY_FLOORS.test(said) || SOMETHING_ELSE.test(said)) return null;
  const found = Object.keys(WORDS).filter((slot) => WORDS[slot].test(said));
  return found.length === 1 ? found[0] : null;
}
