import type { Metadata } from "next";
import { Viewport } from "next";
import { Puritan } from 'next/font/google';
import "./globals.css";

const puritan = Puritan({ 
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-puritan'
});

export const metadata: Metadata = {
  title: "NCL IT | Desenvolvimento de Software e Gestão de TI",
  description: "Desenvolvimento de software sob medida, integrações, consultoria TOTVS, gestão de infraestrutura e suporte técnico.",
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#211232',
};


export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="pt-BR" className={puritan.variable}>
      <body>
        {children}
      </body>
    </html>
  );
}