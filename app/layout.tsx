import type { Metadata, Viewport } from "next";

import { LocaleProvider } from "@/app/locale-provider";
import { ThemeProvider } from "@/app/theme-provider";
import { translations } from "@/app/translations";
import { getRequestLocale, getRequestTheme } from "@/lib/request-locale";

import "./globals.css";

const SITE_URL = "https://diff.hoshinoshion.com";

const sharingByLocale = {
  en: {
    imageAlt: "At Hand: Text A and Text B side by side",
    openGraphLocale: "en_US",
  },
  "zh-CN": {
    imageAlt: "手边：文本 A 和文本 B 并排",
    openGraphLocale: "zh_CN",
  },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f8f7" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1e20" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const { title, description } = translations[locale];
  const { imageAlt, openGraphLocale } = sharingByLocale[locale];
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
  const { title, description } = translations[locale];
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
    <html lang={locale} data-theme={theme ?? undefined}>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
          }}
        />
        <LocaleProvider initialLocale={locale}>
          <ThemeProvider initialTheme={theme}>{children}</ThemeProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
