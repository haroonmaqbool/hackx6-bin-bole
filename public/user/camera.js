// The user's camera. The AI looks at the live picture and draws a box around what looks wrong. The user
// taps a box, or any spot, and the rescuer walks there and plants a flag.
// Boxes and flag stay on their spot as the phone moves. The operator sees nothing before the tick.

const LONGEST_SIDE = 1280; // pixels: clear enough for the operator, small enough for a weak signal
const LOOK_SIDE = 768; // the AI needs less
const WALK_MS = 1100;
const FIRST_LOOK_MS = 700; // the picture needs a moment to become sharp
const NEXT_LOOK_MS = 2500;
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

// find(jpeg): asks the AI for boxes. send(jpeg, { x, y, marks }): called when the user confirms the photo.
function makeCamera({ find, send }) {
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
  let from; // where the rescuer started walking, or null once there
  let began;
  let flag; // where help is needed, from 0 to 1, or null until the user shows it
  let followFlag;
  let drawn; // where the rescuer is on screen
  let marks = []; // the AI's boxes: { kind, x, y, w, h, element, follow, lostFor }

  guide.innerHTML = RESCUER;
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
  const footOf = ({ x, y, w, h }) => ({ x: x + w / 2, y: Math.min(0.97, y + h) });

  function follow(mark, now, ...reach) {
    const place = mark.follow(now, ...reach);
    mark.lostFor = place.found ? 0 : mark.lostFor + 1;
    Object.assign(mark, { x: place.x - mark.w / 2, y: place.y - mark.h / 2 });
  }

  // Look every few seconds until something is found or the user has shown the place. The boxes then follow the
  // picture by themselves. Without an answer the camera still works.
  async function lookAround(mine) {
    for (let i = 0; i < MOST_LOOKS;) {
      await wait(i ? NEXT_LOOK_MS : FIRST_LOOK_MS);
      if (mine !== opening || !isLive() || flag) return;
      if (marks.length) continue;
      i += 1;
      const seen = see(ratio());
      const picture = document.createElement('canvas');
      drawVisible(video, video.videoWidth, video.videoHeight, ratio(), LOOK_SIDE, picture);
      const found = await find(await toJpeg(picture, 0.7));
      if (mine === opening && isLive() && !flag) showMarks(found, seen);
    }
  }

  // --- The rescuer ---

  function draw(place) {
    drawn = place;
    placeRescuer(guide, place);
  }

  const canWalk = () => !calm.matches && !screen.closest('.silent');

  // A still photo needs frames only while the guide walks. Live tracking continues after it stops.
  function scheduleFrame() {
    if (frame == null) frame = requestAnimationFrame(animate);
  }

  // Comes in from the nearer side, and only once there is somewhere to go.
  function walkTo(place) {
    from = flag ? drawn : { x: place.x < 0.5 ? -0.25 : 1.25, y: place.y };
    flag = place;
    if (isLive()) followFlag = makeTracker(place, see(ratio()));
    began = performance.now();
    if (!canWalk()) from = null;
    draw(from ?? flag);
    guide.className = from ? 'guide walking' : 'guide planted';
    screen.classList.add('flagged');
    if (from || isLive()) scheduleFrame();
  }

  function animate(now) {
    frame = null;
    if (isLive() && (flag || marks.length)) {
      const picture = see(ratio());
      if (flag) flag = followFlag(picture);
      for (const mark of marks) follow(mark, picture);
      const gone = marks.filter((mark) => mark.lostFor > 45);
      gone.forEach((mark) => mark.element.remove());
      if (gone.length) marks = marks.filter((mark) => !gone.includes(mark));
      marks.forEach(placeMark);
    }
    if (flag) {
      const t = from && canWalk() ? Math.max(0, Math.min(1, (now - began) / WALK_MS)) : 1;
      const progress = t * t * (3 - 2 * t);
      draw(t < 1 ? { x: from.x + (flag.x - from.x) * progress, y: from.y + (flag.y - from.y) * progress } : flag);
      if (t === 1 && from) {
        from = null;
        guide.className = 'guide planted';
      }
    }
    if (from || (isLive() && (flag || marks.length))) scheduleFrame();
  }

  function begin() {
    flag = from = null;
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
    mode('still');
    if (!marks.length) {
      const picture = document.createElement('canvas');
      drawVisible(still, still.width, still.height, ratio(), LOOK_SIDE, picture);
      const found = await Promise.race([toJpeg(picture, 0.7).then(find), wait(4000).then(() => [])]);
      if (mine !== opening || screen.dataset.mode !== 'still') return;
      showMarks(found);
    }
    if (!flag) walkTo(marks.length ? footOf(marks[0]) : { x: 0.5, y: 0.66 });
  }

  $('cameraStage').onclick = ({ clientX, clientY }) => {
    if (!isLive() && screen.dataset.mode !== 'still') return;
    const box = screen.getBoundingClientRect();
    const place = { x: (clientX - box.left) / box.width, y: (clientY - box.top) / box.height };
    const inside = marks
      .filter(({ x, y, w, h }) => place.x >= x && place.x <= x + w && place.y >= y && place.y <= y + h)
      .sort((a, b) => a.w * a.h - b.w * b.h);
    walkTo(inside.length ? footOf(inside[0]) : place); // the smallest box under the finger
  };
  $('cameraShoot').onclick = () => {
    if (!video.videoWidth) return; // no picture yet: an empty photo would be worse than a second tap
    freeze(video, video.videoWidth, video.videoHeight);
    stopVideo();
  };
  $('cameraFile').onchange = async ({ target }) => {
    const [file] = target.files;
    target.value = ''; // so the same photo can be chosen again
    if (!file) return;
    const picture = await createImageBitmap(file).catch(() => null);
    if (picture && !screen.hidden) freeze(picture, picture.width, picture.height);
  };
  $('cameraClose').onclick = close;
  $('cameraRetake').onclick = open;
  $('cameraSend').onclick = async () => {
    const within = (n) => Math.max(0, Math.min(1, n));
    const { x, y } = flag ?? { x: 0.5, y: 0.66 };
    const boxes = marks.map(({ kind, x, y, w, h }) => ({ kind, x: within(x), y: within(y), w, h }));
    const jpeg = await toJpeg(still, 0.82);
    close();
    send(jpeg, { x: within(x), y: within(y), marks: boxes });
  };
  return { open, close };
}
