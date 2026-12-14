/** @type {import('next').NextConfig} */
// The browser only talks to this site; /api/* is forwarded to the API server,
// so login cookies stay first-party and no CORS setup is needed.
const API_URL = process.env.API_URL || "http://localhost:4100";

module.exports = {
  reactStrictMode: true,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
};
