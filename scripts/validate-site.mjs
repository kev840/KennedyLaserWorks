import { access, readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rootPages = (await readdir(rootDirectory)).filter((file) => file.endsWith(".html"));
const verificationPages = rootPages.filter((file) => /^openai-business-profile-[a-f0-9]+\.html$/.test(file));
const pages = rootPages.filter((file) => !verificationPages.includes(file));
const productPages = (await readdir(path.join(rootDirectory, "products")))
  .filter((file) => file.endsWith(".html")).map((file) => `products/${file}`);
const failures = [];
const externalLinks = new Set();
const productionOrigin = "https://kennedylaserworks.com";
const canonicalUrls = new Set();
const requiredBrandAssets = [
  "assets/icons/favicon.svg",
  "assets/icons/favicon.ico",
  "assets/icons/favicon-16x16.png",
  "assets/icons/favicon-32x32.png",
  "assets/icons/favicon-48x48.png",
  "assets/icons/apple-touch-icon.png",
  "assets/icons/android-chrome-192x192.png",
  "assets/icons/android-chrome-512x512.png",
  "site.webmanifest"
];

const publicMarkup = new Map(await Promise.all([...rootPages, ...productPages].map(async (page) =>
  [page, await readFile(path.join(rootDirectory, page), "utf8")]
)));
const directoryEntries = new Map();
const checkedFiles = new Map();
let checkedLinks = 0;
const checkReference = async (page, reference, baseUrl, checkFragment = false) => {
  if (!reference) return;
  let target;
  try {
    target = new URL(reference.replace(/&amp;/gi, "&"), baseUrl);
    if (target.origin !== productionOrigin) return;
    const file = decodeURIComponent(target.pathname).slice(1) || "index.html";
    if (!checkedFiles.has(file)) {
      // Check the exact spelling on Windows as well as on case-sensitive hosts.
      const parts = file.split("/");
      let directory = rootDirectory;
      let exists = true;
      for (const [index, part] of parts.entries()) {
        if (!directoryEntries.has(directory)) {
          const entries = await readdir(directory, { withFileTypes: true });
          directoryEntries.set(directory, new Map(entries.map((entry) => [entry.name, entry])));
        }
        const entry = directoryEntries.get(directory).get(part);
        exists = Boolean(index === parts.length - 1 ? entry?.isFile() : entry?.isDirectory());
        if (!exists) break;
        directory = path.join(directory, part);
      }
      checkedFiles.set(file, exists);
    }
    checkedLinks += 1;
    if (!checkedFiles.get(file)) failures.push(`${page}: broken path ${reference} → ${target.pathname}`);
    else if (checkFragment && target.hash && publicMarkup.has(file)) {
      const fragment = decodeURIComponent(target.hash.slice(1));
      const ids = [...publicMarkup.get(file).matchAll(/\s(?:id|name)=["']([^"']+)["']/gi)].map((match) => match[1]);
      if (!ids.includes(fragment)) failures.push(`${page}: broken anchor ${reference}`);
    }
  } catch {
    failures.push(`${page}: invalid URL ${reference}`);
  }
};

for (const [page, markup] of publicMarkup) {
  const documentUrl = new URL(`/${page}`, productionOrigin);
  // Strip comments and raw script/style text without dropping their opening tags.
  const html = markup.replace(/<!--[\s\S]*?-->/g, "").replace(/(<(?:script|style)\b[^>]*>)[\s\S]*?<\/(?:script|style)\s*>/gi, "$1");
  const baseHref = html.match(/<base\b[^>]*\shref=["']([^"']+)["']/i)?.[1];
  const baseUrl = new URL(baseHref || documentUrl, documentUrl);
  for (const [, tagName, attributes] of html.matchAll(/<([a-z][\w-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
    if (tagName.toLowerCase() === "base") continue;
    for (const [, attribute, quote, quoted, unquoted] of attributes.matchAll(/\s(href|src|srcset|action)\s*=\s*(?:(["'])(.*?)\2|([^\s"'<>]+))/gi)) {
      const value = quote ? quoted : unquoted;
      const references = attribute.toLowerCase() === "srcset"
        ? (value.startsWith("data:") ? [] : value.split(",").map((candidate) => candidate.trim().split(/\s+/)[0]))
        : [value];
      for (const reference of references) {
        if (page === "404.html" && /^[\w.]/.test(reference) && !/^[a-z][a-z0-9+.-]*:/i.test(reference)) {
          failures.push(`${page}: local URL must be root-relative (${reference})`);
        }
        await checkReference(page, reference, baseUrl, attribute.toLowerCase() === "href");
      }
    }
  }
}

const projectData = JSON.parse(await readFile(path.join(rootDirectory, "data/custom-projects.json"), "utf8"));
for (const { productUrl } of projectData.projects) {
  await checkReference("data/custom-projects.json", productUrl, `${productionOrigin}/custom-projects.html`);
}

for (const page of pages) {
  const markup = publicMarkup.get(page);
  const isNonIndexablePage = /<meta name="robots" content="noindex,follow">/.test(markup);
  const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
  if (duplicateIds.length) failures.push(`${page}: duplicate IDs (${duplicateIds.join(", ")})`);

  const requiredPatterns = [
    [/<title>[^<]+<\/title>/, "title"],
    [/<meta name="description" content="[^"]+">/, "meta description"],
    [/<meta property="og:title" content="[^"]+">/, "Open Graph title"],
    [/<meta name="theme-color" content="#[0-9a-fA-F]{6}">/, "theme color"],
    [/<main(?:\s|>)/, "main landmark"],
    [/<nav class="breadcrumbs" aria-label="Breadcrumb">|<main[^>]+id="main-content"[^>]*>\s*<section class="(?:hero|showroom-hero)/, "breadcrumb or homepage hero"]
  ];
  requiredPatterns.forEach(([pattern, label]) => { if (!pattern.test(markup)) failures.push(`${page}: missing ${label}`); });
  if (!/<html[^>]+class="no-js"/.test(markup) || !/classList\.replace\("no-js",\s*"js"\)/.test(markup)) failures.push(`${page}: missing resilient JavaScript capability class`);
  if (/replace with production|add the production|add the final production/i.test(markup)) failures.push(`${page}: unresolved deployment placeholder comment`);
  if (isNonIndexablePage) {
    if (page === "404.html" && !/<meta name="robots" content="noindex,follow">/.test(markup)) failures.push("404.html: missing noindex directive");
  } else {
    const expectedCanonical = `${productionOrigin}${page === "index.html" ? "/" : `/${page}`}`;
    const canonical = markup.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
    if (canonical !== expectedCanonical) failures.push(`${page}: canonical must be ${expectedCanonical}`);
    if (canonicalUrls.has(canonical)) failures.push(`${page}: duplicate canonical ${canonical}`);
    canonicalUrls.add(canonical);
    if (!markup.includes(`<meta property="og:url" content="${expectedCanonical}">`)) failures.push(`${page}: missing absolute Open Graph URL`);
    const ogImage = markup.match(/<meta property="og:image" content="([^"]+)">/)?.[1];
    const twitterImage = markup.match(/<meta name="twitter:image" content="([^"]+)">/)?.[1];
    if (!ogImage?.startsWith(`${productionOrigin}/`)) failures.push(`${page}: Open Graph image must be absolute`);
    if (twitterImage !== ogImage) failures.push(`${page}: Twitter image must match the Open Graph image`);
    if (!/<meta name="twitter:card" content="summary_large_image">/.test(markup)) failures.push(`${page}: missing Twitter card`);
  }
  if (/href="tel:/.test(markup)) failures.push(`${page}: public phone link found`);
  if (!/rel="apple-touch-icon"/.test(markup)) failures.push(`${page}: missing Apple touch icon`);
  if (!/rel="manifest" href="\/?site\.webmanifest"/.test(markup)) failures.push(`${page}: missing web manifest`);
  if (/etsy[^"'<>]*favicon|favicon[^"'<>]*etsy/i.test(markup)) failures.push(`${page}: Etsy favicon reference found`);

  for (const match of markup.matchAll(/<img\b[^>]*>/g)) {
    const image = match[0];
    if (!/\salt="[^"]*"/.test(image)) failures.push(`${page}: image missing alt text`);
    if (!/\swidth="\d+"/.test(image) || !/\sheight="\d+"/.test(image)) failures.push(`${page}: image missing intrinsic dimensions`);
  }

  for (const match of markup.matchAll(/<a\b[^>]*href="(https?:[^"]+)"[^>]*>/g)) {
    const link = match[0];
    try { externalLinks.add(new URL(match[1]).origin); } catch { failures.push(`${page}: invalid external URL ${match[1]}`); }
    if (/target="_blank"/.test(link) && !/rel="[^"]*noopener[^"]*"/.test(link)) failures.push(`${page}: external new-tab link missing noopener`);
  }

  for (const match of markup.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(match[1]); } catch (error) { failures.push(`${page}: invalid JSON-LD (${error.message})`); }
  }

  if (page === "404.html" && !/href="\/">Return Home<\/a>/.test(markup)) failures.push("404.html: Return Home must link to /");
}

for (const asset of requiredBrandAssets) {
  try { await access(path.join(rootDirectory, asset)); } catch { failures.push(`missing brand asset ${asset}`); }
}

const manifest = JSON.parse(await readFile(path.join(rootDirectory, "site.webmanifest"), "utf8"));
await checkReference("site.webmanifest", manifest.start_url, `${productionOrigin}/site.webmanifest`);
for (const icon of manifest.icons || []) await checkReference("site.webmanifest", icon.src, `${productionOrigin}/site.webmanifest`);
for (const size of ["192x192", "512x512"]) {
  if (!manifest.icons?.some((icon) => icon.sizes === size && icon.type === "image/png")) failures.push(`site.webmanifest: missing ${size} PNG icon`);
}

const robots = await readFile(path.join(rootDirectory, "robots.txt"), "utf8");
const sitemap = await readFile(path.join(rootDirectory, "sitemap.xml"), "utf8");
if (!/Sitemap:\s+https:\/\//.test(robots)) failures.push("robots.txt: missing absolute sitemap URL");
if (!/<urlset[^>]+sitemaps\.org/.test(sitemap)) failures.push("sitemap.xml: invalid urlset declaration");
for (const [, url] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) await checkReference("sitemap.xml", url, productionOrigin);
if (/<loc>[^<]*\?/.test(sitemap)) failures.push("sitemap.xml: filtered query URLs should not compete with the canonical collection page");
for (const canonical of canonicalUrls) {
  if (!sitemap.includes(`<loc>${canonical}</loc>`)) failures.push(`sitemap.xml: missing canonical URL ${canonical}`);
}

for (const file of await readdir(path.join(rootDirectory, "css"))) {
  if (!file.endsWith(".css")) continue;
  const stylesheet = await readFile(path.join(rootDirectory, "css", file), "utf8");
  for (const match of stylesheet.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    if (/^(?:data:|https?:)/.test(match[1])) continue;
    try { await access(path.resolve(rootDirectory, "css", match[1])); } catch { failures.push(`css/${file}: missing local asset ${match[1]}`); }
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Validated ${checkedLinks} internal references across ${publicMarkup.size} HTML files, the manifest, sitemap, and link data. Checked page metadata on ${pages.length} top-level site pages (${externalLinks.size} external origins).`);
}
