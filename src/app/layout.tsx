import type { Metadata, Viewport } from "next";
import "@juanarenas31/metrik-ui/tokens.css";
import "./metrik-tailwind.css";
import "./globals.css";
import AppShell from "@/components/AppShell";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#063B27",
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  title: "PubManager — Universidad Simón Bolívar",
  description:
    "Sistema de gestión editorial de la Universidad Simón Bolívar. Gestión de revistas científicas, libros, capítulos, certificados e informes.",
  appleWebApp: {
    capable: true,
    title: "PubManager",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="light" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Hanken+Grotesk:ital,wght@0,400..700;1,400&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
