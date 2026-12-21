import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Content-Type", value: "application/javascript; charset=utf-8" }, { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }]
  },
  // Development only: lets a phone on the same network load dev assets (`npm run dev:phone` sets this).
  allowedDevOrigins: process.env.LOCKED75_DEV_ORIGINS ? process.env.LOCKED75_DEV_ORIGINS.split(",") : [],
}

export default nextConfig
