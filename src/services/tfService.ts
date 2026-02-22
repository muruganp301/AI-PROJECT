import * as tf from '@tensorflow/tfjs';
import * as blazeface from '@tensorflow-models/blazeface';

let faceModel: blazeface.BlazeFaceModel | null = null;
let skinClassifier: tf.LayersModel | null = null;
let problemDetector: tf.LayersModel | null = null;

// Load models
export async function loadTFModels() {
  if (!faceModel) {
    faceModel = await blazeface.load();
  }
  
  if (!skinClassifier) {
    // ... existing skin classifier ...
    const model = tf.sequential();
    model.add(tf.layers.conv2d({ inputShape: [224, 224, 3], kernelSize: 3, filters: 16, activation: 'relu' }));
    model.add(tf.layers.maxPooling2d({ poolSize: 2, strides: 2 }));
    model.add(tf.layers.conv2d({ kernelSize: 3, filters: 32, activation: 'relu' }));
    model.add(tf.layers.maxPooling2d({ poolSize: 2, strides: 2 }));
    model.add(tf.layers.flatten());
    model.add(tf.layers.dense({ units: 64, activation: 'relu' }));
    model.add(tf.layers.dropout({ rate: 0.5 }));
    model.add(tf.layers.dense({ units: 4, activation: 'softmax' }));
    model.compile({ optimizer: 'adam', loss: 'categoricalCrossentropy', metrics: ['accuracy'] });
    skinClassifier = model;
  }

  if (!problemDetector) {
    // Multi-label classifier for Acne, Dark Spots, Oiliness
    const model = tf.sequential();
    model.add(tf.layers.conv2d({ inputShape: [224, 224, 3], kernelSize: 3, filters: 16, activation: 'relu' }));
    model.add(tf.layers.maxPooling2d({ poolSize: 2, strides: 2 }));
    model.add(tf.layers.conv2d({ kernelSize: 3, filters: 32, activation: 'relu' }));
    model.add(tf.layers.maxPooling2d({ poolSize: 2, strides: 2 }));
    model.add(tf.layers.flatten());
    model.add(tf.layers.dense({ units: 64, activation: 'relu' }));
    model.add(tf.layers.dense({ units: 3, activation: 'sigmoid' })); // Multi-label: Acne, Dark Spots, Oiliness
    model.compile({ optimizer: 'adam', loss: 'binaryCrossentropy', metrics: ['accuracy'] });
    problemDetector = model;
  }
}

export async function detectFace(imageElement: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement) {
  if (!faceModel) await loadTFModels();
  const returnTensors = false;
  const predictions = await faceModel!.estimateFaces(imageElement, returnTensors);
  return predictions;
}

export async function classifySkinTypeLocal(imageElement: HTMLImageElement | HTMLCanvasElement) {
  if (!skinClassifier) await loadTFModels();
  
  const tensor = tf.browser.fromPixels(imageElement).resizeNearestNeighbor([224, 224]).toFloat().expandDims();
  const normalized = tensor.div(255.0);
  const prediction = skinClassifier!.predict(normalized) as tf.Tensor;
  const data = await prediction.data();
  
  const labels = ['Oily', 'Dry', 'Normal', 'Combination'];
  const maxIndex = data.indexOf(Math.max(...Array.from(data)));
  
  return {
    label: labels[maxIndex],
    confidence: data[maxIndex]
  };
}

export async function detectProblemsLocal(imageElement: HTMLImageElement | HTMLCanvasElement) {
  if (!problemDetector) await loadTFModels();
  
  const tensor = tf.browser.fromPixels(imageElement).resizeNearestNeighbor([224, 224]).toFloat().expandDims();
  const normalized = tensor.div(255.0);
  const prediction = problemDetector!.predict(normalized) as tf.Tensor;
  const data = await prediction.data();
  
  const labels = ['Acne', 'Dark Spots', 'Oiliness'];
  const results = labels.map((label, i) => ({
    label,
    probability: data[i],
    detected: data[i] > 0.5
  }));
  
  return results;
}
