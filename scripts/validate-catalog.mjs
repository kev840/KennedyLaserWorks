import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");
const catalog = JSON.parse(read("data/products.json"));
const categoryData = JSON.parse(read("data/categories.json"));
const customProjectData = JSON.parse(read("data/custom-projects.json"));
const products = catalog.products;
const allowedCategories = new Set(categoryData.categories.map((category) => category.slug));
const errors = [];
const assert = (condition, message) => { if (!condition) errors.push(message); };
let totalImageCount = 0;

assert(products.length > 0, "Catalog must contain products.");
assert(!products.some((product) => (catalog.excludedEtsyListingIds || []).includes(product.etsyListingId)), "Excluded Etsy listings must not appear in the website catalog.");
assert(Boolean(catalog.catalogSnapshotDate), "Catalog snapshot date is missing.");
assert(catalog.sourceShop === "https://kennedylaserworks.etsy.com/", "Unexpected source shop URL.");
assert(new Set(products.map((product) => product.id)).size === products.length, "Product IDs must be unique.");
assert(new Set(products.map((product) => product.etsyListingId)).size === products.length, "Etsy listing IDs must be unique.");
assert(new Set(products.map((product) => product.etsyUrl)).size === products.length, "Etsy listing URLs must be unique.");

for (const product of products) {
  const label = product.displayTitle || product.id;
  assert(product.listingStatus === "active" && product.active === true, `${label}: listing is not marked active.`);
  assert(Boolean(product.etsyTitle && product.displayTitle), `${label}: title is missing.`);
  assert(typeof product.shortDescription === "string" && product.shortDescription.trim().length > 0, `${label}: shortDescription must be meaningful text.`);
  for (const field of ["seoDescription", "materials", "dimensions", "variantOverview", "personalizationGuidance", "bestFor"]) {
    if (product[field] === undefined) continue;
    const value = product[field];
    const valid = typeof value === "string" ? value.trim().length > 0 : ["materials", "dimensions"].includes(field) && Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === "string" && item.trim().length > 0);
    assert(valid, `${label}: optional ${field} must be nonempty text${["materials", "dimensions"].includes(field) ? " or a nonempty text array" : ""}.`);
  }
  const direct = product.directPricing;
  assert(["fixed", "starting", "quote"].includes(direct?.mode), `${label}: direct pricing mode missing or invalid.`);
  assert(direct?.mode === "quote" ? direct.amount === undefined : Number.isInteger(direct?.amount) && direct.amount > 0, `${label}: direct pricing must be a whole-dollar amount or quote-only.`);
  assert(!product.suppressWebsitePricing || direct?.mode === "quote", `${label}: pricing-suppressed products must remain quote-only.`);
  assert(direct?.mode !== "starting" || Boolean(direct.note?.trim()), `${label}: starting pricing requires an explanation of what affects the price.`);
  assert(product.etsyUrl.includes(`/listing/${product.etsyListingId}/`), `${label}: listing URL does not match its ID.`);
  if (product.suppressWebsitePricing) {
    assert(product.priceDisplay === undefined && product.priceSnapshotDate === undefined, `${label}: website pricing must remain omitted.`);
    assert(product.structuredOffer === undefined, `${label}: pricing-suppressed product cannot publish Offer structured data.`);
    assert(!/\$\d/.test(product.priceSummary || ""), `${label}: website price summary must not contain a hardcoded price.`);
    assert(product.purchaseLabel === "Request a Quote", `${label}: Quote CTA is missing.`);
  } else {
    assert(/^\$\d/.test(product.priceDisplay), `${label}: displayed price is malformed.`);
    assert(/^\d{4}-\d{2}-\d{2}$/.test(product.priceSnapshotDate), `${label}: price snapshot date is missing or malformed.`);
  }
  assert(product.sample !== true, `${label}: a sample flag remains.`);
  assert(product.customerFavorite !== true, `${label}: customer-favorite claim is not verified.`);
  assert(Array.isArray(product.categories) && product.categories.length > 0, `${label}: no category assigned.`);
  product.categories.forEach((category) => assert(allowedCategories.has(category), `${label}: unknown category ${category}.`));
  if (product.etsyListingId === "4592833137") {
    const heritageText = JSON.stringify(product);
    assert(!/one\s+(?:solid\s+)?(?:cherry\s+wood\s+)?(?:piece|panel)|one\s+continuous\s+piece|layered|plywood|laminated|multi-layer|joinery/i.test(heritageText), `${label}: unsupported construction language remains.`);
    assert(product.materials?.includes("Solid cherry wood"), `${label}: solid cherry wood material is missing.`);
  }
  assert(Array.isArray(product.images) && product.images.length > 0, `${label}: images array is missing or empty.`);
  assert(Array.isArray(product.imageFallbacks) && product.imageFallbacks.length === product.images.length, `${label}: imageFallbacks must align with images.`);
  assert(Array.isArray(product.imageMetadata) && product.imageMetadata.length === product.images.length, `${label}: imageMetadata must align with images.`);
  assert(product.images?.[0] === product.primaryImage, `${label}: the first gallery image must remain primaryImage.`);
  assert(product.imageFallbacks?.[0] === product.imageFallback, `${label}: the first gallery fallback must remain imageFallback.`);
  assert(new Set(product.images || []).size === product.images?.length, `${label}: duplicate gallery image paths found.`);
  (product.images || []).forEach((imagePath, index) => {
    const fallbackPath = product.imageFallbacks[index];
    const metadata = product.imageMetadata[index];
    const webpPair = typeof imagePath === "string" && imagePath.endsWith(".webp") && typeof fallbackPath === "string" && /\.jpe?g$/i.test(fallbackPath);
    const originalPng = typeof imagePath === "string" && imagePath.endsWith(".png") && fallbackPath === imagePath;
    assert(webpPair || originalPng, `${label}: gallery image ${index + 1} must use a WebP/JPEG pair or an original PNG.`);
    assert(metadata?.rank === index + 1, `${label}: gallery rank ${index + 1} is missing or out of order.`);
    assert(metadata?.width > 0 && metadata?.height > 0, `${label}: gallery image ${index + 1} dimensions are missing.`);
    assert(Boolean(metadata?.alt), `${label}: gallery image ${index + 1} alt text is missing.`);
    for (const localPath of [imagePath, fallbackPath]) {
      const absolute = path.join(root, localPath);
      assert(fs.existsSync(absolute), `${label}: missing image ${localPath}.`);
      if (fs.existsSync(absolute)) assert(fs.statSync(absolute).size > 1_000, `${label}: image file appears invalid: ${localPath}.`);
    }
  });
  totalImageCount += product.images?.length || 0;
  assert(product.imageWidth > 0 && product.imageHeight > 0, `${label}: image dimensions are missing.`);
}

