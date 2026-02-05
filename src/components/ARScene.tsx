'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { startCamera, stopCamera, type FingertipData } from '@/lib/camera';
import {
  initHandDetector,
  detectHand,
  smoothLandmarks,
} from '@/lib/hand-detector';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import {
  detectGesture,
  mapGestureToPrism,
  type GestureState,
} from '@/lib/gesture-engine';
import {
  initPrismScene,
  updatePrism,
  renderPrism,
  resizePrismScene,
  disposePrismScene,
  type PrismScene,
} from '@/lib/prism-renderer';
import HUD from './HUD';
import styles from './ARScene.module.css';

type ARScenePhase = 'splash' | 'loading' | 'live' | 'error';

export default function ARScene() {
  const [phase, setPhase] = useState<ARScenePhase>('splash');
  const [error, setError] = useState<string | null>(null);
  const [fps, setFps] = useState(0);
  const [handDetected, setHandDetected] = useState(false);
  const [debugMode, setDebugMode] = useState(false);
  const [gestureState, setGestureState] = useState<GestureState | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraCanvasRef = useRef<HTMLCanvasElement>(null);
  const threeCanvasRef = useRef<HTMLCanvasElement>(null);
  const handDetectorRef = useRef<HandLandmarker | null>(null);
  const prismSceneRef = useRef<PrismScene | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const previousFingertipsRef = useRef<FingertipData | null>(null);
  const previousGestureStateRef = useRef<GestureState | null>(null);
  const fpsCounterRef = useRef({ lastTime: 0, frameCount: 0 });
  // 手が検出されなくなった時刻（フェードアウト用）
  const handLostTimeRef = useRef<number | null>(null);
  const FADE_OUT_DURATION = 1500; // フェードアウト時間（ミリ秒）

  // カメラ映像をcanvasに描画
  const drawCameraFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = cameraCanvasRef.current;
    if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // カメラ映像を描画
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  }, []);
  
  // 前フレームの指先位置を保存（グラデーション用）
  const previousFingertipPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  // 指先の軌跡を保存（2Dキャンバス用）
  const fingertipTrails2DRef = useRef<Map<string, Array<{ x: number; y: number }>>>(new Map());

  // 指先のドットとグラデーションをカメラキャンバスに描画（軌跡に沿った曲線）
  const drawFingertipDots = useCallback((fingertips: FingertipData, fadeOutAlpha: number = 1.0) => {
    // ヘルパー関数: 16進数カラーをRGBに変換
    const hexToRgb = (hex: string): { r: number; g: number; b: number } | null => {
      const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
      return result
        ? {
            r: parseInt(result[1], 16),
            g: parseInt(result[2], 16),
            b: parseInt(result[3], 16),
          }
        : null;
    };
    
    const MAX_TRAIL_LENGTH_2D = 30; // 2D軌跡の最大長
    const canvas = cameraCanvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // より彩度の高い複数色混合の虹色を生成する関数
    const rainbowColor = (t: number): string => {
      // t: 0.0〜1.0で複数の鮮やかな色を混合
      // より多くの色相を通過して、彩度を高く保つ
      const hue = (240 - t * 180) % 360; // 青→シアン→緑→黄→オレンジ→赤→マゼンタ→紫→青
      const saturation = 95 + Math.sin(t * Math.PI * 4) * 5; // 90-100%の間で変動（より鮮やかに）
      const lightness = 55 + Math.sin(t * Math.PI * 2) * 10; // 45-65%の間で変動（よりコントラスト）
      return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
    };
    
    // 指の順序と色位置
    const fingerOrder: Array<keyof typeof fingertips> = ['thumb', 'index', 'middle', 'ring', 'pinky'];
    const fingerColorPositions = {
      thumb: 0.0,   // 青
      index: 0.25,  // 紫
      middle: 0.5,  // ピンク
      ring: 0.75,   // オレンジ
      pinky: 1.0,   // 黄色
    };
    
    // 各指の軌跡を更新
    const allTrails: Array<{ key: string; trail: Array<{ x: number; y: number }>; colorT: number }> = [];
    
    fingerOrder.forEach((key) => {
      const landmark = fingertips[key];
      const x = landmark.x * canvas.width;
      const y = landmark.y * canvas.height;
      
      // フェードアウト中でない場合のみ軌跡を更新
      if (fadeOutAlpha >= 1.0) {
        // 軌跡を更新
        let trail = fingertipTrails2DRef.current.get(key) || [];
        trail.push({ x, y });
        
        // 軌跡が長すぎる場合は古いものを削除
        if (trail.length > MAX_TRAIL_LENGTH_2D) {
          trail = trail.slice(-MAX_TRAIL_LENGTH_2D);
        }
        fingertipTrails2DRef.current.set(key, trail);
        
        // 現在の位置を保存
        previousFingertipPositionsRef.current.set(key, { x, y });
      }
      
      // 既存の軌跡を取得（フェードアウト中も使用）
      const trail = fingertipTrails2DRef.current.get(key) || [];
      if (trail.length >= 2) {
        allTrails.push({
          key,
          trail,
          colorT: fingerColorPositions[key],
        });
      }
    });
    
    if (allTrails.length < 2) return;
    
    // フェードアウトに応じて軌跡の長さを調整
    const trailLengthMultiplier = fadeOutAlpha;
    const maxTrailLength = Math.floor(MAX_TRAIL_LENGTH_2D * trailLengthMultiplier);
    
    // 5本の指を連続的な虹色カーブとして描画
    // 各指の軌跡を統合して1本の連続したカーブを作成
    const allPoints: Array<{ x: number; y: number; colorT: number }> = [];
    
    allTrails.forEach(({ trail, colorT }) => {
      // フェードアウトに応じて軌跡の長さを制限
      const limitedTrail = trail.slice(-maxTrailLength);
      limitedTrail.forEach((point, i) => {
        const trailT = i / (limitedTrail.length - 1 || 1);
        allPoints.push({
          x: point.x,
          y: point.y,
          colorT: colorT + trailT * 0.05, // 少し色をブレンド
        });
      });
    });
    
    if (allPoints.length < 3) return;
    
    // より滑らかで流動的なカーブパスを作成（Catmull-Romスプライン風）
    ctx.beginPath();
    ctx.moveTo(allPoints[0].x, allPoints[0].y);
    
    // より滑らかなベジェ曲線で接続（制御点を改善）
    for (let i = 0; i < allPoints.length - 1; i++) {
      const current = allPoints[i];
      const next = allPoints[i + 1];
      const prev = i > 0 ? allPoints[i - 1] : current;
      const afterNext = i < allPoints.length - 2 ? allPoints[i + 2] : next;
      
      // Catmull-Romスプライン風の制御点計算（より滑らかに）
      const tension = 0.5;
      const cp1x = current.x + (next.x - prev.x) * tension;
      const cp1y = current.y + (next.y - prev.y) * tension;
      const cp2x = next.x - (afterNext.x - current.x) * tension;
      const cp2y = next.y - (afterNext.y - current.y) * tension;
      
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, next.x, next.y);
    }
    
    // 連続的な虹色グラデーションを作成
    const startPoint = allPoints[0];
    const endPoint = allPoints[allPoints.length - 1];
    const gradient = ctx.createLinearGradient(startPoint.x, startPoint.y, endPoint.x, endPoint.y);
    
    // より多くの色停止点で複数色混合の虹色グラデーション
    const rainbowStops = [
      { t: 0.0, color: rainbowColor(0.0) },     // 青
      { t: 0.125, color: rainbowColor(0.125) }, // シアン
      { t: 0.25, color: rainbowColor(0.25) },   // 緑
      { t: 0.375, color: rainbowColor(0.375) }, // 黄緑
      { t: 0.5, color: rainbowColor(0.5) },      // 黄色
      { t: 0.625, color: rainbowColor(0.625) }, // オレンジ
      { t: 0.75, color: rainbowColor(0.75) },   // 赤
      { t: 0.875, color: rainbowColor(0.875) }, // マゼンタ
      { t: 1.0, color: rainbowColor(1.0) },     // 紫
    ];
    
    // より滑らかで美しいグラデーション（より多くの色停止点で滑らかに）
    const smoothRainbowStops = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const color = rainbowColor(t);
      const baseAlpha = 0.5 + t * 0.5; // 透明度もグラデーション（より明るく、より鮮やかに）
      const alpha = baseAlpha * fadeOutAlpha; // フェードアウト適用
      const rgba = color.replace('hsl', 'hsla').replace(')', `, ${alpha})`);
      smoothRainbowStops.push({ t, rgba });
    }
    
    smoothRainbowStops.forEach(({ t, rgba }) => {
      gradient.addColorStop(t, rgba);
    });
    
    // フェードアウトに応じて線の太さとグローを調整
    const lineWidthMultiplier = Math.pow(fadeOutAlpha, 0.5); // より滑らかな減衰
    const glowMultiplier = fadeOutAlpha;
    
    // 太い1本のグラデーションラインを描画（画像のような柔らかく拡散したエッジ）
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 40 * lineWidthMultiplier; // より太く（画像のようなリボン状）
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    // より強いブラー効果で柔らかく拡散したエッジを実現
    ctx.shadowBlur = 50 * glowMultiplier; // より強いブラー
    ctx.shadowColor = 'rgba(255, 255, 255, 0.8)'; // 白いグロー
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    
    ctx.stroke();
    
    // さらに内側に柔らかいコアを描画（より滑らかな見た目）
    ctx.shadowBlur = 20 * glowMultiplier;
    ctx.lineWidth = 24 * lineWidthMultiplier;
    ctx.stroke();
    
    ctx.shadowBlur = 0; // シャドウをリセット
    
    // 指のポイント（ドット）は描画しない
  }, []);

  // メインループ
  const mainLoop = useCallback(() => {
    const video = videoRef.current;
    const detector = handDetectorRef.current;
    const scene = prismSceneRef.current;

    if (!video || !detector || !scene) {
      animationFrameRef.current = requestAnimationFrame(mainLoop);
      return;
    }

    // カメラ映像を描画
    drawCameraFrame();

    // 手検出
    try {
      const detectionResult = detectHand(detector, video);
      setHandDetected(detectionResult.detected);

      if (detectionResult.detected && detectionResult.fingertips) {
        // 手が検出された場合、フェードアウトタイマーをリセット
        handLostTimeRef.current = null;
        
        // スムージング
        const smoothedFingertips = smoothLandmarks(
          detectionResult.fingertips,
          previousFingertipsRef.current,
          0.7
        );
        previousFingertipsRef.current = smoothedFingertips;
        
        // カメラキャンバスに指先のドットを描画（検出の可視化）
        drawFingertipDots(smoothedFingertips, 1.0);

        // ジェスチャー判定
        const gesture = detectGesture(
          smoothedFingertips,
          previousGestureStateRef.current
        );
        previousGestureStateRef.current = gesture;
        setGestureState(gesture);

        // プリズムパラメータに変換
        const prismParams = mapGestureToPrism(gesture, smoothedFingertips);

        // プリズムを更新
        updatePrism(
          scene,
          prismParams,
          window.innerWidth,
          window.innerHeight,
          smoothedFingertips
        );
        
        // デバッグモード時にログ出力
        if (debugMode) {
          console.log('Prism updated:', {
            position: prismParams.position,
            scale: prismParams.scale,
            vertices: prismParams.triangleVertices,
          });
        }
      } else {
        // 手が検出されていない場合
        const now = performance.now();
        
        // フェードアウト開始時刻を記録（まだ記録されていない場合）
        if (handLostTimeRef.current === null) {
          handLostTimeRef.current = now;
        }
        
        const fadeOutElapsed = now - handLostTimeRef.current;
        const fadeOutProgress = Math.min(fadeOutElapsed / FADE_OUT_DURATION, 1.0);
        
        // プリズムを非表示
        if (scene.prismMesh) {
          scene.prismMesh.visible = false;
        }
        
        // フェードアウト期間中は、既存の軌跡を透明度を下げながら描画
        if (fadeOutProgress < 1.0) {
          // 最後に検出された指先位置を使用してフェードアウト描画
          // イージング関数で滑らかなフェードアウト（ease-out）
          const fadeOutAlpha = 1.0 - Math.pow(fadeOutProgress, 2); // 二次関数で滑らかに
          if (previousFingertipsRef.current) {
            drawFingertipDots(previousFingertipsRef.current, fadeOutAlpha);
          }
          
          // Three.js側もフェードアウト
          updatePrism(
            scene,
            {
              position: { x: 0, y: 0, z: 0 },
              scale: 0.5,
              rotationY: 0,
              lightIntensity: 1.0,
              showSpectrum: false,
              spectrumIntensity: 0,
              triangleVertices: [
                { x: 0.3, y: 0.3, z: 0 },
                { x: 0.5, y: 0.3, z: 0 },
                { x: 0.4, y: 0.5, z: 0 },
              ],
            },
            window.innerWidth,
            window.innerHeight,
            previousFingertipsRef.current || undefined,
            fadeOutAlpha
          );
        } else {
          // フェードアウト完了後、軌跡のキャッシュをクリア
          fingertipTrails2DRef.current.clear();
          previousFingertipPositionsRef.current.clear();
          
          // Three.js側の軌跡もクリア
          if (scene.fingertipTrails) {
            scene.fingertipTrails.clear();
          }
          if (scene.previousFingertipPositions) {
            scene.previousFingertipPositions.clear();
          }
          
          // グラデーションフローもクリア
          scene.gradientFlows.clear();
        }
      }
    } catch (err) {
      console.error('Hand detection error:', err);
    }

    // レンダリング
    renderPrism(scene);

    // FPS計算
    const now = performance.now();
    fpsCounterRef.current.frameCount++;
    if (now - fpsCounterRef.current.lastTime >= 1000) {
      setFps(fpsCounterRef.current.frameCount);
      fpsCounterRef.current.frameCount = 0;
      fpsCounterRef.current.lastTime = now;
    }

    animationFrameRef.current = requestAnimationFrame(mainLoop);
  }, [drawCameraFrame, drawFingertipDots]);

  // 初期化
  useEffect(() => {
    let cameraStream: MediaStream | null = null;
    let resizeHandler: (() => void) | null = null;

    const initialize = async () => {
      try {
        setPhase('loading');

        // カメラ開始
        console.log('Starting camera...');
        const cameraState = await startCamera();
        if (cameraState.status !== 'active') {
          throw new Error(
            cameraState.status === 'denied'
              ? 'カメラへのアクセスが拒否されました'
              : `カメラエラー: ${cameraState.status === 'error' ? cameraState.message : '不明なエラー'}`
          );
        }
        cameraStream = cameraState.stream;
        console.log('Camera started');

        // video要素がマウントされるまで待つ（最大1秒）
        let video = videoRef.current;
        let retries = 0;
        while (!video && retries < 10) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          video = videoRef.current;
          retries++;
        }
        if (!video) {
          throw new Error('Video要素が見つかりません。ページの読み込みを待ってから再試行してください。');
        }
        console.log('Video element found');

        // video要素にストリームを設定
        video.srcObject = cameraStream;

        // メタデータの読み込みを待つ（タイムアウト付き）
        await Promise.race([
          new Promise<void>((resolve, reject) => {
            const cleanup = () => {
              video.removeEventListener('loadedmetadata', onLoadedMetadata);
              video.removeEventListener('error', onError);
            };
            const onLoadedMetadata = () => {
              cleanup();
              resolve();
            };
            const onError = () => {
              cleanup();
              reject(new Error('Video要素の読み込みに失敗しました'));
            };
            video.addEventListener('loadedmetadata', onLoadedMetadata);
            video.addEventListener('error', onError);

            // 既に読み込まれている場合
            if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
              cleanup();
              resolve();
            }
          }),
          new Promise<void>((_, reject) =>
            setTimeout(() => reject(new Error('Videoメタデータの読み込みがタイムアウトしました（5秒）')), 5000)
          ),
        ]);

        await video.play();
        console.log('Video playing');

        // カメラキャンバスのサイズ設定（videoWidth/Heightが0の場合も対応）
        let cameraCanvas = cameraCanvasRef.current;
        if (!cameraCanvas) {
          // 少し待ってから再試行
          await new Promise((resolve) => setTimeout(resolve, 100));
          cameraCanvas = cameraCanvasRef.current;
        }
        if (cameraCanvas) {
          // videoWidth/Heightが0の場合は、ストリームの設定から取得を試みる
          const track = cameraStream.getVideoTracks()[0];
          const settings = track?.getSettings();
          const videoWidth = video.videoWidth || settings?.width || 640;
          const videoHeight = video.videoHeight || settings?.height || 480;
          
          cameraCanvas.width = videoWidth;
          cameraCanvas.height = videoHeight;
          console.log(`Canvas size: ${videoWidth}x${videoHeight}`);
        }

        // MediaPipe Hands初期化（タイムアウト付き）
        console.log('Initializing MediaPipe Hands...');
        const detector = await Promise.race([
          initHandDetector(),
          new Promise<HandLandmarker>((_, reject) =>
            setTimeout(() => reject(new Error('MediaPipe Handsの初期化がタイムアウトしました（30秒）')), 30000)
          ),
        ]);
        handDetectorRef.current = detector;
        console.log('MediaPipe Hands initialized');

        // Three.jsシーン初期化
        let threeCanvas = threeCanvasRef.current;
        let canvasRetries = 0;
        while (!threeCanvas && canvasRetries < 10) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          threeCanvas = threeCanvasRef.current;
          canvasRetries++;
        }
        if (!threeCanvas) {
          throw new Error('Three.jsキャンバスが見つかりません。ページの読み込みを待ってから再試行してください。');
        }
        console.log('Three.js canvas found');

        // キャンバスのサイズを設定
        threeCanvas.width = window.innerWidth;
        threeCanvas.height = window.innerHeight;
        threeCanvas.style.width = '100%';
        threeCanvas.style.height = '100%';

        console.log('Initializing Three.js scene...');
        const scene = initPrismScene(threeCanvas);
        prismSceneRef.current = scene;
        console.log('Three.js scene initialized');

        // リサイズハンドラー
        resizeHandler = () => {
          const canvas = cameraCanvasRef.current;
          const threeCanvas = threeCanvasRef.current;
          const scene = prismSceneRef.current;

          if (canvas && video && video.videoWidth > 0 && video.videoHeight > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }

          if (threeCanvas) {
            threeCanvas.width = window.innerWidth;
            threeCanvas.height = window.innerHeight;
          }

          if (threeCanvas && scene) {
            resizePrismScene(scene, window.innerWidth, window.innerHeight);
          }
        };

        window.addEventListener('resize', resizeHandler);

        setPhase('live');
        console.log('Starting main loop...');
        mainLoop();
      } catch (err) {
        console.error('Initialization error:', err);
        setError(err instanceof Error ? err.message : 'Unknown error');
        setPhase('error');
      }
    };

    initialize();

    return () => {
      if (cameraStream) {
        stopCamera(cameraStream);
      }
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (prismSceneRef.current) {
        disposePrismScene(prismSceneRef.current);
      }
      if (resizeHandler) {
        window.removeEventListener('resize', resizeHandler);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // mainLoopを依存配列から削除

  // デバッグモードのトグル
  const toggleDebugMode = useCallback(() => {
    setDebugMode((prev) => !prev);
  }, []);

  // video要素は常にレンダリング（useEffectで使用するため、非表示）
  const hiddenVideo = (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      style={{ display: 'none' }}
    />
  );

  if (phase === 'splash' || phase === 'loading') {
    return (
      <>
        {hiddenVideo}
        {/* canvas要素も非表示でレンダリング（ref設定のため） */}
        <canvas
          ref={cameraCanvasRef}
          className={styles.cameraLayer}
          style={{ display: 'none', zIndex: 0 }}
        />
        <canvas
          ref={threeCanvasRef}
          className={styles.threeLayer}
          style={{ display: 'none', zIndex: 10 }}
        />
        <div className={styles.splash}>
          <div className={styles.splashContent}>
            <div className={styles.splashIcon}>◇◇◇</div>
            <div className={styles.splashTitle}>finger-prism</div>
            <div className={styles.splashMessage}>
              {phase === 'loading' ? 'カメラを準備しています...' : '読み込み中...'}
            </div>
          </div>
        </div>
      </>
    );
  }

  if (phase === 'error') {
    return (
      <>
        {hiddenVideo}
        <div className={styles.error}>
          <div className={styles.errorContent}>
            <div className={styles.errorTitle}>エラー</div>
            <div className={styles.errorMessage}>{error}</div>
            {error?.includes('使用中') && (
              <div style={{ marginTop: '16px', fontSize: '14px', opacity: 0.8 }}>
                <p>解決方法：</p>
                <ul style={{ textAlign: 'left', marginTop: '8px', paddingLeft: '20px' }}>
                  <li>他のアプリケーション（Zoom、Teams、Skypeなど）でカメラを使用している場合は閉じてください</li>
                  <li>ブラウザの他のタブでカメラを使用している場合は閉じてください</li>
                  <li>ページをリロード（F5）して再試行してください</li>
                </ul>
              </div>
            )}
            <button
              onClick={() => window.location.reload()}
              style={{
                marginTop: '20px',
                padding: '10px 20px',
                backgroundColor: '#667eea',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
                fontSize: '14px',
                fontWeight: 500,
              }}
            >
              ページをリロード
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {hiddenVideo}
      <div className={styles.arScene} onClick={toggleDebugMode}>
        {/* カメラ映像レイヤー */}
        <canvas
          ref={cameraCanvasRef}
          className={styles.cameraLayer}
          style={{ zIndex: 0 }}
        />

        {/* Three.js 3Dシーンレイヤー */}
        <canvas
          ref={threeCanvasRef}
          className={styles.threeLayer}
          style={{ zIndex: 10 }}
        />

      {/* HUDレイヤー */}
      <HUD
        fps={fps}
        handDetected={handDetected}
        gestureState={gestureState}
        debugMode={debugMode}
      />

      {/* ガイダンスレイヤー */}
      {!handDetected && (
        <div className={styles.guidance}>
          <div className={styles.guidanceIcon}>✋</div>
          <div className={styles.guidanceText}>手をかざしてください</div>
        </div>
      )}

      </div>
    </>
  );
}
