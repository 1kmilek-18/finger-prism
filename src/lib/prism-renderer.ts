import * as THREE from 'three';
import type { Point3D } from './prism-geometry';
import type { PrismParams } from './gesture-engine';
import { createPrismGeometry, normalizedToWorld } from './prism-geometry';

/** プリズムシーンの状態 */
export type PrismScene = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  prismMesh: THREE.Mesh | null;
  spectrumRays: THREE.Group;
  trackingDots: THREE.Group;
  gradientFlows: THREE.Group; // 指先から流れるグラデーション
  light: THREE.PointLight;
  previousFingertipPositions: Map<string, Point3D>; // 前フレームの指先位置（速度計算用）
  fingertipTrails: Map<string, Point3D[]>; // 指先の軌跡（過去の位置履歴）
};

/** プリズムマテリアルの設定 */
export type PrismMaterialParams = {
  opacity: number; // 0.0〜1.0（推奨: 0.3）
  refractionRatio: number; // 屈折率（推奨: 0.98）
  color: string; // ベースカラー（推奨: "#ffffff"）
  envMapIntensity: number; // 環境マップの強度
};

const DEFAULT_MATERIAL_PARAMS: PrismMaterialParams = {
  opacity: 0.3,
  refractionRatio: 0.98,
  color: '#ffffff',
  envMapIntensity: 1.0,
};

/** Three.js シーンの初期化 */
export function initPrismScene(canvas: HTMLCanvasElement): PrismScene {
  if (!canvas) {
    throw new Error('Canvas要素が無効です');
  }

  const scene = new THREE.Scene();

  // カメラ設定（初期サイズが0の場合のフォールバック）
  const width = canvas.width || window.innerWidth;
  const height = canvas.height || window.innerHeight;
  const aspect = width / height || 1;

  const camera = new THREE.PerspectiveCamera(75, aspect, 0.1, 1000);
  // カメラを適切な位置に配置（AR風の視点）
  // カメラは原点にあり、負のZ方向を見る
  camera.position.set(0, 0, 0);
  camera.lookAt(0, 0, -1);
  camera.updateProjectionMatrix();

  // レンダラー設定（背景透過）
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  
  // キャンバスサイズが0の場合はウィンドウサイズを使用
  if (width > 0 && height > 0) {
    renderer.setSize(width, height);
  } else {
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // パフォーマンスのため上限を設定

  // ライト設定
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
  scene.add(ambientLight);

  const pointLight = new THREE.PointLight(0xffffff, 1, 100);
  pointLight.position.set(0, 0, 10);
  scene.add(pointLight);

  // スペクトル光線のグループ
  const spectrumRays = new THREE.Group();
  scene.add(spectrumRays);

  // トラッキングドットのグループ
  const trackingDots = new THREE.Group();
  scene.add(trackingDots);

  // グラデーションフローのグループ
  const gradientFlows = new THREE.Group();
  scene.add(gradientFlows);

  return {
    scene,
    camera,
    renderer,
    prismMesh: null,
    spectrumRays,
    trackingDots,
    gradientFlows,
    light: pointLight,
    previousFingertipPositions: new Map(),
    fingertipTrails: new Map(), // 軌跡履歴を初期化
  };
}

/** プリズムマテリアルの生成 */
export function createPrismMaterial(
  params: PrismMaterialParams = DEFAULT_MATERIAL_PARAMS
): THREE.Material {
  // より見やすくするため、透明度を上げて色を付ける
  return new THREE.MeshPhysicalMaterial({
    color: params.color,
    opacity: Math.max(0.6, params.opacity), // 最低0.6の不透明度を保証
    transparent: true,
    roughness: 0.1,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    transmission: 0.5, // transmissionを下げてより見やすく
    thickness: 0.5,
    side: THREE.DoubleSide, // 両面を描画
  });
}

/** スペクトル光線の計算と描画 */
export function updateSpectrumRays(
  spectrumGroup: THREE.Group,
  prismVertices: [Point3D, Point3D, Point3D],
  showSpectrum: boolean,
  intensity: number
): void {
  // 既存の光線をクリア
  spectrumGroup.clear();

  if (!showSpectrum || intensity < 0.1) {
    return;
  }

  // プリズムの中心を計算
  const center = {
    x: (prismVertices[0].x + prismVertices[1].x + prismVertices[2].x) / 3,
    y: (prismVertices[0].y + prismVertices[1].y + prismVertices[2].y) / 3,
    z: (prismVertices[0].z + prismVertices[1].z + prismVertices[2].z) / 3,
  };

  // 虹色スペクトル（赤→紫）
  const colors = [
    '#ff0000', // 赤
    '#ff7f00', // 橙
    '#ffff00', // 黄
    '#00ff00', // 緑
    '#0000ff', // 青
    '#4b0082', // 藍
    '#7f00ff', // 紫
  ];

  // 各色の光線を生成
  colors.forEach((color, i) => {
    const angle = (i / colors.length) * Math.PI * 2;
    const direction = new THREE.Vector3(
      Math.cos(angle),
      Math.sin(angle),
      0.5
    ).normalize();

    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(center.x, center.y, center.z),
      new THREE.Vector3(
        center.x + direction.x * 2,
        center.y + direction.y * 2,
        center.z + direction.z * 2
      ),
    ]);

    const material = new THREE.LineBasicMaterial({
      color: new THREE.Color(color),
      opacity: intensity,
      transparent: true,
      linewidth: 3,
    });

    const line = new THREE.Line(geometry, material);
    spectrumGroup.add(line);
  });
}

