(() => {
  "use strict";
  const form = document.querySelector("[data-order-form]");
  if (!form) return;
  const q = (selector) => form.querySelector(selector);
  const loading = document.querySelector("[data-order-loading]");
  const select = q("[data-order-product]"), name = q("[data-order-name]"), price = q("[data-order-price]");
  const priceDisplay = q("[data-order-price-display]"), quantity = q("#order-quantity");
  const bundleNote = q("[data-order-bundle-note]"), details = q("[data-order-details]"), submit = q("[data-submit-button]");
  const variantWrap = q("[data-order-variant-wrap]"), variant = q("#order-variant"), personalization = q("[data-order-personalization]");
  const delivery = q("#order-delivery"), zipWrap = q("[data-order-zip-wrap]"), zip = q("#order-zip");
  const subtotal = document.createElement("input");
  subtotal.type = "hidden"; subtotal.name = "estimatedSubtotal"; form.append(subtotal);
  const requested = new URLSearchParams(location.search).get("product");
  let products = [], currentId;
  const dollars = (n) => "$" + n.toFixed(2);
  function buildFields(product) {
    variant.replaceChildren();
    const variants = product?.orderVariants || [];
    variantWrap.hidden = !variants.length; variant.disabled = !variants.length; variant.required = !!variants.length;
    if (variants.length) {
      const placeholder = new Option("Select an option", "", true, true);
      variant.append(placeholder);
      variants.forEach((v) => variant.append(new Option(v.label + " — " + dollars(v.amount), v.label)));
    }
    personalization.replaceChildren();
    (product?.orderFields || []).forEach((field) => {
      const wrap = document.createElement("div");
      wrap.className = "field";
      if (field.onlyVariant) wrap.dataset.onlyVariant = field.onlyVariant;
      const id = "order-personalization-" + field.name;
      const label = document.createElement("label"); label.htmlFor = id; label.textContent = field.label + (field.required ? " *" : "");
      const input = document.createElement(field.type === "textarea" ? "textarea" : "input");
      input.id = id; input.name = "personalization_" + field.name; input.maxLength = 500; input.required = field.required;
      input.dataset.required = field.required ? "true" : "false";
      if (field.type === "textarea") input.rows = 3;
      wrap.append(label, input); personalization.append(wrap);
    });
  }
  function update(force = false) {
    const product = products.find((item) => item.id === select.value);
    if (force === true || currentId !== product?.id) { currentId = product?.id; buildFields(product); }
    let visibleFields = 0;
    for (const wrap of personalization.children) {
      const show = !wrap.dataset.onlyVariant || wrap.dataset.onlyVariant === variant.value;
      const input = wrap.querySelector("input,textarea");
      wrap.hidden = !show; input.disabled = !show; input.required = show && input.dataset.required === "true";
      if (show) visibleFields++;
    }
    personalization.hidden = !visibleFields;
    const shipping = delivery.value === "Shipping";
    zipWrap.hidden = !shipping; zip.disabled = !shipping; zip.required = shipping; if (!shipping) zip.value = "";
    name.value = product?.displayTitle || "";
    price.value = product ? window.KLWPriceLabel(product) : "";
    const pricing = product?.directPricing, variants = product?.orderVariants || [];
    const choice = variants.find((v) => v.label === variant.value);
    const unit = variants.length ? choice?.amount : pricing?.amount;
    const count = quantity.valueAsNumber;
    let total = null;
    subtotal.value = "";
    bundleNote.hidden = !pricing?.note; bundleNote.textContent = pricing?.note || "";
    if (Number.isFinite(unit) && Number.isInteger(count) && count >= 1 && count <= 9999) {
      let remaining = count; total = 0;
      for (const bundle of [...(pricing.quantityBundles || [])].sort((a,b) => b.quantity-a.quantity)) {
        const groups = Math.floor(remaining/bundle.quantity);
        total += groups*bundle.amount; remaining -= groups*bundle.quantity;
      }
      total += remaining*unit;
      const from = pricing.mode === "starting" && !choice;
      subtotal.value = (from ? "From " : "") + dollars(total);
      if (choice) price.value = dollars(unit) + " (" + choice.label + ")";
      else if (pricing.quantityBundles?.length) price.value = dollars(total) + " for " + count + " ornament" + (count === 1 ? "" : "s");
      priceDisplay.textContent = (pricing.quantityBundles?.length ? "" : (from ? "From " : "") + dollars(unit) + " each · ") + "Estimated subtotal " + (from ? "from " : "") + dollars(total);
    } else {
      priceDisplay.textContent = price.value;
      if (variants.length && !choice) priceDisplay.textContent += " — select an option to see your subtotal.";
    }
    details.href = product ? window.KLWProductUrl(product) : "/collections.html";
    details.textContent = product ? "View product details" : "Browse products";
    submit.textContent = product && window.KLWOrderLabel(product) === "Request a Quote" ? "Send quote request" : "Send order request";
    submit.disabled = !product;
    return product;
  }
  select.addEventListener("change", () => update()); variant.addEventListener("change", () => update());
  quantity.addEventListener("input", () => update()); delivery.addEventListener("change", () => update());
  form.addEventListener("submit", (event) => {
    if (!update() || !form.checkValidity()) { event.preventDefault(); event.stopImmediatePropagation(); form.reportValidity(); }
  }, true);
  form.addEventListener("reset", () => queueMicrotask(() => update(true)));
  fetch("/data/products.json").then((response) => {
    if (!response.ok) throw new Error("Catalog unavailable"); return response.json();
  }).then((catalog) => {
    products = catalog.products.filter((item) => item.active && item.listingStatus === "active");
    for (const product of [...products].sort((a,b) => a.displayTitle.localeCompare(b.displayTitle))) {
      const option = new Option(product.displayTitle, product.id, product.id === requested, product.id === requested);
      select.append(option);
    }
    if (products.some((item) => item.id === requested)) select.value = requested;
    update(true); loading.hidden = true; form.hidden = false;
  }).catch(() => {
    loading.textContent = "Product information could not load. Please refresh or ";
    const link = document.createElement("a"); link.href = "/contact.html"; link.textContent = "contact me directly."; loading.append(link);
  });
})();
