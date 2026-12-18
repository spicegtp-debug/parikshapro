import type { Metadata, Viewport } from "next";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0F172A",
};

export const metadata: Metadata = {
  title: "ParikshaPro Owner Console",
  description:
    "Private administration console for academy license keys, payments, and support requests.",
  manifest: "/manifest-owner.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "PP Owner",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
};

export default function OwnerConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 antialiased">
      {children}
    </div>
  );
}
