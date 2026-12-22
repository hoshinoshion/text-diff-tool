import type { Metadata, Viewport } from "next";

import { LocaleProvider } from "@/app/locale-provider";
import { ThemeProvider } from "@/app/theme-provider";
import { PALETTE_BAR_COLORS } from "@/lib/palette";
import {
  getRequestLocale,
  getRequestPalette,
  getRequestTheme,
} from "@/lib/request-locale";

import "./globals.css";
import "./themes.css";

const SITE_URL = "https://diff.hoshinoshion.com";

const metadataByLocale = {
  en: {
    title: "At Hand — Compare Two Texts",
    description:
      "Paste two texts and see exactly where they differ, line by line and word by word. Runs entirely in your browser.",
    imageAlt: "Two recipes compared side by side, with each differing word highlighted",
    openGraphLocale: "en_US",
  },
  "zh-CN": {
    title: "手边 · 文本对比",
    description:
      "粘贴两段文本，逐行、逐词标出差异。全部在浏览器本地完成，内容不会上传。",
    imageAlt: "并排对比两份食谱，每个不同的词都被高亮",
    openGraphLocale: "zh_CN",
  },
};

export async function generateViewport(): Promise<Viewport> {
  const { light, dark } = PALETTE_BAR_COLORS[await getRequestPalette()];
  return {
    colorScheme: "light dark",
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: light },
      { media: "(prefers-color-scheme: dark)", color: dark },
    ],
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const { title, description, imageAlt, openGraphLocale } =
    metadataByLocale[locale];
  const image = { url: "/og-image.png", width: 1200, height: 630, alt: imageAlt };

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    applicationName: title,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      url: "/",
      siteName: title,
      title,
      description,
      locale: openGraphLocale,
      alternateLocale: locale === "en" ? ["zh_CN"] : ["en_US"],
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
    icons: {
      icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
      shortcut: "/favicon.svg",
      apple: "/apple-touch-icon.png",
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getRequestLocale();
  const theme = await getRequestTheme();
  const palette = await getRequestPalette();
  const { title, description } = metadataByLocale[locale];
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: title,
    description,
    url: SITE_URL,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    inLanguage: ["en", "zh-CN"],
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };

  return (
    <html lang={locale} data-theme={theme ?? undefined} data-palette={palette}>
      <body>
        <link
          rel="preload"
          href="/fonts/shoubian-serif.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
          }}
        />
        <LocaleProvider initialLocale={locale}>
          <ThemeProvider initialTheme={theme} initialPalette={palette}>
            {children}
          </ThemeProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