/** より彩度の高い複数色混合の虹色を生成する関数 */
function rainbowColor(t: number): THREE.Color {
  // t: 0.0〜1.0で複数の鮮やかな色を混合
  // より多くの色相を通過して、彩度を高く保つ
  const hue = ((240 - t * 180) % 360) / 360; // 青→シアン→緑→黄→オレンジ→赤→マゼンタ→紫→青
  const saturation = 0.95 + Math.sin(t * Math.PI * 4) * 0.05; // 0.9-1.0の間で変動（より鮮やかに）
  const lightness = 0.55 + Math.sin(t * Math.PI * 2) * 0.1; // 0.45-0.65の間で変動（よりコントラスト）
  
  const color = new THREE.Color();
  color.setHSL(hue, saturation, lightness);
  return color;
}

/** 指先から流れるグラデーションエフェクト（連続的な虹色） */
export function updateGradientFlows(
  flowsGroup: THREE.Group,
  fingertips: {
    thumb: Point3D;
    index: Point3D;
    middle: Point3D;
    ring: Point3D;
    pinky: Point3D;
  },
  previousPositions: Map<string, Point3D>,
  fingertipTrails: Map<string, Point3D[]>,
  fadeOutAlpha: number = 1.0
): void {
  // 既存のフローをクリア
  flowsGroup.clear();

  const fingerKeys: Array<keyof typeof fingertips> = ['thumb', 'index', 'middle', 'ring', 'pinky'];
  const MAX_TRAIL_LENGTH = 30; // 軌跡の最大長（フレーム数）
  
  // フェードアウトに応じて軌跡の長さを調整
  const trailLengthMultiplier = fadeOutAlpha;
  const maxTrailLength = Math.floor(MAX_TRAIL_LENGTH * trailLengthMultiplier);
  
  // 5本の指を連続的な虹色として扱う
  // 指の順序: thumb (0.0) → index (0.25) → middle (0.5) → ring (0.75) → pinky (1.0)
  const fingerColorPositions = {
    thumb: 0.0,   // 青
    index: 0.25,  // 紫
    middle: 0.5,  // ピンク
    ring: 0.75,   // オレンジ
    pinky: 1.0,   // 黄色
  };

  // 5本の指の現在位置を取得
  const currentFingerPositions = fingerKeys.map((key) => ({
    key,
    pos: fingertips[key],
    colorPos: fingerColorPositions[key],
  }));

  // 各指の軌跡を更新
  fingerKeys.forEach((key) => {
    const currentPos = fingertips[key];
    const prevPos = previousPositions.get(key);

    // 軌跡を更新
    let trail = fingertipTrails.get(key) || [];
    
    // 現在の位置を軌跡に追加
    trail.push({ ...currentPos });
    
    // 軌跡が長すぎる場合は古いものを削除（フェードアウトに応じて長さを調整）
    if (trail.length > maxTrailLength) {
      trail = trail.slice(-maxTrailLength);
    }
    
    fingertipTrails.set(key, trail);

    // 軌跡が少なすぎる場合はスキップ
    if (trail.length < 3) {
      previousPositions.set(key, currentPos);
      return;
    }

    // 速度を計算（軌跡の最後2点から）
    let speed = 0.15;
    if (trail.length >= 2) {
      const last = trail[trail.length - 1];
      const secondLast = trail[trail.length - 2];
      const dx = last.x - secondLast.x;
      const dy = last.y - secondLast.y;
      const dz = last.z - secondLast.z;
      speed = Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    // 現在の位置を保存
    previousPositions.set(key, currentPos);
  });

  // 5本の指を連続的な虹色カーブとして描画
  // 各指の軌跡から連続的なカーブを作成
  const allTrailPoints: Array<{ point: THREE.Vector3; colorT: number }> = [];
  
  // 各指の軌跡を取得し、色位置と組み合わせる
  fingerKeys.forEach((key, fingerIndex) => {
    const trail = fingertipTrails.get(key) || [];
    if (trail.length < 2) return;
    
    const colorT = fingerColorPositions[key];
    
    // 軌跡の各点を追加（色位置も一緒に）
    trail.forEach((p, i) => {
      const point = new THREE.Vector3(p.x, p.y, p.z);
      // 軌跡内での位置（0.0=過去、1.0=現在）を考慮して色を調整
      const trailT = i / (trail.length - 1);
      allTrailPoints.push({ point, colorT: colorT + trailT * 0.1 }); // 少し色をブレンド
    });
  });
  
  if (allTrailPoints.length < 3) return;
  
  // 連続的なカーブを作成（5本の指の軌跡を統合）
  const curvePoints = allTrailPoints.map((item) => item.point);
  const curve = new THREE.CatmullRomCurve3(curvePoints, false, 'centripetal');
  
  const curveLength = curve.getLength();
  // より滑らかなカーブのためにセグメント数を増やす
  const segments = Math.max(80, Math.min(Math.floor(curveLength * 40), 160));
  
  // 速度を計算（全指の平均）
  let avgSpeed = 0.15;
  fingerKeys.forEach((key) => {
    const trail = fingertipTrails.get(key) || [];
    if (trail.length >= 2) {
      const last = trail[trail.length - 1];
      const secondLast = trail[trail.length - 2];
      const dx = last.x - secondLast.x;
      const dy = last.y - secondLast.y;
      const dz = last.z - secondLast.z;
      avgSpeed += Math.sqrt(dx * dx + dy * dy + dz * dz) / fingerKeys.length;
    }
  });
  
  const baseOpacity = 0.95 + Math.min(avgSpeed * 1.5, 0.05); // より明るく、より鮮やかに
  const opacity = baseOpacity * fadeOutAlpha; // フェードアウト適用
  const baseRadius = 0.3; // より太く（画像のようなリボン状）
  const speedRadius = Math.min(avgSpeed * 1.5, 0.06);
  const tubeRadius = (baseRadius + speedRadius) * fadeOutAlpha;
  
  // より滑らかな表面のためにradialSegmentsを増やす
  const tubeGeometry = new THREE.TubeGeometry(curve, segments, tubeRadius, 32, false);
  
  // 頂点カラーを設定（連続的な虹色グラデーション）
  const vertexColors: number[] = [];
  const positions = tubeGeometry.attributes.position;
  
  for (let i = 0; i < positions.count; i++) {
    const point = new THREE.Vector3();
    point.fromBufferAttribute(positions, i);
    
    // カーブ上の位置からt値を逆算
    let closestT = 0;
    let minDist = Infinity;
    const searchSteps = segments * 2;
    for (let j = 0; j <= searchSteps; j++) {
      const t = j / searchSteps;
      const curvePoint = curve.getPoint(t);
      const dist = point.distanceTo(curvePoint);
      if (dist < minDist) {
        minDist = dist;
        closestT = t;
      }
    }
    
    // t値に基づいて虹色を決定（0.0=青、1.0=黄色）
    const rainbowT = closestT; // カーブ全体で0.0〜1.0
    const color = rainbowColor(rainbowT);
    
    // 透明度もグラデーション（先端が明るく、根元が暗く）
    const trailT = 1 - closestT; // 軌跡内での位置
    // より明るく、より鮮やかに（画像のような鮮やかさ）
    color.multiplyScalar(0.6 + trailT * 0.4);
    
    vertexColors.push(color.r, color.g, color.b);
  }
  tubeGeometry.setAttribute('color', new THREE.Float32BufferAttribute(vertexColors, 3));
  
  // 美しいマテリアル（より強い発光効果と柔らかい表面）
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    opacity: opacity,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0xffffff).multiplyScalar(0.5), // より強い白い発光（画像のような柔らかい光）
    roughness: 0.1, // より柔らかい質感（画像のような拡散）
    metalness: 0.1, // より柔らかい質感
  });
  
  const tube = new THREE.Mesh(tubeGeometry, material);
  flowsGroup.add(tube);
  
  // パーティクルは削除し、太い1本の線のみを使用
}

