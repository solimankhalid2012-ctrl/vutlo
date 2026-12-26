/** نطاق واحد للفهرسة في كل مكان، وكل مقال منشور موجود في خريطة الموقع. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CANONICAL_ORIGIN } from "../src/config/site.js";
import { POSTS } from "../src/data/posts.js";

const read = (p) => readFileSync(p, "utf8");

describe("SEO", () => {
  it("canonical وog:image وrobots وsitemap على النطاق نفسه", () => {
    const html = read("index.html");
    expect(html).toContain(`rel="canonical" href="${CANONICAL_ORIGIN}/"`);
    expect(html).toContain(`property="og:image" content="${CANONICAL_ORIGIN}/og-cover.png"`);
    expect(read("public/robots.txt")).toContain(`Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml`);
    const locs = [...read("public/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.length).toBeGreaterThan(5);
    for (const url of locs) expect(url.startsWith(`${CANONICAL_ORIGIN}/`), url).toBe(true);
    for (const { slug } of POSTS) expect(locs, slug).toContain(`${CANONICAL_ORIGIN}/blog/${slug}`);
  });

  it("canonical لا يتبع VITE_SITE_URL", () => {
    expect(read("src/components/common/CanonicalTags.jsx")).not.toContain("siteUrl");
  });

  it("Vercel: الملف المفقود لا يعود صفحة HTML، والأصول المبصومة تُخزَّن طويلاً", () => {
    const cfg = JSON.parse(read("vercel.json"));
    const spa = cfg.rewrites.find((r) => r.destination === "/index.html").source;
    const re = new RegExp(`^${spa}$`);
    expect(re.test("/features")).toBe(true);
    expect(re.test("/")).toBe(true);
    expect(re.test("/assets/index-old.js")).toBe(false);
    const cache = cfg.headers.find((h) => h.source === "/assets/(.*)").headers[0];
    expect(cache).toEqual({ key: "Cache-Control", value: "public, max-age=31536000, immutable" });
    const site = new RegExp(`^${cfg.headers.find((h) => h.headers.some((x) => x.key === "Content-Security-Policy")).source}$`);
    for (const p of ["/", "/blog/x", "/admin", "/assets/a.js"]) expect(site.test(p), p).toBe(true);
    for (const p of ["/u/abc", "/files/a.mp4", "/api/health"]) expect(site.test(p), p).toBe(false);
  });
});
