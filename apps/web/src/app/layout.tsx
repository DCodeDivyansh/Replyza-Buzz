import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Anton, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/auth-context";
import { SiteVisitTracker } from "@/components/analytics/site-visit-tracker";

const anton = Anton({
  variable: "--font-anton",
  subsets: ["latin"],
  weight: "400",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const plusJakartaDisplay = Plus_Jakarta_Sans({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ||
      process.env.FRONTEND_URL ||
      "https://replyza.buzz"
  ),
  title: "Replyza Buzz — Instagram Comment-to-DM & Product Automation",
  description:
    "Turn Instagram comments into trackable product DMs. Automated public replies, interactive buttons, and multi-product link delivery via official Meta APIs.",
  icons: {
    icon: [
      { url: "/icon.png", type: "image/png", sizes: "512x512" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "Replyza Buzz — Instagram Comment-to-DM & Product Automation",
    description:
      "Turn Instagram comments into trackable product DMs. Automated public replies, interactive buttons, and multi-product link delivery via official Meta APIs.",
    images: [{ url: "/logo.png", width: 1024, height: 1024, alt: "Replyza Buzz" }],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${anton.variable} ${plusJakartaDisplay.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable} h-full antialiased scroll-smooth`}
    >
      <body className="min-h-full flex flex-col bg-[#F7F1EC] font-sans text-[#161413] selection:bg-[#E1306C]/15 selection:text-[#161413]">
        <AuthProvider>
          <Suspense fallback={null}>
            <SiteVisitTracker />
          </Suspense>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
