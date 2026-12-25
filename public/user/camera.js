// The user's camera. The AI looks at the live picture and draws a box around what looks wrong. The user need not do
// anything: someone in panic will not mark a place, press the shutter and then press send. The picture in which the AI
// found something is kept as the photo, so its box fits however much the hand shakes. The guide walks to the most
// serious box, plants her flag and walks away, and the photo sends itself after a few seconds. If a second model on the
// phone is surer of another box, she goes there. A tap moves the flag and always wins.
// "Take it again" stops it. From then on the user takes the photo: the camera chose the wrong moment once already.
// A photo taken with the shutter sends itself in the same way.
// The boxes and the flag then stay on their spot of the scene as the phone moves (steady.js).

const LONGEST_SIDE = 1280; // pixels: clear enough for the operator, small enough for a weak signal
const LOOK_SIDE = 768; // the AI needs less
const FIRST_LOOK_MS = 500; // the picture needs a moment to become sharp
// The AI's quota is small, so the camera asks only when it is worth it: later after each picture without a find, not in
// the middle of a move, which blurs the picture, and much later when the scene is still the same.
const PAUSES_MS = [2000, 3000, 5000, 8000];
const SAME_SCENE_MS = 8000;
const TICK_MS = 400; // how often it checks whether that time has come
const CHECK_AGAIN_MS = 1800; // for the second model
const HAND_TRIES = 6; // a hand that never rests: look anyway
const HAND_WAIT_MS = 150;
const DARK = 45; // average light, of 255: below it the phone's lamp goes on
const LAST_CHECK_MS = 1200;
const LEAST_ROOM = 0.14; // of the picture's height above the flag: with less she would be tiny, so the flag comes alone
const FLAG_HOLD_MS = 640; // she stands by her flag this long, then walks away
const MOST_LOOKS = 12; // each time the camera is opened
const ASK_AFTER = 2; // looks that found nothing before the person is asked to tap: the first is often of the floor
const HIDE_AFTER_MS = 400; // the scene cannot be followed: no mark is better than one in the wrong place
const GIVE_UP_MS = 4000; // ...and after this the camera looks for the danger again
// An automatic photo can be stopped until the send button is full (camera.css). The button keeps time with the guide: it
// fills slowly while she walks in, and the rest while the marked place is lit up. Then the photo goes.
const SEND_AFTER_MS = 3000; // with nothing marked
const LIT_MS = 2600;
// After the shutter the AI still has to find the place: the photo waits this long for it, so that she can come.
const FIND_WAIT_MS = 7000;
const NOTHING_FOUND_MS = 1500; // and goes this soon after the AI found nothing
const FULL_ON_ARRIVAL = 0.55; // of the button
const BUTTONS_WAIT_MS = 500; // a finger on its way to the shutter must not land on the buttons that take its place
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const MARKS = {
  person: { urdu: 'شخص', picture: 'person' },
  blood: { urdu: 'خون', picture: 'bleeding' },
  fire: { urdu: 'آگ', picture: 'fire' },
  smoke: { urdu: 'دھواں', picture: 'warning' },
  vehicle: { urdu: 'گاڑی', picture: 'accident' },
};

// The part of a picture that fills a box, like object-fit: cover.
function visiblePart(width, height, ratio) {
  const w = Math.min(width, height * ratio);
  const h = Math.min(height, width / ratio);
  return [(width - w) / 2, (height - h) / 2, w, h];
}

