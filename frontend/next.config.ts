import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  compress: true,          // gzip HTML/JS served by `next start`
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    // Import only the icons actually used instead of the whole lucide-react barrel
    optimizePackageImports: ["lucide-react"],
  },
};

export default nextConfig;
