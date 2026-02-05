import type { Metadata } from "next";
import { VT323 } from "next/font/google";
import "./globals.css";

const vt323 = VT323({ weight: "400", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Hybrid Lab Monitor",
  description: "Real-time telemetry for Mac mini and Lenovo nodes"
};

export default function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${vt323.className} scanlines relative overflow-x-hidden`}>
        {children}
      </body>
    </html>
  );
}
