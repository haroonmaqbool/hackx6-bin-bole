// The second pair of eyes (sight.js): a ready-made vision transformer, CLIP ViT-B/32. It runs on the phone, away from the
// page's own work, so the call stays smooth. The picture it is given never leaves the phone.
import {
  AutoProcessor,
  CLIPVisionModelWithProjection,
  RawImage,
} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
import { KINDS, VECTORS } from './sight-words.js';

const MODEL = 'Xenova/clip-vit-base-patch32';
const revision = '6b7c523703ae26e39be4b03774966f8571c7f523'; // always the exact model we tested
let processor;
let model;

// How likely each kind is, from 0 to 1. "none" is an ordinary scene.
async function look({ data, width, height }) {
  const began = performance.now();
  const inputs = await processor(new RawImage(data, width, height, 4).rgb());
  const { image_embeds } = await model(inputs);
  const seen = image_embeds.normalize().tolist()[0];
  const scores = VECTORS.map((vector) => 100 * vector.reduce((sum, n, i) => sum + n * seen[i], 0));
  const top = Math.max(...scores);
  const weights = scores.map((score) => Math.exp(score - top));
  const total = weights.reduce((a, b) => a + b);
  const kinds = {};
  KINDS.forEach((kind, i) => (kinds[kind] = (kinds[kind] ?? 0) + weights[i] / total));
  return { kinds, ms: performance.now() - began };
}

async function load() {
  const began = performance.now();
  const files = {};
  const progress_callback = ({ status, file, loaded, total }) => {
    if (status !== 'progress') return;
    files[file] = { loaded, total };
    const sum = (key) => Object.values(files).reduce((all, one) => all + (one[key] || 0), 0);
    postMessage({ type: 'progress', loaded: sum('loaded'), total: sum('total') });
  };
  [processor, model] = await Promise.all([
    AutoProcessor.from_pretrained(MODEL, { revision }),
    CLIPVisionModelWithProjection.from_pretrained(MODEL, {
      revision,
      dtype: 'q8',
      device: 'wasm',
      progress_callback,
    }),
  ]);
  const ready = performance.now() - began;
  // The first run is always slower: do it here, so it does not count as a check.
  const { ms } = await look({ data: new Uint8ClampedArray(224 * 224 * 4), width: 224, height: 224 });
  postMessage({ type: 'ready', loadMs: ready, firstMs: ms });
}

const loaded = load().catch((e) => postMessage({ type: 'error', text: e.message }));
onmessage = async ({ data }) => {
  await loaded;
  try {
    postMessage({ type: 'result', id: data.id, ...(await look(data)) });
  } catch (e) {
    postMessage({ type: 'error', text: e.message });
  }
};
