import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'finger-prism',
  description: 'Webカメラで手の指先を検出し、リアルタイムでプリズムを描画するAR風Webアプリ',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
