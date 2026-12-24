// The user's camera. The AI looks at the live picture and draws a box around what looks wrong. The user
// need not do anything: the guide goes to the most serious box by herself and stands by it with her flag. If a second
// model on the phone is surer of another box, she goes there. A tap on any spot moves the flag and always wins.
// Boxes and flag stay on their spot as the phone moves. The operator sees nothing before the tick.

const LONGEST_SIDE = 1280; // pixels: clear enough for the operator, small enough for a weak signal
const LOOK_SIDE = 768; // the AI needs less
const FIRST_LOOK_MS = 500; // the picture needs a moment to become sharp
const NEXT_LOOK_MS = 1800;
const LAST_CHECK_MS = 1200;
// She appears a little to the side and takes two calm steps. A foot on the ground stays where it is on the picture:
// in one stride the body moves four times the reach of a foot.
const WALK = { ms: 1400, strides: 2, distance: 0.42 }; // distance in widths of her picture, 1024 units
const REACH = (WALK.distance * 1024) / (4 * WALK.strides);
const ARM_DOWN = 130; // degrees from the raised hand in the drawing, which looks like a cheerful wave
const MOST_LOOKS = 8; // each time the camera is opened
const SMOOTH = 0.35; // how much of the way to its new place a mark moves in one frame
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
// has not looked while it is still loading. onToggle(): opened or closed. send(jpeg, { x, y, marks, region, sees, match }): only after confirmation.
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
  let walk;
  let region;
  let selected;
  let highlight;
  let flag; // where help is needed, from 0 to 1, or null until the user shows it
  let followFlag;
  let marks = []; // the AI's boxes: { kind, x, y, w, h, element, follow, lostFor }
  let checked = false; // the second model has looked at these boxes
  let sure = null; // { box, score } once the second model sees the same thing on the photo that is sent
  let verifying; // that check, while it runs

  guide.innerHTML = RESCUER;
  const upper = guide.querySelector('.bb-upper');
  const legs = [guide.querySelector('.bb-step-l'), guide.querySelector('.bb-step-r')];
  const hand = guide.querySelector('.bb-greeting');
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
    // Smoothly, once it is on screen: the small picture it is followed on moves in visible jumps.
    const part = reach.length ? 1 : SMOOTH;
    mark.x += (place.x - mark.w / 2 - mark.x) * part;
    mark.y += (place.y - mark.h / 2 - mark.y) * part;
  }

  const livePicture = () =>
    drawVisible(video, video.videoWidth, video.videoHeight, ratio(), LOOK_SIDE, document.createElement('canvas'));

  // The camera chose this place, and it has left the picture. A place the user showed is never dropped.
  const lost = () => selected && !region.manual && !marks.includes(selected);

  // Look every few seconds until something is found or the user has shown the place, and again when it has left the
  // picture. The boxes then follow the picture by themselves. Without an answer the camera still works.
  async function lookAround(mine) {
    const over = () => mine !== opening || !isLive() || region?.manual; // the user's own place counts
    for (let looks = 0; looks < MOST_LOOKS;) {
      await wait(looks ? NEXT_LOOK_MS : FIRST_LOOK_MS);
      if (over()) return;
      if (lost()) forget();
      if (!marks.length) {
        looks += 1;
        const seen = see(ratio());
        const found = await find(await toJpeg(livePicture(), 0.7));
        if (over()) return;
        showMarks(found, seen);
        screen.classList.toggle('nothing', !marks.length);
        // At once, the most serious first. The second model may still be loading, and nobody should wait for it.
        if (marks.length) walkTo(middleOf(marks[0]), marks[0], false);
      }
      // Once for each set of boxes, but again later if the model was still loading.
      if (!marks.length || checked) continue;
      const { looked, box } = await confirm(livePicture(), marks);
      if (over()) return;
      checked = looked;
      if (box !== selected && marks.includes(box)) walkTo(middleOf(box), box, false);
    }
  }

  // --- The rescuer ---

  const canWalk = () => !calm.matches && !screen.closest('.silent');

  // A still photo needs frames only while the guide walks. Live tracking continues after it stops.
  function scheduleFrame() {
    if (frame == null) frame = requestAnimationFrame(animate);
  }

  function positionGuide(point) {
    guide.style.translate = `${point.x * 100}cqw ${point.y * 100}cqh`;
  }

  // She stays beside the place, leaning towards it (rescuer.css), until the photo is sent.
  function plant(at) {
    walk = null;
    positionGuide(at);
    for (const part of [upper, hand, ...legs]) part.style.transform = '';
    highlight.classList.add('planted');
    guide.className = canWalk() ? 'guide planted' : 'guide';
    highlight.querySelector('.standingFlag').classList.toggle('held', canWalk());
  }

  // Look once more at what is marked, on the photo itself: only what is on that photo may be told to the operator.
  async function verify() {
    const [mine, mark] = [opening, selected];
    sure = null;
    if (!mark) return;
    const { box, score } = await confirm(still, [mark]);
    if (mine === opening && selected === mark && box) sure = { box, score };
  }

  // She stands on the side with more room.
  function walkTo(point, mark, manual) {
    selected = mark;
    flag = mark ? middleOf(mark) : point;
    if (isLive() && !mark) followFlag = makeTracker(flag, see(ratio()));
    const side = flag.x < 0.5 ? 1 : -1;
    const aspect = isLive() ? ratio() : still.width / still.height;
    region = focusRegion(flag, mark, aspect, side, manual);
    highlight?.remove();
    highlight = photoHighlight(true);
    if (canWalk()) highlight.querySelector('.standingFlag').classList.add('held');
    guide.before(highlight);
    const target = placeHighlight(highlight, region, flag);
    screen.classList.add('flagged');
    for (const part of [guide, highlight]) part.style.setProperty('--headroom', `${target.y * 100}cqh`);
    guide.style.setProperty('--side', side);
    guide.className = 'guide';
    const wide = guide.offsetWidth / guide.parentElement.clientWidth; // reading it also restarts her fade-in
    if (canWalk()) {
      walk = { away: side * WALK.distance * wide, start: performance.now() };
      guide.className = 'guide walking';
      positionGuide({ x: target.x + walk.away, y: target.y });
    } else plant(target);
    if (walk || isLive()) scheduleFrame();
    if (!isLive()) verifying = verify();
  }

  // One clock for the feet, the body and the arm. In the drawing she always walks to the left (--side mirrors it).
  // Each foot stands still for half a stride and is lifted forward in the other half.
  function stride(now, target) {
    const t = Math.max(0, (now - walk.start) / WALK.ms);
    if (!canWalk() || t >= 1) return plant(target);
    const p = t + Math.sin(2 * Math.PI * t) / -14; // starts and stops gently
    positionGuide({ x: target.x + walk.away * (1 - p), y: target.y });
    const weight = Math.min(1, p * 6, (1 - p) * 6); // begins and ends with both feet together
    legs.forEach((leg, i) => {
      const u = (WALK.strides * p + i / 2) % 1;
      const v = Math.max(0, 2 * u - 1); // how far through the air
      const x = u < 0.5 ? -REACH + 4 * REACH * u : REACH * Math.cos(Math.PI * v);
      const lift = Math.sin(Math.PI * v);
      leg.style.transform = `translate(${x * weight}px, ${-26 * lift * weight}px) rotate(${5 * lift * weight}deg)`;
    });
    const phase = 2 * Math.PI * WALK.strides * p;
    upper.style.transform = `translateY(${-9 * Math.sin(phase) ** 2 * weight}px) rotate(${-1.5 * weight}deg)`;
    hand.style.transform = `rotate(${ARM_DOWN + 4 * Math.sin(phase) * weight}deg)`;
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
        const place = selected ? middleOf(selected) : followFlag(picture);
        const part = selected ? 1 : SMOOTH; // a box is smooth already
        flag = { x: flag.x + (place.x - flag.x) * part, y: flag.y + (place.y - flag.y) * part };
        region = focusRegion(flag, selected, ratio(), region.side, region.manual);
      }
      const gone = marks.filter((mark) => mark.lostFor > 45);
      gone.forEach((mark) => mark.element.remove());
      if (gone.length) marks = marks.filter((mark) => !gone.includes(mark));
      marks.forEach(placeMark);
    }
    if (region && (walk || track)) {
      const target = placeHighlight(highlight, region, flag);
      if (walk) stride(now, target);
      else positionGuide(target);
    }
    if (walk || (isLive() && (flag || marks.length))) scheduleFrame();
  }

  function forget() {
    flag = walk = region = selected = sure = verifying = null;
    highlight?.remove();
    guide.className = 'guide';
    screen.classList.remove('flagged');
  }

  function begin() {
    lastTracked = -Infinity;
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
    screen.hidden = false;
    onToggle();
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
    if (screen.hidden) return;
    screen.hidden = true;
    onToggle();
  }

  // Keep exactly what is on the screen, so the flag is in the same place for the operator.
  // Whether the user or the camera marked the place goes with the photo (region.manual), and the operator is told.
  async function freeze(source, width, height) {
    const mine = opening;
    drawVisible(source, width, height, ratio(), LONGEST_SIDE, still);
    screen.style.setProperty('--aspect', still.width / still.height);
    mode('still');
    if (lost()) forget();
    if (!marks.length) {
      const picture = document.createElement('canvas');
      drawVisible(still, still.width, still.height, ratio(), LOOK_SIDE, picture);
      const found = await Promise.race([toJpeg(picture, 0.7).then(find), wait(4000).then(() => [])]);
      if (mine !== opening || screen.dataset.mode !== 'still') return;
      showMarks(found);
    }
    if (flag) return void (verifying ??= verify());
    if (!marks.length) return;
    walkTo(middleOf(marks[0]), marks[0], false);
    if (marks.length < 2) return;
    const { box } = await confirm(still, marks);
    if (mine !== opening || screen.dataset.mode !== 'still' || region.manual) return;
    if (box && box !== selected) walkTo(middleOf(box), box, false);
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
    const place = flag && { x: within(flag.x), y: within(flag.y) };
    const boxes = marks.map(({ kind, x, y, w, h }) => ({ kind, x: within(x), y: within(y), w, h }));
    const jpeg = await toJpeg(still, 0.82);
    await Promise.race([verifying, wait(LAST_CHECK_MS)]); // the photo itself never waits long for a second opinion
    if (mine !== opening || !jpeg) return;
    const seen = sure && sure.box === selected ? sure : null;
    close();
    send(jpeg, { ...place, marks: boxes, region: place && chosen, sees: seen?.box.kind, match: seen?.score });
  };
  return { open, close, isOpen: () => !screen.hidden };
}
