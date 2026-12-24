"""The film's sound: score, effects and the product's own recorded voice, mixed to .work/mix.wav.
Everything but the voice is synthesised here, so there is no music licence to clear."""
import json, os, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000
C = json.load(open(f'{HERE}/film/cues.json'))
N = int(C['duration'] * SR)
rng = np.random.default_rng(6)
dry, wet, music = (np.zeros((N, 2)) for _ in range(3))  # effects, sends to the reverb, things that duck

def put(bus, sig, at, gain=1.0, pan=0.0, send=0.0):
    sig = np.asarray(sig)
    if sig.ndim == 1:
        a = (pan + 1) * np.pi / 4
        sig = np.stack([sig * np.cos(a), sig * np.sin(a)], 1) * 1.2
    i = int(at * SR)
    if i < 0: sig, i = sig[-i:], 0
    n = min(len(sig), N - i)
    if n <= 0: return
    bus[i:i + n] += sig[:n] * gain
    if send: wet[i:i + n] += sig[:n] * gain * send

def T(d): return np.arange(int(d * SR)) / SR
def filt(x, f, kind='low', order=2): return sosfilt(butter(order, f, kind, fs=SR, output='sos'), x, axis=0)
def noise(d): return rng.standard_normal(int(d * SR))
def fade(x, a=.005, r=.02):
    n, m = max(1, int(a * SR)), max(1, int(r * SR)); x = x.copy()
    x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m); return x
def hz(m): return 440 * 2 ** ((m - 69) / 12)

# --- Instruments
def boom(d=2.2, f0=120, f1=34, drive=2.5):
    t = T(d); f = f1 + (f0 - f1) * np.exp(-t * 14)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.2)
    return fade(np.tanh(x * drive) * .8 + filt(noise(d), 900) * np.exp(-t * 30) * .5, .001)
def kick():
    t = T(.42); f = 46 + 130 * np.exp(-t * 38)
    return fade(np.tanh(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8) * 1.8) * .8 + noise(.42) * np.exp(-t * 400) * .15, .0008)
def clap():
    t = T(.35); e = sum(np.where(t > o, np.exp(-(t - o) * (120 if o < .02 else 18)), 0) for o in (0, .011, .022))
    return fade(filt(filt(noise(.35), 1000, 'high'), 7000) * e * .45, .0005)
def hat(d=.06): return fade(filt(noise(d), 8000, 'high') * np.exp(-T(d) * 60) * .4, .0005, .005)
def pluck(m, d=1.6, bright=.5):  # a plucked string (Karplus-Strong), close to a dilruba or sitar's attack
    f = hz(m); n = int(d * SR); p = int(SR / f); buf = filt(rng.uniform(-1, 1, p), 2000 + 9000 * bright)
    out = np.empty(n); damp = .996
    reps = n // p + 1; cur = buf; k = 0
    for _ in range(reps):
        m_ = min(p, n - k); out[k:k + m_] = cur[:m_]; k += m_
        if k >= n: break
        cur = damp * (.5 * cur + .5 * np.roll(cur, 1))
    return fade(out, .001, .1) * .55
def pad(notes, d, cut=1400, a=.6, r=.8):
    t = T(d); L = np.zeros((len(t), 2))
    for m in notes:
        for det, side in ((-.07, 0), (.05, 1), (.0, 0), (.09, 1)):
            ph = (hz(m + det) * t + rng.random()) % 1; L[:, side] += 2 * ph - 1
    L = filt(L, cut, order=3) / (len(notes) * 3)
    e = np.minimum(1, t / a) * np.minimum(1, (d - t) / r); return L * e[:, None]
def bass(m, d=.24):
    t = T(d); x = np.sign(np.sin(2 * np.pi * hz(m) * t)) * .4 + np.sin(2 * np.pi * hz(m) * t)
    return fade(filt(x, 420) * np.exp(-t * 5), .004, .03) * .75
