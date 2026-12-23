import type { MetadataRoute } from "next";
import { accountsConfigured, SITE_URL } from "@/core/public-env";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", ...(accountsConfigured ? ["/signup", "/login"] : [])].map((path) => ({ url: `${SITE_URL}${path}` }));
}
