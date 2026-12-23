import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  cacheComponents: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/((?!api/).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ]
  },
  async rewrites() {
    // Some clients expect the endpoint at /mcp.
    return [{ source: "/mcp", destination: "/api/mcp" }]
  },
}

export default nextConfig
