import type { MetadataRoute } from "next";

const base = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${base()}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${base()}/help`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base()}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base()}/terms`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
