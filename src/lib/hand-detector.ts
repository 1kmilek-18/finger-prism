import { HandLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { Landmark, FingertipData } from './camera';

/** 手検出の結果 */
export type HandDetectionResult = {
  detected: boolean;
  fingertips: FingertipData | null;
  confidence: number; // 0.0〜1.0
  timestamp: number; // performance.now()
};

/** MediaPipe Hands の初期化 */
export async function initHandDetector(): Promise<HandLandmarker> {
  try {
    console.log('Loading MediaPipe WASM files...');
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.11/wasm'
    );
    console.log('MediaPipe WASM files loaded');

    // まずGPUで試す
    try {
      console.log('Attempting to initialize with GPU delegate...');
      const handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1, // 片手のみ検出
      });
      console.log('HandLandmarker initialized with GPU');
      return handLandmarker;
    } catch (gpuError) {
      console.warn('GPU initialization failed, falling back to CPU:', gpuError);
      // GPUが失敗した場合はCPUで試す
      const handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
      });
      console.log('HandLandmarker initialized with CPU');
      return handLandmarker;
    }
  } catch (error) {
    console.error('Failed to initialize HandLandmarker:', error);
    throw new Error(
      `MediaPipe Handsの初期化に失敗しました: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/** 1 フレームの検出実行 */
export function detectHand(
  detector: HandLandmarker,
  videoElement: HTMLVideoElement
): HandDetectionResult {
  const timestamp = performance.now();
  const result = detector.detectForVideo(videoElement, timestamp);

  if (result.landmarks.length === 0) {
    return {
      detected: false,
      fingertips: null,
      confidence: 0,
      timestamp,
    };
  }

  // 最初の手のランドマークを取得
  const landmarks = result.landmarks[0];
  const handedness = result.handednesses[0];

  // 指先5点を抽出（#4, #8, #12, #16, #20）
  const fingertips: FingertipData = {
    thumb: landmarks[4],
    index: landmarks[8],
    middle: landmarks[12],
    ring: landmarks[16],
    pinky: landmarks[20],
  };

  // 信頼度は handedness[0].score を使用
  const confidence = handedness[0].score;

  return {
    detected: true,
    fingertips,
    confidence,
    timestamp,
  };
}

/** 座標のスムージング (Exponential Moving Average) */
export function smoothLandmarks(
  current: FingertipData,
  previous: FingertipData | null,
  alpha: number // スムージング係数 (0.0〜1.0, 推奨: 0.7)
): FingertipData {
  if (!previous) {
    return current;
  }

  const smooth = (curr: Landmark, prev: Landmark): Landmark => ({
    x: alpha * curr.x + (1 - alpha) * prev.x,
    y: alpha * curr.y + (1 - alpha) * prev.y,
    z: alpha * curr.z + (1 - alpha) * prev.z,
  });

  return {
    thumb: smooth(current.thumb, previous.thumb),
    index: smooth(current.index, previous.index),
    middle: smooth(current.middle, previous.middle),
    ring: smooth(current.ring, previous.ring),
    pinky: smooth(current.pinky, previous.pinky),
  };
}
