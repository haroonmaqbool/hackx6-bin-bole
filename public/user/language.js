// The caller's own language for the short words under the pictures. Urdu, or Punjabi (Shahmukhi).
// Nobody is asked to choose before "what happened?": it is Urdu until the small button at the bottom is pressed,
// and the phone remembers. Only the caller's screen changes: the operator still hears Urdu.
//
// The app goes on writing Urdu, and this file replaces a sentence it knows on the way to the screen. So a sentence
// that is not in the list is simply shown in Urdu, and what is sent to the server never changes.
// The elements keep lang="ur": the font and the sizes hang on it.
// ponytail: an experiment. The Punjabi has NOT been checked by a native speaker yet.
const PUNJABI = {
  // The first screen and the emergencies
  'کیا ہوا؟': 'کی ہویا؟',
  'بولنے کی ضرورت نہیں، بس تصویر دبائیں': 'بولن دی لوڑ نہیں، بس تصویر دباؤ',
  آگ: 'اگ',
  'طبیعت خراب': 'طبیعت خراب',
  حادثہ: 'حادثہ',
  خطرہ: 'خطرہ',

  // News, and the answers already given
  سانس: 'ساہ',
  'بے ہوش': 'بے ہوش',
  خون: 'خون',
  زخمی: 'زخمی',
  'پھنس گئے': 'پھس گئے',
  'زیادہ خون': 'بوہتا خون',
  'کوئی زخمی': 'کوئی زخمی',
  'پھنسے ہیں': 'پھسے نیں',
  'سانس ٹھیک': 'ساہ ٹھیک',
  'وہ قریب ہے': 'اوہ نیڑے اے',
  'محفوظ جگہ': 'محفوظ تھاں',
  منزل: 'منزل',
  لوگ: 'لوک',
  واپس: 'واپس',
  دیکھیں: 'ویکھو',
  بدلیں: 'بدلو',
  سب: 'سب',
  'کیا بدلنا ہے؟': 'کی بدلنا اے؟',

  // The picture questions
  ہاں: 'ہاں',
  نہیں: 'نہیں',
  'معلوم نہیں': 'پتا نہیں',
  'مدد کس کو چاہیے؟': 'مدد کنہوں چاہیدی اے؟',
  مجھے: 'مینوں',
  'کسی اور کو': 'کسے ہور نوں',
  'کیا ہوش میں ہے؟': 'کی ہوش وچ اے؟',
  'ہوش میں': 'ہوش وچ',
  'کیا خون زیادہ بہہ رہا ہے؟': 'کی خون بوہتا وگ رہیا اے؟',
  'کون سی منزل؟': 'کیہڑی منزل؟',
  'کتنے لوگ ہیں؟': 'کنے لوک نیں؟',
  'کیا کوئی زخمی ہے؟': 'کی کوئی زخمی اے؟',
  'کیا آپ پھنسے ہوئے ہیں؟': 'کی تسی پھسے ہوئے او؟',
  'کیا سانس ٹھیک ہے؟': 'کی ساہ ٹھیک اے؟',
  'مریض کون ہے؟': 'مریض کون اے؟',
  بچہ: 'بچہ',
  بڑا: 'وڈا',
  بزرگ: 'بزرگ',
  'آگ کہاں لگی ہے؟': 'اگ کتھے لگی اے؟',
  'گھر یا عمارت': 'گھر یا عمارت',
  'گیس یا سلنڈر': 'گیس یا سلنڈر',
  بجلی: 'بجلی',
  گاڑی: 'گڈی',
  'صرف دھواں': 'صرف دھوں',
  'کیا تکلیف ہے؟': 'کی تکلیف اے؟',
  'سینے میں درد': 'سینے وچ پیڑ',
  'گر گئے': 'ڈگ پئے',
  'دورہ یا جھٹکے': 'دورہ یا جھٹکے',
  'بچے کی پیدائش': 'بچے دی پیدائش',
  'زہریلی چیز': 'زہریلی شے',
  'جل گئے': 'سڑ گئے',
  'کیسا حادثہ ہے؟': 'کیہو جیہا حادثہ اے؟',
  'سڑک کا حادثہ': 'سڑک دا حادثہ',
  'اونچائی سے گرے': 'اچائی توں ڈگے',
  'پانی میں ڈوبے': 'پانی وچ ڈبے',
  'کرنٹ لگا': 'کرنٹ لگا',
  'عمارت گری': 'عمارت ڈگی',
  مشین: 'مشین',
  'کیا خطرہ ہے؟': 'کی خطرہ اے؟',
  'پیچھا یا ہراسانی': 'پچھا یا ہراسانی',
  'ڈکیتی یا چوری': 'ڈاکا یا چوری',
  'گھر میں مار پیٹ': 'گھر وچ مار کٹ',
  حملہ: 'حملہ',
  اغوا: 'اغوا',
  'گھر میں گھس آیا': 'گھر وچ وڑ آیا',
  'کیا وہ شخص ابھی قریب ہے؟': 'کی اوہ بندہ ہن نیڑے اے؟',
  'کیا اس کے پاس ہتھیار ہے؟': 'کی اوہدے کول ہتھیار اے؟',
  چاقو: 'چاقو',
  بندوق: 'بندوق',
  'کچھ اور': 'کجھ ہور',
  'کیا آپ محفوظ جگہ پر ہیں؟': 'کی تسی محفوظ تھاں تے او؟',

  // During the call: agent/call.js, screenLine
  کال: 'کال',
  بات: 'گل',
  مدد: 'مدد',
  'مدد منظور ہو گئی ہے، حوصلہ رکھیں': 'مدد منظور ہو گئی اے، حوصلہ رکھو',
  // Help is on the way and the phone stays with them (stayOn in agent/call.js)
  'کیا آپ ہمارے ساتھ ہیں؟ اسکرین کو چھوئیں': 'کی تسی ساڈے نال او؟ اسکرین نوں ہتھ لاؤ',
  'ہم آپ کے ساتھ ہیں': 'اسی تہاڈے نال آں',
  'آپ اکیلے نہیں ہیں': 'تسی کلے نہیں او',
  'ہم لائن پر ہیں، کال بند نہیں ہوئی': 'اسی لائن تے آں، کال بند نہیں ہوئی',
  'میں یہاں ہوں': 'میں ایتھے آں',
  'ابھی مدد منظور نہیں ہوئی۔ کوئی نئی بات ہو تو نیچے دبائیں': 'ہلے مدد منظور نہیں ہوئی۔ کوئی نویں گل ہووے تے تھلے دباؤ',
  'تصویر چنیں': 'تصویر چنو',
  'جھک کر باہر نکلیں': 'جھک کے باہر نکلو',
  'آپریٹر ابھی دوسری کال پر ہیں۔ آپ کی کال انتظار میں ہے': 'آپریٹر ہلے دوجی کال تے نیں۔ تہاڈی کال انتظار وچ اے',
  'ہم آپ کے لیے کال کر رہے ہیں': 'اسی تہاڈے لئی کال کر رہے آں',
  'ہم آپ کے ساتھ ہیں، بات ہو رہی ہے': 'اسی تہاڈے نال آں، گل ہو رہی اے',
  'اے آئی آپ کی طرف سے بات کر رہا ہے': 'اے آئی تہاڈے ولوں گل کر رہیا اے',
  'مدد پہنچنے والی ہے': 'مدد اپڑن والی اے',
  'تصویر بھیجیں': 'تصویر گھلو',
  'ایک اور تصویر بھیجیں': 'اک ہور تصویر گھلو',
  'پیغام کھل گیا ہے': 'سنیہا کھل گیا اے',
  'گھر والوں کو بتائیں': 'گھر والیاں نوں دسو',
  'جگہ بھی بھیجیں': 'تھاں وی گھلو',
  چھپائیں: 'لکاؤ',
  'دبائے رکھیں': 'دبائی رکھو',
  'رابطہ نہیں ہے': 'رابطہ نہیں اے',
  'کوڈ دوبارہ سکین کریں': 'کوڈ فیر سکین کرو',

  // The camera
  شخص: 'بندہ',
  دھواں: 'دھوں',
  'جو ہوا ہے وہ دکھائیں': 'جو ہویا اے اوہ وکھاؤ',
  'جہاں مدد چاہیے وہاں دبائیں': 'جتھے مدد چاہیدی اے اوتھے دباؤ',
  'تصویر لیں': 'تصویر لؤ',

  // After the call
  'کال ختم ہو گئی ہے': 'کال مک گئی اے',
  'کال کٹ گئی ہے': 'کال کٹ گئی اے',
  'آپریٹر کو اب آپ کی کال نظر نہیں آ رہی۔ مدد کے لیے دوبارہ کال کریں۔':
    'آپریٹر نوں ہن تہاڈی کال نظر نہیں آ رہی۔ مدد لئی فیر کال کرو۔',
  'دوبارہ مدد چاہیے': 'فیر مدد چاہیدی اے',
  'آپ نے بہت ہمت سے کام لیا۔ آپ اکیلے نہیں ہیں۔': 'تسی بڑی ہمت نال کم لیا۔ تسی کلے نہیں او۔',
  'دوبارہ مدد چاہیے تو نیچے دبائیں۔': 'فیر مدد چاہیدی اے تے تھلے دباؤ۔',

  // After a hard fall (fall.js)
  'گرنے پر خبردار کریں': 'ڈگن تے خبردار کرو',
  'کیا آپ گر گئے ہیں؟': 'کی تسی ڈگ پئے او؟',
  'سیکنڈ میں فون خود کال کرے گا': 'سیکنڈ وچ فون آپ کال کرے گا',
  'میں ٹھیک ہوں': 'میں ٹھیک آں',
  'مدد چاہیے': 'مدد چاہیدی اے',
  'فون نے زور کا جھٹکا محسوس کیا۔ آپریٹر کو بتا دیا گیا ہے۔':
    'فون نے زور دا جھٹکا محسوس کیتا۔ آپریٹر نوں دس دتا گیا اے۔',
};
const MINUTES_AWAY = /^مدد (\d+) منٹ دور ہے$/;

