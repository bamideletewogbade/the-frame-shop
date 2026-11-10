import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The server compositor reads these files directly instead of making an
  // HTTP request into its own deployment (which may have preview protection).
  outputFileTracingIncludes: {
    '/api/preview': ['./public/rooms/**/*', './public/artwork/**/*'],
  },
};

export default nextConfig;
