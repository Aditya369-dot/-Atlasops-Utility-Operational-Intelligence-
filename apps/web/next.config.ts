import type { NextConfig } from "next";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
// Same-origin proxy to the AtlasOps API. Used by preview deployments and local runs, whose
// origins are not on the API's CORS allow-list. Production keeps calling the API directly.
const apiProxyTarget = process.env.API_PROXY_TARGET ?? "https://atlasops-api.vercel.app";

const nextConfig: NextConfig = {
  basePath,
  async rewrites() {
    return [{ source: "/atlas-api/:path*", destination: `${apiProxyTarget}/:path*` }];
  },
  async redirects() {
    if (!basePath) return [];
    return [
      {
        source: "/",
        destination: basePath,
        basePath: false,
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
