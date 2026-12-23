(() => {
  "use strict";

  const root = document.querySelector("[data-product-page]");
  const tools = window.KLWProductGallery;
  if (!root || !tools) return;

  const lightbox = document.querySelector("[data-lightbox]");
  const lightboxImage = lightbox?.querySelector("[data-lightbox-image]");
  const lightboxSource = lightbox?.querySelector("[data-lightbox-source]");
  const lightboxCaption = lightbox?.querySelector("[data-lightbox-caption]");
  const lightboxPosition = lightbox?.querySelector("[data-lightbox-position]");
  let product;
  let gallery = [];
  let currentIndex = 0;
  let lightboxOpener = null;
  let gallerySwipeX = 0;
  let lightboxSwipeX = 0;

  const categoryLabel = (slug, labels) => labels.get(slug) || slug.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
  const productUrl = (item) => window.KLWProductUrl(item);
  const productSummary = (item) => item.shortDescription?.trim() || `${item.displayTitle} from Kennedy Laser Works.`;

  const factsMarkup = (item) => {
    const facts = [
      ...(item.bestFor ? [{ label: "Best for", value: item.bestFor }] : []),
      ...(item.personalizationGuidance ? [{ label: "Personalization", value: item.personalizationGuidance }] : item.personalized === true ? [{ label: "Personalization", value: "Enter your personalization when requesting an order." }] : []),
      ...(item.variantOverview ? [{ label: "Options", value: item.variantOverview }] : []),
      ...(item.dimensions ? [{ label: "Dimensions", value: Array.isArray(item.dimensions) ? item.dimensions.join(", ") : item.dimensions }] : []),
      ...(item.materials ? [{ label: "Materials", value: Array.isArray(item.materials) ? item.materials.join(", ") : item.materials }] : []),
      ...(item.displayUse ? [{ label: "Display", value: item.displayUse }] : []),
      ...(item.productionInformation ? [{ label: "Production", value: item.productionInformation }] : []),
      { label: "Local pickup", value: "Available by arrangement in Budd Lake, New Jersey. Select local pickup on your order request." }
    ];
    return facts.map((fact) => `<div><dt>${tools.escapeHtml(fact.label)}</dt><dd>${tools.escapeHtml(fact.value)}</dd></div>`).join("");
  };

  const galleryMarkup = () => `<section class="product-detail__gallery" aria-label="${tools.escapeHtml(product.displayTitle)} image gallery" data-product-gallery>
    <div class="product-detail__main">
      <button class="product-detail__zoom" type="button" data-open-lightbox="0" aria-label="${gallery.length > 1 ? "View all photos for" : "View photo of"} ${tools.escapeHtml(product.displayTitle)}">
        ${tools.picture(gallery[0], { loading: "eager" })}
        <span>${gallery.length > 1 ? "View All Photos" : "View Photo"}</span>
      </button>
      ${gallery.length > 1 ? `<button class="gallery-arrow gallery-arrow--previous" type="button" data-gallery-prev aria-label="Previous product image">←</button><button class="gallery-arrow gallery-arrow--next" type="button" data-gallery-next aria-label="Next product image">→</button><span class="gallery-position" data-gallery-position aria-live="polite">1 of ${gallery.length}</span>` : ""}
    </div>
    ${gallery.length > 1 ? `<div class="product-detail__thumbnails" aria-label="Choose a product image">${gallery.map((image, index) => `<button type="button" data-gallery-index="${index}" class="${index === 0 ? "is-current" : ""}" aria-label="Show image ${index + 1} of ${gallery.length}" aria-pressed="${index === 0}">${tools.picture(image, { decorative: true })}</button>`).join("")}</div>` : ""}
  </section>`;

  const intersectionCount = (left = [], right = []) => left.filter((value) => right.includes(value)).length;
  const recommendationScore = (source, candidate) => (
    intersectionCount(source.categories, candidate.categories) * 5
    + intersectionCount(source.seasons, candidate.seasons) * 4
    + intersectionCount(source.occasions, candidate.occasions) * 3
    + intersectionCount(source.recipients, candidate.recipients) * 3
    + intersectionCount(source.tags, candidate.tags)
  );

  const relatedMarkup = (products, labels) => {
    const related = products
      .filter((item) => item.id !== product.id && item.active)
      .map((item) => ({ item, score: recommendationScore(product, item) }))
      .filter(({ score }) => score > 0)
      .sort((left, right) => right.score - left.score || left.item.displayTitle.localeCompare(right.item.displayTitle))
      .slice(0, 4)
      .map(({ item }) => item);
    if (!related.length) return "";
    return `<section class="section product-related" aria-labelledby="related-title"><div class="container"><p class="section-kicker">More handcrafted pieces</p><h2 id="related-title">You May Also Like</h2><div class="product-related__grid">${related.map((item) => {
      const image = tools.images(item)[0];
      return `<a href="${tools.escapeHtml(productUrl(item))}">${tools.picture(image)}<span><small>${tools.escapeHtml(categoryLabel(item.categories[0], labels))}</small>${tools.escapeHtml(item.displayTitle)}</span></a>`;
    }).join("")}</div></div></section>`;
  };

  const replaceMainImage = (index) => {
    if (!gallery.length) return;
    currentIndex = (index + gallery.length) % gallery.length;
    const zoom = root.querySelector("[data-open-lightbox]");
    if (zoom) {
      zoom.classList.add("is-changing");
      zoom.dataset.openLightbox = String(currentIndex);
      zoom.querySelector("picture")?.remove();
      zoom.insertAdjacentHTML("afterbegin", tools.picture(gallery[currentIndex], { loading: "eager" }));
      window.KLW?.enhanceImages(zoom);
      window.requestAnimationFrame(() => zoom.classList.remove("is-changing"));
    }
    root.querySelectorAll("[data-gallery-index]").forEach((button) => {
      const selected = Number(button.dataset.galleryIndex) === currentIndex;
      button.classList.toggle("is-current", selected);
      button.setAttribute("aria-pressed", String(selected));
      if (selected) tools.revealThumbnailHorizontally(button);
    });
    const position = root.querySelector("[data-gallery-position]");
    if (position) position.textContent = `${currentIndex + 1} of ${gallery.length}`;
    tools.preloadNext(gallery, currentIndex);
  };

  const showLightboxImage = (index) => {
    if (!gallery.length || !lightboxImage) return;
    currentIndex = (index + gallery.length) % gallery.length;
    const image = gallery[currentIndex];
    if (lightboxSource) lightboxSource.srcset = image.webp !== image.fallback ? image.webp : "";
    lightboxImage.src = image.fallback;
    lightboxImage.alt = image.alt;
    lightboxImage.width = image.width;
    lightboxImage.height = image.height;
    window.KLW?.enhanceImages(lightboxImage);
    if (lightboxCaption) lightboxCaption.textContent = image.alt;
    if (lightboxPosition) lightboxPosition.textContent = `${currentIndex + 1} of ${gallery.length}`;
    lightbox?.classList.toggle("has-multiple", gallery.length > 1);
    replaceMainImage(currentIndex);
  };

  const openLightbox = (index, opener) => {
    if (!lightbox) return;
    lightboxOpener = opener;
    showLightboxImage(index);
    if (!lightbox.open) lightbox.showModal();
  };

  const closeLightbox = () => {
    if (!lightbox?.open) return;
    lightbox.close();
    lightboxOpener?.focus();
  };

  const installSchema = () => {
    const schema = document.createElement("script");
    schema.type = "application/ld+json";
    schema.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: product.displayTitle,
      description: productSummary(product),
      image: gallery.map((image) => new URL(image.webp || image.fallback, window.location.origin).href),
      url: window.location.href
    });
    document.head.append(schema);
  };

  const render = (products, labels) => {
    gallery = tools.images(product);
    const label = categoryLabel(product.categories[0], labels);
    document.title = `${product.displayTitle} | Kennedy Laser Works`;
    const description = product.seoDescription?.trim() || productSummary(product);
    for (const selector of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) {
      const meta = document.querySelector(selector);
      if (meta) meta.content = description;
    }
    for (const selector of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) {
      const meta = document.querySelector(selector);
      if (meta) meta.content = document.title;
    }
    document.querySelector("[data-product-crumb]").textContent = product.displayTitle;
    root.innerHTML = `<div class="container product-detail__layout">
      ${galleryMarkup()}
      <article class="product-detail__copy">
        <p class="section-kicker">${tools.escapeHtml(label)}</p>
        <h1>${tools.escapeHtml(product.displayTitle)}</h1>
        <p class="product-detail__description">${tools.escapeHtml(productSummary(product))}</p>
        ${product.longDescription && product.longDescription !== productSummary(product) ? `<p>${tools.escapeHtml(product.longDescription)}</p>` : ""}
        <p class="product-detail__price">${tools.escapeHtml(window.KLWPriceLabel(product))}</p>
        ${product.directPricing?.note ? `<p class="product-price-note">${tools.escapeHtml(product.directPricing.note)}</p>` : ""}
        <dl class="quick-view__facts">${factsMarkup(product)}</dl>
        <div class="product-detail__actions"><a class="button button--forest" href="${tools.escapeHtml(window.KLWOrderUrl(product))}">${tools.escapeHtml(window.KLWOrderLabel(product))} <span aria-hidden="true">→</span></a>${product.customAvailable === true ? `<a class="arrow-link" href="/custom-work.html?product=${encodeURIComponent(product.displayTitle)}#inquiry">Request a custom quote <span aria-hidden="true">→</span></a>` : ""}<a class="arrow-link" href="/contact.html?product=${encodeURIComponent(product.displayTitle)}#inquiry">Ask a question <span aria-hidden="true">→</span></a></div>
      </article>
    </div>${relatedMarkup(products, labels)}`;
    window.KLW?.enhanceImages(root);
    tools.preloadNext(gallery, 0);
    installSchema();
  };

  root.addEventListener("click", (event) => {
    const thumbnail = event.target.closest("[data-gallery-index]");
    const opener = event.target.closest("[data-open-lightbox]");
    if (thumbnail) replaceMainImage(Number(thumbnail.dataset.galleryIndex));
    if (event.target.closest("[data-gallery-prev]")) replaceMainImage(currentIndex - 1);
    if (event.target.closest("[data-gallery-next]")) replaceMainImage(currentIndex + 1);
    if (opener) openLightbox(Number(opener.dataset.openLightbox), opener);
  });

  root.addEventListener("touchstart", (event) => {
    if (gallery.length > 1 && event.target.closest("[data-product-gallery]")) gallerySwipeX = event.changedTouches[0]?.clientX || 0;
  }, { passive: true });
  root.addEventListener("touchend", (event) => {
    if (gallery.length < 2 || !gallerySwipeX || !event.target.closest("[data-product-gallery]")) return;
    const distance = (event.changedTouches[0]?.clientX || 0) - gallerySwipeX;
    gallerySwipeX = 0;
    if (Math.abs(distance) >= 45) replaceMainImage(currentIndex + (distance < 0 ? 1 : -1));
  }, { passive: true });

  lightbox?.addEventListener("click", (event) => {
    if (event.target === lightbox || event.target.closest("[data-close-lightbox]")) closeLightbox();
    if (event.target.closest("[data-lightbox-prev]")) showLightboxImage(currentIndex - 1);
    if (event.target.closest("[data-lightbox-next]")) showLightboxImage(currentIndex + 1);
  });
  lightbox?.addEventListener("touchstart", (event) => { if (gallery.length > 1) lightboxSwipeX = event.changedTouches[0]?.clientX || 0; }, { passive: true });
  lightbox?.addEventListener("touchend", (event) => {
    if (gallery.length < 2 || !lightboxSwipeX) return;
    const distance = (event.changedTouches[0]?.clientX || 0) - lightboxSwipeX;
    lightboxSwipeX = 0;
    if (Math.abs(distance) >= 45) showLightboxImage(currentIndex + (distance < 0 ? 1 : -1));
  }, { passive: true });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && lightbox?.open) closeLightbox();
    if (gallery.length < 2) return;
    if (event.key === "ArrowLeft") lightbox?.open ? showLightboxImage(currentIndex - 1) : replaceMainImage(currentIndex - 1);
    if (event.key === "ArrowRight") lightbox?.open ? showLightboxImage(currentIndex + 1) : replaceMainImage(currentIndex + 1);
  });

  Promise.all([
    fetch("/data/products.json").then((response) => { if (!response.ok) throw new Error("Catalog unavailable"); return response.json(); }),
    fetch("/data/categories.json").then((response) => { if (!response.ok) throw new Error("Categories unavailable"); return response.json(); })
  ]).then(([catalog, categoryData]) => {
    const id = new URLSearchParams(window.location.search).get("id");
    const staticId = root.dataset.staticProductId;
    product = catalog.products.find((item) => item.active && (item.id === (staticId || id) || item.etsyListingId === id));
    if (!product) throw new Error("Product not found");
    if (staticId) {
      gallery = tools.images(product).map((image) => ({
        ...image,
        webp: new URL(image.webp, window.location.origin).href,
        fallback: new URL(image.fallback, window.location.origin).href
      }));
      window.KLW?.enhanceImages(root);
      tools.preloadNext(gallery, 0);
    } else render(catalog.products, new Map(categoryData.categories.map((category) => [category.slug, category.label])));
  }).catch(() => {
    if (root.dataset.staticProductId) return;
    root.innerHTML = '<div class="container product-detail__error"><p class="section-kicker">Product unavailable</p><h1>We could not find that piece.</h1><p>It may have moved or is no longer part of the current collection.</p><a class="button button--forest" href="collections.html">Browse the collection</a></div>';
  });
})();
