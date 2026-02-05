# SPEC-001: カメラ入力・指先検出

| 項目       | 値                              |
| ---------- | ------------------------------- |
| ステータス | `draft`                         |
| 作成日     | 2026-02-05                      |
| 更新日     | 2026-02-05                      |
| 実装先     | `src/lib/camera.ts`, `src/lib/hand-detector.ts`, `src/components/CameraView.tsx` |
| テスト     | `tests/unit/camera.test.ts`, `tests/unit/hand-detector.test.ts` |

## 概要

Web カメラの映像ストリームを取得し、MediaPipe Hands を用いて手のランドマーク（特に指先 5 点）をリアルタイム検出する。検出結果は正規化された座標として後続のプリズム描画エンジンに渡す。

## 背景・動機

プリズム描画の入力となる指先座標を安定的に取得することが、アプリケーション全体の根幹となる。ブラウザ内で完結する手検出により、サーバー通信の遅延なく低レイテンシーの検出を実現する。

## 要件

### 機能要件

- [ ] FR-1: ブラウザの `getUserMedia` API を使用して Web カメラの映像ストリームを取得する
- [ ] FR-2: カメラへのアクセス許可を求めるダイアログを表示し、拒否された場合はフォールバック UI を表示する
- [ ] FR-3: MediaPipe Hands を初期化し、映像フレームごとに手のランドマーク検出を実行する
- [ ] FR-4: 検出された 21 個のランドマークから指先 5 点（親指: #4, 人差し指: #8, 中指: #12, 薬指: #16, 小指: #20）を抽出する
- [ ] FR-5: 指先座標を正規化座標（0.0〜1.0）で出力する
- [ ] FR-6: 手が検出されない場合は「手をかざしてください」のガイダンスを表示する
- [ ] FR-7: カメラ映像をリアルタイムで画面に表示する（背景レイヤー）

### 非機能要件

- [ ] NFR-1: 検出のフレームレートは 30fps 以上を維持する
- [ ] NFR-2: カメラ映像の解像度は 640x480 以上とする
- [ ] NFR-3: MediaPipe モデルのロード時間は 3 秒以内とする（ローディングインジケータを表示）
- [ ] NFR-4: 片手のみを検出対象とする（最大 1 手）
- [ ] NFR-5: ランドマーク座標のちらつきを低減するため、座標にスムージング処理（EMA フィルタ）を適用する

## インターフェース設計

### データモデル

```typescript
/** MediaPipe のランドマーク 1 点 */
type Landmark = {
  x: number; // 0.0〜1.0（画像幅に対する比率）
  y: number; // 0.0〜1.0（画像高さに対する比率）
  z: number; // 深度（カメラからの相対距離）
};

/** 指先 5 点の検出結果 */
type FingertipData = {
  thumb: Landmark;    // ランドマーク #4
  index: Landmark;    // ランドマーク #8
  middle: Landmark;   // ランドマーク #12
  ring: Landmark;     // ランドマーク #16
  pinky: Landmark;    // ランドマーク #20
};

/** 手検出の結果 */
type HandDetectionResult = {
  detected: boolean;
  fingertips: FingertipData | null;
  confidence: number; // 0.0〜1.0
  timestamp: number;  // performance.now()
};

/** カメラの状態 */
type CameraState =
  | { status: "idle" }
  | { status: "requesting" }
  | { status: "active"; stream: MediaStream }
  | { status: "denied" }
  | { status: "error"; message: string };
```

### コンポーネント階層

```
<CameraView>
  ├── <video> (カメラ映像、非表示)
  ├── <canvas> (映像描画 + デバッグ用ランドマーク表示)
  ├── <LoadingOverlay /> (モデルロード中)
  └── <GuidanceOverlay /> (手未検出時)
```

### 主要関数

```typescript
/** カメラストリームの取得 */
function startCamera(constraints?: MediaStreamConstraints): Promise<CameraState>;

/** カメラストリームの停止 */
function stopCamera(stream: MediaStream): void;

/** MediaPipe Hands の初期化 */
function initHandDetector(): Promise<HandDetector>;

/** 1 フレームの検出実行 */
function detectHand(
  detector: HandDetector,
  videoElement: HTMLVideoElement
): Promise<HandDetectionResult>;

/** 座標のスムージング (Exponential Moving Average) */
function smoothLandmarks(
  current: FingertipData,
  previous: FingertipData | null,
  alpha: number // スムージング係数 (0.0〜1.0, 推奨: 0.7)
): FingertipData;
```

## 受け入れ基準

1. ブラウザでカメラへのアクセスを許可すると、カメラ映像が画面に表示される
2. 手をカメラにかざすと、5 つの指先位置がリアルタイムで検出される
3. デバッグモードで指先位置にドットが表示される
4. 手がフレーム外に出ると「手をかざしてください」のガイダンスが表示される
5. カメラアクセスを拒否した場合、適切なエラーメッセージが表示される
6. 検出フレームレートが 30fps 以上を維持している（Performance API で計測）

## 実装メモ

- MediaPipe Hands は `@mediapipe/tasks-vision` パッケージ（Apache-2.0、無料）の `HandLandmarker` を使用する
- WASM バイナリ・モデルファイルは Google 提供の CDN (jsdelivr) から無料でロードする（バンドルサイズ削減）
- すべての推論処理はブラウザ内（WASM/WebGL）で完結し、外部サーバーへの通信は不要
- `requestAnimationFrame` ループ内で検出を実行する

## 未解決事項

- [ ] デバッグモードの ON/OFF 切り替え方法（URL パラメータ or UI トグル）
