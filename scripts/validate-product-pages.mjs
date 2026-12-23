import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { productPath, orderPath, priceLabel, orderLabel } from "./product-url.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(await readFile(path.join(root, "data/products.json"), "utf8"));
const active = catalog.products.filter((item) => item.active && item.listingStatus === "active");
const expectedPaths = active.map(productPath);
const files = (await readdir(path.join(root, "products"))).filter((file) => file.endsWith(".html"));
const sitemap = await readFile(path.join(root, "sitemap.xml"), "utf8");
const collections = await readFile(path.join(root, "collections.html"), "utf8");
const home = await readFile(path.join(root, "index.html"), "utf8");
const errors = [];
const escape = (value) => String(value).replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]);
const assert = (condition, message) => { if (!condition) errors.push(message); };
const browser = { window: {} };
runInNewContext(await readFile(path.join(root, "js/product-urls.js"), "utf8"), browser);
assert(files.length === active.length, `Expected ${active.length} pages, found ${files.length}`);
assert(new Set(expectedPaths).size === active.length, "Duplicate slugs");
const titles = new Set();
const canonicals = new Set();
const descriptions = new Set();
const bodyDescriptions = new Set();
const incomingProductLinks = new Map(expectedPaths.map((urlPath) => [urlPath, 0]));
for (const item of active) {
  const urlPath = productPath(item);
  const file = path.join(root, urlPath.slice(1));
  let html;
  try { html = await readFile(file, "utf8"); } catch { errors.push(`Missing ${urlPath}`); continue; }
  const canonical = `https://kennedylaserworks.com${urlPath}`;
  assert(browser.window.KLWProductUrl(item) === urlPath, `${urlPath}: browser product URL differs from generated URL`);
  assert(!/<base\b/i.test(html), `${urlPath}: links must resolve from the product page without a base tag`);
  const internalHrefs = [...html.matchAll(/\shref="([^"]+)"/g)].map(([, href]) => href)
    .filter((href) => !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href));
  assert(internalHrefs.every((href) => href.startsWith("/") || href.startsWith("#")), `${urlPath}: internal links must be root-relative or same-page anchors`);
  for (const filename of ["index", "reviews", "custom-projects"]) {
    assert(internalHrefs.includes(`/${filename}.html`), `${urlPath}: missing root-relative ${filename}.html link`);
  }
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
  assert(title?.includes(escape(item.seoTitle || item.displayTitle)), `${urlPath}: wrong title`);
  assert(!titles.has(title), `${urlPath}: duplicate title`);
  titles.add(title);
  assert(html.includes(`<link rel="canonical" href="${canonical}">`), `${urlPath}: wrong canonical`);
  assert(!canonicals.has(canonical), `${urlPath}: duplicate canonical`);
  canonicals.add(canonical);
  assert(html.includes(`<meta property="og:url" content="${canonical}">`), `${urlPath}: wrong Open Graph URL`);
  assert(html.includes('<meta name="robots" content="index,follow">'), `${urlPath}: not indexable`);
  if (!item.structuredOffer) assert(!html.includes("InStock"), `${urlPath}: unsupported availability claim`);
  assert(html.includes(`href="${orderPath(item)}"`), `${urlPath}: order destination mismatch`);
  assert(!/https?:\/\/[^"\s]*etsy\.com/i.test(html), `${urlPath}: Etsy purchase link remains`);
  assert(browser.window.KLWOrderUrl(item) === orderPath(item), `${urlPath}: browser order URL mismatch`);
  assert(browser.window.KLWPriceLabel(item) === priceLabel(item), `${urlPath}: browser price mismatch`);
  assert(html.includes(`<p class="product-detail__price">${escape(priceLabel(item))}</p>`), `${urlPath}: direct pricing display mismatch`);
  assert(html.includes(`>${orderLabel(item)} <span`), `${urlPath}: order CTA missing`);
  if (item.suppressWebsitePricing) {
    assert(!/\$\d/.test(html), `${urlPath}: hardcoded price remains on pricing-suppressed page`);
    assert(item.directPricing.mode === "quote", `${urlPath}: quote required`);
  }
  assert(html.includes(`<h1>${escape(item.displayTitle)}</h1>`), `${urlPath}: product heading missing`);
  assert(item.shortDescription?.trim().split(/\s+/).length >= 6, `${urlPath}: distinctive body copy missing`);
  assert(!bodyDescriptions.has(item.shortDescription), `${urlPath}: duplicate body copy`);
  bodyDescriptions.add(item.shortDescription);
  assert(item.seoDescription?.trim().length >= 65 && item.seoDescription.length <= 180, `${urlPath}: SEO description missing or too long`);
  assert(!descriptions.has(item.seoDescription), `${urlPath}: duplicate SEO description`);
  descriptions.add(item.seoDescription);
  assert(html.includes(`<meta name="description" content="${escape(item.seoDescription)}">`), `${urlPath}: SEO description not rendered`);
  assert(item.imageMetadata?.every((image) => image.alt?.trim().length > 24 && !/\bview\s+\d+\b/i.test(image.alt)), `${urlPath}: generic image alt text remains`);

  assert(sitemap.includes(`<loc>${canonical}</loc>`), `${urlPath}: sitemap entry missing`);
  assert(collections.includes(`href="${urlPath}"`), `${urlPath}: static collections-directory link missing`);
  for (const relatedPath of internalHrefs.filter((href) => href.startsWith("/products/"))) {
    if (incomingProductLinks.has(relatedPath)) incomingProductLinks.set(relatedPath, incomingProductLinks.get(relatedPath) + 1);
  }
  const schemaMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  try {
    const schema = JSON.parse(schemaMatch?.[1] || "");
    const graph = schema["@graph"];
    const primary = graph?.find((entry) => entry["@id"] === `${canonical}#primary`);
    const breadcrumb = graph?.find((entry) => entry["@type"] === "BreadcrumbList");
    assert(Array.isArray(graph) && primary?.url === canonical && primary?.name === item.displayTitle, `${urlPath}: wrong primary JSON-LD entity`);
    assert(breadcrumb?.itemListElement?.length === 3, `${urlPath}: breadcrumb JSON-LD missing`);
    if (item.structuredOffer) {
      assert(primary?.["@type"] === "Product", `${urlPath}: purchasable page must use Product JSON-LD`);
      assert(primary?.offers?.["@type"] === "Offer", `${urlPath}: offer missing`);
      assert(primary?.offers?.price === item.structuredOffer.price && primary?.offers?.priceCurrency === item.structuredOffer.priceCurrency, `${urlPath}: offer price does not match catalog data`);
      assert(primary?.offers?.url === canonical, `${urlPath}: offer URL does not match canonical product`);
    } else {
      assert(primary?.["@type"] === "WebPage", `${urlPath}: showcase page must use WebPage JSON-LD`);
      assert(!graph.some((entry) => entry["@type"] === "Product"), `${urlPath}: unsupported Product JSON-LD remains`);
    }
  } catch { errors.push(`${urlPath}: invalid structured data`); }
}
for (const file of files) assert(expectedPaths.includes(`/products/${file}`), `Orphaned product page: ${file}`);
for (const [urlPath, count] of incomingProductLinks) assert(count >= 2, `${urlPath}: only ${count} incoming links from product pages`);
const featuredHtml = home.match(/<!-- HOME_PRODUCT_LINKS_START -->([\s\S]*?)<!-- HOME_PRODUCT_LINKS_END -->/)?.[1] || "";
const featuredPaths = [...featuredHtml.matchAll(/href="(\/products\/[^"#?]+\.html)"/g)].map((match) => match[1]);
assert(new Set(featuredPaths).size === 6, "Homepage must expose six distinct featured product links in initial HTML");
assert((collections.match(/href="\/products\/[^"#?]+\.html"/g) || []).length >= active.length, "Collections directory links missing");
assert(!/<loc>[^<]*product\.html\?/.test(sitemap), "Dynamic product URL in sitemap");
if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
else console.log(`Validated ${active.length} generated product pages, root-relative links, browser URL parity, unique content and metadata, image descriptions, whole-dollar direct pricing, at least two product-page incoming links each, structured data, direct order URLs, and sitemap entries.`);
