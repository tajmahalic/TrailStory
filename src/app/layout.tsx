import type { Metadata, Viewport } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const sans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const display = Fraunces({ variable: "--font-display", subsets: ["latin"], axes: ["opsz"] });

export const metadata: Metadata = {
  title: "TrailStory — journeys rebuilt from your photos",
  description:
    "Drop in your travel photos and TrailStory reconstructs the journey on a 3D globe using their GPS, time and camera metadata.",
};

export const viewport: Viewport = {
  themeColor: "#07080e",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body className={`${sans.variable} ${mono.variable} ${display.variable} antialiased`}>{children}</body>
    </html>
  );
}
