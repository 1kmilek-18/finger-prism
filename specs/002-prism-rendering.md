# SPEC-002: プリズム描画エンジン

| 項目       | 値                              |
| ---------- | ------------------------------- |
| ステータス | `draft`                         |
| 作成日     | 2026-02-05                      |
| 更新日     | 2026-02-05                      |
| 実装先     | `src/lib/prism-geometry.ts`, `src/lib/prism-renderer.ts`, `src/components/PrismCanvas.tsx` |
| テスト     | `tests/unit/prism-geometry.test.ts`, `tests/unit/prism-renderer.test.ts` |

## 概要

指先座標を入力として受け取り、Three.js を用いてプリズム（三角柱）を 3D レンダリングする。光の屈折・虹色スペクトルを模したビジュアルエフェクトにより、美しくインタラクティブなプリズム体験を提供する。

## 背景・動機

プリズムは光を虹色に分散させる光学素子である。指先の位置と動きに応じて形状が変化するプリズムを描画することで、直感的かつ視覚的に魅力的なインタラクションを実現する。

## 要件

### 機能要件

- [ ] FR-1: Three.js シーンを初期化し、WebGL レンダラーでプリズムを描画する
- [ ] FR-2: 指先 3 点（人差し指・中指・薬指）を三角形の頂点として三角柱（プリズム）のジオメトリを生成する
- [ ] FR-3: プリズムに半透明のガラス質マテリアルを適用する（屈折・反射を模擬）
- [ ] FR-4: プリズムから射出される虹色の光線（スペクトル分散）をパーティクルまたはライン描画で表現する
- [ ] FR-5: プリズムの回転・スケールを指の開閉度合いに連動させる
- [ ] FR-6: 環境光とポイントライトを配置し、プリズムの光学的な見栄えを実現する
- [ ] FR-7: カメラ映像の上にプリズムをオーバーレイ描画する（背景透過）

### 非機能要件

- [ ] NFR-1: レンダリングは 60fps を維持する
- [ ] NFR-2: GPU メモリ使用量を最小限に抑える（ジオメトリの再利用）
- [ ] NFR-3: WebGL 非対応ブラウザではフォールバックメッセージを表示する

## インターフェース設計

### データモデル

```typescript
/** 3D 空間上の点 */
type Point3D = {
  x: number;
  y: number;
  z: number;
};

/** プリズムのジオメトリ定義 */
type PrismGeometryParams = {
  /** 三角形の 3 頂点（指先座標から変換） */
  vertices: [Point3D, Point3D, Point3D];
  /** 三角柱の奥行き */
  depth: number;
};

/** プリズムのマテリアル設定 */
type PrismMaterialParams = {
  opacity: number;          // 0.0〜1.0（推奨: 0.3）
  refractionRatio: number;  // 屈折率（推奨: 0.98）
  color: string;            // ベースカラー（推奨: "#ffffff"）
  envMapIntensity: number;  // 環境マップの強度
};

/** 虹色スペクトルの光線 */
type SpectrumRay = {
  origin: Point3D;
  direction: Point3D;
  color: string; // "#ff0000" 〜 "#7f00ff" のスペクトル色
};

/** レンダラーの状態 */
type RendererState = {
  isInitialized: boolean;
  fps: number;
  prismVisible: boolean;
};
```

### コンポーネント階層

```
<PrismCanvas>
  ├── <canvas> (Three.js WebGL レンダラー)
  └── <WebGLFallback /> (WebGL 非対応時)
```

### 主要関数

```typescript
/** Three.js シーンの初期化 */
function initPrismScene(canvas: HTMLCanvasElement): PrismScene;

/** 指先座標からプリズムジオメトリを生成 */
function createPrismGeometry(params: PrismGeometryParams): THREE.BufferGeometry;

/** プリズムマテリアルの生成 */
function createPrismMaterial(params: PrismMaterialParams): THREE.Material;

/** 正規化座標 (0〜1) を 3D ワールド座標に変換 */
function normalizedToWorld(
  landmark: { x: number; y: number; z: number },
  viewportWidth: number,
  viewportHeight: number
): Point3D;

/** スペクトル光線の計算 */
function calculateSpectrumRays(
  prismVertices: [Point3D, Point3D, Point3D],
  lightDirection: Point3D
): SpectrumRay[];

/** フレーム更新（毎フレーム呼び出し） */
function updatePrism(
  scene: PrismScene,
  fingertips: FingertipData
): void;

/** シーンのクリーンアップ */
function disposePrismScene(scene: PrismScene): void;
```

## 受け入れ基準

1. 指先 3 点の位置に三角柱のプリズムがリアルタイムで描画される
2. プリズムが半透明のガラス質に見え、光の反射・屈折が表現されている
3. プリズムから虹色の光が射出されるエフェクトが表示される
4. 指を動かすとプリズムの形状がスムーズに追従する（遅延 < 50ms）
5. カメラ映像が背景として表示され、その上にプリズムが重なっている
6. 60fps で安定して動作する

## 実装メモ

- Three.js の `MeshPhysicalMaterial` を使用して PBR ベースのガラス質表現を行う
- 虹色エフェクトはカスタムシェーダー（フレネル効果 + 色収差）で実現を検討
- `requestAnimationFrame` で描画ループを駆動
- ジオメトリは毎フレーム生成せず、頂点バッファの更新で対応（パフォーマンス最適化）

## 未解決事項

- [ ] 虹色エフェクトの実装方法（カスタムシェーダー vs ポストプロセッシング vs パーティクル）
- [ ] 環境マップの使用有無（リアルな反射 vs パフォーマンス）
- [ ] プリズムの奥行きの算出方法（固定値 vs 指の z 座標連動）