// The Punjabi for a sentence of the app, or the sentence itself when there is none.
const inPunjabi = (urdu) =>
  Object.hasOwn(PUNJABI, urdu) ? PUNJABI[urdu] : urdu.replace(MINUTES_AWAY, 'مدد $1 منٹ دور اے');

(() => {
  const REMEMBERED = 'callerLanguage';
  // What was really said, by the operator or the AI, is shown as it was said.
  const AS_SAID = '#said, #operatorMessage .words, #language';

  let punjabi = false;
  const urduOf = new WeakMap(); // by text node: { urdu, shown }

  function showText(node) {
    const element = node.parentElement;
    if (!element?.closest('[lang="ur"]') || element.closest(AS_SAID)) return;
    const before = urduOf.get(node);
    // Changed since we wrote it: the app has put new Urdu there.
    const urdu = before && before.shown === node.data ? before.urdu : node.data;
    const shown = punjabi ? inPunjabi(urdu.trim()) : urdu;
    urduOf.set(node, { urdu, shown });
    if (node.data !== shown) node.data = shown;
  }

  function showAll(root) {
    if (root.nodeType === Node.TEXT_NODE) return showText(root);
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) showText(texts.currentNode);
  }

  function start() {
    const button = document.getElementById('language');
    const set = (on) => {
      punjabi = on;
      // Both names, the one in use filled in. Showing only the other one read as "this is the one in use".
      button.innerHTML = `<span class="${on ? '' : 'on'}">اردو</span><span class="${on ? 'on' : ''}">پنجابی</span>`;
      button.ariaLabel = on ? 'change to Urdu' : 'change to Punjabi';
      showAll(document.body);
    };
    button.onclick = () => {
      set(!punjabi);
      try {
        localStorage.setItem(REMEMBERED, punjabi ? 'punjabi' : 'urdu');
      } catch {} // a private window: it works, but is forgotten
    };
    let remembered;
    try {
      remembered = localStorage.getItem(REMEMBERED);
    } catch {}
    set(remembered === 'punjabi');
    // Runs before the screen is painted, so the Urdu never flashes first.
    new MutationObserver((changes) => {
      if (!punjabi) return;
      for (const { type, target, addedNodes } of changes)
        if (type === 'characterData') showText(target);
        else addedNodes.forEach(showAll);
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
  }

  if (globalThis.document) start();
})();
