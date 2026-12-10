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
  title: "SIGED — Universidad Simón Bolívar",
  description:
    "Sistema de Gestión Editorial de Libros y Revistas Científicas de la Universidad Simón Bolívar. Departamento de Publicaciones.",
  appleWebApp: {
    capable: true,
    title: "SIGED",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
};

const SIGED_THEME_BOOT_SCRIPT = `(function(){try{var p=localStorage.getItem('siged-theme-preference');var t=p==='dark'?'dark':'light';localStorage.setItem('metrik-theme',t);var d=document.documentElement;d.classList.toggle('dark',t==='dark');d.classList.toggle('light',t==='light');d.style.colorScheme=t;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="light" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SIGED_THEME_BOOT_SCRIPT }} />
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
