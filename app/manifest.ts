import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Fillmark",
    short_name: "Fillmark",
    description: "The fair schedule your whole team signs off on.",
    start_url: "/",
    display: "standalone",
    background_color: "#fbfaf7",
    theme_color: "#4b36c4",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
