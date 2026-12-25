import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);

await jiti.import('./lib/env/env');

const apiOrigin = (
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:5000'
).replace(/\/$/, '');

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    agentUpgrade: 'security',
  },
  transpilePackages: ['@repo/ui', '@repo/types'],
  images: {
    remotePatterns: [
      new URL('https://lh3.googleusercontent.com/**'),
      // Legacy Supabase public Storage objects (until all rows are rewritten)
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      // Cloudflare R2 public development URLs (profile / project images)
      {
        protocol: 'https',
        hostname: '*.r2.dev',
        pathname: '/**',
      },
      // DiceBear agent character portraits
      {
        protocol: 'https',
        hostname: 'api.dicebear.com',
        pathname: '/**',
      },
    ],
  },
  output: 'standalone',
  async redirects() {
    return [
      {
        source: '/edit-profile',
        destination: '/settings?tab=general',
        permanent: true,
      },
      {
        source: '/calendar',
        destination: '/board?tab=calendar',
        permanent: true,
      },
      {
        source: '/calendar/:id',
        destination: '/work-items/:id',
        permanent: true,
      },
      {
        source: '/chat/agents',
        destination: '/chat',
        permanent: false,
      },
      {
        source: '/chat/agents/:agentId',
        destination: '/chat',
        permanent: false,
      },
    ];
  },
  async rewrites() {
    if (process.env.NODE_ENV === 'production') {
      return [];
    }
    return [
      {
        source: '/api/:path*',
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
