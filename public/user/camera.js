// The user's camera. The AI looks at the live picture and draws a box around what looks wrong. The user
// taps a box, or any spot, and the rescuer walks there and plants a flag. When a second model on the phone is sure
// of a box too, the rescuer goes there by itself, and a tap still moves the flag.
// Boxes and flag stay on their spot as the phone moves. The operator sees nothing before the tick.

const LONGEST_SIDE = 1280; // pixels: clear enough for the operator, small enough for a weak signal
const LOOK_SIDE = 768; // the AI needs less
const FIRST_LOOK_MS = 700; // the picture needs a moment to become sharp
const NEXT_LOOK_MS = 2500;
const LAST_CHECK_MS = 1200;
const SALUTE_MS = 900; // she stands by her flag this long, then walks away
const MOST_LOOKS = 5; // each time the camera is opened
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

// Follows one spot: remembers the small patch around it and looks for it in each new frame.
function makeTracker({ x, y }, first) {
  const PATCH = 10; // pixels each side of the spot
  const REACH = 10; // how far the spot may move between two frames
  const LOST = 30; // average difference in brightness that is no longer the same place
  let patch;
  let spot = { x: x * first.width, y: y * first.height };

  const clamp = (n, most) => Math.max(PATCH, Math.min(most - PATCH - 1, n));
  function remember({ grey, width, height }) {
    const [cx, cy] = [Math.round(clamp(spot.x, width)), Math.round(clamp(spot.y, height))];
    const pixels = [];
    for (let py = cy - PATCH; py <= cy + PATCH; py++)
      for (let px = cx - PATCH; px <= cx + PATCH; px++) pixels.push(grey[py * width + px]);
    patch = { pixels, offset: { x: spot.x - cx, y: spot.y - cy }, cx, cy };
  }
  remember(first);

  // Where the spot is now, from 0 to 1. Stays put while it can't be found.
  // reach and step: wider and coarser, to catch up after the phone has moved for a while.
  return function follow(frame, reach = REACH, step = 1) {
    const { grey, width, height } = frame;
    let best = { score: Infinity };
    for (let my = -reach; my <= reach; my += step) {
      for (let mx = -reach; mx <= reach; mx += step) {
        const [cx, cy] = [patch.cx + mx, patch.cy + my];
        if (cx < PATCH || cy < PATCH || cx >= width - PATCH || cy >= height - PATCH) continue;
        let total = 0;
        let i = 0;
        for (let py = cy - PATCH; py <= cy + PATCH; py++)
          for (let px = cx - PATCH; px <= cx + PATCH; px++)
            total += Math.abs(grey[py * width + px] - patch.pixels[i++]);
        const score = total / patch.pixels.length + 0.05 * Math.hypot(mx, my); // on a plain wall, stay still
        if (score < best.score) best = { score, cx, cy };
      }
    }
    const found = best.score < LOST;
    if (found) {
      spot = { x: best.cx + patch.offset.x, y: best.cy + patch.offset.y };
      Object.assign(patch, { cx: best.cx, cy: best.cy });
      if (best.score > LOST / 3) remember(frame); // it looks different now: learn the new look
    }
    return { x: spot.x / width, y: spot.y / height, found };
  };
}

