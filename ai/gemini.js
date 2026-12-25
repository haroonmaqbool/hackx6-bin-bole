// Google Gemini: the plain request, and the race between two models used while a caller waits.
const { env } = process;
export const TIMEOUT_MS = 8000; // past this, the agent asks the operator to repeat

// A model that is out of quota is left alone for a while by those who can wait (the camera, ai/photo.js).
const LEAST_REST_MS = 30000;
const restUntil = new Map(); // by model
export const restOf = (model) => Math.max(0, (restUntil.get(model) ?? 0) - Date.now());
function rest(model, error) {
  const delay = error?.details?.find?.(({ retryDelay }) => retryDelay)?.retryDelay; // such as "37s"
  restUntil.set(model, Date.now() + Math.max(LEAST_REST_MS, (parseFloat(delay) || 0) * 1000));
}

export async function gemini(model, parts, generationConfig, timeout = TIMEOUT_MS) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts }], generationConfig }),
    signal: AbortSignal.timeout(timeout),
  });
  const j = await r.json();
  if (r.status === 429) rest(model, j.error);
  if (!r.ok) throw new Error(`${model} ${r.status}: ${j.error?.message}`);
  return j.candidates[0].content.parts;
}

// The free tier swings from 1 s to 30+ s, so ask two models at once and take the first answer.
const HEDGE_MS = 2500;
export const MODELS = (env.GEMINI_MODELS || 'gemini-3.1-flash-lite,gemini-3.5-flash-lite').split(',');

// To save free quota, the backup model is only asked if the first fails or hasn't answered in HEDGE_MS.
// mayAsk(model): the last word before a model is asked.
export function fastest(parts, config, models = MODELS, mayAsk = () => true) {
  let done = false;
  let before; // the model asked before this one
  return Promise.any(
    models.map((m, i) => {
      const first = before;
      const answer = (async () => {
        if (i)
          await Promise.race([
            first.then(
              () => {},
              () => {},
            ),
            new Promise((r) => setTimeout(r, i * HEDGE_MS)),
          ]);
        if (done) throw new Error('not needed');
        if (!mayAsk(m)) throw new Error(`${m}: kept for speech`);
        const out = JSON.parse((await gemini(m, parts, config)).at(-1).text);
        done = true;
        console.log(`  answered by ${m}`);
        return out;
      })();
      before = answer;
      return answer;
    }),
  );
}

// Asked before anything else about a clip: without it, the AI "hears" likely sentences in pure noise.
export const SOUNDS = ['speech', 'unclear', 'noise'];
export const audioPart = (input) => ({
  inlineData: { mimeType: input.mime.split(';')[0], data: input.audio.toString('base64') },
});
