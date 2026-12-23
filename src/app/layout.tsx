import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Malayalam, Noto_Sans_Tamil } from "next/font/google";
import PwaServiceWorker from "@/components/PwaServiceWorker";
import WelcomeLoader from "@/components/WelcomeLoader";
import "katex/dist/katex.min.css";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const notoMalayalam = Noto_Sans_Malayalam({
  subsets: ["malayalam", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-malayalam",
  display: "swap",
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ["tamil", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-tamil",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0F172A",
};

export const metadata: Metadata = {
  title: "ParikshaPro — Exam Authoring & Mock Test Workspace",
  description:
    "Question paper authoring, white-label A4 & OMR print studio, and online mock test workspace for Kerala coaching centers.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ParikshaPro",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ml"
      suppressHydrationWarning
      className={`${inter.variable} ${notoMalayalam.variable} ${notoTamil.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem('parikshapro_theme_v1')==='dark'){document.documentElement.classList.add('dark');}if(sessionStorage.getItem('parikshapro_splash_seen')==='1'){document.documentElement.setAttribute('data-splash-seen','1');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 selection:bg-[#2563EB]/15 selection:text-[#0F172A] dark:selection:text-slate-100">
        <WelcomeLoader />
        <PwaServiceWorker />
        {children}
      </body>
    </html>
  );
}
