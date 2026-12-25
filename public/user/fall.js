// The phone feels a hard fall: a knock, then lying still. For someone who falls and then can't reach the phone.
// ponytail: a threshold check on how hard the phone is pushed, not a trained model. A phone slammed on a table and
// left there feels the same to it, which is why the person always gets 30 seconds to say they are fine. These are
// the numbers to tune on a real phone: drop it on a cushion and on a bed, and walk, run and climb stairs with it.

// In g: 1 is the phone lying still, 0 is the phone falling freely.
const FREE_FALL_G = 0.6; // below this the phone is going down fast: dropped, or with a falling body or a quick hand
const FREE_FALL_MS = 150; // that long is a drop of about 10 cm. A step while walking dips for less than 100
const KNOCK_G = 2.5; // a hard knock on its own. Walking peaks near 1.5, a firm set-down on a table near 2
const KNOCK_AFTER_DROP_G = 1.3; // after going down a soft stop counts too: a bed, a cushion, a body
const DROP_TO_KNOCK_MS = 500; // the landing comes this soon after the phone leaves the hand
const KNOCK_SETTLE_MS = 600; // the bounce and the clatter after the knock are not counted
const LIE_STILL_MS = 1400; // then it must lie still this long
const LIE_STILL_SPREAD_G = 0.3; // still: lying on the floor, or in the pocket of someone breathing. Picked up is more

// One reading at a time, oldest first: { t: time in ms, g: how hard the phone is pushed, in g }.
// Returns true once, when a knock is followed by stillness.
function makeFallDetector() {
  let airborneSince = null;
  let droppedAt = -Infinity;
  let knockAt = null;
  let low = Infinity;
  let high = -Infinity;
  return ({ t, g }) => {
    if (g < FREE_FALL_G) {
      airborneSince ??= t;
      if (t - airborneSince >= FREE_FALL_MS) droppedAt = t;
    } else airborneSince = null;

    const hard = t - droppedAt <= DROP_TO_KNOCK_MS ? KNOCK_AFTER_DROP_G : KNOCK_G;
    if (g >= hard) {
      [knockAt, low, high] = [t, Infinity, -Infinity]; // a second knock starts the wait again
      return false;
    }
    if (knockAt === null || t - knockAt < KNOCK_SETTLE_MS) return false;
    [low, high] = [Math.min(low, g), Math.max(high, g)];
    if (high - low > LIE_STILL_SPREAD_G) {
      knockAt = null; // it moved: picked up, or someone still walking or running
      return false;
    }
    if (t - knockAt < KNOCK_SETTLE_MS + LIE_STILL_MS) return false;
    knockAt = null;
    return true;
  };
}

// Calls onFall each time the phone feels one. The returned function stops it.
// Never fails: a laptop, an old browser or a refused permission sends no readings, and nothing happens.
function watchForFalls(onFall) {
  const felt = makeFallDetector();
  const reading = ({ accelerationIncludingGravity: push }) => {
    if (push?.x == null) return;
    // The page's own clock: not every phone stamps its readings.
    if (felt({ t: performance.now(), g: Math.hypot(push.x, push.y, push.z) / 9.81 })) onFall();
  };
  addEventListener('devicemotion', reading);
  return () => removeEventListener('devicemotion', reading);
}

// An iPhone lets a page feel motion only after the person has said yes, and asks only after a tap.
const motionNeedsAsking = () =>
  typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
async function askForMotion() {
  try {
    return (await DeviceMotionEvent.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}
