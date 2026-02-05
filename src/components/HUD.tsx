'use client';

import styles from './HUD.module.css';
import type { GestureState } from '@/lib/gesture-engine';

type HUDProps = {
  fps: number;
  handDetected: boolean;
  gestureState: GestureState | null;
  debugMode: boolean;
};

export default function HUD({
  fps,
  handDetected,
  gestureState,
  debugMode,
}: HUDProps) {
  return (
    <div className={styles.hud}>
      {/* 左上: ロゴ */}
      <div className={styles.logo}>
        <span className={styles.logoIcon}>◇</span>
        <span className={styles.logoText}>finger-prism</span>
      </div>

      {/* 右上: FPS（デバッグモード時のみ） */}
      {debugMode && (
        <div className={styles.fps}>
          {Math.round(fps)}fps
        </div>
      )}

      {/* デバッグ情報 */}
      {debugMode && gestureState && (
        <div className={styles.debugInfo}>
          <div>開閉度: {gestureState.openness.toFixed(2)}</div>
          <div>ピンチ: {gestureState.isPinching ? 'ON' : 'OFF'}</div>
          <div>回転: {gestureState.rotation.toFixed(1)}°</div>
          <div>速度: {gestureState.velocity.toFixed(3)}</div>
        </div>
      )}
    </div>
  );
}
