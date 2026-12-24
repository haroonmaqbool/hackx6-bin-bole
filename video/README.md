# Launch film

`out/bin-bole-launch.mp4`: 1920 x 1080, 60 frames a second, 1 minute 43.

A web page drawn frame by frame, so every word, colour and moment is a line of text you can change. The only voice in it is the app's own recording. The music is made in code: nothing to license.

## Put your own app recording in

1. Save it as `footage/flow.mp4`. Landscape 1920 x 1080 is best; any length works. Its sound is used, and the music steps back for it.
2. Run `python film/edit.py`, `python score/score.py`, then `node render.mjs`.

It replaces the call at 1:09, and the ending moves to fit. Delete the file and run the same three commands to go back.

## Change something

| To change | Open |
| --- | --- |
| Words and pictures | `film/film.js`: one numbered part per scene |
| When things happen (picture and sound together) | `film/cues.json`, in seconds |
| Music and effects | `score/score.py` |
| The filmed call | `capture/run.mjs`, then `node capture/run.mjs` |

`node render.mjs --stills 17,44.6` draws single frames into `.work/stills/`. `node render.mjs --from 40 --to 48 --fps 30 --out part` renders a part.

`capture/run.mjs` films the last commit on a server of its own. Paid services are blocked, the voice comes from `.voice-cache/`, and the microphone is replaced by silence. Only the map and route services the app normally uses are asked.

Needs Node 22, Chrome, ffmpeg, and Python with numpy and scipy. First time: `npm install`.

## Rights

The question pictures are by Sergio Palao for [ARASAAC](https://arasaac.org), property of the Government of Aragón, CC BY-NC-SA: **not for commercial use**. The credit is on the last screen; keep it there.
