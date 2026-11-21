import type { Metadata, Viewport } from 'next';
import { Manrope, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-manrope',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Пайетка Студия — Генератор макетов для вышивки пайетками',
  description:
    'Интерактивный редактор схем и расчёта материалов для вышивки и инкрустации пайетками (Opaline, Satinati, Metallizzati) в масштабе 1:1.',
  openGraph: {
    title: 'Пайетка Студия — Генератор макетов для вышивки пайетками',
    description:
      'Интерактивный редактор схем и расчёта материалов для вышивки и инкрустации пайетками (Opaline, Satinati, Metallizzati) в масштабе 1:1.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Пайетка Студия — Генератор макетов для вышивки пайетками',
    description:
      'Интерактивный редактор схем и расчёта материалов для вышивки и инкрустации пайетками.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#111318',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ru" className={`${manrope.variable} ${jetbrainsMono.variable}`}>
      <body className="antialiased selection:bg-[#E2B86B]/30 selection:text-white" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
