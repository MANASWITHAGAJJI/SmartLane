// Runs the detection model off the main thread, so the signal timer and the
// page keep working while images are analyzed.
import * as ort from 'onnxruntime-web/webgpu';
import { countVehicles } from './detection';

const SIZE = 640;
// D-FINE large (Apache-2.0), from huggingface.co/onnx-community/dfine_l_obj365-ONNX.
// Do not swap in the smaller fp16 file: on some graphics cards it finds nothing.
const MODEL_URL = `${import.meta.env.BASE_URL}models/dfine-l-obj365-q4.onnx`;

const canvas = new OffscreenCanvas(SIZE, SIZE);
const ctx = canvas.getContext('2d', { willReadFrequently: true });
ctx.imageSmoothingQuality = 'high';

let sessionPromise = null;

async function createSession() {
  const response = await fetch(MODEL_URL);
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || type.includes('text/html')) {
    throw new Error('Detection model is missing from public/models');
  }
  const model = new Uint8Array(await response.arrayBuffer());
  if (navigator.gpu && (await navigator.gpu.requestAdapter())) {
    try {
      return await ort.InferenceSession.create(model, { executionProviders: ['webgpu'] });
    } catch (error) {
      console.warn('Graphics card not usable, using the processor instead', error);
    }
  }
  return ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
}

function getSession() {
  sessionPromise ??= createSession().catch(error => {
    sessionPromise = null; // allow another try
    throw error;
  });
  return sessionPromise;
}

async function detect(bitmap) {
  const session = await getSession();
  return countVehicles({ w: bitmap.width, h: bitmap.height }, async tile => {
    ctx.drawImage(bitmap, tile.x, tile.y, tile.w, tile.h, 0, 0, SIZE, SIZE);
    const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
    const pixels = SIZE * SIZE;
    const input = new Float32Array(3 * pixels);
    for (let i = 0; i < pixels; i++) {
      input[i] = data[i * 4] / 255;
      input[i + pixels] = data[i * 4 + 1] / 255;
      input[i + 2 * pixels] = data[i * 4 + 2] / 255;
    }
    const output = await session.run({
      [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE])
    });
    return {
      logits: output.logits.data,
      boxes: output.pred_boxes.data,
      numQueries: output.logits.dims[1]
    };
  });
}

// One image at a time
let queue = Promise.resolve();
self.onmessage = ({ data: { id, bitmap } }) => {
  queue = queue.then(async () => {
    try {
      const result = await detect(bitmap);
      self.postMessage({ id, result: { ...result, width: bitmap.width, height: bitmap.height } });
    } catch (error) {
      self.postMessage({ id, error: error.message });
    } finally {
      bitmap.close();
    }
  });
};
