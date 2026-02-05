/** MediaPipe のランドマーク 1 点 */
export type Landmark = {
  x: number; // 0.0〜1.0（画像幅に対する比率）
  y: number; // 0.0〜1.0（画像高さに対する比率）
  z: number; // 深度（カメラからの相対距離）
};

/** 指先 5 点の検出結果 */
export type FingertipData = {
  thumb: Landmark; // ランドマーク #4
  index: Landmark; // ランドマーク #8
  middle: Landmark; // ランドマーク #12
  ring: Landmark; // ランドマーク #16
  pinky: Landmark; // ランドマーク #20
};

/** カメラの状態 */
export type CameraState =
  | { status: 'idle' }
  | { status: 'requesting' }
  | { status: 'active'; stream: MediaStream }
  | { status: 'denied' }
  | { status: 'error'; message: string };

/** カメラストリームの取得 */
export async function startCamera(
  constraints?: MediaStreamConstraints
): Promise<CameraState> {
  try {
    const defaultConstraints: MediaStreamConstraints = {
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: 'user',
      },
      audio: false,
    };

    const stream = await navigator.mediaDevices.getUserMedia(
      constraints || defaultConstraints
    );

    return { status: 'active', stream };
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        return { status: 'denied' };
      }
      
      // より分かりやすいエラーメッセージに変換
      let errorMessage = error.message;
      if (error.name === 'NotReadableError' || error.message.includes('Device in use')) {
        errorMessage = 'カメラが他のアプリケーションで使用中です。他のアプリを閉じてから再試行してください。';
      } else if (error.name === 'NotFoundError' || error.message.includes('no device')) {
        errorMessage = 'カメラが見つかりません。カメラが接続されているか確認してください。';
      } else if (error.name === 'OverconstrainedError') {
        errorMessage = 'カメラの設定が対応していません。別のカメラを試してください。';
      }
      
      return { status: 'error', message: errorMessage };
    }
    return { status: 'error', message: '不明なエラーが発生しました' };
  }
}

/** カメラストリームの停止 */
export function stopCamera(stream: MediaStream): void {
  stream.getTracks().forEach((track) => {
    track.stop();
  });
}
