import type { Metadata } from "next";
import { Sora, Source_Sans_3 } from "next/font/google";
import { ENDERECO, previa } from "@/lib/compartilhar";

const sora = Sora({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-sora", display: "swap" });
const sourceSans3 = Source_Sans_3({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-source-sans-3", display: "swap" });

export const metadata: Metadata = { metadataBase: ENDERECO, ...previa("geral") };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className={`${sourceSans3.variable} ${sora.variable}`} style={{ margin: 0 }}>
        {children}
      </body>
    </html>
  );
}
