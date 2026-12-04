import type { Metadata } from 'next';
import { Geist_Mono } from 'next/font/google';
import './globals.css';

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'ULTRON-OS // Autonomous Revenue Factory',
  description:
    'Interactive sci-fi pixel-art space dungeon command center controlling B2B BaySight outreach, Printify POD commerce, and viral clip pipelines.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistMono.variable} h-full antialiased`}>
      <body className="w-screen h-screen overflow-hidden bg-[#050a05] text-[#d8ffd8]">
        {children}
      </body>
    </html>
  );
}
