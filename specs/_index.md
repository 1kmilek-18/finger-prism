# finger-prism 仕様一覧

> このファイルは全仕様のステータスを俯瞰するためのインデックスです。
> 仕様を追加・更新したら必ずここも更新してください。

## ステータス凡例

| ステータス       | 意味                         |
| ---------------- | ---------------------------- |
| `draft`          | 下書き。議論・修正が必要     |
| `review`         | レビュー待ち                 |
| `approved`       | 承認済み。実装可能           |
| `implementing`   | 実装中                       |
| `done`           | 実装・テスト完了             |

## 仕様一覧

| ID       | タイトル                 | ステータス | 実装先                                     |
| -------- | ------------------------ | ---------- | ------------------------------------------ |
| SPEC-000 | プロジェクト概要         | `draft`    | -                                          |
| SPEC-001 | カメラ入力・指先検出     | `draft`    | `src/lib/camera.ts`, `src/lib/hand-detector.ts` |
| SPEC-002 | プリズム描画エンジン     | `draft`    | `src/lib/prism-geometry.ts`, `src/lib/prism-renderer.ts` |
| SPEC-003 | ジェスチャー操作マッピング | `draft`  | `src/lib/gesture-engine.ts`                |
| SPEC-004 | AR 風 UI レイヤー          | `draft`  | `src/components/ARScene.tsx`, `src/components/HUD.tsx` |
| SPEC-010 | **要求仕様書（統合）**     | `draft`  | -（横断ドキュメント）                      |
