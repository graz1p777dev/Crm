import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // standalone: нужен для Docker-деплоя (frontend/Dockerfile копирует .next/standalone).
  // На Vercel не мешает — Vercel использует собственный output.
  output: "standalone",
};

export default nextConfig;
