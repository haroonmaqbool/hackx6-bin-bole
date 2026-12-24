// Holds the camera's marks still on the scene. The whole picture is followed, not the marked spot: a phone that moves
// moves everything in view alike, so many small patches together tell how it moved, and one that is wrong is outvoted.
// Each new picture is compared with a kept one (a key), not with the last: small errors do not add up, and the mark is
// still on its spot when the phone comes back to it.
// A frame is { grey, width, height }, as makeEyes in camera.js makes it. Places are from 0 to 1, in the first picture.

// In a function of its own: the page's scripts share their names.
const makeSteady = (() => {
  const PATCH = 6; // pixels each side of a patch's middle
  const COLUMNS = 6;
  const ROWS = 9;
  const REACH = 4; // pixels a patch may be from where it is expected
  const SHRINK = 4; // the small picture for large, fast moves
  const LEAST_CONTRAST = 5; // a plain wall tells nothing
  const ALIKE = 0.62; // average difference, in parts of the patch's own contrast
  const LEAST_AGREE = 8; // patches
  const MOST_KEYS = 16;

  // A move with a turn and a change of size: x' = a x - b y + tx, y' = b x + a y + ty.
  const STILL = { a: 1, b: 0, tx: 0, ty: 0 };
  const moveBy = ({ a, b, tx, ty }, { x, y }) => ({ x: a * x - b * y + tx, y: b * x + a * y + ty });
  const after = (second, first) => {
    const { x: tx, y: ty } = moveBy(second, { x: first.tx, y: first.ty });
    return { a: second.a * first.a - second.b * first.b, b: second.b * first.a + second.a * first.b, tx, ty };
  };
  const undo = ({ a, b, tx, ty }) => {
    const size = a * a + b * b;
    return { a: a / size, b: -b / size, tx: -(a * tx + b * ty) / size, ty: (b * tx - a * ty) / size };
  };

  function shrink({ grey, width, height }) {
    const [w, h] = [Math.floor(width / SHRINK), Math.floor(height / SHRINK)];
    const small = new Float32Array(w * h);
    let sum = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let total = 0;
        for (let py = 0; py < SHRINK; py++)
          for (let px = 0; px < SHRINK; px++) total += grey[(y * SHRINK + py) * width + x * SHRINK + px];
        small[y * w + x] = total / SHRINK ** 2;
        sum += small[y * w + x];
      }
    const mean = sum / small.length;
    for (let i = 0; i < small.length; i++) small[i] -= mean; // a change of light is not a move
    return { small, w, h };
  }

  // How far the whole picture moved between two small ones, in pixels of the large one.
  function shift(from, to) {
    const { w, h } = from;
    const [mostX, mostY] = [Math.round(w * 0.45), Math.round(h * 0.3)];
    let best = { score: Infinity, dx: 0, dy: 0 };
    for (let dy = -mostY; dy <= mostY; dy++)
      for (let dx = -mostX; dx <= mostX; dx++) {
        let [total, count] = [0, 0];
        for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y += 2)
          for (let x = Math.max(0, -dx) + ((y >> 1) & 1); x < Math.min(w, w - dx); x += 2) {
            total += Math.abs(from.small[y * w + x] - to.small[(y + dy) * w + x + dx]);
            count += 1;
          }
        const score = total / count + 0.02 * Math.hypot(dx, dy);
        if (score < best.score) best = { score, dx, dy };
      }
    return { ...STILL, tx: best.dx * SHRINK, ty: best.dy * SHRINK };
  }

  // Every second pixel of a patch is enough.
  const SPOTS = [];
  for (let y = -PATCH; y <= PATCH; y += 2) for (let x = -PATCH; x <= PATCH; x += 2) SPOTS.push({ x, y });

  // A picture to compare later ones with. pose: how the first picture moved to become this one.
  function makeKey(frame, small, pose) {
    const { grey, width, height } = frame;
    const patches = [];
    const edge = PATCH + 1;
    for (let row = 0; row < ROWS; row++)
      for (let column = 0; column < COLUMNS; column++) {
        // Of a few places in this part of the picture, the one with the most to hold on to.
        let best = null;
        for (const down of [0.2, 0.5, 0.8])
          for (const across of [0.2, 0.5, 0.8]) {
            const x = Math.round(edge + ((column + across) / COLUMNS) * (width - 1 - 2 * edge));
            const y = Math.round(edge + ((row + down) / ROWS) * (height - 1 - 2 * edge));
            const pixels = SPOTS.map((spot) => grey[(y + spot.y) * width + x + spot.x]);
            const mean = pixels.reduce((sum, n) => sum + n, 0) / pixels.length;
            // Contrast both ways: along a bare edge a patch would slide.
            let [wide, high] = [0, 0];
            for (let i = 0; i < SPOTS.length; i++) {
              if (SPOTS[i].x < PATCH) wide += Math.abs(pixels[i + 1] - pixels[i]);
              if (SPOTS[i].y < PATCH) high += Math.abs(pixels[i + PATCH + 1] - pixels[i]);
            }
            const hold = Math.min(wide, high);
            if (!best || hold > best.hold) best = { x, y, hold, pixels: pixels.map((n) => n - mean) };
          }
        const contrast = best.pixels.reduce((sum, n) => sum + Math.abs(n), 0) / best.pixels.length;
        if (contrast >= LEAST_CONTRAST) patches.push({ ...best, contrast });
      }
    return { patches, small, pose };
  }

  // Where one patch is in the new picture, near the place it is expected at, or null.
  function find(patch, move, turned, { grey, width, height }, reach) {
    const place = moveBy(move, patch);
    const [cx, cy] = [Math.round(place.x), Math.round(place.y)];
    const edge = Math.ceil(PATCH * Math.hypot(move.a, move.b) * 1.42) + reach + 1;
    if (cx < edge || cy < edge || cx >= width - edge || cy >= height - edge) return null;
    const across = 2 * reach + 1;
    const scores = new Float64Array(across * across);
    let best = 0;
    for (let i = 0; i < scores.length; i++) {
      const at = (cy + Math.floor(i / across) - reach) * width + cx + (i % across) - reach;
      let mean = 0;
      for (const spot of turned) mean += grey[at + spot];
      mean /= turned.length;
      let total = 0;
      for (let n = 0; n < turned.length; n++) total += Math.abs(grey[at + turned[n]] - mean - patch.pixels[n]);
      scores[i] = total / turned.length;
      if (scores[i] < scores[best]) best = i;
    }
    const [bx, by] = [best % across, Math.floor(best / across)];
    if (scores[best] > ALIKE * patch.contrast) return { seen: true };
    // Between two pixels, from how well its neighbours fit.
    const between = (before, here, next) => {
      const bend = before + next - 2 * here;
      return bend > 0 ? (before - next) / (2 * bend) : 0;
    };
    const inX = bx > 0 && bx < across - 1 ? between(scores[best - 1], scores[best], scores[best + 1]) : 0;
    const inY = by > 0 && by < across - 1 ? between(scores[best - across], scores[best], scores[best + across]) : 0;
    return { seen: true, from: patch, x: cx + bx - reach + inX, y: cy + by - reach + inY };
  }

  // The one move that fits these patches best.
  function fit(pairs) {
    let [mx, my, nx, ny] = [0, 0, 0, 0];
    for (const { from, x, y } of pairs) ((mx += from.x), (my += from.y), (nx += x), (ny += y));
    [mx, my, nx, ny] = [mx, my, nx, ny].map((n) => n / pairs.length);
    let [same, cross, size] = [0, 0, 0];
    for (const { from, x, y } of pairs) {
      const [px, py, qx, qy] = [from.x - mx, from.y - my, x - nx, y - ny];
      same += px * qx + py * qy;
      cross += px * qy - py * qx;
      size += px * px + py * py;
    }
    if (!size) return { ...STILL, tx: nx - mx, ty: ny - my };
    const [a, b] = [same / size, cross / size];
    return { a, b, tx: nx - (a * mx - b * my), ty: ny - (b * mx + a * my) };
  }
  const middle = (numbers) => numbers.sort((a, b) => a - b)[numbers.length >> 1];

  // The move from a key to the new picture, starting from a guess, or null. share: how much of the key is still in view.
  function compare(key, guess, frame, reach = REACH) {
    const turned = SPOTS.map(
      ({ x, y }) => Math.round(guess.b * x + guess.a * y) * frame.width + Math.round(guess.a * x - guess.b * y),
    );
    const looked = key.patches.map((patch) => find(patch, guess, turned, frame, reach)).filter(Boolean);
    const found = looked.filter(({ from }) => from);
    if (found.length < LEAST_AGREE) return null;
    const off = (move, { from, x, y }) => {
      const place = moveBy(move, from);
      return { x: x - place.x, y: y - place.y };
    };
    // Start from what most patches say, then let only those that agree decide.
    const start = found.map((pair) => off(guess, pair));
    let move = {
      ...guess,
      tx: guess.tx + middle(start.map(({ x }) => x)),
      ty: guess.ty + middle(start.map(({ y }) => y)),
    };
    let agree = [];
    for (const far of [3, 2, 1.5]) {
      agree = found.filter((pair) => {
        const { x, y } = off(move, pair);
        return Math.hypot(x, y) < far;
      });
      if (agree.length < LEAST_AGREE) return null;
      move = fit(agree);
    }
    if (agree.length < 0.35 * looked.length) return null;
    return { move, share: agree.length / key.patches.length };
  }

  // step(frame): the next picture. at(place): where a place of the first picture is now. from(place): the other way round.
  // scale: how much larger things look now. lost: it cannot tell, and at() still gives the last place.
  function makeSteady(first) {
    const { width, height } = first;
    const keys = [makeKey(first, shrink(first), STILL)];
    const plain = keys[0].patches.length < LEAST_AGREE; // nothing to hold on to: the marks stay where they are
    let key = keys[0];
    let move = STILL; // from the key to the picture now
    let speed = { x: 0, y: 0 };
    let last = key.small;
    let tries = 0;
    let count = 0;

    const toNow = () => after(move, key.pose);
    // As if the phone had gone straight from another key to where it is now.
    const fromKey = (other) => after(toNow(), undo(other.pose));
    const near = ({ a, b, tx, ty }) => {
      const size = Math.hypot(a, b);
      const [x, y] = [a * (width / 2) - b * (height / 2) + tx, b * (width / 2) + a * (height / 2) + ty];
      const away = Math.max(Math.abs(x - width / 2) / width, Math.abs(y - height / 2) / height);
      return size > 0.8 && size < 1.25 && Math.abs(b) < 0.25 ? away : 1;
    };

    function use(other, result) {
      key = other;
      move = result.move;
    }

    // The key in use is almost out of view: go back to an older one that fits, or keep this picture as a new one.
    function changeKey(frame, small) {
      const closest = keys
        .filter((other) => other !== key)
        .map((other) => ({ other, guess: fromKey(other) }))
        .map((one) => ({ ...one, away: near(one.guess) }))
        .sort((a, b) => a.away - b.away)[0];
      if (closest?.away < 0.35) {
        const result = compare(closest.other, closest.guess, frame);
        if (result?.share > 0.5) return use(closest.other, result);
      }
      const made = makeKey(frame, small, toNow());
      if (made.patches.length < LEAST_AGREE) return;
      keys.push(made);
      if (keys.length > MOST_KEYS) keys.splice(1, 1); // never the first
      [key, move] = [made, STILL];
    }

    const steady = {
      lost: false,
      step(frame) {
        if (plain || frame.width !== width || frame.height !== height) return void (steady.lost = !plain);
        const small = shrink(frame);
        const was = moveBy(toNow(), { x: width / 2, y: height / 2 });
        let result = null;
        if (!steady.lost) {
          const ahead = { ...move, tx: move.tx + speed.x, ty: move.ty + speed.y };
          result = compare(key, ahead, frame);
          if (!result) {
            const jump = after(shift(last, small), move);
            result = compare(key, jump, frame, REACH + 2);
          }
        }
        last = small;
        if (!result) {
          // Lost: compare with one kept picture each time, the first one and the newest in turn with the others.
          const other = keys[tries++ % keys.length];
          const guess = shift(other.small, small);
          const rough = compare(other, guess, frame, REACH + 2);
          const sure = rough && compare(other, rough.move, frame);
          steady.lost = !(sure?.share > 0.3);
          if (!steady.lost) use(other, sure);
          speed = { x: 0, y: 0 };
          return;
        }
        move = result.move;
        const now = moveBy(toNow(), { x: width / 2, y: height / 2 });
        speed = { x: now.x - was.x, y: now.y - was.y };
        count += 1;
        const size = Math.hypot(move.a, move.b);
        if (result.share < 0.5 || size > 1.2 || size < 0.83 || Math.abs(move.b) > 0.2) changeKey(frame, small);
        else if (key !== keys[0] && count % 10 === 0 && near(fromKey(keys[0])) < 0.3) {
          const back = compare(keys[0], fromKey(keys[0]), frame); // the first picture is the truth
          if (back?.share > 0.4) use(keys[0], back);
        }
      },
      at({ x, y }) {
        const place = moveBy(toNow(), { x: x * width, y: y * height });
        return { x: place.x / width, y: place.y / height };
      },
      from({ x, y }) {
        const place = moveBy(undo(toNow()), { x: x * width, y: y * height });
        return { x: place.x / width, y: place.y / height };
      },
      get scale() {
        const { a, b } = toNow();
        return Math.hypot(a, b);
      },
    };
    return steady;
  }
  return makeSteady;
})();
