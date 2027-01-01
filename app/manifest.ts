import type { MetadataRoute } from "next"

/** Web app manifest so phones (including iOS 16.4+) install LOCKED75 as a standalone app capable of web push. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LOCKED75",
    short_name: "LOCKED75",
    description: "A private 75-day challenge for your squad.",
    start_url: "/",
    display: "standalone",
    background_color: "#f2f5f6",
    theme_color: "#14191c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
