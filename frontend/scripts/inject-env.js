const fs = require("fs");
const path = require("path");

const apiUrl = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://optipix.vercel.app").replace(/\/+$/, "");

const content = `// Auto-generated at build time from NEXT_PUBLIC_API_URL
window.OPTIPX_CONFIG = {
  API_BASE_URL: ${JSON.stringify(apiUrl)},
  SITE_URL: ${JSON.stringify(siteUrl)}
};
`;

fs.writeFileSync(path.join(__dirname, "..", "config.js"), content, "utf8");
console.log("Generated config.js with API_BASE_URL =", apiUrl);
