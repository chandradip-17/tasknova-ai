import type { MetadataRoute } from "next";
import { SITE_URL } from "@/core/public-env";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/app$", "/app/", "/api", "/auth", "/onboarding"] }, sitemap: `${SITE_URL}/sitemap.xml` };
}
