import type { Metadata, Viewport } from "next";
import { Geist_Mono, Onest, Oswald } from "next/font/google";
import { AuthProvider } from "@/components/AuthProvider";
import { THEME_COLORS, THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const onest = Onest({ variable: "--font-onest", subsets: ["latin", "cyrillic"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
/** Стиснений спортивний шрифт для заголовків і великих чисел. */
const oswald = Oswald({ variable: "--font-oswald", subsets: ["latin", "cyrillic"] });

export const metadata: Metadata = {
  title: "Тріада",
  description: "Присід, жим, тяга: план з пауерліфтингу до змагань, щоденник і AI-тренер",
  appleWebApp: { capable: true, title: "Тріада", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: data-theme виставляє скрипт до гідрації.
    <html lang="uk" className={`${onest.variable} ${geistMono.variable} ${oswald.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <meta name="theme-color" content={THEME_COLORS.dark} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full font-sans">
        <AuthProvider>
          <main className="mx-auto w-full max-w-xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-32">{children}</main>
        </AuthProvider>
      </body>
    </html>
  );
}
