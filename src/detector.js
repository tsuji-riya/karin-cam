// 検出は描画を止めないよう、顔と手で別々のWorkerとして動かす（nameで切り替え）。
import { FaceLandmarker, HandLandmarker } from '@mediapipe/tasks-vision';

const WASM = { wasmLoaderPath: 'wasm/vision_wasm_internal.js', wasmBinaryPath: 'wasm/vision_wasm_internal.wasm' };
const options = (model) => ({ baseOptions: { modelAssetPath: model, delegate: 'GPU' }, runningMode: 'VIDEO' });

const ready =
  self.name === 'face'
    ? FaceLandmarker.createFromOptions(WASM, {
        ...options('face_landmarker.task'),
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      })
    : HandLandmarker.createFromOptions(WASM, { ...options('hand_landmarker.task'), numHands: 2 });

ready.then(
  (landmarker) => {
    self.onmessage = ({ data: image }) => {
      let result = null;
      try {
        result = landmarker.detectForVideo(image, performance.now());
      } catch (error) {
        console.error('[karin-cam]', error);
      }
      self.postMessage({ result, width: image.width, height: image.height });
    };
    self.postMessage('ready');
  },
  (error) => self.postMessage({ failed: String(error) }),
);