def bell(m, d=2.4):
    t = T(d); f = hz(m); return fade(sum(np.sin(2 * np.pi * f * k * t) * np.exp(-t * r) * g for k, r, g in ((1, 2.2, .5), (2.01, 4, .25), (3.02, 7, .14), (5.4, 12, .07))), .001)
def whoosh(d=.7, up=True, lo=300, hi=6000):
    t = T(d); x = noise(d); out = np.zeros_like(x); K = 24; n = len(x) // K
    for i in range(K):  # a moving band, in overlapping pieces
        p = i / (K - 1); p = p if up else 1 - p; fc = lo * (hi / lo) ** p
        s, e = max(0, i * n - n), min(len(x), (i + 2) * n)
        w = np.hanning(e - s); out[s:e] += filt(x[s:e], [fc * .7, min(fc * 1.4, 20000)], 'band') * w
    return fade(out * (np.sin(np.pi * np.minimum(1, t / d) ** (1.6 if up else .6)) ** 1.2) * .9)
def riser(d):
    t = T(d); f = 110 * 2 ** (t / d * 2.2)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * .25 + whoosh(d, True, 200, 9000) * .8
    return fade(x * (t / d) ** 2.2, .01, .004)
def click(f=2200, d=.03): return fade(np.sin(2 * np.pi * f * T(d)) * np.exp(-T(d) * 160), .0005, .002)
def tapsnd():
    t = T(.12); return fade(np.sin(2 * np.pi * (520 - 1800 * t) * t) * np.exp(-t * 45) + click(3000, .12) * .3, .0005)
def slam():
    t = T(1.0); m = sum(np.sin(2 * np.pi * f * t + i) * np.exp(-t * r) for i, (f, r) in enumerate(((173, 7), (311, 9), (467, 12), (822, 16), (1290, 22))))
    return fade(np.tanh(m * .8) * .4 + filt(noise(1.0), 2500) * np.exp(-t * 26) * .6 + boom(1.0, 160, 45) * .7, .0005)
def heart():
    x = np.zeros(int(.6 * SR)); b = boom(.35, 70, 38, 1.4); x[:len(b)] += b * .9; i = int(.2 * SR); x[i:i + len(b)] += b * .6; return x

def clip(id, rate=1.0):
    if id == 'footage': return decode(f'{HERE}/footage/flow.mp4', 1)
    for base in (f'{HERE}/.work/voice-cache', f'{HERE}/../.voice-cache', f'{HERE}/.work/flow'):
        if os.path.exists(f'{base}/{id}.mp3'): break
    return decode(f'{base}/{id}.mp3', rate)
def decode(path, rate):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-af', f'atempo={rate},highpass=f=70', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float); return x / np.abs(x).max()

OPENING, FIRE, TRAPPED = '96161f91f7a8dd3f32e53b66c7f6d44a3429c478', 'a6615f553716b275fd23708a168aa34edf80c309', '577c2eca5d0942052a7a311754ba528fa3d1e4c5'
voice = np.zeros(N); envs = {}
def say(x, at, gain=.85):
    i = int(at * SR); n = min(len(x), N - i); voice[i:i + n] += x[:n] * gain
def env(x):
    h = SR // 100; k = len(x) // h; e = np.sqrt((x[:k * h].reshape(k, h) ** 2).mean(1)); e = np.convolve(e, np.ones(3) / 3, 'same')
    return [round(float(v), 3) for v in e / e.max()]
opening, fire, trapped = clip(OPENING), clip(FIRE), clip(TRAPPED)
envs['opening'] = env(opening[:int(7.3 * SR)]); envs['fire'] = env(fire)
say(fade(opening[:int(7.3 * SR)], .002, .05), C['voice'])

