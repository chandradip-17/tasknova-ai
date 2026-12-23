import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TASKNOVA", short_name: "TASKNOVA", description: "Turn intentions into achievements.",
    start_url: "/app", display: "standalone", background_color: "#0a0e1b", theme_color: "#0a0e1b",
    icons: [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png" })),
  };
}
