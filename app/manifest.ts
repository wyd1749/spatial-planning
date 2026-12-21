import type { MetadataRoute } from "next"

// Served at /manifest.webmanifest. This is what makes the site installable.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Spatial Planning | City of Mutare",
    short_name: "Spatial Planning",
    description: "Spatial Planning Department applications, review and monitoring portal.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#eaf2fd",
    theme_color: "#1478e8",
    lang: "en",
    categories: ["government", "productivity"],
    icons: [
      { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
