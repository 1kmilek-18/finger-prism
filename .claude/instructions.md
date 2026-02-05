# finger-prism プロジェクト規約

## 仕様駆動ワークフロー

このプロジェクトでは **仕様 → 実装 → テスト** の順序で開発を進める。

### 原則

1. **仕様が先、コードは後** — 新機能・変更は必ず `specs/` に仕様を書いてから実装する
2. **仕様とコードの対応を明示** — 仕様ファイルの `実装先` `テスト` 欄を常に最新に保つ
3. **仕様インデックスを更新** — 仕様を追加・ステータス変更したら `specs/_index.md` を更新する

### 仕様ライフサイクル

```
draft → review → approved → implementing → done
```

- `draft`: 下書き。自由に議論・修正する
- `review`: レビュー待ち。内容を確認してフィードバックする段階
- `approved`: 承認済み。実装に着手してよい
- `implementing`: 実装中
- `done`: 実装・テスト完了

### 開発手順

1. `specs/_template.md` をコピーして `specs/{番号}-{slug}.md` を作成
2. 仕様を書き、ステータスを `draft` にする
3. レビュー・承認後、ステータスを `approved` に変更
4. 実装を開始したら `implementing` に変更
5. 実装とテストが完了したら `done` に変更
6. `specs/_index.md` のテーブルを更新

## コーディング規約

- **言語**: TypeScript (strict mode)
- **フレームワーク**: Next.js (App Router)
- **テスト**: Vitest
- **パスエイリアス**: `@/*` → `./src/*`

### ファイル配置

```
src/
  app/          # Next.js App Router のページ・レイアウト
  components/   # 共有 UI コンポーネント
  lib/          # ユーティリティ、ヘルパー
  types/        # 型定義
tests/
  unit/         # ユニットテスト
  integration/  # 統合テスト
```

### 命名規則

- ファイル名: `kebab-case.ts` / `PascalCase.tsx`（React コンポーネント）
- 型・インターフェース: `PascalCase`
- 関数・変数: `camelCase`
- 定数: `UPPER_SNAKE_CASE`

## コマンド

| 目的           | コマンド          |
| -------------- | ----------------- |
| 開発サーバー   | `npm run dev`     |
| ビルド         | `npm run build`   |
| テスト実行     | `npm run test`    |
| テスト (CI)    | `npm run test:run`|
| 型チェック     | `npm run typecheck` |
| Lint           | `npm run lint`    |
| フォーマット   | `npm run format`  |
