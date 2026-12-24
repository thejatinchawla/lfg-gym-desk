import type { Metadata, Viewport } from "next";
import "./globals.css";
import CheckInToastProvider from "./check-in-toast";

export const metadata: Metadata = {
  title: "LFG · Front desk",
  description:
    "Lucky’s Fitness Gym member desk, attendance and reader simulator.",
  icons: {
    icon: "/lfg-mark.webp",
    apple: { url: "/lfg-app-192.png", sizes: "192x192", type: "image/png" },
  },
};

export const viewport: Viewport = {
  themeColor: "#f5f6f3",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><CheckInToastProvider>{children}</CheckInToastProvider></body>
    </html>
  );
}
