/// <reference types="vite/client" />
import * as tf from '@tensorflow/tfjs';
import manifest from '../../node_modules/@upscalerjs/default-model/models/model.json?url';
import weights from '../../node_modules/@upscalerjs/default-model/models/group1-shard1of1.bin?url';

// Both files are emitted by Vite alongside the worker, including on GitHub Pages.
export async function loadNetwork() {
  await tf.ready();
  const model = await tf.loadLayersModel(manifest, {
    weightUrlConverter: async () => weights,
  });
  return async (pixels: Float32Array, w: number, h: number) => {
    const prediction = tf.tidy(() => model.predict(tf.tensor4d(pixels, [1, h, w, 3])) as tf.Tensor);
    try {
      return await prediction.data();
    } finally {
      prediction.dispose();
    }
  };
}
