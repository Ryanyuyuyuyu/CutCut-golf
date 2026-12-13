import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const input = process.argv[2];
if (!input) throw new Error("Usage: node scripts/build-cloudflare.mjs https://your-site.workers.dev");
const url = new URL(input);
if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
  throw new Error("Provide the verified HTTPS origin, without a path, query, or credentials.");
}
const origin = url.origin;
const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, ".cloudflare-dist");
const githubOrigin = "https://ryanyuyuyuyu.github.io/CutCut-golf";
await rm(output, { recursive: true, force: true });
await cp(path.join(root, "docs"), output, { recursive: true });

for (const relative of ["index.html", "privacy/index.html", "support/index.html"]) {
  const filename = path.join(output, relative);
  let html = await readFile(filename, "utf8");
  html = html.replaceAll(githubOrigin, origin);
  if (relative === "index.html") {
    html = html.replace('  <meta property="og:type"', `  <link rel="canonical" href="${origin}/">\n  <meta property="og:url" content="${origin}/">\n  <meta property="og:type"`);
  }
  if (relative === "privacy/index.html") {
    // Keep both language versions in sync. An edited or missing statement
    // must be reviewed before the site can be published on another host.
    const githubPolicy = "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement";
    const cloudflarePolicy = "https://www.cloudflare.com/privacypolicy/";
    const statements = [
      [
        `打开本政策或支持页时，浏览器会向托管本站的 GitHub Pages 发送请求。有关请求数据的处理方式，请参阅 <a href="${githubPolicy}">GitHub 通用隐私声明</a>。`,
        `打开本政策或支持页时，浏览器会向托管本站的 Cloudflare 发送请求。有关请求数据的处理方式，请参阅 <a href="${cloudflarePolicy}">Cloudflare 隐私政策</a>。`
      ],
      [
        `Opening this policy or the support page sends a browser request to GitHub Pages, which hosts this site. See the <a href="${githubPolicy}">GitHub General Privacy Statement</a> for how GitHub handles request data.`,
        `Opening this policy or the support page sends a browser request to Cloudflare, which hosts this site. See the <a href="${cloudflarePolicy}">Cloudflare Privacy Policy</a> for how Cloudflare handles request data.`
      ]
    ];
    for (const [original, replacement] of statements) {
      if (html.split(original).length !== 2) throw new Error("Review both privacy hosting statements before deploying.");
      html = html.replace(original, replacement);
    }
  }
  await writeFile(filename, html);
}
console.log(`Prepared Cloudflare static assets for ${origin} in ${output}`);
