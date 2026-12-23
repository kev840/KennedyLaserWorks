export const productSlug = (product) => {
  if (product.pageSlug) return product.pageSlug;
  const title = product.displayTitle.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${title || "product"}-${product.etsyListingId}`;
};

export const productPath = (product) => `/products/${productSlug(product)}.html`;

export const orderPath = (product) => `/order.html?product=${encodeURIComponent(product.id)}`;
export const priceLabel = (product) => {
  const { mode, amount, sizeLabel } = product.directPricing || {};
  if (!["fixed", "starting"].includes(mode) || !Number.isInteger(amount) || amount <= 0) return "Request a Quote";
  return `${mode === "starting" ? "Starting at " : ""}$${amount.toFixed(2)}${sizeLabel ? ` (${sizeLabel})` : ""}`;
};
export const orderLabel = (product) => priceLabel(product) === "Request a Quote" ? "Request a Quote" : "Request an Order";
