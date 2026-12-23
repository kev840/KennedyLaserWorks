(() => {
  "use strict";
  window.KLWOrderUrl = (product) => `/order.html?product=${encodeURIComponent(product.id)}`;
  window.KLWPriceLabel = (product) => {
    const { mode, amount, sizeLabel } = product.directPricing || {};
    if (!["fixed", "starting"].includes(mode) || !Number.isInteger(amount) || amount <= 0) return "Request a Quote";
    return `${mode === "starting" ? "Starting at " : ""}$${amount.toFixed(2)}${sizeLabel ? ` (${sizeLabel})` : ""}`;
  };
  window.KLWOrderLabel = (product) => window.KLWPriceLabel(product) === "Request a Quote" ? "Request a Quote" : "Request an Order";
  window.KLWProductUrl = (product) => {
    if (product.pageSlug) return `/products/${product.pageSlug}.html`;
    const title = product.displayTitle.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return `/products/${title || "product"}-${product.etsyListingId}.html`;
  };
})();
