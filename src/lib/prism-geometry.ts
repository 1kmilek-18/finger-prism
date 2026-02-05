import * as THREE from 'three';

/** 3D 空間上の点 */
export type Point3D = {
  x: number;
  y: number;
  z: number;
};

/** プリズムのジオメトリ定義 */
export type PrismGeometryParams = {
  /** 三角形の 3 頂点（指先座標から変換） */
  vertices: [Point3D, Point3D, Point3D];
  /** 三角柱の奥行き */
  depth: number;
};

/** 正規化座標 (0〜1) を 3D ワールド座標に変換 */
export function normalizedToWorld(
  landmark: { x: number; y: number; z: number },
  viewportWidth: number,
  viewportHeight: number
): Point3D {
  // 正規化座標を画面座標に変換（中央が原点、カメラの視点に合わせる）
  // 画面の中央を(0,0)として、画面サイズに比例した座標に変換
  const aspect = viewportWidth / viewportHeight;
  
  // X座標: -aspect 〜 aspect の範囲に変換
  const x = (landmark.x - 0.5) * aspect * 2;
  
  // Y座標: -1 〜 1 の範囲に変換（Y軸を反転）
  const y = (0.5 - landmark.y) * 2;
  
  // Z座標: カメラの前方（負のZ方向）に配置
  // 深度を考慮して、-2 〜 -0.5 の範囲に配置（カメラの視野内に確実に入る）
  const z = -1.5 - landmark.z * 1.5;

  return { x, y, z };
}

/** 指先座標からプリズムジオメトリを生成 */
export function createPrismGeometry(
  params: PrismGeometryParams
): THREE.BufferGeometry {
  const { vertices, depth } = params;

  // 前面の三角形
  const frontVertices = [
    vertices[0].x,
    vertices[0].y,
    vertices[0].z,
    vertices[1].x,
    vertices[1].y,
    vertices[1].z,
    vertices[2].x,
    vertices[2].y,
    vertices[2].z,
  ];

  // 後面の三角形（Z方向にdepthだけ後退）
  const backVertices = [
    vertices[0].x,
    vertices[0].y,
    vertices[0].z - depth,
    vertices[1].x,
    vertices[1].y,
    vertices[1].z - depth,
    vertices[2].x,
    vertices[2].y,
    vertices[2].z - depth,
  ];

  // すべての頂点を結合
  const positions = [
    ...frontVertices,
    ...backVertices,
  ];

  // インデックス（面の定義）
  // 前面: 0, 1, 2
  // 後面: 3, 4, 5
  // 側面1: 0, 3, 1, 1, 3, 4
  // 側面2: 1, 4, 2, 2, 4, 5
  // 側面3: 2, 5, 0, 0, 5, 3
  const indices = [
    // 前面
    0, 1, 2,
    // 後面
    3, 5, 4,
    // 側面1
    0, 3, 1, 1, 3, 4,
    // 側面2
    1, 4, 2, 2, 4, 5,
    // 側面3
    2, 5, 0, 0, 5, 3,
  ];

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return geometry;
}