/** トラッキングドットの更新 */
export function updateTrackingDots(
  dotsGroup: THREE.Group,
  fingertips: {
    thumb: Point3D;
    index: Point3D;
    middle: Point3D;
    ring: Point3D;
    pinky: Point3D;
  }
): void {
  dotsGroup.clear();

  const fingerColors = {
    thumb: '#ff6b6b',
    index: '#ffd93d',
    middle: '#6bcb77',
    ring: '#4d96ff',
    pinky: '#9b59b6',
  };

  const fingerKeys: Array<keyof typeof fingertips> = [
    'thumb',
    'index',
    'middle',
    'ring',
    'pinky',
  ];

  fingerKeys.forEach((key) => {
    const pos = fingertips[key];
    // 小さめのドット
    const geometry = new THREE.SphereGeometry(0.08, 16, 16);
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(fingerColors[key]),
      transparent: true,
      opacity: 0.9,
    });
    const dot = new THREE.Mesh(geometry, material);
    dot.position.set(pos.x, pos.y, pos.z);
    dotsGroup.add(dot);
  });
}

/** フレーム更新（毎フレーム呼び出し） */
export function updatePrism(
  scene: PrismScene,
  params: PrismParams,
  viewportWidth: number,
  viewportHeight: number,
  fingertips?: {
    thumb: { x: number; y: number; z: number };
    index: { x: number; y: number; z: number };
    middle: { x: number; y: number; z: number };
    ring: { x: number; y: number; z: number };
    pinky: { x: number; y: number; z: number };
  },
  fadeOutAlpha: number = 1.0
): void {
  // プリズムの頂点を3D座標に変換
  const worldVertices: [Point3D, Point3D, Point3D] = [
    normalizedToWorld(
      params.triangleVertices[0],
      viewportWidth,
      viewportHeight
    ),
    normalizedToWorld(
      params.triangleVertices[1],
      viewportWidth,
      viewportHeight
    ),
    normalizedToWorld(
      params.triangleVertices[2],
      viewportWidth,
      viewportHeight
    ),
  ];

  // プリズムメッシュの作成または更新
  if (!scene.prismMesh) {
    const geometry = createPrismGeometry({
      vertices: worldVertices,
      depth: 0.3, // 奥行きを少し小さく
    });
    const material = createPrismMaterial();
    scene.prismMesh = new THREE.Mesh(geometry, material);
    scene.prismMesh.visible = true; // 確実に表示
    scene.scene.add(scene.prismMesh);
    console.log('Prism mesh created and added to scene');
  } else {
    // ジオメトリを更新
    const newGeometry = createPrismGeometry({
      vertices: worldVertices,
      depth: 0.5,
    });
    scene.prismMesh.geometry.dispose();
    scene.prismMesh.geometry = newGeometry;
  }

  // プリズムの位置・回転・スケールを更新
  const center = {
    x: (worldVertices[0].x + worldVertices[1].x + worldVertices[2].x) / 3,
    y: (worldVertices[0].y + worldVertices[1].y + worldVertices[2].y) / 3,
    z: (worldVertices[0].z + worldVertices[1].z + worldVertices[2].z) / 3,
  };

  scene.prismMesh.visible = true; // 確実に表示
  scene.prismMesh.position.set(center.x, center.y, center.z);
  scene.prismMesh.rotation.y = params.rotationY;
  scene.prismMesh.scale.setScalar(Math.max(0.5, params.scale)); // 最小スケールを0.5に設定

  // ライトの強度を更新
  scene.light.intensity = params.lightIntensity;

  // スペクトル光線を更新
  updateSpectrumRays(
    scene.spectrumRays,
    worldVertices,
    params.showSpectrum,
    params.spectrumIntensity
  );

  // トラッキングドットを更新
  if (fingertips) {
    const worldFingertips = {
      thumb: normalizedToWorld(
        fingertips.thumb,
        viewportWidth,
        viewportHeight
      ),
      index: normalizedToWorld(
        fingertips.index,
        viewportWidth,
        viewportHeight
      ),
      middle: normalizedToWorld(
        fingertips.middle,
        viewportWidth,
        viewportHeight
      ),
      ring: normalizedToWorld(
        fingertips.ring,
        viewportWidth,
        viewportHeight
      ),
      pinky: normalizedToWorld(
        fingertips.pinky,
        viewportWidth,
        viewportHeight
      ),
    };
    // トラッキングドットは表示しない（指のポイントを消す）
    // updateTrackingDots(scene.trackingDots, worldFingertips);
    
    // グラデーションフローを更新（軌跡に沿った曲線）
    updateGradientFlows(
      scene.gradientFlows,
      worldFingertips,
      scene.previousFingertipPositions,
      scene.fingertipTrails,
      fadeOutAlpha
    );
  } else {
    // 指先が提供されていない場合、軌跡とグラデーションをクリア
    scene.gradientFlows.clear();
    scene.fingertipTrails.clear();
    scene.previousFingertipPositions.clear();
  }
}

/** レンダリング実行 */
export function renderPrism(scene: PrismScene): void {
  scene.renderer.render(scene.scene, scene.camera);
}

/** リサイズ処理 */
export function resizePrismScene(
  scene: PrismScene,
  width: number,
  height: number
): void {
  scene.camera.aspect = width / height;
  scene.camera.updateProjectionMatrix();
  scene.renderer.setSize(width, height);
}

/** シーンのクリーンアップ */
export function disposePrismScene(scene: PrismScene): void {
  if (scene.prismMesh) {
    scene.prismMesh.geometry.dispose();
    if (scene.prismMesh.material instanceof THREE.Material) {
      scene.prismMesh.material.dispose();
    }
  }

  scene.spectrumRays.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
      child.geometry.dispose();
      if (child.material instanceof THREE.Material) {
        child.material.dispose();
      }
    }
  });

  scene.trackingDots.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      if (child.material instanceof THREE.Material) {
        child.material.dispose();
      }
    }
  });

  scene.gradientFlows.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
      child.geometry.dispose();
      if (child.material instanceof THREE.Material) {
        child.material.dispose();
      }
    }
  });

  scene.renderer.dispose();
}
