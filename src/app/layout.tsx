import type { Metadata, Viewport } from "next";
import { Cairo, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { CloudSyncBridge } from "@/components/CloudSyncBridge";
import { NativeAndroidBridge } from "@/components/NativeAndroidBridge";
import { AuthProvider } from "@/store/useAuthStore";
import { GameProvider } from "@/store/useGameStore";
import { InboxProvider } from "@/store/useInboxStore";
import { LanguageProvider } from "@/store/useLanguageStore";
import { StudyHubProvider } from "@/store/useStudyHubStore";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const cairo = Cairo({
  variable: "--font-cairo",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Levelia Focus — Gamified Daily Organizer & Study OS",
  description:
    "Level up your focus, keep your streaks alive, unlock Season Crates, sync across devices, and conquer live leaderboards in Levelia Focus.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Levelia Focus",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#060913",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${cairo.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="min-h-screen bg-[#060913] font-sans text-slate-100 antialiased selection:bg-sky-500/30 selection:text-sky-100">
        <LanguageProvider>
          <AuthProvider>
            <GameProvider>
              <StudyHubProvider>
                <InboxProvider>
                  <NativeAndroidBridge />
                  <CloudSyncBridge />
                  {children}
                </InboxProvider>
              </StudyHubProvider>
            </GameProvider>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
