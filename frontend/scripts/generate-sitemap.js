const fs = require("fs");
const path = require("path");

const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://optipix-three.vercel.app").replace(/\\/+$/, "");
const frontend = path.join(__dirname, "..");
const pages = fs.readdirSync(frontend)
  .filter((name) => name.endsWith(".html") && name !== "googlef2d797e53aa5a1b2.html")
  .map((name) => name === "index.html" ? "/" : `/${name.slice(0, -5)}`);
const urls = pages.map((route) => `  <url><loc>${site}${route === "/" ? "/" : route}</loc></url>`).join("\n");
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
fs.writeFileSync(path.join(frontend, "sitemap.xml"), xml);
