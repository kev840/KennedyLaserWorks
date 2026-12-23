(() => {
  "use strict";
  const form = document.querySelector("[data-order-form]");
  if (!form) return;
  const loading = document.querySelector("[data-order-loading]");
  const select = form.querySelector("[data-order-product]");
  const name = form.querySelector("[data-order-name]");
  const price = form.querySelector("[data-order-price]");
  const priceDisplay = form.querySelector("[data-order-price-display]");
  const details = form.querySelector("[data-order-details]");
  const submit = form.querySelector("[data-submit-button]");
  const requested = new URLSearchParams(window.location.search).get("product");
  let products = [];
  const update = () => {
    const product = products.find((item) => item.id === select.value);
    name.value = product?.displayTitle || "";
    price.value = product ? window.KLWPriceLabel(product) : "";
    priceDisplay.textContent = price.value;
    details.href = product ? window.KLWProductUrl(product) : "/collections.html";
    details.textContent = product ? "View product details" : "Browse products";
    submit.textContent = product && window.KLWOrderLabel(product) === "Request a Quote" ? "Send quote request" : "Send order request";
    submit.disabled = !product;
    return product;
  };
  select.addEventListener("change", update);
  form.addEventListener("submit", (event) => {
    if (!update()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      select.reportValidity();
    }
  }, true);
  form.addEventListener("reset", () => queueMicrotask(update));
  fetch("/data/products.json")
    .then((response) => {
      if (!response.ok) throw new Error("Catalog unavailable");
      return response.json();
    })
    .then((catalog) => {
      products = catalog.products.filter((item) => item.active && item.listingStatus === "active");
      for (const product of products) {
        const option = document.createElement("option");
        option.value = product.id;
        option.textContent = product.displayTitle;
        if (product.id === requested) option.defaultSelected = true;
        select.append(option);
      }
      if (products.some((item) => item.id === requested)) select.value = requested;
      update();
      loading.hidden = true;
      form.hidden = false;
    })
    .catch(() => {
      loading.textContent = "Product information could not load. Please refresh or ";
      const link = document.createElement("a");
      link.href = "/contact.html";
      link.textContent = "contact us directly.";
      loading.append(link);
    });
})();
