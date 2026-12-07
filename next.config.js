/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // The password signup page is gone; keep old links (and their ?next=) working.
  async redirects() {
    return [{ source: "/signup", destination: "/login", permanent: false }];
  },
};

module.exports = nextConfig;
