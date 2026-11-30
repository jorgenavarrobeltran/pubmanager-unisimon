import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Evita bloqueos/corrupción de archivos .sst cuando el proyecto reside dentro de una carpeta sincronizada por OneDrive
    turbopackFileSystemCacheForDev: false,
  },
};

export default nextConfig;
