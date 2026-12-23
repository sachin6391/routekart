import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // packages/shared is plain TypeScript source; Next compiles it.
  transpilePackages: ['@routekart/shared'],
};

export default nextConfig;
