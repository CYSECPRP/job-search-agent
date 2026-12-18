const server = {
  devIndicators: false,
  poweredByHeader: false,
  serverExternalPackages: [
    "@electric-sql/pglite",
    "pg",
    "pdfkit",
    "unpdf",
    "mammoth",
    "nodemailer",
  ],
  outputFileTracingIncludes: {
    "/api/*": [
      "./node_modules/@fontsource/noto-sans/files/noto-sans-latin-*.woff",
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
          },
        ],
      },
    ];
  },
};

const publicBoard = {
  output: "export",
  basePath: "/job-search-agent",
  pageExtensions: ["public.tsx"],
  trailingSlash: true,
  poweredByHeader: false,
};

export default process.env.npm_lifecycle_event === "build:pages"
  ? publicBoard
  : server;
