#!/bin/bash
# PlaywrightのChromiumを実行するために必要な依存ライブラリをインストール

echo "依存ライブラリをインストールしています..."

sudo apt-get update && \
sudo apt-get install -y \
  libnss3 \
  libnspr4 \
  libatk1.0-0t64 \
  libatk-bridge2.0-0t64 \
  libcups2t64 \
  libdrm2 \
  libxkbcommon0 \
  libxcomposite1 \
  libxdamage1 \
  libxfixes3 \
  libxrandr2 \
  libgbm1 \
  libasound2t64

if [ $? -eq 0 ]; then
  echo "依存ライブラリのインストールが完了しました！"
  echo "E2Eテストを実行できます: npm run test:e2e"
else
  echo "エラー: 依存ライブラリのインストールに失敗しました"
  exit 1
fi
