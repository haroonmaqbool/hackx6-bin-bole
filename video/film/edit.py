"""Cuts the filmed call to length: film time -> moment in the recording. Writes film/flow.json and lays the
chosen frames out in .work/cut/{phone,desk}/. If footage/flow.mp4 exists, that recording is used instead, full
screen and at its own length, and the end of the film moves to fit."""
import bisect, json, os, shutil, subprocess
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
C = json.load(open(f'{HERE}/film/cues.json')); src = f'{HERE}/.work/flow'
FPS = 30; out = f'{HERE}/.work/cut'; own = f'{HERE}/footage/flow.mp4'

def ending(end):  # the last scenes follow the footage
    C.update(end=end, endTap=end + 2, duration=end + 10)
    text = json.dumps(C).replace(', "', ',\n  "').replace('{', '{\n  ').replace('}', '\n}\n')
    open(f'{HERE}/film/cues.json', 'w').write(text)

if os.path.exists(own):
    run = lambda *a: subprocess.run(a, check=True, capture_output=True, text=True).stdout.strip()
    seconds = float(run('ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', own))
    ending(C['flow'] + round(seconds * 2) / 2)  # on the beat
    count = int((C['end'] - C['flow']) * FPS); target = f'{out}/own'
    shutil.rmtree(target, ignore_errors=True); os.makedirs(target)
    run('ffmpeg', '-v', 'error', '-i', own, '-vf', f'fps={FPS},scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:-1:-1:0x101d3a', '-q:v', '2', '-start_number', '0', f'{target}/%04d.jpg')
    count = min(count, len(os.listdir(target)))
    has_sound = bool(run('ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', own))
    json.dump(dict(fps=FPS, count=count, own=True, moments={}, taps=[], sound=[dict(what='footage', at=C['flow'])] if has_sound else []), open(f'{HERE}/film/flow.json', 'w'), indent=1)
    print('your footage:', round(seconds, 1), 's, film is now', C['duration'], 's'); raise SystemExit
ending(93)
d = json.load(open(f'{src}/times.json', encoding='utf8'))
at = {}
for e in d['events']: at.setdefault(e['what'], e)
F, K, A, Y, S, N, P = (at[k]['at'] for k in ('tap fire', 'tap confirm', 'click accept', 'type', 'ask', 'tap answer', 'click approve'))
END = d['events'][-1]['at']
t = C['flow']; cuts = []
def cut(a, b, rate=1.0):  # recording from a to b, at this speed
    global t
    cuts.append((t, a, rate)); t += (b - a) / 1000 / rate
cut(F - 900, F + 1500, 1.25)
cut(K - 500, K + 1200)
cut(A - 350, A + 4900)
cut(Y - 150, S + 1900)
cut(N - 150, N + 3300)
cut(P - 500, max(P + 500, P - 500 + (C['end'] - t) * 1000))
def film(ms):  # when a moment of the recording is on screen
    for (s, a, r), nxt in zip(cuts, cuts[1:] + [(C['end'], None, 1)]):
        x = s + (ms - a) / 1000 / r
        if ms >= a and x < nxt[0]: return round(x, 3)
shutil.rmtree(out, ignore_errors=True)
count = int((C['end'] - C['flow']) * FPS)
for who in ('phone', 'desk'):
    os.makedirs(f'{out}/{who}'); times = d[who]
    for i in range(count):
        now = C['flow'] + i / FPS; s, a, r = [c for c in cuts if c[0] <= now + 1e-6][-1]
        k = max(1, min(len(times), bisect.bisect(times, a + (now - s) * 1000 * r)))
        os.link(f'{src}/{who}/{k:05d}.jpg', f'{out}/{who}/{i:04d}.jpg')
moments = {k: film(v) for k, v in dict(fire=F, confirm=K, accept=A, type=Y, ask=S, answer=N, approve=P).items()}
m = moments
taps = [dict(at=m[k], who=at[e]['who'], x=at[e]['x'], y=at[e]['y']) for k, e in (('fire', 'tap fire'), ('confirm', 'tap confirm'), ('accept', 'click accept'), ('answer', 'tap answer'), ('approve', 'click approve'))]
sound = [dict(what='tap', at=x['at']) for x in taps] + [
    dict(what='ring', at=m['confirm'] + .3), dict(what='ring', at=m['confirm'] + .75),
    dict(what='voice', id=d['clips'][0]['id'], at=m['accept'] + .35, **{'from': 7.37 / 1.12, 'to': 12.40 / 1.12}),
    dict(what='keys', at=m['type'], n=20, step=(m['ask'] - m['type']) / 21),
    dict(what='voice', id='577c2eca5d0942052a7a311754ba528fa3d1e4c5', at=m['answer'] + .15),
    dict(what='chime', at=m['approve'] + .1)]
json.dump(dict(fps=FPS, count=count, moments=m, taps=taps, sound=sound), open(f'{HERE}/film/flow.json', 'w'), indent=1)
print(m, 'last cut lasts', round(C['end'] - cuts[-1][0], 2), 'recording left', round((END - P) / 1000, 2))
