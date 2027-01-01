import type { NextConfig } from 'next';
import { networkInterfaces } from 'node:os';

/** This machine's LAN IPv4 addresses, so a phone on the same Wi-Fi can open the dev server. */
function lanHosts(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((net) => net && net.family === 'IPv4' && !net.internal)
    .map((net) => net?.address ?? '')
    .filter(Boolean);
}

const nextConfig: NextConfig = {
  // packages/shared is plain TypeScript source; Next compiles it.
  transpilePackages: ['@routekart/shared'],
  // Dev only: lets the tracking page be tested on a phone through http://<LAN IP>:3000.
  allowedDevOrigins: lanHosts(),
};

export default nextConfig;
