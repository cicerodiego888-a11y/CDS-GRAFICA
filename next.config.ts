import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["172.27.224.1", "127.0.0.1", "localhost", "192.168.0.14"],
  // Prepara empacote/serviço Windows; o runner usa `next start` por padrão (pnpm-friendly)
  // e pode optar por standalone via CDS_SERVER_MODE=standalone.
  output: "standalone",
};

export default nextConfig;
