import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["postgres", "exceljs", "bcryptjs"],
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
};

export default nextConfig;