# --- Act 1: a call with nobody speaking
hum = filt(noise(17), 400) * .012
put(dry, fade(hum, .4, .02), 0)
t = T(1.1); put(dry, fade(np.sin(2 * np.pi * 425 * t) * .13, .02, .03), C['ring'], send=.15)
put(dry, click(900, .05), C['pickup'], .35); put(dry, click(500, .05), C['pickup'] + .07, .3)
for at in (C['op1'], C['hello']): put(dry, bell(76, .5), at, .06, send=.5)
for i in range(26): put(dry, click(2600 + 200 * (i % 3), .012), C['op1'] + .1 + i * .045, .045)
put(dry, boom(3), C['say1'], .32, send=.3); put(dry, boom(3, 90, 30), C['say2'], .45, send=.4)
for b in np.arange(C['say2'] + .6, 11, .95): put(dry, heart(), b, .5)
for i, at in enumerate(C['cant']):
    put(dry, boom(1.6, 150, 38, 3.5), at, .85, send=.5); put(dry, clap(), at, .5, send=.6)
    put(dry, bell([57, 53, 52][i], 1.2), at, .35, send=.6)
put(dry, boom(2, 70, 30), C['dont'], .35, send=.4)
put(dry, riser(1.0), C['tap'] - 1.0, .55)
put(dry, whoosh(.5), C['sign'] - .3, .5)

# --- The tap
put(dry, tapsnd(), C['tap'], .8, send=.4); put(dry, boom(3.4, 180, 32, 4), C['tap'], .95, send=.5)
for m in (57, 64, 69, 76): put(dry, bell(m, 3), C['tap'], .16, send=.9)

# --- The score: A minor, 120 beats a minute, bar lines on odd seconds from the logo on
CH = [(45, [57, 60, 64, 71]), (41, [57, 60, 65, 72]), (48, [55, 60, 64, 71]), (43, [55, 59, 62, 69])]  # Am9 F C G
def chords(a, b, cut, gain, step=2.0, start=0):
    for k, at in enumerate(np.arange(a, b, step)):
        put(music, pad(CH[(k + start) % 4][1], min(step + .5, b - at + .5), cut, .25 if step < 3 else .8, .5), at, gain, send=.25)
put(music, pad([45, 57, 64], 8.6, 500, 1.5, .6), C['tap'], .30, send=.3)
for b in np.arange(C['voice'] + .4, 24.5, 1.0): put(music, heart(), b, .22)
put(dry, riser(1.2), C['logo'] - 1.2, .8)

