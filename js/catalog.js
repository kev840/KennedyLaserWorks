(() => {
  "use strict";

  const catalog = document.querySelector("[data-catalog]");
  if (!catalog) return;

  const grid = catalog.querySelector("[data-product-grid]");
  const count = catalog.querySelector("[data-result-count]");
  const empty = catalog.querySelector("[data-empty-state]");
  const form = catalog.querySelector("[data-filter-form]");
  const search = catalog.querySelector("[data-product-search]");
  const sort = catalog.querySelector("[data-sort]");
  const selects = [...catalog.querySelectorAll("select[data-filter]")];
  const toggles = [...catalog.querySelectorAll("input[data-toggle-filter]")];
  const clearButton = catalog.querySelector("[data-clear-filters]");
  const chips = catalog.querySelector("[data-active-filters]");
  const quickView = document.querySelector("[data-quick-view]");
  const quickViewContent = quickView?.querySelector("[data-quick-view-content]");
  const lightbox = document.querySelector("[data-lightbox]");
  const lightboxImage = lightbox?.querySelector("[data-lightbox-image]");
  const lightboxSource = lightbox?.querySelector("[data-lightbox-source]");
  const lightboxCaption = lightbox?.querySelector("[data-lightbox-caption]");
  const lightboxPosition = lightbox?.querySelector("[data-lightbox-position]");
  const galleryTools = window.KLWProductGallery;
  let products = [];
  let categoryLabels = new Map();
  let renderTimer;
  let hasRendered = false;
  let lastQuickViewOpener = null;
  let lastLightboxOpener = null;
  let activeGallery = [];
  let activeGalleryIndex = 0;

  const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]);
  const escapeRegex = (value = "") => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const normalize = (value = "") => String(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const words = (value = "") => normalize(value).split(/\s+/).filter(Boolean);
  const titleCase = (value) => ({"mothers-day":"Mother’s Day","fathers-day":"Father’s Day","st-patricks-day":"St. Patrick’s Day","valentines-day":"Valentine’s Day"})[value] || value.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");

  const editDistance = (left, right) => {
    const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
    for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
      const current = [leftIndex];
      for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
        current[rightIndex] = Math.min(
          current[rightIndex - 1] + 1,
          previous[rightIndex] + 1,
          previous[rightIndex - 1] + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1)
        );
      }
      previous.splice(0, previous.length, ...current);
    }
    return previous[right.length];
  };

  const fuzzyWordMatch = (queryWord, candidateWord) => {
    if (candidateWord.includes(queryWord)) return true;
    if (queryWord.length < 4 || candidateWord.length < 3) return false;
    const tolerance = queryWord.length >= 8 ? 2 : 1;
    return Math.abs(queryWord.length - candidateWord.length) <= tolerance && editDistance(queryWord, candidateWord) <= tolerance;
  };

  const productSearchText = (product) => {
    const categoryText = product.categories.map((slug) => categoryLabels.get(slug) || slug);
    const customText = product.customAvailable === true ? ["custom", "custom work", "made to order"] : [];
    return [
      product.displayTitle,
      product.shortDescription,
      ...(product.keywords || []),
      ...(product.tags || []),
      ...categoryText,
      ...(product.occasions || []),
      ...(product.recipients || []),
      ...(product.seasons || []),
      ...customText
    ].filter(Boolean).join(" ");
  };

  const searchMatches = (product, term) => {
    const queryWords = words(term);
    if (!queryWords.length) return true;
    const exactOccasions = {"christmas":"christmas","easter":"easter","halloween":"halloween","mothers day":"mothers-day","mother s day":"mothers-day","fathers day":"fathers-day","father s day":"fathers-day","valentines day":"valentines-day","valentine s day":"valentines-day","birthday":"birthday","graduation":"graduation","retirement":"retirement","wedding":"wedding"};
    const occasion = exactOccasions[normalize(term)];
    if (occasion && products.some((item) => item.occasions.includes(occasion))) return product.occasions.includes(occasion);
    const candidateWords = words(productSearchText(product));
    const normalizedText = candidateWords.join(" ");
    if (normalizedText.includes(normalize(term))) return true;
    return queryWords.every((queryWord) => candidateWords.some((candidateWord) => fuzzyWordMatch(queryWord, candidateWord)));
  };

  const highlightText = (value, term) => {
    const queryWords = words(term).filter((word) => word.length > 1);
    const source = String(value || "");
    if (!queryWords.length) return escapeHtml(source);
    const matchingWords = words(source).filter((candidate) => queryWords.some((query) => fuzzyWordMatch(query, candidate)));
    const terms = [...new Set([...queryWords, ...matchingWords])].sort((a, b) => b.length - a.length);
    if (!terms.length) return escapeHtml(source);
    const expression = new RegExp(`(${terms.map(escapeRegex).join("|")})`, "gi");
    return source.split(expression).map((part, index) => index % 2 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part)).join("");
  };

  const productGallery = (product) => galleryTools.images(product);

  const pictureFromImage = (image, loading = "lazy", className = "progressive-image", decorative = false) => galleryTools.picture(image, { loading, className, decorative });

  const picture = (product, loading = "lazy") => pictureFromImage(productGallery(product)[0], loading);
  const productSummary = (product) => product.shortDescription?.trim() || `${product.displayTitle} from Kennedy Laser Works.`;

  const badgeDefinitions = [
    { category: "christmas-winter", label: "Christmas", className: "christmas" },
    { category: "weddings-anniversaries", label: "Wedding", className: "wedding" },
    { category: "memorial-keepsakes", label: "Memorial", className: "memorial" },
    { category: "patriotic-americana", label: "Patriotic", className: "patriotic" },
    { category: "political-memorabilia", label: "Political", className: "patriotic" },
    { category: "custom-projects", label: "Custom", className: "custom" },
    { category: "home-decor", label: "Home Decor", className: "home" }
  ];

  const productBadges = (product) => {
    const badges = [];
    if (product.bestSeller === true) badges.push({ label: "Best Seller", className: "best-seller" });
    if (product.isNew === true) badges.push({ label: "New", className: "new" });
    badgeDefinitions.forEach((definition) => {
      if (definition.category === "custom-projects" ? product.customAvailable === true : product.categories.includes(definition.category)) badges.push(definition);
    });
    return badges.slice(0, 2).map((badge) => `<span class="collection-badge collection-badge--${badge.className}">${badge.label}</span>`).join("");
  };

  const productCard = (product, term = "") => {
    const gallery = productGallery(product);
    const hoverImage = product.catalogHoverImage === false ? null : product.etsyListingId === "4592833137" && gallery.length > 5 ? gallery[5] : gallery[1];
    return `<article class="catalog-card${hoverImage ? " has-gallery" : ""}" data-product-id="${escapeHtml(product.id)}">
    <button class="catalog-card__image" type="button" data-open-quick-view="${escapeHtml(product.id)}">
      <span class="catalog-card__primary-image">${pictureFromImage(gallery[0])}</span>${hoverImage ? `<span class="catalog-card__hover-image">${pictureFromImage(hoverImage, "lazy", "progressive-image catalog-card__secondary-image", true)}</span>` : ""}<span class="catalog-badges" aria-hidden="true">${productBadges(product)}</span>${gallery.length > 1 ? '<span class="catalog-card__gallery-count" aria-hidden="true">Multiple photos</span>' : ""}<span class="catalog-card__quick-label">Quick view</span>
    </button>
    <div class="catalog-card__body">
      <p class="catalog-card__category">${highlightText(categoryLabels.get(product.categories[0]) || titleCase(product.categories[0]), term)}</p>
      <h2><a href="${escapeHtml(window.KLWProductUrl(product))}">${highlightText(product.displayTitle, term)}</a></h2>
      <p>${highlightText(productSummary(product), term)}</p>
      <p class="catalog-card__price">${escapeHtml(window.KLWPriceLabel(product))}</p>
      ${product.personalized ? '<div class="catalog-card__meta"><span class="badge">Personalizable</span></div>' : ""}
      <div class="catalog-card__actions">
        <button class="button button--outline" type="button" data-open-quick-view="${escapeHtml(product.id)}">Quick view</button>
        <a class="button button--forest" href="${escapeHtml(window.KLWProductUrl(product))}">View Details <span aria-hidden="true">→</span></a>
      </div>
    </div>
  </article>`;
  };

  const uniqueValues = (key) => [...new Set(products.flatMap((product) => product[key] || []))].sort((a, b) => {
    const aLabel = key === "categories" ? categoryLabels.get(a) || a : titleCase(a);
    const bLabel = key === "categories" ? categoryLabels.get(b) || b : titleCase(b);
    return aLabel.localeCompare(bLabel);
  });

  const populateSelects = () => {
    selects.forEach((select) => {
      const key = select.dataset.filter;
      const firstLabel = select.dataset.allLabel || "All";
      const options = uniqueValues(key).map((value) => {
        const label = key === "categories" ? categoryLabels.get(value) || titleCase(value) : titleCase(value);
        const matches = products.filter((product) => product[key]?.includes(value)).length;
        return `<option value="${escapeHtml(value)}">${escapeHtml(label)} (${matches})</option>`;
      });
      select.innerHTML = `<option value="">${escapeHtml(firstLabel)}</option>${options.join("")}`;
    });
  };

  const applyQueryState = () => {
    const params = new URLSearchParams(window.location.search);
    search.value = params.get("search") || "";
    if (sort && [...sort.options].some((option) => option.value === params.get("sort"))) sort.value = params.get("sort");
    selects.forEach((select) => {
      const value = params.get(select.dataset.param || select.dataset.filter) || "";
      if ([...select.options].some((option) => option.value === value)) select.value = value;
    });
    toggles.forEach((toggle) => { toggle.checked = params.get(toggle.dataset.param) === "1"; });
  };

  const currentState = () => ({
    search: search.value.trim(),
    sort: sort?.value || "",
    ...Object.fromEntries(selects.map((select) => [select.dataset.filter, select.value])),
    ...Object.fromEntries(toggles.map((toggle) => [toggle.dataset.toggleFilter, toggle.checked]))
  });

  const syncUrl = (state) => {
    const params = new URLSearchParams();
    if (state.search) params.set("search", state.search);
    if (state.sort) params.set("sort", state.sort);
    selects.forEach((select) => { if (select.value) params.set(select.dataset.param || select.dataset.filter, select.value); });
    toggles.forEach((toggle) => { if (toggle.checked) params.set(toggle.dataset.param, "1"); });
    const next = `${window.location.pathname}${params.size ? `?${params}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", next);
  };

  const updateChips = (state) => {
    const active = [];
    if (state.search) active.push({ key: "search", label: `Search: ${state.search}` });
    selects.forEach((select) => {
      if (select.value) active.push({ key: select.dataset.filter, label: select.options[select.selectedIndex].text.replace(/ \(\d+\)$/, "") });
    });
    toggles.forEach((toggle) => { if (toggle.checked) active.push({ key: toggle.dataset.toggleFilter, label: toggle.dataset.chipLabel }); });
    chips.innerHTML = active.map((item) => `<button type="button" data-remove-filter="${escapeHtml(item.key)}">${escapeHtml(item.label)} <span aria-hidden="true">×</span><span class="visually-hidden"> filter</span></button>`).join("");
    chips.hidden = active.length === 0;
  };

  const updateFieldIndicators = () => {
    search.closest(".field")?.classList.toggle("is-active", Boolean(search.value.trim()));
    selects.forEach((select) => select.closest(".field")?.classList.toggle("is-active", Boolean(select.value)));
    catalog.querySelector(".filter-toggles")?.classList.toggle("is-active", toggles.some((toggle) => toggle.checked));
  };

  const activateProgressiveImages = (scope) => {
    window.KLW?.enhanceImages(scope);
  };

  const render = () => {
    const state = currentState();
    const filtered = products.filter((product) => product.active
      && searchMatches(product, state.search)
      && (!state.categories || product.categories.includes(state.categories))
      && (!state.occasions || product.occasions.includes(state.occasions))
      && (!state.recipients || product.recipients.includes(state.recipients))
      && (!state.seasons || product.seasons.includes(state.seasons))
      && (!state.personalized || product.personalized === true)
      && (!state.customAvailable || product.customAvailable === true));

    if (state.sort === "name") filtered.sort((a,b) => a.displayTitle.localeCompare(b.displayTitle));
    if (["price-asc","price-desc"].includes(state.sort)) filtered.sort((a,b) => {
      const left = a.directPricing?.amount, right = b.directPricing?.amount;
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      return (state.sort === "price-asc" ? left-right : right-left);
    });
    const commitRender = () => {
      grid.innerHTML = filtered.map((product) => productCard(product, state.search)).join("");
      count.textContent = `${filtered.length} ${filtered.length === 1 ? "piece" : "pieces"}`;
      empty.hidden = filtered.length > 0;
      updateChips(state);
      updateFieldIndicators();
      syncUrl(state);
      activateProgressiveImages(grid);
      grid.classList.remove("is-filtering");
      grid.setAttribute("aria-busy", "false");
      hasRendered = true;
    };

    window.clearTimeout(renderTimer);
    if (!hasRendered || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      commitRender();
      return;
    }
    grid.classList.add("is-filtering");
    grid.setAttribute("aria-busy", "true");
    renderTimer = window.setTimeout(commitRender, 150);
  };

  const intersectionCount = (left = [], right = []) => left.filter((value) => right.includes(value)).length;
  const recommendationScore = (source, candidate) => (
    intersectionCount(source.categories, candidate.categories) * 5
    + intersectionCount(source.seasons, candidate.seasons) * 4
    + intersectionCount(source.occasions, candidate.occasions) * 3
    + intersectionCount(source.recipients, candidate.recipients) * 3
    + intersectionCount(source.tags, candidate.tags)
  );

  const relatedProducts = (product) => products
    .filter((candidate) => candidate.id !== product.id && candidate.active)
    .map((candidate) => ({ candidate, score: recommendationScore(product, candidate) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.candidate.displayTitle.localeCompare(b.candidate.displayTitle))
    .slice(0, 4)
    .map(({ candidate }) => candidate);

  const quickViewFacts = (product) => {
    const facts = [
      ...(product.bestFor ? [{ label: "Best for", value: product.bestFor }] : []),
      ...(product.personalizationGuidance ? [{ label: "Personalization", value: product.personalizationGuidance }] : product.personalized === true ? [{ label: "Personalization", value: "Enter your personalization when requesting an order." }] : []),
      ...(product.variantOverview ? [{ label: "Options", value: product.variantOverview }] : []),
      ...(product.dimensions ? [{ label: "Dimensions", value: Array.isArray(product.dimensions) ? product.dimensions.join(", ") : product.dimensions }] : []),
      ...(product.materials ? [{ label: "Materials", value: Array.isArray(product.materials) ? product.materials.join(", ") : product.materials }] : []),
      ...(product.displayUse ? [{ label: "Display", value: product.displayUse }] : []),
      ...(product.productionInformation ? [{ label: "Production", value: product.productionInformation }] : []),
      { label: "Local pickup", value: "Available by arrangement in Budd Lake, New Jersey. Select local pickup on your order request." }
    ];
    return facts.map((fact) => `<div><dt>${escapeHtml(fact.label)}</dt><dd>${escapeHtml(fact.value)}</dd></div>`).join("");
  };

  const galleryMarkup = (product) => {
    const gallery = productGallery(product);
    const main = gallery[0];
    return `<div class="quick-view__gallery" data-swipe-gallery>
      <div class="quick-view__main-image">
        <button class="quick-view__zoom" type="button" data-open-lightbox="0" aria-label="${gallery.length > 1 ? "View all photos for" : "View photo of"} ${escapeHtml(product.displayTitle)}">
          ${pictureFromImage(main, "eager")}
          <span>${gallery.length > 1 ? "View All Photos" : "View Photo"}</span>
        </button>
        ${gallery.length > 1 ? `<button class="gallery-arrow gallery-arrow--previous" type="button" data-gallery-prev aria-label="Previous product image">←</button><button class="gallery-arrow gallery-arrow--next" type="button" data-gallery-next aria-label="Next product image">→</button><span class="gallery-position" data-gallery-position aria-live="polite">1 of ${gallery.length}</span>` : ""}
      </div>
      ${gallery.length > 1 ? `<div class="quick-view__thumbnails" aria-label="Product images">${gallery.map((image, index) => `<button type="button" data-gallery-index="${index}" class="${index === 0 ? "is-current" : ""}" aria-label="Show image ${index + 1} of ${gallery.length}" aria-pressed="${index === 0}">${pictureFromImage(image)}</button>`).join("")}</div>` : ""}
    </div>`;
  };

  const relatedMarkup = (product) => {
    const related = relatedProducts(product);
    if (!related.length) return "";
    return `<section class="quick-view__related" aria-labelledby="quick-view-related-title">
      <div><p class="section-kicker">Chosen by shared details</p><h3 id="quick-view-related-title">You May Also Like</h3></div>
      <div class="quick-view__related-grid">${related.map((item) => `<button type="button" data-open-quick-view="${escapeHtml(item.id)}" aria-label="Quick view: ${escapeHtml(item.displayTitle)}">${picture(item)}<span>${escapeHtml(item.displayTitle)}</span></button>`).join("")}</div>
    </section>`;
  };

  const openQuickView = (id, opener = null) => {
    const product = products.find((item) => item.id === id);
    if (!product || !quickView || !quickViewContent) return;
    if (opener && !quickView.open) lastQuickViewOpener = opener;
    activeGallery = productGallery(product);
    activeGalleryIndex = 0;
    quickViewContent.innerHTML = `<div class="quick-view__top">
      ${galleryMarkup(product)}
      <div class="quick-view__copy">
        <p class="section-kicker">${escapeHtml(categoryLabels.get(product.categories[0]) || titleCase(product.categories[0]))}</p>
        <h2 id="quick-view-title">${escapeHtml(product.displayTitle)}</h2>
        <p class="quick-view__description">${escapeHtml(productSummary(product))}</p>
        <p class="quick-view__price">${escapeHtml(window.KLWPriceLabel(product))}</p>
        ${product.directPricing?.note ? `<p class="product-price-note">${escapeHtml(product.directPricing.note)}</p>` : ""}
        <dl class="quick-view__facts">${quickViewFacts(product)}</dl>
        <div class="quick-view__actions"><a class="button button--forest" href="${escapeHtml(window.KLWOrderUrl(product))}">${escapeHtml(window.KLWOrderLabel(product))} <span aria-hidden="true">→</span></a><a class="arrow-link" href="${escapeHtml(window.KLWProductUrl(product))}">Full details <span aria-hidden="true">→</span></a>${product.customAvailable === true ? `<a class="arrow-link" href="/custom-work.html?product=${encodeURIComponent(product.displayTitle)}#inquiry">Request a custom quote <span aria-hidden="true">→</span></a>` : ""}<a class="arrow-link" href="/contact.html?product=${encodeURIComponent(product.displayTitle)}#inquiry">Ask a question <span aria-hidden="true">→</span></a></div>
      </div>
    </div>${relatedMarkup(product)}`;
    activateProgressiveImages(quickViewContent);
    galleryTools.preloadNext(activeGallery, 0);
    if (!quickView.open) quickView.showModal();
    quickView.scrollTop = 0;
  };

  const updateQuickViewImage = (index) => {
    if (!activeGallery.length || !quickViewContent) return;
    activeGalleryIndex = (index + activeGallery.length) % activeGallery.length;
    const imageButton = quickViewContent.querySelector("[data-open-lightbox]");
    if (imageButton) {
      imageButton.classList.add("is-changing");
      imageButton.dataset.openLightbox = String(activeGalleryIndex);
      const image = activeGallery[activeGalleryIndex];
      imageButton.querySelector("picture")?.remove();
      imageButton.insertAdjacentHTML("afterbegin", pictureFromImage(image, "eager"));
      activateProgressiveImages(imageButton);
      window.requestAnimationFrame(() => imageButton.classList.remove("is-changing"));
    }
    quickViewContent.querySelectorAll("[data-gallery-index]").forEach((button) => {
      const isCurrent = Number(button.dataset.galleryIndex) === activeGalleryIndex;
      button.classList.toggle("is-current", isCurrent);
      button.setAttribute("aria-pressed", String(isCurrent));
      if (isCurrent) galleryTools.revealThumbnailHorizontally(button);
    });
    const position = quickViewContent.querySelector("[data-gallery-position]");
    if (position) position.textContent = `${activeGalleryIndex + 1} of ${activeGallery.length}`;
    galleryTools.preloadNext(activeGallery, activeGalleryIndex);
  };

  const showLightboxImage = (index) => {
    if (!activeGallery.length || !lightboxImage) return;
    activeGalleryIndex = (index + activeGallery.length) % activeGallery.length;
    const image = activeGallery[activeGalleryIndex];
    if (lightboxSource) lightboxSource.srcset = image.webp !== image.fallback ? image.webp : "";
    lightboxImage.src = image.fallback;
    lightboxImage.alt = image.alt;
    lightboxImage.width = image.width;
    lightboxImage.height = image.height;
    window.KLW?.enhanceImages(lightboxImage);
    if (lightboxCaption) lightboxCaption.textContent = image.alt;
    if (lightboxPosition) lightboxPosition.textContent = `${activeGalleryIndex + 1} of ${activeGallery.length}`;
    lightbox?.classList.toggle("has-multiple", activeGallery.length > 1);
    updateQuickViewImage(activeGalleryIndex);
  };

  const openLightbox = (index) => {
    if (!lightbox || !activeGallery.length) return;
    lastLightboxOpener = document.activeElement;
    showLightboxImage(index);
    if (!lightbox.open) lightbox.showModal();
  };

  const closeQuickView = () => {
    if (quickView?.open) quickView.close();
    lastQuickViewOpener?.focus();
  };
  const closeLightbox = () => {
    if (!lightbox?.open) return;
    lightbox.close();
    lastLightboxOpener?.focus();
  };

  const injectItemListSchema = () => {
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.dataset.catalogSchema = "";
    script.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Kennedy Laser Works product catalog",
      numberOfItems: products.length,
      itemListElement: products.map((product, index) => ({ "@type": "ListItem", position: index + 1, name: product.displayTitle, url: new URL(window.KLWProductUrl(product), window.location.origin).href }))
    });
    document.head.append(script);
  };

  form.addEventListener("input", render);
  form.addEventListener("submit", (event) => event.preventDefault());
  sort?.addEventListener("change", render);
  const clearAll = () => { form.reset(); if (sort) sort.value = ""; render(); search.focus(); };
  clearButton.addEventListener("click", clearAll);
  chips.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-filter]");
    if (!button) return;
    const key = button.dataset.removeFilter;
    if (key === "search") search.value = "";
    else {
      const select = selects.find((item) => item.dataset.filter === key);
      const toggle = toggles.find((item) => item.dataset.toggleFilter === key);
      if (select) select.value = "";
      if (toggle) toggle.checked = false;
    }
    render();
  });

  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-clear-filters]") && event.target !== clearButton) clearAll();
    const opener = event.target.closest("[data-open-quick-view]");
    if (opener) openQuickView(opener.dataset.openQuickView, opener);
    const thumbnail = event.target.closest("[data-gallery-index]");
    if (thumbnail) updateQuickViewImage(Number(thumbnail.dataset.galleryIndex));
    if (event.target.closest("[data-gallery-prev]")) updateQuickViewImage(activeGalleryIndex - 1);
    if (event.target.closest("[data-gallery-next]")) updateQuickViewImage(activeGalleryIndex + 1);
    const lightboxOpener = event.target.closest("[data-open-lightbox]");
    if (lightboxOpener) openLightbox(Number(lightboxOpener.dataset.openLightbox));
    if (event.target.closest("[data-close-quick-view]")) closeQuickView();
    if (event.target.closest("[data-close-lightbox]")) closeLightbox();
    if (event.target.closest("[data-lightbox-prev]")) showLightboxImage(activeGalleryIndex - 1);
    if (event.target.closest("[data-lightbox-next]")) showLightboxImage(activeGalleryIndex + 1);
  });

  quickView?.addEventListener("click", (event) => { if (event.target === quickView) closeQuickView(); });
  lightbox?.addEventListener("click", (event) => { if (event.target === lightbox) closeLightbox(); });
  let quickViewSwipeStartX = 0;
  quickViewContent?.addEventListener("touchstart", (event) => {
    if (activeGallery.length > 1 && event.target.closest("[data-swipe-gallery]")) quickViewSwipeStartX = event.changedTouches[0]?.clientX || 0;
  }, { passive: true });
  quickViewContent?.addEventListener("touchend", (event) => {
    if (activeGallery.length < 2 || !quickViewSwipeStartX || !event.target.closest("[data-swipe-gallery]")) return;
    const distance = (event.changedTouches[0]?.clientX || 0) - quickViewSwipeStartX;
    quickViewSwipeStartX = 0;
    if (Math.abs(distance) >= 45) updateQuickViewImage(activeGalleryIndex + (distance < 0 ? 1 : -1));
  }, { passive: true });
  let swipeStartX = 0;
  lightbox?.addEventListener("touchstart", (event) => {
    if (activeGallery.length > 1) swipeStartX = event.changedTouches[0]?.clientX || 0;
  }, { passive: true });
  lightbox?.addEventListener("touchend", (event) => {
    if (activeGallery.length < 2 || !swipeStartX) return;
    const distance = (event.changedTouches[0]?.clientX || 0) - swipeStartX;
    swipeStartX = 0;
    if (Math.abs(distance) < 45) return;
    showLightboxImage(activeGalleryIndex + (distance < 0 ? 1 : -1));
  }, { passive: true });
  document.addEventListener("keydown", (event) => {
    if (lightbox?.open && event.key === "ArrowLeft") showLightboxImage(activeGalleryIndex - 1);
    if (lightbox?.open && event.key === "ArrowRight") showLightboxImage(activeGalleryIndex + 1);
    if (!lightbox?.open && quickView?.open && event.key === "ArrowLeft") updateQuickViewImage(activeGalleryIndex - 1);
    if (!lightbox?.open && quickView?.open && event.key === "ArrowRight") updateQuickViewImage(activeGalleryIndex + 1);
    if (event.key === "Escape" && lightbox?.open) closeLightbox();
    else if (event.key === "Escape" && quickView?.open) closeQuickView();
  });
  let catalogInitialized = false;
  const initializeCatalog = () => {
    if (catalogInitialized) return;
    catalogInitialized = true;
    const catalogStyles = document.querySelector("[data-catalog-styles]");
    if (catalogStyles) catalogStyles.media = "all";
    Promise.all([
    fetch("data/products.json").then((response) => { if (!response.ok) throw new Error("Catalog unavailable"); return response.json(); }),
    fetch("data/categories.json").then((response) => { if (!response.ok) throw new Error("Categories unavailable"); return response.json(); })
  ]).then(([catalogData, categoryData]) => {
    products = catalogData.products.filter((product) => product.listingStatus === "active");
    categoryLabels = new Map(categoryData.categories.map((category) => [category.slug, category.label]));
    populateSelects();
    applyQueryState();
    injectItemListSchema();
    render();
  }).catch(() => {
    grid.innerHTML = '<div class="catalog-load-error"><h2>The catalog could not load</h2><p>Please refresh the page or browse our product directory below.</p><a class="button button--forest" href="#product-directory">Browse products <span aria-hidden="true">→</span></a></div>';
    count.textContent = "Catalog unavailable";
  });
  };

  const catalogStyles = document.querySelector("[data-catalog-styles]");
  let catalogScheduled = false;
  const scheduleCatalog = () => {
    if (catalogScheduled) return;
    catalogScheduled = true;
    window.requestAnimationFrame(() => window.requestAnimationFrame(initializeCatalog));
  };
  if (!catalogStyles || catalogStyles.sheet) scheduleCatalog();
  else {
    catalogStyles.addEventListener("load", scheduleCatalog, { once: true });
    catalogStyles.addEventListener("error", scheduleCatalog, { once: true });
  }
})();
