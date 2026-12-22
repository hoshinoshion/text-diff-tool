import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Send the metadata in <head> to every browser and crawler. It would
  // otherwise be streamed into <body> for all but a few known crawlers, and
  // generating it only reads cookies and headers, so waiting costs nothing.
  htmlLimitedBots: /.*/,
};

export default nextConfig;