ARP = [0, 2, 1, 3, 2, 1, 3, 2]
MOTIF = [(0, 76), (.75, 77), (1, 76), (1.5, 72), (2, 74), (2.75, 76), (3, 72), (3.5, 69)]  # the plucked tune, with its half-step lean
def groove(a, b, level=1.0, drums=True, tune=False, start=0):
    for k, at in enumerate(np.arange(a, b, 2.0)):
        root, ch = CH[(k + start) % 4]
        for s in range(16):
            x = at + s * .125
            if x >= b: break
            if s % 2 == 0: put(music, pluck(ch[ARP[s // 2 % 8]] + 12, .7, .35), x, .26 * level, pan=.5 * np.sin(s), send=.35)
            if s in (0, 3, 6, 8, 11, 14): put(music, bass(root - (0 if root < 47 else 12), .22), x, .5 * level)
            if drums:
                if s in (0, 4, 8, 12): put(dry, kick(), x, .62 * level)
                if s in (4, 12): put(dry, clap(), x, .5 * level, send=.22)
                put(dry, hat(.03 if s % 4 != 2 else .1), x, (.16 if s % 4 != 2 else .28) * level, pan=.25)
        if tune and k % 2 == 0:
            for o, m in MOTIF: put(music, pluck(m, 1.8, .9), at + o, .42 * level, pan=-.2, send=.5)
for at in (C['logo'],): put(dry, boom(4, 160, 30, 4), at, 1.0, send=.5); put(dry, bell(81, 3), at, .22, send=.9)
chords(C['logo'], C['silent'], 2200, .42); groove(C['logo'], C['signs'], .75, True, True); groove(C['signs'], C['gate'], 1, True, True, 2)
groove(C['gate'], C['silent'], .9, True, False, 3)

def hit(at, g=.6): put(dry, boom(1.2, 170, 45, 3), at, g, send=.3)
for i, at in enumerate(C['bands']): hit(at, .5); put(dry, bell([69, 72, 76, 81][i], 1.2), at, .22, pan=[-.4, .4, -.4, .4][i], send=.5); put(dry, whoosh(.25), at - .22, .35, pan=[-.6, .6, -.6, .6][i])
put(dry, whoosh(.9, False), C['intoPhone'], .5)
for at in (C['tapMedical'], C['answer'], C['tapBox']): put(dry, tapsnd(), at, .7, send=.3)
for at in (C['wall'], C['gate'], C['camera'], C['approve']): put(dry, whoosh(.6), at - .5, .6, send=.2); hit(at, .55)
put(dry, whoosh(1.6, True, 200, 3000), C['wall'] + .1, .4, send=.3); put(dry, whoosh(1.0, True), C['question'] - .9, .45)
# The gate: what was tapped rings through, what was not is stopped dead
put(dry, bell(81, 2), C['pass'], .4, send=.7); put(dry, bell(88, 2), C['pass'] + .12, .3, send=.7)
for at in C['blocks']: put(dry, whoosh(.5), at - .5, .4); put(dry, slam(), at, .95, send=.45)

# --- Silent mode: the music is switched off with the screen
put(dry, fade(np.sin(2 * np.pi * np.cumsum(220 * np.exp(-T(.5) * 5)) / SR) * np.exp(-T(.5) * 5)), C['silent'], .5, send=.4)
put(dry, click(400, .05), C['black'], .4)
for b in np.arange(C['silent'] + .6, C['camera'] - .5, 1.0): put(dry, heart(), b, .62, send=.12)
put(dry, filt(noise(6), 180) * .03, C['silent'])
put(dry, riser(1.4), C['camera'] - 1.4, .6)

chords(C['camera'], C['real'], 2600, .44); groove(C['camera'], C['approve'], .95, True, False); groove(C['approve'], C['press'], .7, False, False, 3)
groove(C['press'] + 0, C['real'], 1, True, True, 0)
put(dry, whoosh(.45, False), C['plant'] - .43, .6, pan=.3)
put(dry, boom(1.2, 130, 50, 3), C['plant'], .8, send=.4); put(dry, bell(76, 1.5), C['plant'], .3, send=.6)
put(dry, tapsnd(), C['press'], .9, send=.4); put(dry, boom(3, 170, 32, 4), C['press'], .9, send=.5)
for m in (69, 76, 81, 88): put(dry, bell(m, 2.5), C['press'], .16, send=.8)

# --- The real call: the music steps back for the voice
put(dry, boom(3, 140, 32, 3), C['real'], .7, send=.5)
chords(C['real'], C['end'], 1100, .30)
groove(C['flow'], C['end'], .42, False)
for x in json.load(open(f'{HERE}/film/flow.json'))['sound']:
    if x['what'] == 'voice':
        v = clip(x['id'], x.get('rate', 1.12)); a, b = x.get('from', 0), x.get('to', 99); v = fade(v[int(a * SR):int(b * SR)], .004, .03)
        say(v, x['at'])
    elif x['what'] == 'footage': say(clip('footage')[:int((C['end'] - x['at']) * SR)], x['at'])
    elif x['what'] == 'tap': put(dry, tapsnd(), x['at'], .6, send=.25)
    elif x['what'] == 'ring': put(dry, fade(np.sin(2 * np.pi * 440 * T(.35)) * .12 + np.sin(2 * np.pi * 554 * T(.35)) * .1), x['at'], .9, send=.4)
    elif x['what'] == 'keys':
        for i in range(x['n']): put(dry, click(1800 + 350 * (i % 4), .015), x['at'] + i * x['step'], .1)
    elif x['what'] == 'chime':
        for i, m in enumerate((69, 76, 81)): put(dry, bell(m, 2), x['at'] + i * .06, .22, send=.6)

# --- The end: the empty line from the first scene, answered
put(dry, riser(1.0), C['endTap'] - 1.0, .5); put(dry, tapsnd(), C['endTap'], .8, send=.5)
put(dry, boom(5, 170, 30, 4), C['endTap'], 1.0, send=.6)
say(fire, C['endTap'] + .25, .8)
chords(C['endTap'], C['endTap'] + 4, 2400, .5, 2.0, 0); put(music, pad([45, 57, 60, 64, 69], 5, 2600, .3, 3.5), C['endTap'] + 4, .5, send=.4)
for o, m in MOTIF: put(music, pluck(m, 2.2, .9), C['endTap'] + 1.5 + o, .45, pan=-.2, send=.6)
put(music, pluck(69, 3, .8), C['endTap'] + 5.5, .5, send=.7); put(dry, bell(81, 3), C['endTap'] + 5.5, .16, send=.9)

# --- Mix
# A sweep that clears the music out of the way of every spoken word.
e = np.sqrt(np.maximum(0, filt(voice ** 2, 6, order=1))); duck = 1 / (1 + 4.5 * e)
kicks = filt(np.abs(dry).max(1), 12, order=1); music *= (duck * (1 - .35 * np.clip(kicks, 0, 1)))[:, None]
ir = rng.standard_normal((int(2.6 * SR), 2)) * np.exp(-T(2.6) * 2.6)[:, None]; ir = filt(filt(ir, 6000), 220, 'high'); ir /= np.sqrt((ir ** 2).sum(0))
echo = np.stack([fftconvolve(wet[:, c], ir[:, c])[:N] for c in (0, 1)], 1)
v2 = np.stack([voice, voice], 1)
room = np.stack([fftconvolve(voice, ir[:, c] * np.exp(-T(2.6) * 4))[:N] for c in (0, 1)], 1)
mix = dry * (.55 + .45 * duck)[:, None] + music + echo * .8 * duck[:, None] + v2 + room * .10
mix = filt(mix, 30, 'high')
# One fixed gain for the whole film, then a limiter: a loudness filter would lift the silences.
from scipy.ndimage import maximum_filter1d, uniform_filter1d
def loudness(x):  # close to LUFS: weighted, and only the loud half-seconds count
    w = filt(filt(x, 60, 'high'), 1500, 'high') * .6 + filt(x, 60, 'high')
    p = np.array([(w[i:i + SR // 2] ** 2).sum(1).mean() for i in range(0, N - SR // 2, SR // 4)])
    return 10 * np.log10(p[p > p.max() * .01].mean()) - .7
mix *= 10 ** ((-13.5 - loudness(mix)) / 20)
CEIL = .87; peak = np.abs(mix).max(1); need = np.minimum(1, CEIL / np.maximum(maximum_filter1d(peak, 480), 1e-9))
mix *= uniform_filter1d(need, 480)[:, None]; mix = np.clip(mix, -CEIL, CEIL)
mix[-int(.8 * SR):] *= np.linspace(1, 0, int(.8 * SR))[:, None]
os.makedirs(f'{HERE}/.work', exist_ok=True)
from scipy.io import wavfile
wavfile.write(f'{HERE}/.work/mix.wav', SR, (mix * 32767).astype('<i2'))
rms = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
rest = (dry * (.55 + .45 * duck)[:, None] + music + echo * .8 * duck[:, None])
for a, b in ((C['voice'], C['voice'] + 7), (C['endTap'] + .3, C['endTap'] + 1.1)):
    i, j = int(a * SR), int(b * SR); print(f'voice over the rest at {a:.1f} s: {rms(voice[i:j]) - rms(filt(rest[i:j].mean(1), 200, "high")):.1f} dB')
json.dump(envs, open(f'{HERE}/.work/env.json', 'w'))
print('mix.wav', C['duration'], 's')
