// The launch film. One paused timeline; window.seek(seconds) draws any moment, always the same way.
// One idea carries it: a phone line. It is flat while nobody can speak, a tap turns it into a voice, and the
// only voice in the film is the app's own recording.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const json = (url) => fetch(url).then((r) => (r.ok ? r.json() : null));
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, p) => a + (b - a) * p;
const ease = (p) => 1 - (1 - clamp(p)) ** 3;
const smooth = (p) => ((p = clamp(p)), p * p * (3 - 2 * p));
const words = (s) => s.split(' ').map((w) => `<span class="w"><i>${w}</i></span>`).join(' ');
const text = (s, css, cls = '') => `<div class="t ${cls}" style="${css}">${words(s)}</div>`;
const hand = '<div class="hand">' + icon('tap') + '</div>';
const COLOR = { fire: '#ff6b2c', medical: '#2fd39a', accident: '#ffc629', violence: '#9a8aff' };
const KINDS = { fire: ['آگ', 'Fire'], medical: ['طبیعت خراب', 'Medical'], accident: ['حادثہ', 'Accident'], violence: ['خطرہ', 'Danger'] };

window.ready = (async () => {
  const [C, env, flow, names, brand] = await Promise.all([
    json('/film/cues.json'), json('/.work/env.json'), json('/film/flow.json'), json('/pictures/index.json'),
    fetch('/brand/reverse.svg').then((r) => r.text()),
  ]);
  const tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } });
  const shakes = []; // [when, how hard]

  // --- Small tools ---
  // A scene is on from a to b. With a point, its colour floods the screen from there.
  function scene(id, a, b, from) {
    tl.set(id, { visibility: 'visible' }, a);
    if (from) tl.fromTo(id, { clipPath: `circle(0px at ${from[0]}px ${from[1]}px)` }, { clipPath: `circle(2300px at ${from[0]}px ${from[1]}px)`, duration: 0.75, ease: 'power2.in' }, a - 0.22);
    if (from) tl.set(id, { visibility: 'visible' }, a - 0.22);
    if (b) tl.set(id, { visibility: 'hidden' }, b);
  }
  const rise = (s, at, o = {}) => tl.fromTo($$(`${s} .w > i`), { yPercent: 120, rotate: 5 }, { yPercent: 0, rotate: 0, duration: 0.55, stagger: 0.055, ease: 'expo.out', ...o }, at);
  const drop = (s, at) => tl.to($$(`${s} .w > i`), { yPercent: -125, duration: 0.28, stagger: 0.02, ease: 'power3.in' }, at);
  const pop = (s, at, o = {}) => tl.fromTo(s, { scale: 0 }, { scale: 1, duration: 0.7, ease: 'elastic.out(1, 0.6)', ...o }, at);
  const show = (s, at, o = {}) => tl.fromTo(s, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, ...o }, at);
  const hide = (s, at, d = 0.25) => tl.to(s, { autoAlpha: 0, duration: d, ease: 'none' }, at);
  // The hand comes in from below, presses at the moment given, and leaves.
  function press(s, x, y, at, { from = [260, 520], leave = 0.35 } = {}) {
    tl.set(s, { left: x, top: y, x: from[0], y: from[1], autoAlpha: 1, scale: 1.1 }, 0);
    tl.set(s, { autoAlpha: 0 }, 0);
    tl.set(s, { autoAlpha: 1 }, at - 0.75);
    tl.to(s, { x: 0, y: 0, duration: 0.6, ease: 'power3.inOut' }, at - 0.75);
    tl.to(s, { scale: 0.86, duration: 0.09, ease: 'power2.in' }, at - 0.09);
    tl.to(s, { scale: 1.1, duration: 0.25 }, at + 0.03);
    if (leave) tl.to(s, { x: from[0], y: from[1], duration: 0.45, ease: 'power3.in' }, at + leave).set(s, { autoAlpha: 0 }, at + leave + 0.45);
  }

  // --- 1. A call with nobody speaking ---
  $('#call').innerHTML = `
    <div class="node" style="left:130px;top:480px">${icon('phoneInHand')}</div>
    <div class="node" style="left:1670px;top:480px">${icon('headset')}</div>
    <div class="bubble" id="op1" style="right:190px;top:270px">Emergency. What’s happening?</div>
    <div class="bubble" id="op2" style="right:190px;top:270px">Hello?</div>
    <div class="clock" style="top:640px"></div>
    ${text('Calling for help means talking.', 'top:230px;font-size:128px', 'c say1')}
    ${text('What if you can’t?', 'top:200px;font-size:190px', 'c say2')}
    ${text('Then don’t say a word.', 'top:210px;font-size:170px', 'c say3')}`;
  tl.set('#call', { visibility: 'visible' }, 0).set('#call', { visibility: 'hidden' }, C.tap + 0.55);
  show('#call .node:nth-child(1)', 0.15, { duration: 0.5 });
  show('#call .node:nth-child(2)', 0.6, { duration: 0.5 });
  for (const k of [0, 0.18, 0.36, 0.54, 0.72]) tl.fromTo('#call .node:nth-child(2)', { rotate: -9 }, { rotate: 9, duration: 0.09, repeat: 1, yoyo: true, ease: 'sine.inOut' }, C.ring + k);
  tl.set('#call .node:nth-child(2)', { rotate: 0 }, C.ring + 0.95);
  show('.clock', C.pickup);
  pop('#op1', C.op1, { duration: 0.6 }); hide('#op1', C.hello - 0.45);
  pop('#op2', C.hello, { duration: 0.6 }); hide('#op2', C.say1 - 0.2); hide('.clock', C.say1 - 0.2);
  rise('.say1', C.say1); drop('.say1', C.say2 - 0.35);
  rise('.say2', C.say2, { duration: 0.9, stagger: 0.12 }); drop('.say2', C.cant[0] - 0.3);
  tl.set('.say3', { autoAlpha: 0 }, 0).set('.say3', { autoAlpha: 1 }, C.dont);
  rise('.say3', C.dont + 0.1, { stagger: 0.09 }); drop('.say3', C.sign - 0.15);

  // --- 2. Three people who can't ---
  const CANT = [['deaf', 'You can’t\nhear them.', COLOR.accident], ['choking', 'You can’t\nbreathe.', COLOR.medical], ['hiding', 'You’re\nhiding.', COLOR.violence]];
  $('#cant').innerHTML = CANT.map(([p, s, c], i) => `<div id="cant${i}" style="background:${c}"><img src="/film/pictures/${p}.png"><div class="t" style="top:${270}px">${s}</div></div>`).join('');
  scene('#cant', C.cant[0], C.dont);
  CANT.forEach((_, i) => {
    const at = C.cant[i];
    tl.set(`#cant${i}`, { autoAlpha: 0 }, 0).set(`#cant${i}`, { autoAlpha: 1 }, at);
    tl.fromTo(`#cant${i} .t`, { scale: 1.5, x: 120, transformOrigin: '0% 50%' }, { scale: 1, x: 0, duration: 0.32, ease: 'expo.out' }, at);
    tl.fromTo(`#cant${i} img`, { scale: 1.35, rotate: i % 2 ? -7 : 7 }, { scale: 1, rotate: 0, duration: 0.45, ease: 'expo.out' }, at);
    tl.to(`#cant${i}`, { scale: 1.05, duration: 0.7, ease: 'none' }, at + 0.32);
    shakes.push([at, 18]);
  });

  // --- 3. One tap, and the line speaks ---
  const SX = 300, SY = 540;
  $('#tap').innerHTML = `
    <div class="abs flood" style="inset:0;background:${COLOR.fire};color:var(--ink)">
      <div class="node" style="left:1670px;top:320px">${icon('headset')}</div>
      <div class="abs ur c" id="u0" style="top:560px;font-size:112px">السلام علیکم، یہ ایمرجنسی کال ہے۔</div>
      <div class="t c" id="e0" style="top:850px;font-size:78px">“Hello. This is an emergency call.”</div>
      <div class="abs ur c" id="u1" style="top:560px;font-size:112px">میں ایک اے آئی ہوں</div>
      <div class="t c" id="e1" style="top:850px;font-size:78px">“I am an AI,</div>
      <div class="abs ur c" id="u2" style="top:580px;font-size:72px">اور ایک ایسے شخص کی طرف سے بول رہا ہوں جو خود بول نہیں سکتا۔</div>
      <div class="t c" id="e2" style="top:850px;font-size:78px">speaking for someone who cannot speak.”</div>
    </div>
    <div class="signbox" style="left:${SX - 190}px;top:${SY - 190}px;width:380px;height:380px"><div style="width:250px">${drawing('fire')}</div></div>
    <div class="ring" style="left:${SX - 200}px;top:${SY - 200}px;width:400px;height:400px"></div>${hand}`;
  tl.set('#tap', { visibility: 'visible' }, C.sign).set('#tap', { visibility: 'hidden' }, C.logo + 0.6);
  tl.to('#call .node:nth-child(1)', { scale: 0, duration: 0.2, ease: 'power2.in' }, C.sign - 0.1);
  pop('#tap .signbox', C.sign, { duration: 0.8 });
  press('#tap .hand', SX + 40, SY + 50, C.tap, { from: [180, 620], leave: 0.3 });
  tl.to('#tap .signbox', { scale: 0.86, duration: 0.09, ease: 'power2.in' }, C.tap - 0.09).to('#tap .signbox', { scale: 1.12, duration: 0.6, ease: 'elastic.out(1.2, 0.4)' }, C.tap);
  tl.set('#tap .flood', { clipPath: `circle(0px at ${SX}px ${SY}px)` }, 0);
  tl.fromTo('#tap .flood', { clipPath: `circle(190px at ${SX}px ${SY}px)` }, { clipPath: `circle(2000px at ${SX}px ${SY}px)`, duration: 0.6, ease: 'power3.inOut' }, C.tap);
  tl.fromTo('#tap .ring', { scale: 0.9, autoAlpha: 1 }, { scale: 5.5, autoAlpha: 0, duration: 1.1, ease: 'power2.out' }, C.tap).set('#tap .ring', { autoAlpha: 0 }, 0);
  tl.to('#tap .signbox', { borderColor: 'rgba(255,255,255,0)', x: -40, y: -160, scale: 0.95, duration: 0.6, ease: 'power3.inOut' }, C.tap + 0.45);
  shakes.push([C.tap, 26]);
  const LINES = [[0, 2.85], [2.85, 4.1], [4.1, 7.35]];
  LINES.forEach(([a, b], i) => {
    const at = C.voice + a;
    tl.set([`#u${i}`, `#e${i}`], { autoAlpha: 0 }, 0);
    tl.fromTo(`#u${i}`, { autoAlpha: 1, clipPath: 'inset(-50% 0% -50% 100%)' }, { clipPath: 'inset(-50% 0% -50% 0%)', duration: Math.min(1.7, b - a - 0.3), ease: 'none' }, at); // written right to left, as it is said
    show(`#e${i}`, at + 0.15, { duration: 0.2 });
    if (i < 2) hide([`#u${i}`, `#e${i}`], C.voice + b - 0.12, 0.1);
  });

  // --- 4. The name ---
  $('#logo').innerHTML = `${brand.replace('<svg ', '<svg class="full" ').replace(/id="signal-heart"/, 'id="mark"')}
    ${text('Get help without saying a word.', 'top:760px;font-size:108px', 'c tag')}`;
  $('#logo').style.background = 'var(--ink)';
  const mark = $('#logo #mark'), parts = [...mark.children];
  const bars = $('#logo #mark > g:last-of-type');
  scene('#logo', C.logo, C.signs + 0.4, [960, 540]);
  tl.fromTo('#logo svg.full', { x: 336, y: 120, scale: 0.25, rotate: -25, transformOrigin: '19% 50%' }, { scale: 1.45, rotate: 0, duration: 0.8, ease: 'elastic.out(1, 0.55)' }, C.logo);
  tl.fromTo(parts[2], { scale: 0, transformOrigin: '50% 55%' }, { scale: 1, duration: 0.7, ease: 'elastic.out(1.2, 0.45)' }, C.logo + 0.18);
  for (const k of [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]) tl.fromTo(bars, { scaleY: 1.6, transformOrigin: '50% 50%' }, { scaleY: 1, duration: 0.42, ease: 'power2.out' }, C.logo + 0.4 + k * 0.999 - 0.4);
  tl.to('#logo svg.full', { x: 0, y: 0, scale: 1, duration: 0.7, ease: 'expo.inOut' }, C.logo + 0.85);
  const word = $$('#logo #ur, #logo #en').map((el) => el);
  tl.fromTo('#logo #ur', { x: -60, opacity: 0 }, { x: 0, opacity: 1, duration: 0.55, ease: 'expo.out' }, C.logo + 1.35);
  tl.fromTo('#logo #en', { x: -60, opacity: 0 }, { x: 0, opacity: 1, duration: 0.55, ease: 'expo.out' }, C.logo + 1.47);
  rise('#logo .tag', C.logo + 2); tl.to('#logo svg.full, #logo .tag', { y: '-=0', duration: 0.1 }, C.signs - 0.1);
  shakes.push([C.logo, 22]);

  // --- 5. Four signs ---
  $('#signs').innerHTML = `<div class="abs bg" style="inset:0;background:var(--ink)"></div>
    ${text('One tap', 'left:120px;top:300px;font-size:230px', 'one')}
    ${text('makes the call.', 'left:120px;top:530px;font-size:150px', 'two')}
    <div class="abs" style="inset:0;perspective:2000px"><div class="frame"><div class="col">
      <div class="hello"><span style="height:7cqh">${brand.replace('width="272" height="108"', 'height="100%"')}</span><span class="ur" style="font-size:4.4cqh;line-height:1.8">کیا ہوا؟</span></div>
      ${Object.entries(KINDS).map(([k, [ur, en]]) => `<div class="band" data-k="${k}" style="background:${COLOR[k]}">${drawing(k)}<span><span class="ur" style="display:block${k === 'medical' ? ';font-size:calc(var(--k, 1) * 5cqh)' : ''}">${ur}</span><small>${en}</small></span></div>`).join('')}
    </div></div></div>${hand}`;
  tl.set('#signs', { visibility: 'visible' }, C.signs - 0.25).set('#signs', { visibility: 'hidden' }, C.wall + 0.6);
  tl.set('#signs .bg', { autoAlpha: 0 }, 0).set('#signs .bg', { autoAlpha: 1 }, C.bands[3] + 0.1);
  tl.set('#signs .frame', { left: 0, top: 0, width: 1920, height: 1080, borderRadius: 0, background: 'transparent' }, 0);
  $$('#signs .band').forEach((el, i) => {
    const at = C.bands[i], d = i % 2 ? 100 : -100;
    tl.fromTo(el, { xPercent: d }, { xPercent: 0, duration: 0.24, ease: 'power3.in' }, at - 0.24);
    tl.fromTo($('.drawing', el), { x: d * 5, rotate: d / 5 }, { x: 0, rotate: 0, duration: 0.5, ease: 'back.out(2)' }, at);
    tl.fromTo($('.drawing', el).nextElementSibling, { x: -d * 4, opacity: 0 }, { x: 0, opacity: 1, duration: 0.45, ease: 'back.out(1.6)' }, at + 0.03);
    shakes.push([at, 13]);
  });
  tl.set('#signs .frame', { background: '#101d3a' }, C.bands[3] + 0.1);
  tl.fromTo('#signs .frame', { '--k': 1.32 }, { '--k': 1, duration: 0.95, ease: 'expo.inOut' }, C.intoPhone - 0.2);
  tl.to('#signs .frame', { left: 1240, top: 70, width: 446, height: 940, borderRadius: 70, borderWidth: 14, rotationY: -20, rotationX: 5, rotationZ: 2, duration: 0.95, ease: 'expo.inOut' }, C.intoPhone - 0.2);
  tl.to('#signs .hello', { flexBasis: '11%', duration: 0.6, ease: 'expo.inOut' }, C.intoPhone + 0.05);
  tl.to('#signs .frame', { rotationY: -9, rotationX: 2, rotationZ: 0, duration: 2, ease: 'sine.inOut' }, C.intoPhone + 0.75);
  rise('#signs .one', C.intoPhone + 0.5); rise('#signs .two', C.intoPhone + 0.75);
  press('#signs .hand', 1480, 430, C.tapMedical, { from: [200, 700], leave: 0 });
  tl.to('#signs .band[data-k=medical]', { filter: 'brightness(1.18)', duration: 0.08 }, C.tapMedical);

  // --- 6. The wall of pictures ---
  const list = Object.keys(names), PER = 36, ROWS = 6;
  const tile = (k, i) => `<div class="pic" style="transform:rotateY(${(i * 360) / PER}deg) translateZ(-1500px)"><img src="/pictures/${k}.png"></div>`;
  $('#wall').innerHTML = `<div class="space">${Array.from({ length: ROWS }, (_, r) => `<div class="ringwrap" data-r="${r}">${Array.from({ length: PER }, (_, i) => tile(list[(r * PER + i) % list.length], i)).join('')}</div>`).join('')}</div>
    ${text(`${list.length} pictures.`, 'top:425px;font-size:230px', 'c n1')}
    ${text('No reading needed.', 'top:440px;font-size:190px', 'c n2')}
    ${text('Every question', 'left:110px;top:330px;font-size:150px', 'n3')}
    ${text('arrives as a picture.', 'left:110px;top:490px;font-size:110px', 'n4')}
    <div class="ask abs" style="left:1120px;top:60px;width:680px;height:960px">
      <div class="abs q" style="left:140px;top:0;width:400px;height:400px;border-radius:60px;background:#fff;display:grid;place-items:center"><img src="/film/pictures/breathing.png" style="width:350px"></div>
      <div class="abs ur" style="left:0;width:680px;text-align:center;top:392px;font-size:84px">کیا سانس ٹھیک ہے؟</div>
      <div class="t sub qe" style="left:0;width:680px;text-align:center;top:592px;font-size:40px;color:var(--ink)">Is their breathing normal?</div>
      <div class="choice no" style="left:0;top:690px;background:var(--stop)">${icon('cross')}</div>
      <div class="choice yes" style="left:350px;top:690px;background:var(--go)">${icon('check')}</div>
    </div>${hand}`;
  Object.assign($('#wall').style, { background: COLOR.medical, color: 'var(--ink)' });
  scene('#wall', C.wall, C.gate + 0.6, [1480, 430]);
  const Y = [-990, -710, -430, 430, 710, 990];
  $$('#wall .ringwrap').forEach((el, r) => {
    const way = r % 2 ? 1 : -1;
    tl.fromTo(el, { y: Y[r] + Math.sign(Y[r]) * 1500, z: 300, rotationY: way * 70 }, { y: Y[r], z: 0, duration: 1.1, ease: 'expo.out' }, C.wall - 0.1 + r * 0.03);
    tl.to(el, { rotationY: way * -10, duration: 4.6, ease: 'power1.out' }, C.wall - 0.1);
    tl.to(el, { y: Y[r] + Math.sign(Y[r]) * 3000, duration: 0.75, ease: 'power3.in' }, C.question - 0.85);
  });
  tl.fromTo('#wall .space', { scale: 1.25, rotate: -7 }, { scale: 1, rotate: 0, duration: 3.4, ease: 'power2.out' }, C.wall);
  rise('.n1', C.wall + 0.45); drop('.n1', C.wall + 1.85); rise('.n2', C.wall + 2.15); drop('.n2', C.question - 0.7);
  tl.fromTo('#wall .q', { scale: 0, rotate: -20 }, { scale: 1, rotate: 0, duration: 0.6, ease: 'back.out(1.7)' }, C.question - 0.15);
  rise('.n3', C.question - 0.05); rise('.n4', C.question + 0.15);
  show('#wall .ask .ur', C.question + 0.15); show('.qe', C.question + 0.3);
  tl.fromTo('#wall .choice', { y: 420 }, { y: 0, duration: 0.5, stagger: 0.09, ease: 'back.out(1.5)' }, C.question + 0.25);
  press('#wall .hand', 1300, 890, C.answer, { from: [220, 420], leave: 0.2 });
  tl.to('#wall .choice.no', { scale: 0.88, duration: 0.08 }, C.answer - 0.08).to('#wall .choice.no', { scale: 1.08, duration: 0.2, ease: 'back.out(3)' }, C.answer);

  // --- 7. The gate: only what was tapped gets through ---
  const card = (id, ur, en) => `<div class="card" id="${id}" style="left:0;top:475px"><div class="ur">${ur}</div><p class="sub">${en}</p></div>`;
  const broken = (id, ur, en) => `<div class="abs" id="${id}" style="left:0;top:475px;width:660px;height:250px">
    ${['polygon(0 0,58% 0,44% 38%,56% 62%,42% 100%,0 100%)', 'polygon(58% 0,100% 0,100% 100%,42% 100%,56% 62%,44% 38%)'].map((p) => `<div class="card half" style="left:0;top:0;clip-path:${p}"><div class="ur">${ur}</div><p class="sub">${en}</p></div>`).join('')}</div>`;
  $('#gate').innerHTML = `<div class="abs red" style="inset:0;background:var(--stop)"></div>
    ${text('It never guesses.', 'top:62px;font-size:184px', 'c g1')}
    ${broken('no1', 'دو لوگ زخمی ہیں۔', 'Two people are injured.')}
    ${broken('no2', 'وہ پانچویں منزل پر ہیں۔', 'They are on the fifth floor.')}
    ${card('yes1', 'یہاں آگ لگی ہے۔', 'There is a fire here.')}
    <div class="post" style="left:946px;top:330px;width:28px;height:110px;border-radius:14px 14px 0 0"></div>
    <div class="post" style="left:946px;top:760px;width:28px;height:110px;border-radius:0 0 14px 14px"></div>
    <div class="post beam" style="left:954px;top:440px;width:12px;height:320px;background:var(--blue)"></div>
    <div class="abs shield" style="left:890px;top:300px;width:140px;height:140px;border-radius:50%;background:var(--ink);display:grid;place-items:center;color:#fff"><div style="width:76px">${icon('shield')}</div></div>
    ${text('You tapped it. It gets said.', 'top:905px;font-size:100px', 'c g2')}
    ${text('Nobody tapped that.', 'top:905px;font-size:100px', 'c g3')}
    ${text('If you didn’t tap it, it isn’t said.', 'top:905px;font-size:100px', 'c g4')}`;
  Object.assign($('#gate').style, { background: 'var(--paper)', color: 'var(--ink)' });
  $$('#gate .icon').forEach((e) => Object.assign(e.style, { width: '100%', height: 'auto' }));
  scene('#gate', C.gate, C.silent + 0.1, [1300, 890]);
  rise('.g1', C.gate + 0.3);
  tl.fromTo('#gate .post:not(.beam)', { scaleY: 0 }, { scaleY: 1, duration: 0.4, ease: 'back.out(2)' }, C.gate + 0.5);
  tl.fromTo('#gate .beam', { scaleY: 0 }, { scaleY: 1, duration: 0.4 }, C.gate + 0.7);
  pop('#gate .shield', C.gate + 0.6);
  tl.set('#gate .red', { autoAlpha: 0 }, 0);
  tl.fromTo('#yes1', { x: -760, rotate: -3 }, { x: 250, rotate: 0, duration: 0.95, ease: 'power2.in' }, C.pass - 0.95);
  tl.to('#gate .beam', { scaleY: 0, duration: 0.12, ease: 'power2.in' }, C.pass - 0.32).to('#gate .beam', { scaleY: 1, duration: 0.25 }, C.pass + 0.75);
  tl.to('#yes1', { x: 1130, duration: 0.55, ease: 'power2.out' }, C.pass);
  tl.to('#yes1', { backgroundColor: '#2fd39a', scale: 1.08, duration: 0.15 }, C.pass).to('#yes1', { scale: 1, duration: 0.35 }, C.pass + 0.15);
  tl.fromTo('#gate .shield', { backgroundColor: '#101d3a' }, { backgroundColor: '#08734f', duration: 0.08 }, C.pass).to('#gate .shield', { backgroundColor: '#101d3a', duration: 0.4 }, C.pass + 0.7);
  rise('.g2', C.pass + 0.05); drop('.g2', C.pass + 1.2);
  tl.to('#yes1', { x: 2100, duration: 0.6, ease: 'power3.in' }, C.pass + 0.95);
  C.blocks.forEach((at, i) => {
    const id = `#no${i + 1}`;
    tl.fromTo(id, { x: -760 }, { x: 292, duration: 0.6, ease: 'power3.in' }, at - 0.6);
    tl.to(id, { x: 215, duration: 0.3, ease: 'power3.out' }, at);
    tl.to(`${id} .half`, { backgroundColor: '#c4231a', color: '#fff', duration: 0.05 }, at);
    tl.to(`${id} .half:nth-child(1)`, { x: -190, y: 760, rotate: -38, duration: 0.95, ease: 'power2.in' }, at + 0.32);
    tl.to(`${id} .half:nth-child(2)`, { x: 60, y: 760, rotate: 46, duration: 0.85, ease: 'power2.in' }, at + 0.32);
    tl.set('#gate .red', { autoAlpha: 1 }, at).to('#gate .red', { autoAlpha: 0, duration: 0.45, ease: 'power1.in' }, at + 0.07);
    tl.fromTo('#gate .shield', { scale: 1.5, backgroundColor: '#c4231a' }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)', immediateRender: false }, at).to('#gate .shield', { backgroundColor: '#101d3a', duration: 0.3 }, at + 0.7);
    shakes.push([at, 30]);
  });
  rise('.g3', C.blocks[0] + 0.08, { duration: 0.3 }); drop('.g3', C.blocks[0] + 1.35);
  rise('.g4', C.blocks[1] + 0.2);

  // --- 8. Silent mode ---
  $('#silent').innerHTML = `<div class="abs purple" style="inset:0;background:${COLOR.violence}"></div>
    ${text('Hiding?', 'left:130px;top:330px;font-size:260px;color:#c9c2ff', 's1')}
    ${text('The phone goes dark with you.', 'left:140px;top:640px;font-size:76px;color:#8d9cc0', 's2')}
    ${text('Screen off.', 'left:130px;top:360px;font-size:200px;color:#39446b', 's3')}
    ${text('The call goes on.', 'left:130px;top:590px;font-size:130px;color:#c9c2ff', 's4')}
    <div class="abs" style="inset:0;perspective:2000px"><div class="abs ph" style="left:1240px;top:70px;width:446px;height:940px;border-radius:70px;border:14px solid #141c33;overflow:hidden;background:#000"><img src="/dashboard/screen-danger.webp" style="width:100%;height:100%;object-fit:cover"></div></div>`;
  $('#silent').style.background = '#04070f';
  scene('#silent', C.silent, C.camera + 0.6);
  tl.set('#silent .purple', { clipPath: 'circle(2300px at 1463px 540px)' }, 0);
  tl.to('#silent .purple', { clipPath: 'circle(0px at 1463px 540px)', duration: 0.55, ease: 'expo.out' }, C.silent + 0.05);
  tl.fromTo('#silent .ph', { rotationY: -24, rotationX: 6 }, { rotationY: -6, rotationX: 0, duration: 6, ease: 'sine.out' }, C.silent);
  tl.fromTo('#silent .ph img', { filter: 'brightness(2.2)' }, { filter: 'brightness(1.15)', duration: 0.9 }, C.silent);
  rise('.s1', C.silent + 0.55, { duration: 0.9 }); rise('.s2', C.silent + 1.4, { duration: 0.7 });
  drop('.s1', C.black - 0.3); drop('.s2', C.black - 0.3);
  tl.set('#silent .ph img', { autoAlpha: 0 }, C.black);
  rise('.s3', C.black + 0.25, { duration: 0.8 }); rise('.s4', C.black + 1.1, { duration: 0.8 });

  // --- 9. Show, don't tell ---
  const win = (x, y, c = '#ffc629') => `<rect x="${x}" y="${y}" width="54" height="70" rx="8" fill="${c}"/>`;
  $('#camera').innerHTML = `
    ${text('Point.', 'left:120px;top:170px;font-size:230px', 'p1')}
    ${text('Tap.', 'left:120px;top:420px;font-size:230px', 'p2')}
    ${text('They see where.', 'left:120px;top:730px;font-size:106px', 'p3')}
    <div class="view" style="left:940px;top:90px;width:880px;height:900px"><div class="pan abs" style="inset:-40px">
      <svg viewBox="0 0 960 980" style="width:100%;height:100%">
        <circle cx="760" cy="170" r="80" fill="#fff"/>
        <path fill="#b9c6e4" d="M0 420h130v-120h150v200h120v-90h170v110h160V330h130v110h100v560H0z"/>
        <rect x="60" y="430" width="230" height="430" fill="#1d2d52"/>${[0, 1, 2].map((r) => win(95, 470 + r * 110) + win(195, 470 + r * 110, r === 1 ? '#ffc629' : '#3a4c78')).join('')}
        <path fill="#3340c4" d="M360 860V420l190-120 190 120v440z"/><path fill="#101d3a" d="M330 440l220-150 220 150-26 34-194-130-194 130z"/>
        <rect x="430" y="500" width="240" height="180" rx="14" fill="#101d3a"/>
        <rect x="500" y="730" width="100" height="130" rx="10" fill="#101d3a"/>
        <g class="smoke" fill="#51607d"><circle cx="560" cy="380" r="46"/><circle cx="610" cy="300" r="62"/><circle cx="550" cy="210" r="76"/></g>
        <g class="flame" transform="translate(462 486) scale(.38)"><path fill="#ff6b2c" d="${SHAPES.fire[2]}"/></g>
        <rect y="860" width="960" height="140" fill="#101d3a"/><path stroke="#fff" stroke-width="10" stroke-dasharray="70 50" d="M0 930h960"/>
        <rect class="box" x="400" y="440" width="300" height="260" rx="30" fill="none" stroke="#fff" stroke-width="12" pathLength="1"/>
        <rect class="box2" x="400" y="440" width="300" height="260" rx="30" fill="none" stroke="#7df0c4" stroke-width="16"/>
      </svg></div>
      <div class="abs mound" style="left:640px;top:770px;width:200px;height:200px;border-radius:50%;border:12px solid var(--ink)"></div><div class="guidebox" style="left:644px;top:74px;width:480px;height:720px">${BB_FLAG}</div>
    </div>${hand}`;
  Object.assign($('#camera').style, { background: COLOR.accident, color: 'var(--ink)' });
  scene('#camera', C.camera, C.approve + 0.6, [1463, 540]);
  tl.fromTo('#camera .view', { y: 1100, rotate: 14 }, { y: 0, rotate: 0, duration: 0.8, ease: 'expo.out' }, C.camera + 0.05);
  tl.fromTo('#camera .pan', { x: 170, y: 40, scale: 1.25 }, { x: 0, y: 0, scale: 1, duration: 1.3, ease: 'power2.inOut' }, C.camera + 0.2);
  rise('.p1', C.camera + 0.25); rise('.p2', C.tapBox - 0.1); rise('.p3', C.plant + 0.05);
  tl.set('#camera .box', { strokeDasharray: 1, strokeDashoffset: 1 }, 0).to('#camera .box', { strokeDashoffset: 0, duration: 0.6, ease: 'power2.inOut' }, C.box);
  tl.set('#camera .box2', { autoAlpha: 0 }, 0).set('#camera .box2', { autoAlpha: 1 }, C.tapBox);
  tl.fromTo('#camera .box2', { scale: 1.35, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.5, ease: 'back.out(2.5)', immediateRender: false }, C.tapBox);
  press('#camera .hand', 1460, 610, C.tapBox, { from: [120, 600], leave: 0.15 });
  const guide = $('#camera .guidebox');
  tl.set(guide, { autoAlpha: 0 }, 0).set(guide, { autoAlpha: 1 }, C.plant - 0.42);
  shakes.push([C.plant, 12]);

  // --- 10. A person decides, and the ambulance goes ---
  const R = LAHORE_ROADS;
  $('#approve').innerHTML = `
    ${text('A person always', 'top:130px;font-size:190px', 'c h1')}${text('decides.', 'top:320px;font-size:190px', 'c h2')}
    <div class="big" style="left:460px;top:640px;width:1000px;height:240px">${icon('ambulance')}Approve help</div>${hand}
    <div class="abs green" style="inset:0;background:var(--go)">
      <svg class="abs" viewBox="0 0 1920 1080" style="inset:0"><g class="city"><g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">
        <path d="${R.small}" stroke-width="2.4" opacity=".2"/><path d="${R.mid}" stroke-width="3.6" opacity=".26"/><path d="${R.big}" stroke-width="6" opacity=".34"/>
        <path class="route" d="${R.route}" stroke="#7df0c4" stroke-width="13"/></g>
        <g class="pin"><circle r="60" class="pulse" fill="#7df0c4" opacity=".5"/><path fill="#c4231a" stroke="#fff" stroke-width="4" transform="translate(-27 -66) scale(1.23)" d="M22 54C16 42 3 35 3 21a19 19 0 0 1 38 0c0 14-13 21-19 33Z"/><circle cy="-40" r="9" fill="#fff"/></g>
        <g class="van"><g transform="scale(1.5)"><rect x="-19" y="-9.5" width="38" height="19" rx="5" fill="#fff"/><path fill="#c4231a" d="M-7-2h4v-4h4v4h4v4H1v4h-4V2h-4z"/><path fill="#20333f" d="M9-7h5q3 7 0 14H9z"/></g></g></g></svg>
      ${text('Help is', 'left:110px;top:620px;font-size:190px', 'k1')}${text('on the way.', 'left:110px;top:830px;font-size:190px', 'k2')}
      <div class="abs small k3" style="right:60px;top:50px">Simulated in this prototype. Roads © OpenStreetMap contributors</div>
    </div>`;
  $('#approve').style.background = 'var(--blue)';
  scene('#approve', C.approve, C.real + 0.6, [1460, 400]);
  rise('.h1', C.approve + 0.2); rise('.h2', C.approve + 0.45);
  tl.fromTo('#approve .big', { y: 520 }, { y: 0, duration: 0.7, ease: 'back.out(1.5)' }, C.approve + 0.5);
  press('#approve .hand', 1010, 770, C.press, { from: [340, 480], leave: 0 });
  tl.to('#approve .big', { scale: 0.93, duration: 0.08, ease: 'power2.in' }, C.press - 0.08);
  tl.fromTo('#approve .green', { clipPath: 'circle(0px at 1010px 770px)' }, { clipPath: 'circle(2300px at 1010px 770px)', duration: 0.65, ease: 'power3.in' }, C.press);
  shakes.push([C.press, 20]);
  rise('.k1', C.drive + 1.1); rise('.k2', C.drive + 1.35);
  const route = $('#approve .route'), roadLength = route.getTotalLength(), goal = route.getPointAtLength(roadLength);
  route.style.strokeDasharray = roadLength;
  $('#approve .pin').setAttribute('transform', `translate(${goal.x} ${goal.y})`);

  // --- 11. The real app ---
  const m = flow?.moments ?? {};
  const filmed = flow && !flow.own; // our own capture, or a recording put in footage/
  const CAPTIONS = filmed ? [
    [C.flow, 'One tap on the caller’s phone.'], [m.confirm - 0.3, 'The place is confirmed on the map.'], [m.accept - 0.2, 'The operator picks up. The AI speaks.'],
    [m.accept + 0.95, '“There is a fire here. Their location is on your map.”'], [m.accept + 3.2, '“They need help now. Please hurry.”'],
    [m.type, 'The operator asks: are they trapped?'], [m.ask + 0.25, 'The caller sees it as a picture.'], [m.answer - 0.05, '“They are trapped and cannot get out.”'],
    [m.approve - 0.3, 'The operator approves help.'], [m.approve + 2.2, 'Both screens show it coming.'],
  ] : [];
  $('#real').innerHTML = `
    ${text('Now watch', 'top:290px;font-size:230px', 'c r1')}${text('a real call.', 'top:520px;font-size:230px', 'c r2')}
    <div class="rig"><div class="inner abs" style="inset:0;transform-style:preserve-3d">
      <div class="device" id="dphone" style="left:92px;top:60px;width:402px;height:850px;border-radius:52px;padding:14px"><canvas width="780" height="1688" style="border-radius:38px"></canvas></div>
      <div class="device" id="ddesk" style="left:548px;top:84px;width:1290px;height:812px;border-radius:30px;padding:12px"><canvas width="2040" height="1275" style="border-radius:20px"></canvas></div>
      <div class="ring dot" style="width:90px;height:90px;margin:-45px;border-width:9px;border-color:#101d3a;outline:5px solid #fff"></div>
    </div></div>
    ${filmed ? '<div class="abs" style="left:-60px;right:-60px;top:918px;height:240px;background:var(--ink)"></div>' : ''}
    ${CAPTIONS.map(([, s], i) => text(s, 'top:962px;font-size:68px', `c cap cap${i}`)).join('')}`;
  $('#real').style.background = 'var(--ink)';
  scene('#real', C.real, C.end + 0.05, [960, 540]);
  shakes.push([C.real, 16]);
  rise('.r1', C.real + 0.15); rise('.r2', C.real + 0.4); drop('.r1', C.flow - 0.4); drop('.r2', C.flow - 0.35);
  tl.fromTo('#dphone', { y: 1200, rotationY: 40 }, { y: 0, rotationY: 5, duration: 0.95, ease: 'expo.out' }, C.flow - 0.35);
  tl.fromTo('#ddesk', { y: 1300, rotationY: -40 }, { y: 0, rotationY: -4, duration: 1.05, ease: 'expo.out' }, C.flow - 0.2);
  // The camera leans towards whoever is acting.
  const look = (at, x, y, scale, ry = 0) => tl.to('#real .inner', { x, y, scale, rotationY: ry, duration: 0.8, ease: 'power3.inOut', transformOrigin: '50% 45%' }, at);
  if (flow?.own) $('#real .rig').innerHTML = '<div class="inner abs" style="inset:0"><canvas width="1920" height="1080"></canvas></div>';
  if (flow?.own) tl.fromTo('#real .inner', { y: 1200 }, { y: 0, duration: 0.8, ease: 'expo.out' }, C.flow - 0.35);
  if (filmed) {
    look(C.flow + 0.35, 330, -70, 1.16, 5); look(m.confirm + 0.3, 0, 0, 1, 0); look(m.accept + 0.7, -110, 40, 1.1, -4);
    look(m.type - 0.5, -60, -90, 1.12, -3); look(m.ask + 0.05, 340, -60, 1.18, 6); look(m.answer + 0.35, -60, 0, 1.06, -3);
    look(m.approve - 0.75, -190, -90, 1.17, -5); look(m.approve + 0.9, 0, 0, 1, 0);
    CAPTIONS.forEach(([at], i) => { rise(`.cap${i}`, at, { duration: 0.4, stagger: 0.025 }); if (CAPTIONS[i + 1]) drop(`.cap${i}`, CAPTIONS[i + 1][0] - 0.24); });
    tl.set('#real .dot', { autoAlpha: 0 }, 0);
    for (const { at, who, x, y } of flow.taps) {
      const [left, top] = who === 'phone' ? [106 + (x / 390) * 374, 74 + (y / 844) * 822] : [560 + (x / 1360) * 1266, 96 + (y / 850) * 788];
      tl.set('#real .dot', { left, top, z: 45 }, at - 0.3).fromTo('#real .dot', { scale: 2.6, autoAlpha: 0 }, { scale: 0.8, autoAlpha: 1, duration: 0.3, ease: 'power2.in', immediateRender: false }, at - 0.3).to('#real .dot', { scale: 1.1, duration: 0.2 }, at + 0.02).to('#real .dot', { scale: 2.4, autoAlpha: 0, duration: 0.35 }, at + 0.22);
    }
  }
  tl.to('#real .inner', { scale: 0.6, y: 1100, duration: 0.45, ease: 'power3.in' }, C.end - 0.42);

  // --- 12. The line, answered ---
  $('#end').innerHTML = `
    <div class="abs nightbg" style="inset:0;background:var(--night)"></div>
    <div class="abs flood" style="inset:0;background:${COLOR.fire}"></div>
    <div class="node n0" style="left:130px;top:480px">${icon('phoneInHand')}</div><div class="node n9" style="left:1670px;top:480px">${icon('headset')}</div>
    <div class="bubble" id="op3" style="right:190px;top:270px">Hello?</div>${hand}
    ${text('You tap.', 'top:170px;font-size:230px;color:var(--ink)', 'c y1')}${text('It speaks.', 'top:680px;font-size:230px;color:var(--ink)', 'c y2')}
    <div class="abs last" style="inset:0;background:var(--ink)">
      <div class="abs lk" style="left:560px;top:190px;width:800px;height:318px">${brand.replace(/id="/g, 'id="z').replace('width="272" height="108"', 'width="800" height="318"')}</div>
      ${text('Get help without saying a word.', 'top:580px;font-size:104px', 'c z1')}
      <div class="t c sub z2" style="top:745px;font-size:42px;color:#ffc629">Team Combobulator, HackX 6</div>
      <div class="abs small z3" style="left:200px;width:1520px;text-align:center;top:890px;color:#a9b6d6">Prototype. It never contacts 1122 or 15, and the ambulance is simulated.<br>Pictures by Sergio Palao for ARASAAC (Government of Aragón), CC BY-NC-SA. Signs from Font Awesome Free, CC BY 4.0. Maps © OpenStreetMap contributors.</div>
    </div>`;
  tl.set('#end', { visibility: 'visible' }, C.end);
  show('#end .n0, #end .n9', C.end + 0.05); pop('#op3', C.end + 0.6, { duration: 0.6 }); tl.to('#op3', { scale: 0, duration: 0.2, ease: 'power2.in' }, C.endTap + 0.1);
  press('#end .hand', 195, 545, C.endTap, { from: [140, 620], leave: 0.3 });
  tl.fromTo('#end .flood', { clipPath: 'circle(0px at 190px 540px)' }, { clipPath: 'circle(2100px at 190px 540px)', duration: 0.6, ease: 'power3.inOut' }, C.endTap);
  tl.to('#end .node', { color: '#101d3a', duration: 0.2 }, C.endTap + 0.15);
  shakes.push([C.endTap, 26]);
  rise('.y1', C.endTap + 0.15); rise('.y2', C.endTap + 1);
  const LAST = C.endTap + 3;
  tl.fromTo('#end .last', { clipPath: 'circle(0px at 960px 540px)' }, { clipPath: 'circle(1200px at 960px 540px)', duration: 0.6, ease: 'power3.inOut' }, LAST - 0.3);
  tl.fromTo('#end .lk', { scale: 0.7, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.8, ease: 'back.out(1.8)' }, LAST);
  tl.to('#end .lk', { scale: 1.07, duration: 4.2, ease: 'sine.out' }, LAST + 0.8);
  rise('.z1', LAST + 0.45); show('.z2', LAST + 1.1); show('.z3', LAST + 1.4);
  tl.to({}, { duration: 0.01 }, C.duration);

  // --- What is drawn by hand on every frame ---
  const line = $('#line').getContext('2d');
  const loud = (track, t) => (env ? env[track][Math.round(t * 100)] ?? 0 : 0);
  // Bars that carry a voice from the tap to the operator: each bar plays the sound a little later than the last.
  function voiceBars(t, start, track, { x0, x1, y, height, color, speed = 1900, dots = 1 }) {
    const step = 37, w = 21;
    line.fillStyle = color;
    for (let x = x0, i = 0; x <= x1; x += step, i++) {
      const v = loud(track, t - start - (x - x0) / speed);
      const grain = 0.55 + 0.45 * Math.abs(Math.sin(i * 2.4) * Math.cos(i * 0.9 + 1));
      const h = Math.max(w, v ** 0.8 * grain * height);
      line.globalAlpha = h > w + 1 ? 1 : 0.45 * dots;
      line.beginPath(); line.roundRect(x - w / 2, y - h / 2, w, h, w / 2); line.fill();
    }
    line.globalAlpha = 1;
  }
  function flat(t, a, x1, wobble, color = '#fff', y = 540) {
    line.strokeStyle = color; line.lineWidth = 7; line.lineCap = 'round'; line.beginPath();
    for (let x = 300; x <= x1; x += 6) line.lineTo(x, y + wobble * Math.sin(x * 0.045 - t * 60) * Math.sin(((x - 300) / 1320) * Math.PI));
    line.globalAlpha = a; line.stroke(); line.globalAlpha = 1;
  }
  function drawLine(t) {
    line.clearRect(0, 0, 1920, 1080);
    if (t < C.cant[0]) {
      const ringing = t > C.ring && t < C.ring + 1 ? 16 : 0;
      flat(t, 1, 300 + 1320 * smooth((t - 0.15) / 0.6), ringing || 1.2 * Math.sin(t * 3));
    } else if (t >= C.dont && t < C.tap + 0.3) {
      const p = smooth((t - C.dont - 0.7) / 1.1); // the line falls apart into dots, waiting for a voice
      for (let x = 300, i = 0; x <= 1620; x += 37, i++) {
        const w = mix(40, 21, p), h = mix(7, 21, p);
        if (t > C.sign && x < 520) continue;
        line.fillStyle = '#fff'; line.globalAlpha = mix(1, 0.5 + 0.5 * Math.max(0, Math.sin(t * 7 - i * 0.35)), p);
        line.beginPath(); line.roundRect(x - w / 2, 540 - h / 2, w, h, h / 2); line.fill();
      }
      line.globalAlpha = 1;
    } else if (t >= C.tap + 0.3 && t < C.logo - 0.05) {
      const y = mix(540, 380, smooth((t - C.tap - 0.45) / 0.6));
      const out = ease((t - C.logo + 0.5) / 0.45) * (t > C.logo - 0.5); // drawn into the logo
      voiceBars(t, C.voice, 'opening', { x0: mix(500, 930, out), x1: mix(1630, 990, out), y: mix(y, 540, out), height: mix(370, 700, out), color: '#101d3a' });
    } else if (t >= C.pass + 0.1 && t < C.pass + 1.6) {
      // nothing: the sentence itself moves on
    } else if (t >= C.black && t < C.camera - 0.1) {
      const beat = (t - C.silent - 0.6) % 1;
      line.strokeStyle = '#9a8aff'; line.lineWidth = 6; line.lineJoin = 'round'; line.globalAlpha = 0.9 * smooth((t - C.black - 0.3) / 0.6);
      line.beginPath();
      for (let x = 140; x <= 1080; x += 4) {
        const d = (x - 140) / 940 - beat * 1.25, k = Math.exp(-((d * 22) ** 2));
        line.lineTo(x, 850 - 95 * k * Math.sin(d * 75 + 1.2));
      }
      line.stroke(); line.globalAlpha = 1;
    } else if (t >= C.end && t < C.endTap + 0.2) flat(t, smooth((t - C.end) / 0.3), 1620, 1.2 * Math.sin(t * 3));
    else if (t >= C.endTap + 0.2 && t < C.endTap + 2.75) voiceBars(t, C.endTap + 0.25, 'fire', { x0: 330, x1: 1620, y: 540, height: 330, color: '#101d3a', speed: 1100 });
  }

  function drawGuide(t) {
    // The flag falls out of the sky, lands on the beat, and shivers.
    const d = t - C.plant, fall = clamp((d + 0.42) / 0.42);
    const shiver = d > 0 ? Math.exp(-d * 4.5) : 0;
    gsap.set(guide, { y: -950 * (1 - fall * fall), rotate: 16 * (1 - fall) + 9 * shiver * Math.sin(d * 24), scaleY: d > 0 ? 1 - 0.2 * Math.exp(-d * 9) * Math.cos(d * 30) : 1.08 });
    gsap.set('#camera .mound', { scaleX: 0.4 + 2.4 * ease(d / 0.8), scaleY: 0.1 + 0.5 * ease(d / 0.8), opacity: d > 0 ? 1 - clamp(d / 0.8) : 0 });
    gsap.set('#camera .flame', { attr: { transform: `translate(${462 + 4 * Math.sin(t * 17)} ${486 - 8 * Math.abs(Math.sin(t * 9))}) scale(.38 ${0.38 + 0.025 * Math.sin(t * 13)})` } });
    $$('#camera .smoke circle').forEach((c, i) => c.setAttribute('transform', `translate(${14 * Math.sin(t * 1.8 + i)} ${-16 * ((t * 1.2 + i * 0.3) % 1)})`));
  }
  function drawCity(t) {
    const p = clamp((t - C.drive) / 4.4), run = roadLength * 0.97 * (p < 0.12 ? (p * p) / 0.24 : p - 0.06) / 0.94;
    const a = route.getPointAtLength(run), b = route.getPointAtLength(Math.min(roadLength, run + 6));
    const turn = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    $('#approve .van').setAttribute('transform', `translate(${a.x} ${a.y}) rotate(${turn})`);
    route.style.strokeDashoffset = roadLength * (1 - ease((t - C.press - 0.25) / 1.1));
    const near = smooth((t - C.drive - 0.1) / 1.4), far = smooth((t - C.drive - 3) / 1.5), zoom = mix(mix(1.5, 3.5, near), 2.7, far);
    const cx = mix(mix(880, a.x, near), mix(a.x, goal.x, 0.35), far), cy = mix(mix(330, a.y, near), mix(a.y, goal.y, 0.35), far);
    $('#approve .city').setAttribute('transform', `translate(1090 430) rotate(${mix(-9, 0, near)}) scale(${zoom}) translate(${-cx} ${-cy})`);
    const pulse = $('#approve .pulse'), q = (t * 1.0) % 1;
    pulse.setAttribute('r', 20 + 70 * q); pulse.setAttribute('opacity', 0.6 * (1 - q));
  }

  // The filmed call: only the frame that is needed is loaded.
  const shown = {};
  async function drawFootage(t) {
    if (!flow || t < C.flow - 0.5 || t > C.end + 0.1) return;
    const n = clamp(Math.floor((t - C.flow) * flow.fps + 1e-4), 0, flow.count - 1);
    await Promise.all((flow.own ? ['own'] : ['phone', 'desk']).map(async (who) => {
      if (shown[who] === n) return;
      shown[who] = n;
      const picture = await createImageBitmap(await (await fetch(`/.work/cut/${who}/${String(n).padStart(4, '0')}.jpg`)).blob());
      const canvas = $(flow.own ? '#real .inner canvas' : `#d${who} canvas`), g = canvas.getContext('2d');
      g.imageSmoothingQuality = 'high'; g.drawImage(picture, 0, 0, canvas.width, canvas.height); picture.close();
    }));
  }

  const stage = $('#stage'), clock = $('.clock');
  window.seek = async (t) => {
    tl.time(t, false);
    clock.textContent = `0:${String(Math.max(0, Math.floor(t - C.pickup))).padStart(2, '0')}`;
    let x = 0, y = 0;
    for (const [at, hard] of shakes) {
      const d = t - at;
      if (d < 0 || d > 0.6) continue;
      const k = hard * Math.exp(-d * 9);
      x += k * Math.sin(d * 95 + at); y += k * Math.cos(d * 81 + at * 2);
    }
    stage.style.transform = x || y ? `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) scale(${1 + (Math.abs(x) + Math.abs(y)) / 900})` : '';
    drawLine(t);
    if (t > C.camera - 0.3 && t < C.approve + 0.7) drawGuide(t);
    if (t > C.press - 0.1 && t < C.real + 0.7) drawCity(t);
    // The filmed screens are often still, so the camera never quite is.
    if (filmed && t > C.real && t < C.end) {
      const d = t - C.flow;
      $('#real .rig').style.transform = `translate(${11 * Math.sin(d * 0.75)}px,${-6 + 6 * Math.cos(d * 0.95)}px) rotate(${0.35 * Math.sin(d * 0.6)}deg) scale(${1.012 + 0.012 * Math.sin(d * 0.85)})`;
    }
    await drawFootage(t);
  };
  await document.fonts.load('800 40px Gabarito'); await document.fonts.load('700 40px Nastaliq', 'آگ'); await document.fonts.load('700 40px Manrope');
  await Promise.all([...document.images].map((i) => i.decode().catch(() => console.error('picture', i.src))));
  await window.seek(0);
})();
