// The user's camera: point it, tap where help is needed, and the rescuer walks there and plants a flag.
// The flag stays on its spot as the phone moves. Nothing leaves the phone until the user taps the tick.

const LONGEST_SIDE = 1280; // pixels: clear enough for the operator, small enough for a weak signal
const WALK_MS = 1100;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// The part of a picture that fills a box, like object-fit: cover.
function visiblePart(width, height, ratio) {
  const w = Math.min(width, height * ratio);
  const h = Math.min(height, width / ratio);
  return [(width - w) / 2, (height - h) / 2, w, h];
}

// Follows one spot in the video: remembers the small patch around it and looks for it in each new frame.
function makeTracker(video) {
  const WIDE = 160; // the video is shrunk to this many pixels across
  const PATCH = 10; // pixels each side of the spot
  const REACH = 10; // how far the spot may move between two frames
  const LOST = 30; // average difference in brightness that is no longer the same place
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let patch;
  let spot; // in canvas pixels

  function grey() {
    const { width, height } = canvas;
    context.drawImage(video, ...visiblePart(video.videoWidth, video.videoHeight, width / height), 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const out = new Float32Array(width * height);
    for (let i = 0; i < out.length; i++) out[i] = (data[i * 4] + 2 * data[i * 4 + 1] + data[i * 4 + 2]) / 4;
    return out;
  }
  const around = (use) => {
    for (let dy = -PATCH; dy <= PATCH; dy++) for (let dx = -PATCH; dx <= PATCH; dx++) use(dx, dy);
  };
  const clamp = (n, most) => Math.max(PATCH, Math.min(most - PATCH - 1, n));

  function remember(frame) {
    const [cx, cy] = [Math.round(clamp(spot.x, canvas.width)), Math.round(clamp(spot.y, canvas.height))];
    const pixels = [];
    around((dx, dy) => pixels.push(frame[(cy + dy) * canvas.width + cx + dx]));
    patch = { pixels, offset: { x: spot.x - cx, y: spot.y - cy }, cx, cy };
  }

  return {
    start({ x, y }, ratio) {
      canvas.width = WIDE;
      canvas.height = Math.round(WIDE / ratio);
      spot = { x: x * canvas.width, y: y * canvas.height };
      remember(grey());
    },
    // Where the spot is now, from 0 to 1. Stays put while it can't be found.
    follow() {
      const { width, height } = canvas;
      const frame = grey();
      let best = { score: Infinity };
      for (let my = -REACH; my <= REACH; my++) {
        for (let mx = -REACH; mx <= REACH; mx++) {
          const [cx, cy] = [patch.cx + mx, patch.cy + my];
          if (cx < PATCH || cy < PATCH || cx >= width - PATCH || cy >= height - PATCH) continue;
          let total = 0;
          let i = 0;
          for (let y = cy - PATCH; y <= cy + PATCH; y++)
            for (let x = cx - PATCH; x <= cx + PATCH; x++) total += Math.abs(frame[y * width + x] - patch.pixels[i++]);
          const score = total / patch.pixels.length + 0.05 * Math.hypot(mx, my); // on a plain wall, stay still
          if (score < best.score) best = { score, cx, cy };
        }
      }
      if (best.score < LOST) {
        spot = { x: best.cx + patch.offset.x, y: best.cy + patch.offset.y };
        Object.assign(patch, { cx: best.cx, cy: best.cy });
        if (best.score > LOST / 3) remember(frame); // it looks different now: learn the new look
      }
      return { x: spot.x / width, y: spot.y / height };
    },
  };
}

// send(jpeg, { x, y }): called when the user confirms the photo.
function makeCamera({ send }) {
  const [screen, video, still, guide] = ['camera', 'cameraVideo', 'cameraStill', 'cameraGuide'].map($);
  const tracker = makeTracker(video);
  let stream;
  let frame;
  let opening = 0; // tells a slow camera start that the user has already left
  let from; // where the rescuer started walking, or null once there
  let began;
  let flag; // where help is needed, from 0 to 1
  let drawn; // where the rescuer is on screen

  guide.innerHTML = RESCUER;
  const ratio = () => screen.clientWidth / screen.clientHeight;
  const mode = (name) => (screen.dataset.mode = name); // starting, live, still or file

  function draw(place) {
    drawn = place;
    placeRescuer(guide, place);
  }

  function walkTo(place) {
    flag = place;
    from = drawn;
    began = performance.now();
    guide.className = 'guide walking';
  }

  function animate(now) {
    if (screen.dataset.mode === 'live') flag = tracker.follow();
    const t = from && !calm.matches ? Math.min(1, (now - began) / WALK_MS) : 1;
    draw(t < 1 ? { x: from.x + (flag.x - from.x) * t, y: from.y + (flag.y - from.y) * t } : flag);
    if (t === 1 && from) {
      from = null;
      guide.className = 'guide planted';
    }
    frame = requestAnimationFrame(animate);
  }

  function begin(place) {
    draw({ x: -0.25, y: place.y }); // walks in from the side
    walkTo(place);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(animate);
  }

  function stopVideo() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = video.srcObject = null;
  }

  // No camera, or no permission: the phone's own camera app takes the photo instead.
  async function open() {
    const mine = ++opening;
    screen.hidden = false;
    mode('starting');
    try {
      const wanted = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } };
      const got = await navigator.mediaDevices.getUserMedia({ video: wanted });
      if (mine !== opening) return got.getTracks().forEach((track) => track.stop());
      stream = video.srcObject = got;
      await video.play();
      if (mine !== opening) return;
      const place = { x: 0.5, y: 0.66 };
      tracker.start(place, ratio());
      mode('live');
      begin(place);
    } catch {
      if (mine === opening) mode('file');
    }
  }

  function close() {
    opening += 1;
    cancelAnimationFrame(frame);
    stopVideo();
    screen.hidden = true;
  }

  // Keep exactly what is on the screen, so the flag is in the same place for the operator.
  function freeze(source, width, height) {
    const part = visiblePart(width, height, ratio());
    const scale = Math.min(1, LONGEST_SIDE / Math.max(part[2], part[3]));
    still.width = Math.round(part[2] * scale);
    still.height = Math.round(part[3] * scale);
    still.getContext('2d').drawImage(source, ...part, 0, 0, still.width, still.height);
    mode('still');
  }

  $('cameraStage').onclick = ({ clientX, clientY }) => {
    if (!['live', 'still'].includes(screen.dataset.mode)) return;
    const box = screen.getBoundingClientRect();
    const place = { x: (clientX - box.left) / box.width, y: (clientY - box.top) / box.height };
    if (screen.dataset.mode === 'live') tracker.start(place, ratio());
    walkTo(place);
  };
  $('cameraShoot').onclick = () => {
    freeze(video, video.videoWidth, video.videoHeight);
    stopVideo();
  };
  $('cameraFile').onchange = async ({ target }) => {
    const [file] = target.files;
    target.value = ''; // so the same photo can be chosen again
    if (!file) return;
    const picture = await createImageBitmap(file).catch(() => null);
    if (!picture || screen.hidden) return;
    freeze(picture, picture.width, picture.height);
    begin({ x: 0.5, y: 0.66 });
  };
  $('cameraClose').onclick = close;
  $('cameraRetake').onclick = open;
  $('cameraSend').onclick = () => {
    const place = { x: Math.max(0, Math.min(1, flag.x)), y: Math.max(0, Math.min(1, flag.y)) };
    still.toBlob((jpeg) => send(jpeg, place), 'image/jpeg', 0.82);
    close();
  };
  return { open, close };
}
