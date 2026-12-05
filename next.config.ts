import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  experimental: {
    // Evita bloqueos/corrupción de archivos .sst cuando el proyecto reside dentro de una carpeta sincronizada por OneDrive
    turbopackFileSystemCacheForDev: false,
    // Optimiza imports de paquetes tipo barril (Vercel react-best-practices: bundle-barrel-imports)
    optimizePackageImports: ["lucide-react", "recharts", "@juanarenas31/metrik-ui"],
  },
};

export default nextConfig;
