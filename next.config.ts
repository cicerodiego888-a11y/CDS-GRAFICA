import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["172.27.224.1", "127.0.0.1", "localhost", "192.168.0.14"],
  // Prepara empacote/serviço Windows; o runner usa `next start` por padrão (pnpm-friendly)
  // e pode optar por standalone via CDS_SERVER_MODE=standalone.
  output: "standalone",
  distDir: process.env.CDS_NEXT_DIST_DIR || ".next",
  experimental: {
    // O cache persistente do Turbopack neste disco mecânico gerou arquivos SST
    // de centenas de MB e compilação de rotas em minutos.
    turbopackFileSystemCacheForDev: false,
  },
  webpack: (config, { dev }) => {
    if (dev) config.cache = false;
    return config;
  },
};

export default nextConfig;
