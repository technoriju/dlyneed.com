import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "ShopMate – Quality Products, Best Prices in India", template: "%s | ShopMate" },
  description: "Shop quality electronics, fashion, home essentials, beauty, and sports at ShopMate with fast India delivery.",
  alternates: {
    canonical: "./",
    languages: {
      "en-IN": "/",
    },
  },
  openGraph: {
    title: "ShopMate – Quality Products, Best Prices in India",
    description: "Shop quality electronics, fashion, home essentials, beauty, and sports at ShopMate with fast India delivery.",
    url: SITE_URL,
    siteName: "ShopMate",
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ShopMate – Quality Products, Best Prices in India",
    description: "Shop quality electronics, fashion, home essentials, beauty, and sports at ShopMate with fast India delivery.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={jakarta.variable}>
      <body className="flex min-h-dvh flex-col">
        {/* Storefront chrome lives in app/(store)/layout.tsx; the admin console has its own */}
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