function drawVisible(source, width, height, ratio, longest, canvas) {
  const part = visiblePart(width, height, ratio);
  const scale = Math.min(1, longest / Math.max(part[2], part[3]));
  canvas.width = Math.round(part[2] * scale);
  canvas.height = Math.round(part[3] * scale);
  canvas.getContext('2d').drawImage(source, ...part, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const toJpeg = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

// The video as a small grey picture, enough to follow a spot from one frame to the next.
function makeEyes(video) {
  const WIDE = 160;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return function see(ratio) {
    const width = WIDE;
    const height = Math.round(WIDE / ratio);
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    context.drawImage(video, ...visiblePart(video.videoWidth, video.videoHeight, ratio), 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const grey = new Float32Array(width * height);
    for (let i = 0; i < grey.length; i++) grey[i] = (data[i * 4] + 2 * data[i * 4 + 1] + data[i * 4 + 2]) / 4;
    return { grey, width, height };
  };
}

// A picture as a few large squares of light, so that a small shake of the hand changes little.
const SQUARE = 20;
function squaresOf({ grey, width, height }) {
  const [columns, rows] = [Math.floor(width / SQUARE), Math.floor(height / SQUARE)];
  const squares = new Array(columns * rows).fill(0);
  for (let y = 0; y < rows * SQUARE; y++)
    for (let x = 0; x < columns * SQUARE; x++)
      squares[Math.floor(y / SQUARE) * columns + Math.floor(x / SQUARE)] += grey[y * width + x] / SQUARE ** 2;
  return squares;
}
const lightOf = (squares) => squares.reduce((sum, n) => sum + n, 0) / squares.length;
// How different two pictures are, without the change of light that a camera makes by itself.
function differenceOf(one, other) {
  if (one.length !== other.length) return Infinity;
  const [a, b] = [lightOf(one), lightOf(other)];
  return one.reduce((sum, n, i) => sum + Math.abs(n - a - (other[i] - b)), 0) / one.length;
}
const SAME_SCENE = 6; // of 255
const MOVING = 4; // between two pictures HAND_WAIT_MS apart

// find(jpeg): asks the AI, { looked, marks, id, wait } (lookForProblems in server.js). confirm(picture, boxes): { looked, box, score }, the box a second model is most sure of. It
// has not looked while it is still loading. onToggle(): opened or closed. send(jpeg, { x, y, marks, region, sees, match, look }): only after confirmation.
function makeCamera({ find, confirm, send, onToggle }) {
  const [screen, video, still, guide, layer] = [
    'camera',
    'cameraVideo',
    'cameraStill',
    'cameraGuide',
    'cameraMarks',
  ].map($);
  const see = makeEyes(video);
  let stream;
  let frame;
  let opening = 0; // tells slow work that the user has already left
  let drawn; // where she is now
  let walk; // her way in: { from, start, duration, steps, reach }
  let comes; // she brings the flag herself
  let leaving; // her way out: the same, and { side, at }, at: when she turns to go
  let region;
  let selected;
  let highlight;
  let flag; // where help is needed, from 0 to 1, or null until the user shows it
  let flagHome; // that place in the first picture of `steady`, when it is not in a box
  let steady; // follows the scene since the picture the AI was last shown (steady.js)
  let looking = false; // the AI has that picture now
  let driftedAt = null; // since when the scene cannot be followed
  let marks = []; // the AI's boxes: { kind, x, y, w, h, home, element }, home: where it was in the first picture of `steady`
  let checked = false; // the second model has looked at these boxes
  let sure = null; // { box, score } once the second model sees the same thing on the photo that is sent
  let verifying; // that check, while it runs
  let byHand = false; // the user takes the photo
  let snappedAt = -Infinity; // when the camera took one by itself
  let sending; // the timer that sends it
  let lit = false; // the button is on its last stretch
  let finding = false; // the AI is looking for the place on the photo that was taken
  let asked = Promise.resolve(); // the AI's last answer
  let lookId = null; // the AI's look at the very photo that is sent, so that it is not asked about it twice
  let lamp = false; // the phone's own light is on

  guide.innerHTML = RESCUER;
  const upper = guide.querySelector('.bb-upper');
  const legs = [guide.querySelector('.bb-step-l'), guide.querySelector('.bb-step-r')];
  const body = guide.querySelector('.bb-body');
  const ratio = () => screen.clientWidth / screen.clientHeight;
  const mode = (name) => (screen.dataset.mode = name); // starting, live, still or file
  const isLive = () => screen.dataset.mode === 'live';

  // One question at a time: the server refuses a second one, and a photo taken during a look would stay without a box.
  const ask = (jpeg) => (asked = asked.then(() => find(jpeg)));

  // --- The boxes ---

  function placeMark({ element, x, y, w, h }) {
    Object.assign(element.style, {
      left: `${x * 100}%`,
      top: `${y * 100}%`,
      width: `${w * 100}%`,
      height: `${h * 100}%`,
    });
  }

  function showMarks(found) {
    checked = false;
    marks = found.map((mark) => {
      const element = document.createElement('span');
      element.className = 'mark';
      element.dataset.kind = mark.kind;
      element.innerHTML = `<b>${icon(MARKS[mark.kind].picture)}<span lang="ur">${MARKS[mark.kind].urdu}</span></b>`;
      return { ...mark, element, home: { ...mark } };
    });
    if (isLive()) marks.forEach(follow); // the phone moved while the AI was looking
    layer.replaceChildren(...marks.map((mark) => mark.element));
    marks.forEach(placeMark);
    if (isLive() && marks.length) scheduleFrame();
  }
  const middleOf = ({ x, y, w, h }) => ({ x: x + w / 2, y: y + h / 2 });

  // Where the box is now. It grows as the phone comes closer.
  function follow(mark) {
    const { x, y } = steady.at(middleOf(mark.home));
    const [w, h] = [mark.home.w * steady.scale, mark.home.h * steady.scale];
    Object.assign(mark, { x: x - w / 2, y: y - h / 2, w, h });
  }

  // Follow the scene from this picture on. What is marked keeps the place it has now.
  function holdScene() {
    steady = makeSteady(see(ratio()));
    driftedAt = null;
    for (const mark of marks) mark.home = { x: mark.x, y: mark.y, w: mark.w, h: mark.h };
    scheduleFrame();
  }

  const liveView = () => [video, video.videoWidth, video.videoHeight, ratio()];
  const livePicture = () => drawVisible(...liveView(), LOOK_SIDE, document.createElement('canvas'));

  // The camera chose this place, and the scene could not be followed any more. A place the user showed is not dropped.
  const lost = () => selected && !region.manual && !marks.includes(selected);
  const inView = ({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1;

  // At night the AI and the operator would see nothing. The lamp stays on until the camera closes, or it would flicker.
  // Not for someone who hides. Phones without a lamp the browser may use stay as they are.
  async function useLamp(on) {
    const [track] = stream?.getVideoTracks() ?? [];
    if (lamp === on || !track?.getCapabilities?.().torch) return;
    lamp = on;
    await track.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {});
    await wait(HAND_WAIT_MS * 2); // the picture needs a moment to get used to it
  }

  const squaresNow = () => squaresOf(see(ratio()));
  async function steadyHand() {
    let before = squaresNow();
    for (let i = 0; i < HAND_TRIES && isLive(); i++) {
      await wait(HAND_WAIT_MS);
      if (!isLive()) return;
      const now = squaresNow();
      if (differenceOf(before, now) < MOVING) return;
      before = now;
    }
  }

  // Look every few seconds until something is found or the user has shown the place, and again only when the scene was
  // lost: turned away from, the marks wait on their spot. Without an answer the camera still works.
  async function lookAround(mine) {
    const over = () => mine !== opening || !isLive() || region?.manual; // the user's own place counts
    let looks = 0;
    let nextAt = 0;
    let last = null; // the last picture without a find: { squares, at }
    let pause = FIRST_LOOK_MS;
    while (looks < MOST_LOOKS) {
      await wait(pause);
      if (over()) return;
      pause = marks.length ? CHECK_AGAIN_MS : TICK_MS;
      if (document.hidden) continue; // the picture stands still
      if (lost()) forget();
      if (!marks.length) {
        const squares = squaresNow();
        const silent = !!screen.closest('.silent');
        await useLamp(!silent && (lamp || lightOf(squares) < DARK));
        if (over()) return;
        const now = performance.now();
        if (now < nextAt) continue;
        if (last && now - last.at < SAME_SCENE_MS && differenceOf(last.squares, squares) < SAME_SCENE) continue;
        await steadyHand();
        if (over()) return;
        const shot = drawVisible(...liveView(), LONGEST_SIDE, document.createElement('canvas'));
        const picture = drawVisible(
          shot,
          shot.width,
          shot.height,
          ratio(),
          LOOK_SIDE,
          document.createElement('canvas'),
        );
        last = { squares: squaresNow() };
        looking = true;
        holdScene();
        const found = await ask(await toJpeg(picture, 0.7));
        looking = false;
        if (over()) return;
        last.at = performance.now();
        if (!found.looked) {
          // The AI is resting or out of reach: the person can tap and press the shutter meanwhile.
          last = null;
          nextAt = performance.now() + (found.wait ?? SAME_SCENE_MS);
          screen.classList.add('nothing');
          continue;
        }
        nextAt = last.at + PAUSES_MS[Math.min(looks, PAUSES_MS.length - 1)];
        looks += 1;
        if (found.marks.length && !byHand) return snap(shot, found);
        showMarks(found.marks);
        screen.classList.toggle('nothing', !marks.length && looks >= ASK_AFTER);
        // At once, the most serious first. The second model may still be loading, and nobody should wait for it.
        if (marks.length) walkTo(middleOf(marks[0]), marks[0], false);
      }
      // Once for each set of boxes, but again later if the model was still loading.
      if (!marks.length || checked) continue;
      const { looked, box } = await confirm(livePicture(), marks);
      if (over()) return;
      checked = looked;
      // Only while she is on her way: a planted flag does not jump to another place.
      if (walk && box !== selected && marks.includes(box)) walkTo(middleOf(box), box, false);
    }
  }

  // --- The rescuer ---

  const canWalk = () => !calm.matches && !screen.closest('.silent');

  // A still photo needs frames only while the guide walks. Live tracking continues after it stops.
  function scheduleFrame() {
    if (frame == null) frame = requestAnimationFrame(animate);
  }

  function positionGuide(point) {
    drawn = point;
    guide.style.translate = `${point.x * 100}cqw ${point.y * 100}cqh`;
  }

  function plant(at) {
    walk = null;
    positionGuide(at);
    for (const part of [upper, ...legs]) part.style.transform = '';
    highlight.classList.add('planted');
    if (sending) lastStretch(LIT_MS);
    if (!comes) return hideGuide();
    guide.className = 'guide planted';
    leaving = { side: region.side, at: performance.now() + FLAG_HOLD_MS };
    scheduleFrame();
  }

  function hideGuide() {
    leaving = null;
    guide.className = 'guide';
    body.removeAttribute('clip-path');
    highlight?.querySelector('.standingFlag').classList.remove('held');
  }

  // Step back from the marker without mirroring her face or jumping across the pin.
  function turnAway(now) {
    const { side } = leaving;
    const from = drawn;
    const to = { x: side === 1 ? 1.12 : -0.12, y: from.y };
    Object.assign(leaving, { from, to, start: now, ...gait(Math.abs(to.x - from.x), true) });
    body.setAttribute('clip-path', 'url(#bb-map-empty)');
    guide.className = 'guide walking';
    highlight.querySelector('.standingFlag').classList.remove('held');
  }

  // Look once more at what is marked, on the photo itself: only what is on that photo may be told to the operator.
  async function verify() {
    const [mine, mark] = [opening, selected];
    sure = null;
    if (!mark) return;
    const { box, score } = await confirm(still, [mark]);
    if (mine === opening && selected === mark && box) sure = { box, score };
  }

  // Enter from the side with room to stand. Retarget a moving guide from its current position.
  function walkTo(point, mark, manual) {
    selected = mark;
    flag = mark ? middleOf(mark) : point;
    if (isLive()) {
      if (!steady || steady.lost) holdScene();
      flagHome = steady.from(flag);
    }
    const moving = walk || leaving;
    leaving = null;
    body.removeAttribute('clip-path');
    const side = moving && flag.x > 0.35 && flag.x < 0.65 ? region.side : flag.x < 0.5 ? 1 : -1;
    const aspect = isLive() ? ratio() : still.width / still.height;
    region = focusRegion(flag, mark, aspect, side, manual, isLive());
    region.wide = isWide(region); // once: her flag must not change sides as the phone moves
    highlight?.remove();
    highlight = photoHighlight(true);
    guide.before(highlight);
    const target = placeHighlight(highlight, region, flag);
    comes = canWalk() && target.y >= LEAST_ROOM;
    if (comes) highlight.querySelector('.standingFlag').classList.add('held');
    screen.classList.add('flagged');
    for (const part of [guide, highlight]) part.style.setProperty('--headroom', `${target.y * 100}cqh`);
    const from = moving ? drawn : { x: side === 1 ? 1.08 : -0.08, y: target.y };
    const distance = Math.hypot(target.x - from.x, (target.y - from.y) / aspect);
    guide.style.setProperty('--side', side);
    if (!comes || distance < 0.035) plant(target);
    else {
      walk = { from, start: performance.now(), ...gait(distance) };
      guide.className = 'guide walking';
      positionGuide(from);
    }
    if (walk || isLive()) scheduleFrame();
    if (sending && walk) whileSheWalks();
    if (!isLive()) verifying = verify();
  }

  // One stride clock controls both feet and the weight over them. Use screen
  // distance in guide widths, so a short correction takes fewer steps.
  function gait(distance, returning = false) {
    const units = (distance * guide.parentElement.clientWidth) / Math.max(1, guide.offsetWidth);
    const steps = Math.max(2, Math.min(8, Math.round(units * 4.1)));
    const duration = Math.min(1920, 160 + steps * (returning ? 246 : 224));
    return { steps, duration, reach: Math.min(86, (units * 486) / steps), returning };
  }

  function stride(now, plan, target, arrive) {
    const { from, start, duration, steps, reach, returning } = plan;
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    if (!canWalk() || t >= 1) return arrive(target);
    const ramp = 0.16;
    const ease = (v) => (v * v) / (2 * ramp);
    const p = (t < ramp ? ease(t) : t > 1 - ramp ? 1 - ramp - ease(1 - t) : t - ramp / 2) / (1 - ramp);
    positionGuide({ x: from.x + (target.x - from.x) * p, y: from.y + (target.y - from.y) * p });
    const u = p * steps,
      step = Math.floor(u),
      f = u - step;
    const weight = Math.min(1, u * 2, (steps - u) * 2);
    const arc = Math.sin(Math.PI * f) ** 2;
    const drive = returning ? 1 : -1;
    legs.forEach((leg, i) => {
      const swing = step % 2 === i;
      const x = drive * reach * weight * (swing ? 2 * f - 1 - Math.sin(2 * Math.PI * f) / Math.PI : 1 - 2 * f);
      const lift = swing ? 52 * arc * weight : 0;
      // Keep the hip joint tucked under the hem, and lift only the passing shoe.
      leg.style.transform =
        'translate(' +
        x * 0.46 +
        'px,' +
        -lift +
        'px) skewX(' +
        Math.atan((x * 0.54) / 186) +
        'rad) rotate(' +
        (swing ? drive * 5 * Math.sin(2 * Math.PI * f) * weight : 0) +
        'deg)';
    });
    const rise = weight * (9 + 19 * arc);
    upper.style.transform =
      'translateY(' + -rise + 'px) rotate(' + weight * (0.74 * Math.sin(Math.PI * u) + 0.48 * drive) + 'deg)';
  }

  let lastTracked = -Infinity;
  function animate(now) {
    frame = null;
    // Keep expensive pixel matching at camera speed, independent of the display's refresh rate.
    const track = isLive() && steady && (looking || flag || marks.length) && now - lastTracked >= 1000 / 30;
    if (track) {
      lastTracked = now;
      steady.step(see(ratio()));
      driftedAt = steady.lost ? (driftedAt ?? now) : null;
      const adrift = driftedAt != null && now - driftedAt;
      screen.classList.toggle('adrift', adrift > HIDE_AFTER_MS);
      if (adrift > GIVE_UP_MS && !region?.manual) {
        marks.forEach(({ element }) => element.remove());
        marks = []; // lookAround looks again
      }
      if (!steady.lost) {
        marks.forEach(follow);
        marks.forEach(placeMark);
        if (flag) {
          flag = selected ? middleOf(selected) : steady.at(flagHome);
          const { side, manual, wide } = region;
          region = { ...focusRegion(flag, selected, ratio(), side, manual, true), wide };
        }
      }
    }
    if (region && (walk || track)) {
      const target = placeHighlight(highlight, region, flag);
      if (walk) stride(now, walk, target, plant);
      else if (!leaving?.from) positionGuide(target);
    }
    if (leaving && !leaving.from && now >= leaving.at) turnAway(now);
    if (leaving?.from) stride(now, leaving, leaving.to, hideGuide);
    if (walk || leaving || (isLive() && (looking || flag || marks.length))) scheduleFrame();
  }

  function forget() {
    flag = flagHome = walk = region = selected = sure = verifying = null;
    hideGuide();
    highlight?.remove();
    screen.classList.remove('flagged', 'adrift');
  }

  function begin() {
    lastTracked = -Infinity;
    steady = driftedAt = null;
    looking = lamp = false;
    lookId = null;
    finding = false;
    forget();
    showMarks([]);
    screen.classList.remove('nothing');
    cancelAnimationFrame(frame);
    frame = null;
  }

  // --- Opening, the photo, and closing ---

  function stopVideo() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = video.srcObject = null;
  }

  // No camera, or no permission: the phone's own camera app takes the photo instead.
  async function open() {
    const mine = ++opening;
    keepPhoto();
    screen.hidden = false;
    onToggle();
    mode('starting');
    begin();
    try {
      const wanted = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } };
      const got = await navigator.mediaDevices.getUserMedia({ video: wanted });
      if (mine !== opening) return got.getTracks().forEach((track) => track.stop());
      stream = video.srcObject = got;
      // A phone call or another app can take the camera away.
      got.getVideoTracks()[0].onended = () => mine === opening && resume();
      await video.play();
      if (mine !== opening) return;
      mode('live');
      lookAround(mine);
    } catch {
      if (mine === opening) mode('file');
    }
  }

  // The page is back, or the camera was taken away: go on if it can, or open it again. Not in the background, where the
  // phone gives no camera: coming back does it then.
  function resume() {
    if (document.hidden || !isLive()) return;
    if (stream?.getVideoTracks()[0]?.readyState !== 'live') return void open();
    video.play().catch(() => {});
  }
  document.addEventListener('visibilitychange', resume);

  function close() {
    opening += 1;
    keepPhoto();
    cancelAnimationFrame(frame);
    frame = null;
    stopVideo();
    if (screen.hidden) return;
    screen.hidden = true;
    onToggle();
  }

  // Keep exactly what is on the screen, so the flag is in the same place for the operator.
  // Whether the user or the camera marked the place goes with the photo (region.manual), and the operator is told.
  // seen: what the AI found on this very picture, if it has looked at it.
  async function freeze(source, width, height, seen) {
    const mine = opening;
    drawVisible(source, width, height, ratio(), LONGEST_SIDE, still);
    screen.style.setProperty('--aspect', still.width / still.height);
    mode('still');
    // A flag that is not on this photo would point at the wrong thing: look for the place on the photo itself.
    if (lost() || steady?.lost || (flag && !inView(flag))) forget();
    if (steady?.lost) showMarks([]);
    marks = marks.filter((mark) => inView(middleOf(mark)) || void mark.element.remove());
    if (flag) {
      const { side, manual, wide } = region;
      region = { ...focusRegion(flag, selected, still.width / still.height, side, manual), wide };
      placeHighlight(highlight, region, flag); // all of it on the photo
    }
    lookId = seen?.id ?? null;
    if (!marks.length && seen) {
      lookId = seen.id ?? null;
      showMarks(seen.marks);
    } else if (!marks.length) {
      const gone = () => mine !== opening || screen.dataset.mode !== 'still';
      const picture = document.createElement('canvas');
      drawVisible(still, still.width, still.height, ratio(), LOOK_SIDE, picture);
      finding = true; // however late the answer: a tap does not wait for it, and sending only FIND_WAIT_MS
      // The AI was looking when the shutter was pressed. What it finds is moved to where it is on this photo.
      if (looking && steady && !steady.lost) {
        const { marks: earlier } = await asked;
        if (gone()) return;
        showMarks(earlier);
        marks.forEach(follow);
        marks = marks.filter((mark) => inView(middleOf(mark)) || void mark.element.remove());
        marks.forEach(placeMark);
      }
      if (!marks.length) {
        const found = await toJpeg(picture, 0.7).then(ask);
        if (gone()) return;
        lookId = found.id ?? null;
        showMarks(found.marks);
      }
      finding = false;
    }
    if (flag) return void (verifying ??= verify());
    if (!marks.length) {
      if (sending) lastStretch(Math.max(NOTHING_FOUND_MS, snappedAt + SEND_AFTER_MS - performance.now()));
      return;
    }
    walkTo(middleOf(marks[0]), marks[0], false);
    if (marks.length < 2) return;
    const { box } = await confirm(still, marks);
    if (mine !== opening || screen.dataset.mode !== 'still' || region.manual) return;
    if (box && box !== selected) walkTo(middleOf(box), box, false);
  }

  // The camera takes the photo by itself, and sends it unless the user stops it.
  function snap(shot, found) {
    sendByItself(shot, shot.width, shot.height, found);
    stopVideo();
  }

  // Someone in panic presses the shutter and believes that is all. So that photo sends itself too, and can be stopped in
  // the same way. The AI gets a moment to find the place. If it needs longer, it looks after the photo is sent.
  function sendByItself(source, width, height, seen) {
    snappedAt = performance.now(); // a second press of the shutter must not land on the buttons in its place
    freeze(source, width, height, seen);
    sendSoon();
  }
  const settling = () => performance.now() - snappedAt < BUTTONS_WAIT_MS;

  function keepPhoto() {
    clearTimeout(sending);
    sending = null;
    screen.classList.remove('sending');
  }
  const fill = (part, ms) => {
    $('cameraSend').style.setProperty('--fill', part);
    $('cameraSend').style.setProperty('--fill-ms', `${ms}ms`);
  };
  function sendIn(ms) {
    clearTimeout(sending);
    sending = setTimeout(sendPhoto, ms);
  }
  function sendSoon() {
    keepPhoto();
    lit = false;
    fill(0, 0);
    screen.classList.add('sending');
    void screen.offsetWidth; // the button starts filling from the beginning again
    if (walk) whileSheWalks();
    else if (finding && !flag) {
      fill(FULL_ON_ARRIVAL / 2, FIND_WAIT_MS);
      sendIn(FIND_WAIT_MS);
    } else lastStretch(flag ? LIT_MS : SEND_AFTER_MS);
  }
  // The photo goes even if she never arrives: a hidden page draws no steps.
  function whileSheWalks() {
    const left = Math.max(0, walk.start + walk.duration - performance.now());
    fill(lit ? 1 : FULL_ON_ARRIVAL, left);
    sendIn(left + LIT_MS + 500);
  }
  function lastStretch(ms) {
    lit = true;
    fill(1, ms);
    sendIn(ms);
  }

  $('cameraStage').onclick = ({ clientX, clientY }) => {
    if (!isLive() && screen.dataset.mode !== 'still') return;
    const box = $('cameraStage').getBoundingClientRect();
    const place = { x: (clientX - box.left) / box.width, y: (clientY - box.top) / box.height };
    const inside = marks
      .filter(({ x, y, w, h }) => place.x >= x && place.x <= x + w && place.y >= y && place.y <= y + h)
      .sort((a, b) => a.w * a.h - b.w * b.h);
    walkTo(place, inside[0], true); // the smallest box under the finger
    if (sending) sendSoon(); // time to see where the flag went
  };
  $('cameraShoot').onclick = () => {
    if (!video.videoWidth) return; // no picture yet: an empty photo would be worse than a second tap
    sendByItself(video, video.videoWidth, video.videoHeight);
    stopVideo();
  };
  $('cameraFile').onchange = async ({ target }) => {
    const mine = opening;
    const [file] = target.files;
    target.value = ''; // so the same photo can be chosen again
    if (!file) return;
    const picture = await createImageBitmap(file).catch(() => null);
    if (picture && mine === opening && !screen.hidden) sendByItself(picture, picture.width, picture.height);
    picture?.close();
  };
  $('cameraClose').onclick = close;
  $('cameraRetake').onclick = () => {
    if (settling()) return;
    byHand = true;
    open();
  };
  $('cameraSend').onclick = () => settling() || sendPhoto();
  async function sendPhoto() {
    keepPhoto();
    const mine = opening;
    const chosen = region;
    const within = (n) => Math.max(0, Math.min(1, n));
    const place = flag && { x: within(flag.x), y: within(flag.y) };
    const boxes = marks.map(({ kind, x, y, w, h }) => ({ kind, x: within(x), y: within(y), w, h }));
    const jpeg = await toJpeg(still, 0.82);
    await Promise.race([verifying, wait(LAST_CHECK_MS)]); // the photo itself never waits long for a second opinion
    if (mine !== opening || !jpeg) return;
    const seen = sure && sure.box === selected ? sure : null;
    close();
    send(jpeg, {
      ...place,
      marks: boxes,
      region: place && chosen,
      sees: seen?.box.kind,
      match: seen?.score,
      look: lookId,
    });
  }
  const openFresh = () => {
    byHand = false;
    open();
  };
  return { open: openFresh, close, isOpen: () => !screen.hidden };
}