const heritageProject = customProjectData.projects.find((project) => project.id === "wisloffs-family-heritage-sign");
assert(Boolean(heritageProject), "Heritage Plaque custom project is missing.");
if (heritageProject) {
  const heritageProjectText = JSON.stringify(heritageProject);
  assert(/solid cherry wood/i.test(heritageProjectText), "Heritage Plaque custom project is missing the solid cherry wood material.");
  assert(!/one\s+(?:solid\s+)?(?:cherry\s+wood\s+)?(?:piece|panel)|one\s+continuous\s+piece|layered|plywood|laminated|multi-layer|joinery/i.test(heritageProjectText), "Heritage Plaque custom project contains unsupported construction language.");
}

const htmlFiles = fs.readdirSync(root).filter((file) => file.endsWith(".html"));
for (const file of htmlFiles) {
  const html = read(file);
  assert(!/sample catalog|sample product|placeholder artwork|review import pending/i.test(html), `${file}: public sample or placeholder language remains.`);
  assert(!/862[\s.-]*253[\s.-]*3278/.test(html), `${file}: public phone number must not be shown.`);
  const localReferences = [...html.matchAll(/(?:href|src)="([^"#?]+)(?:[?#][^"]*)?"/g)].map((match) => match[1]);
  localReferences.filter((reference) => !/^(?:https?:|mailto:|tel:|data:)/.test(reference)).forEach((reference) => {
    const target = path.resolve(root, reference.startsWith("/") ? `.${reference}` : reference);
    assert(target.startsWith(root) && fs.existsSync(target), `${file}: missing local reference ${reference}.`);
  });
}

if (errors.length) {
  console.error(`Catalog validation failed with ${errors.length} issue(s):`);
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}

const usedCategories = new Set(products.flatMap((product) => product.categories));
console.log(`Validated ${products.length} active listings, ${usedCategories.size} populated categories, ${totalImageCount} ordered gallery images, ${totalImageCount * 2} optimized image files, and ${htmlFiles.length} HTML pages.`);
