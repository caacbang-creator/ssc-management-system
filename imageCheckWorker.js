// C120: the 18+ photo detector, running in its own worker thread (started by imageCheck.js).
// The model needs a few seconds of heavy work per photo; in a worker that work never makes the website
// wait. Everything happens on this server: the photo is never sent anywhere (C113).
//
// It receives { id, fullPath, model } and answers { id, predictions } or { id, error }, one photo at a time.
const { parentPort } = require('worker_threads');
const tf = require('@tensorflow/tfjs');
const nsfwjs = require('nsfwjs');
const sharp = require('sharp');

tf.enableProdMode();

// The size each model was trained on (pixels, square)
const SIZES = { InceptionV3: 299, MobileNetV2: 224 };
let loading = null;   // the model is loaded once, on the first photo

async function classify(fullPath, modelName) {
  if (!loading) loading = nsfwjs.load(modelName);
  const model = await loading;
  const size = SIZES[modelName];
  // sharp reads JPG, PNG or WebP, turns it upright (phone photos), drops transparency and
  // crops the centre square, then gives the raw red-green-blue values the model reads
  const { data, info } = await sharp(fullPath)
    .rotate()
    .removeAlpha()
    .resize(size, size, { fit: 'cover' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const image = tf.tensor3d(new Int32Array(data), [info.height, info.width, 3], 'int32');
  try {
    // e.g. [{ className: 'Sexy', probability: 0.91 }, { className: 'Neutral', probability: 0.06 }, ...]
    return await model.classify(image, 5);
  } finally {
    image.dispose();
  }
}

// One photo at a time, in the order they arrive (id: the answer says which photo it is about)
let queue = Promise.resolve();
parentPort.on('message', ({ id, fullPath, model }) => {
  queue = queue.then(async () => {
    try {
      parentPort.postMessage({ id, predictions: await classify(fullPath, model) });
    } catch (err) {
      parentPort.postMessage({ id, error: err.message });
    }
  });
});
