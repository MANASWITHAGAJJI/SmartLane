// Page-side access to the detection worker
let worker = null;
let nextId = 0;
const pending = new Map();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./detector.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { id, result, error } }) => {
      const { resolve, reject } = pending.get(id);
      pending.delete(id);
      if (error) reject(new Error(error));
      else resolve(result);
    };
    worker.onerror = () => {
      pending.forEach(({ reject }) => reject(new Error('Vehicle detection could not start')));
      pending.clear();
      worker = null;
    };
  }
  return worker;
}

// `element` is an <img>, or a <video> whose current frame is used
export async function detectVehicles(element) {
  const bitmap = await createImageBitmap(element);
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, bitmap }, [bitmap]);
  });
}
