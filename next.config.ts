import type { NextConfig } from 'next';

// Static files only, served by Cloudflare (wrangler.jsonc).
const nextConfig: NextConfig = { output: 'export', images: { unoptimized: true } };

export default nextConfig;
