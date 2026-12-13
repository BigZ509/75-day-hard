import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // Development only: lets a phone on the same network load dev assets (`npm run dev:phone` sets this).
  allowedDevOrigins: process.env.LOCKED75_DEV_ORIGINS ? process.env.LOCKED75_DEV_ORIGINS.split(",") : [],
}

export default nextConfig
