// Silent mode, for someone hiding from a person who is a danger to them: a dim screen, no vibration,
// and one tap that makes the phone look switched off while the call goes on.

const HOLD_MS = 800; // how long to press the black screen to bring the app back
const TAPS_FOR_HINT = 3; // this many quick taps in a row show how, for someone who forgot

const silentMode = {
  wanted: false, // the emergency calls for it
  hidden: false, // the black screen is up

  // The screen never brightens while it is hidden, whatever happens in the call.
  set(wanted) {
    this.wanted = wanted;
    this.apply();
  },

  hide() {
    this.hidden = true;
    this.apply();
    showHint();
  },

  reveal() {
    this.hidden = false;
    this.apply();
  },

  apply() {
    if (this.wanted || this.hidden) stopGlides();
    document.body.classList.toggle('silent', this.wanted || this.hidden);
    $('cover').hidden = !this.hidden;
  },
};

const buzz = (pattern) => {
  if (!document.body.classList.contains('silent')) navigator.vibrate?.(pattern);
};

// How to come back: shown briefly and faintly, then the screen is fully black.
function showHint() {
  const hint = $('coverHint');
  hint.classList.remove('shown');
  void hint.offsetWidth; // restarts the fade
  hint.classList.add('shown');
}

let holding;
let quickTaps = 0;

function startHold() {
  clearTimeout(holding);
  holding = setTimeout(() => {
    quickTaps = 0;
    silentMode.reveal();
  }, HOLD_MS);
}

function endHold() {
  clearTimeout(holding);
}

$('hide').onclick = () => silentMode.hide();
$('cover').onpointerdown = startHold;
$('cover').onpointerup = () => {
  endHold();
  quickTaps += 1;
  if (quickTaps % TAPS_FOR_HINT === 0) showHint();
};
$('cover').onpointercancel = endHold;
$('cover').oncontextmenu = (event) => event.preventDefault(); // a long press must not open a menu
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') silentMode.reveal();
});
