import type { Landmark, FingertipData } from './camera';

/** ジェスチャーの判定結果 */
export type GestureState = {
  /** 手の開閉度 (0.0: 握り拳, 1.0: 全開) */
  openness: number;
  /** ピンチ判定 */
  isPinching: boolean;
  /** ピンチの強さ (0.0〜1.0, 親指と人差し指の距離の逆数) */
  pinchStrength: number;
  /** 手の回転角 (度, -180〜180) */
  rotation: number;
  /** 手の重心位置 (正規化座標) */
  center: { x: number; y: number; z: number };
  /** 手の移動速度 (ピクセル/秒相当の正規化値) */
  velocity: number;
};

/** プリズムの描画パラメータ */
export type PrismParams = {
  /** プリズムの 3D 位置 */
  position: { x: number; y: number; z: number };
  /** プリズムのスケール (1.0 = デフォルトサイズ) */
  scale: number;
  /** Y 軸回転角 (ラジアン) */
  rotationY: number;
  /** 光の強度 (0.0〜2.0) */
  lightIntensity: number;
  /** 虹色エフェクトの表示 */
  showSpectrum: boolean;
  /** 虹色エフェクトの強さ (0.0〜1.0) */
  spectrumIntensity: number;
  /** プリズムの三角形頂点 (指先座標から直接マッピング) */
  triangleVertices: [
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
    { x: number; y: number; z: number }
  ];
};

/** ジェスチャー判定のコンフィグ */
export type GestureConfig = {
  /** ピンチ判定のしきい値 (正規化距離) */
  pinchThreshold: number; // デフォルト: 0.05
  /** ピンチ解除のしきい値 (ヒステリシス) */
  pinchReleaseThreshold: number; // デフォルト: 0.08
  /** スムージング係数 */
  smoothingAlpha: number; // デフォルト: 0.7
  /** スケールの最小値 */
  minScale: number; // デフォルト: 0.3
  /** スケールの最大値 */
  maxScale: number; // デフォルト: 2.0
};

const DEFAULT_CONFIG: GestureConfig = {
  pinchThreshold: 0.05,
  pinchReleaseThreshold: 0.08,
  smoothingAlpha: 0.7,
  minScale: 0.3,
  maxScale: 2.0,
};

/** 2 点間のユークリッド距離を計算 */
export function distance(a: Landmark, b: Landmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** 指先 5 点の重心を計算 */
export function centroid(fingertips: FingertipData): {
  x: number;
  y: number;
  z: number;
} {
  const sum = {
    x: fingertips.thumb.x + fingertips.index.x + fingertips.middle.x + fingertips.ring.x + fingertips.pinky.x,
    y: fingertips.thumb.y + fingertips.index.y + fingertips.middle.y + fingertips.ring.y + fingertips.pinky.y,
    z: fingertips.thumb.z + fingertips.index.z + fingertips.middle.z + fingertips.ring.z + fingertips.pinky.z,
  };
  return {
    x: sum.x / 5,
    y: sum.y / 5,
    z: sum.z / 5,
  };
}

/** 手の開閉度を計算 */
export function calculateOpenness(fingertips: FingertipData): number {
  // 全指先間の平均距離を計算
  const distances = [
    distance(fingertips.thumb, fingertips.index),
    distance(fingertips.index, fingertips.middle),
    distance(fingertips.middle, fingertips.ring),
    distance(fingertips.ring, fingertips.pinky),
    distance(fingertips.thumb, fingertips.middle),
    distance(fingertips.index, fingertips.ring),
    distance(fingertips.middle, fingertips.pinky),
  ];

  const avgDistance = distances.reduce((sum, d) => sum + d, 0) / distances.length;

  // 正規化（経験的な最大値 0.3 を基準に）
  const normalized = Math.min(1.0, avgDistance / 0.3);
  return normalized;
}

/** 手の回転角を計算 */
export function calculateRotation(fingertips: FingertipData): number {
  // 人差し指と小指を結ぶ線分の傾き
  const dx = fingertips.pinky.x - fingertips.index.x;
  const dy = fingertips.pinky.y - fingertips.index.y;
  const angleRad = Math.atan2(dy, dx);
  const angleDeg = (angleRad * 180) / Math.PI;
  return angleDeg;
}

/** 指先座標からジェスチャーを判定 */
export function detectGesture(
  fingertips: FingertipData,
  previousState: GestureState | null,
  config: GestureConfig = DEFAULT_CONFIG
): GestureState {
  const openness = calculateOpenness(fingertips);
  const center = centroid(fingertips);
  const rotation = calculateRotation(fingertips);

  // ピンチ判定（ヒステリシス付き）
  const thumbIndexDistance = distance(fingertips.thumb, fingertips.index);
  let isPinching = false;
  if (previousState?.isPinching) {
    // 既にピンチ中なら、解除しきい値で判定
    isPinching = thumbIndexDistance < config.pinchReleaseThreshold;
  } else {
    // ピンチ中でないなら、進入しきい値で判定
    isPinching = thumbIndexDistance < config.pinchThreshold;
  }

  const pinchStrength = isPinching
    ? Math.max(0, 1.0 - thumbIndexDistance / config.pinchThreshold)
    : 0;

  // 移動速度の計算
  let velocity = 0;
  if (previousState) {
    const dx = center.x - previousState.center.x;
    const dy = center.y - previousState.center.y;
    const dz = center.z - previousState.center.z;
    velocity = Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  return {
    openness,
    isPinching,
    pinchStrength,
    rotation,
    center,
    velocity,
  };
}

/** ジェスチャーをプリズム描画パラメータに変換 */
export function mapGestureToPrism(
  gesture: GestureState,
  fingertips: FingertipData,
  config: GestureConfig = DEFAULT_CONFIG
): PrismParams {
  // スケールは開閉度に基づく
  const scaleRange = config.maxScale - config.minScale;
  const scale = config.minScale + gesture.openness * scaleRange;

  // Y軸回転は手の回転角から
  const rotationY = (gesture.rotation * Math.PI) / 180;

  // 光の強度は速度に基づく
  const lightIntensity = Math.min(2.0, 1.0 + gesture.velocity * 10);

  // 虹色エフェクトはピンチ時に表示
  const showSpectrum = gesture.isPinching;
  const spectrumIntensity = gesture.pinchStrength;

  // 三角形の頂点は人差し指・中指・薬指を使用
  const triangleVertices: [
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
    { x: number; y: number; z: number }
  ] = [
    fingertips.index,
    fingertips.middle,
    fingertips.ring,
  ];

  return {
    position: gesture.center,
    scale,
    rotationY,
    lightIntensity,
    showSpectrum,
    spectrumIntensity,
    triangleVertices,
  };
}