// find(jpeg): asks the AI for boxes. confirm(picture, boxes): { looked, box, score }, the box a second model is most sure of. It
// has not looked while it is still loading. send(jpeg, { x, y, marks, region, sees, match }): only after confirmation.
function makeCamera({ find, confirm, send }) {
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
  let walk;
  let leaving; // her way out: { side, at, from, to, cycles, start, duration }, at: when she turns to go
  let region;
  let selected;
  let highlight;
  let flag; // where help is needed, from 0 to 1, or null until the user shows it
  let followFlag;
  let drawn; // where the rescuer is on screen
  let marks = []; // the AI's boxes: { kind, x, y, w, h, element, follow, lostFor }
  let checked = false; // the second model has looked at these boxes
  let sure = null; // { box, score } once the second model sees the same thing on the photo that is sent
  let verifying; // that check, while it runs

  guide.innerHTML = RESCUER;
  const upper = guide.querySelector('.bb-upper');
  const legs = [guide.querySelector('.bb-step-l'), guide.querySelector('.bb-step-r')];
  const hand = guide.querySelector('.bb-greeting');
  const body = guide.querySelector('.bb-body');
  const ratio = () => screen.clientWidth / screen.clientHeight;
  const mode = (name) => (screen.dataset.mode = name); // starting, live, still or file
  const isLive = () => screen.dataset.mode === 'live';

  // --- The boxes ---

  function placeMark({ element, x, y, w, h }) {
    Object.assign(element.style, {
      left: `${x * 100}%`,
      top: `${y * 100}%`,
      width: `${w * 100}%`,
      height: `${h * 100}%`,
    });
  }

  // seen: the small frame the AI's picture was taken with, or nothing for a still photo.
  function showMarks(found, seen) {
    const now = seen && see(ratio());
    checked = false;
    marks = found.map((mark) => {
      const element = document.createElement('span');
      element.className = 'mark';
      element.dataset.kind = mark.kind;
      element.innerHTML = `<b>${icon(MARKS[mark.kind].picture)}<span lang="ur">${MARKS[mark.kind].urdu}</span></b>`;
      return { ...mark, element, lostFor: 0, follow: seen && makeTracker(middleOf(mark), seen) };
    });
    if (now) for (const mark of marks) follow(mark, now, 40, 2); // the phone moved while the AI was looking
    marks = marks.filter((mark) => !mark.lostFor);
    layer.replaceChildren(...marks.map((mark) => mark.element));
    marks.forEach(placeMark);
    if (seen && marks.length) scheduleFrame();
  }
  const middleOf = ({ x, y, w, h }) => ({ x: x + w / 2, y: y + h / 2 });

  function follow(mark, now, ...reach) {
    const place = mark.follow(now, ...reach);
    mark.lostFor = place.found ? 0 : mark.lostFor + 1;
    Object.assign(mark, { x: place.x - mark.w / 2, y: place.y - mark.h / 2 });
  }

  const livePicture = () =>
    drawVisible(video, video.videoWidth, video.videoHeight, ratio(), LOOK_SIDE, document.createElement('canvas'));

  // Look every few seconds until something is found or the user has shown the place. The boxes then follow the
  // picture by themselves. Without an answer the camera still works.
  async function lookAround(mine) {
    for (let i = 0; i < MOST_LOOKS;) {
      await wait(i ? NEXT_LOOK_MS : FIRST_LOOK_MS);
      if (mine !== opening || !isLive() || flag) return;
      if (!marks.length) {
        i += 1;
        const seen = see(ratio());
        const found = await find(await toJpeg(livePicture(), 0.7));
        if (mine !== opening || !isLive() || flag) return;
        showMarks(found, seen);
      }
      // Once for each set of boxes, but again later if the model was still loading.
      if (!marks.length || checked) continue;
      const { looked, box } = await confirm(livePicture(), marks);
      if (mine !== opening || !isLive() || flag) return; // the user was faster: their place counts
      checked = looked;
      if (marks.includes(box)) walkTo(middleOf(box), box, false); // unless it has left the picture meanwhile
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
    for (const part of [upper, hand, ...legs]) part.style.transform = '';
    highlight.classList.add('planted');
    if (!canWalk()) return hideGuide();
    guide.className = 'guide planted';
    leaving = { side: region.side, at: performance.now() + SALUTE_MS };
    scheduleFrame();
  }

  function hideGuide() {
    leaving = null;
    guide.className = 'guide';
    body.removeAttribute('clip-path');
    highlight?.querySelector('.standingFlag').classList.remove('held');
  }

  // The flag is the point she stands on, so when she turns round, that point moves to her other side.
  const turned = ({ x, y }, side) => ({
    x: x + (side * 0.715 * guide.offsetWidth) / guide.parentElement.clientWidth,
    y,
  });

  // She lets go of the flag, turns, and walks out the way she came. The flag stays.
  function turnAway(now) {
    const { side } = leaving;
    const from = turned(drawn, side);
    const wide = (0.87 * guide.offsetWidth) / guide.parentElement.clientWidth;
    const to = { x: side === 1 ? 1 + wide : -wide, y: from.y };
    const distance = Math.abs(to.x - from.x);
    Object.assign(leaving, {
      from,
      to,
      cycles: Math.min(4, Math.max(1, Math.round(distance * 5))),
      start: now,
      duration: Math.min(1600, 380 + distance * 1250),
    });
    body.setAttribute('clip-path', 'url(#bb-map-empty)');
    guide.style.setProperty('--side', -side);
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
    if (isLive() && !mark) followFlag = makeTracker(flag, see(ratio()));
    const moving = walk || leaving;
    if (leaving?.from) drawn = turned(drawn, -leaving.side); // called back on her way out
    leaving = null;
    body.removeAttribute('clip-path');
    const side = moving && flag.x > 0.35 && flag.x < 0.65 ? region.side : flag.x < 0.5 ? 1 : -1;
    const aspect = isLive() ? ratio() : still.width / still.height;
    region = focusRegion(flag, mark, aspect, side, manual);
    highlight?.remove();
    highlight = photoHighlight(true);
    if (canWalk()) highlight.querySelector('.standingFlag').classList.add('held');
    guide.before(highlight);
    const target = placeHighlight(highlight, region, flag);
    screen.classList.add('flagged');
    for (const part of [guide, highlight]) part.style.setProperty('--headroom', `${target.y * 100}cqh`);
    const from = moving ? drawn : { x: side === 1 ? 1.08 : -0.08, y: target.y };
    const distance = Math.hypot(target.x - from.x, (target.y - from.y) / aspect);
    if (!canWalk() || distance < 0.035) plant(target);
    else {
      const cycles = Math.min(4, Math.max(1, Math.round(distance * 5)));
      walk = { from, cycles, start: performance.now(), duration: Math.min(1450, 380 + distance * 1250) };
      guide.style.setProperty('--side', side);
      guide.className = 'guide walking';
      positionGuide(from);
    }
    if (walk || isLive()) scheduleFrame();
    if (!isLive()) verifying = verify();
  }

  // Drive feet, weight transfer and the carrying arm from one stride clock. Ease into the
  // first and last steps, keeping an even pace in between. Finish with both feet on the ground.
  function stride(now, { from, start, duration, cycles }, target, arrive) {
    const t = Math.max(0, (now - start) / duration);
    if (!canWalk() || t >= 1) return arrive(target);
    const ease = (v) => (v * v) / 0.32;
    const p = (t < 0.16 ? ease(t) : t > 0.84 ? 0.84 - ease(1 - t) : t - 0.08) / 0.84;
    positionGuide({ x: from.x + (target.x - from.x) * p, y: from.y + (target.y - from.y) * p });
    const phase = 2 * Math.PI * cycles * p;
    const swing = Math.sin(phase);
    const weight = Math.min(1, t * 8, (1 - t) * 8);
    legs.forEach((leg, i) => {
      const direction = i ? -1 : 1;
      const lift = Math.max(0, direction * Math.cos(phase)) ** 2 * weight;
      leg.style.transform = `translate(${direction * swing * 49}px, ${-48 * lift}px) rotate(${direction * swing * 10}deg)`;
    });
    upper.style.transform = `translateY(${-32 - 22 * swing ** 2}px) rotate(${swing * 1.6}deg)`;
    hand.style.transform = `rotate(${-7 * swing}deg)`;
  }

  let lastTracked = -Infinity;
  function animate(now) {
    frame = null;
    // Keep expensive pixel matching at camera speed, independent of the display's refresh rate.
    const track = isLive() && (flag || marks.length) && now - lastTracked >= 1000 / 30;
    if (track) {
      lastTracked = now;
      const picture = see(ratio());
      for (const mark of marks) follow(mark, picture);
      if (flag) {
        flag = selected ? middleOf(selected) : followFlag(picture);
        region = focusRegion(flag, selected, ratio(), region.side, region.manual);
      }
      const gone = marks.filter((mark) => mark.lostFor > 45);
      gone.forEach((mark) => mark.element.remove());
      if (gone.length) marks = marks.filter((mark) => !gone.includes(mark));
      marks.forEach(placeMark);
    }
    if (region && (walk || track)) {
      const target = placeHighlight(highlight, region, flag);
      if (walk) stride(now, walk, target, plant);
      else if (!leaving?.from) positionGuide(target);
    }
    if (leaving && !leaving.from && now >= leaving.at) turnAway(now);
    if (leaving?.from) stride(now, leaving, leaving.to, hideGuide);
    if (walk || leaving || (isLive() && (flag || marks.length))) scheduleFrame();
  }

  function begin() {
    lastTracked = -Infinity;
    flag = walk = leaving = region = selected = sure = null;
    body.removeAttribute('clip-path');
    verifying = null;
    highlight?.remove();
    showMarks([]);
    guide.className = 'guide';
    screen.classList.remove('flagged');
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
    screen.hidden = false;
    mode('starting');
    begin();
    try {
      const wanted = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } };
      const got = await navigator.mediaDevices.getUserMedia({ video: wanted });
      if (mine !== opening) return got.getTracks().forEach((track) => track.stop());
      stream = video.srcObject = got;
      await video.play();
      if (mine !== opening) return;
      mode('live');
      lookAround(mine);
    } catch {
      if (mine === opening) mode('file');
    }
  }

  function close() {
    opening += 1;
    cancelAnimationFrame(frame);
    frame = null;
    stopVideo();
    screen.hidden = true;
  }

  // Keep exactly what is on the screen, so the flag is in the same place for the operator.
  // If nobody showed a place, the flag goes to the AI's first box, or the middle. A tap moves it.
  async function freeze(source, width, height) {
    const mine = opening;
    drawVisible(source, width, height, ratio(), LONGEST_SIDE, still);
    screen.style.setProperty('--aspect', still.width / still.height);
    mode('still');
    if (!marks.length) {
      const picture = document.createElement('canvas');
      drawVisible(still, still.width, still.height, ratio(), LOOK_SIDE, picture);
      const found = await Promise.race([toJpeg(picture, 0.7).then(find), wait(4000).then(() => [])]);
      if (mine !== opening || screen.dataset.mode !== 'still') return;
      showMarks(found);
    }
    if (!flag) walkTo({ x: 0.5, y: 0.66 }, marks[0], false);
    else verifying ??= verify();
  }

  $('cameraStage').onclick = ({ clientX, clientY }) => {
    if (!isLive() && screen.dataset.mode !== 'still') return;
    const box = $('cameraStage').getBoundingClientRect();
    const place = { x: (clientX - box.left) / box.width, y: (clientY - box.top) / box.height };
    const inside = marks
      .filter(({ x, y, w, h }) => place.x >= x && place.x <= x + w && place.y >= y && place.y <= y + h)
      .sort((a, b) => a.w * a.h - b.w * b.h);
    walkTo(place, inside[0], true); // the smallest box under the finger
  };
  $('cameraShoot').onclick = () => {
    if (!video.videoWidth) return; // no picture yet: an empty photo would be worse than a second tap
    freeze(video, video.videoWidth, video.videoHeight);
    stopVideo();
  };
  $('cameraFile').onchange = async ({ target }) => {
    const mine = opening;
    const [file] = target.files;
    target.value = ''; // so the same photo can be chosen again
    if (!file) return;
    const picture = await createImageBitmap(file).catch(() => null);
    if (picture && mine === opening && !screen.hidden) freeze(picture, picture.width, picture.height);
    picture?.close();
  };
  $('cameraClose').onclick = close;
  $('cameraRetake').onclick = open;
  $('cameraSend').onclick = async () => {
    const mine = opening;
    const chosen = region;
    const within = (n) => Math.max(0, Math.min(1, n));
    const { x, y } = flag ?? { x: 0.5, y: 0.66 };
    const boxes = marks.map(({ kind, x, y, w, h }) => ({ kind, x: within(x), y: within(y), w, h }));
    const jpeg = await toJpeg(still, 0.82);
    await Promise.race([verifying, wait(LAST_CHECK_MS)]); // the photo itself never waits long for a second opinion
    if (mine !== opening || !jpeg) return;
    const seen = sure && sure.box === selected ? sure : null;
    close();
    send(jpeg, { x: within(x), y: within(y), marks: boxes, region: chosen, sees: seen?.box.kind, match: seen?.score });
  };
  return { open, close };
}
