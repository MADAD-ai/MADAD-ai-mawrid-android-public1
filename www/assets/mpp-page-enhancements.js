(function () {
  "use strict";

  const iconNs = "http://www.w3.org/2000/svg";

  function setTextIfChanged(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  function setLabelIfChanged(element, value) {
    if (element.getAttribute("aria-label") !== value) {
      element.setAttribute("aria-label", value);
    }
  }

  function isEnglish() {
    return window.MADAD_LANG === "en";
  }

  function addPricingIcon() {
    const button = document.querySelector(
      '.dcol .stb:not(.stb-acc) [data-k="pricing"]',
    );
    if (!button) return;

    if (button.dataset.mppEnhanced !== "true") {
      const icon = document.createElementNS(iconNs, "svg");
      icon.setAttribute("class", "mpp-pricing-icon");
      icon.setAttribute("viewBox", "0 0 24 24");
      icon.setAttribute("aria-hidden", "true");
      icon.innerHTML =
        '<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>';

      const title = document.createElement("span");
      title.className = "mpp-pricing-title";
      title.append(icon, document.createTextNode("التسعير الذكي"));

      const description = document.createElement("span");
      description.className = "mpp-pricing-desc";
      description.textContent = "اقتراحات أسعار تنافسية لمنتجاتك";

      button.classList.add("mpp-pricing-tab");
      button.setAttribute(
        "aria-label",
        "التسعير الذكي: اقتراحات أسعار تنافسية لمنتجاتك",
      );
      button.replaceChildren(title, description);
      button.dataset.mppEnhanced = "true";
    }

    const english = isEnglish();
    setTextIfChanged(
      button.querySelector(".mpp-pricing-title").lastChild,
      english ? "Smart Pricing" : "التسعير الذكي",
    );
    setTextIfChanged(
      button.querySelector(".mpp-pricing-desc"),
      english
        ? "Competitive price suggestions for your products"
        : "اقتراحات أسعار تنافسية لمنتجاتك",
    );
    setLabelIfChanged(
      button,
      english
        ? "Smart Pricing: competitive suggestions for your products"
        : "التسعير الذكي: اقتراحات أسعار تنافسية لمنتجاتك",
    );
  }

  function enhanceHeader(root) {
    const header = root.querySelector(".pm-head");
    if (!header) return;

    if (header.dataset.mppEnhanced !== "true") {
      const title = header.querySelector("h2");
      const addButton = header.querySelector("button");
      if (!title || !addButton) return;

      const main = document.createElement("div");
      main.className = "mpp-head-main";
      const intro = document.createElement("div");
      intro.className = "mpp-title-wrap";
      intro.append(title);

      const stat = document.createElement("div");
      stat.className = "mpp-stat";
      const label = document.createElement("span");
      label.className = "mpp-stat-label";
      label.textContent = "المنتجات المنشورة";
      const count = document.createElement("strong");
      count.className = "mpp-stat-count";
      count.setAttribute("aria-live", "polite");
      count.setAttribute("aria-label", "عدد المنتجات المنشورة");
      count.textContent = "—";
      stat.append(label, count);
      main.append(intro, stat);

      addButton.classList.add("mpp-add");
      addButton.setAttribute("aria-label", "إضافة منتج جديد");
      header.classList.add("mpp-head");
      header.replaceChildren(main, addButton);
      header.dataset.mppEnhanced = "true";
    }

    const english = isEnglish();
    const statLabel = header.querySelector(".mpp-stat-label");
    const addButton = header.querySelector(".mpp-add");
    if (statLabel) {
      setTextIfChanged(
        statLabel,
        english ? "Published products" : "المنتجات المنشورة",
      );
    }
    if (addButton) {
      setLabelIfChanged(
        addButton,
        english ? "Add a product" : "إضافة منتج جديد",
      );
    }

    const count = header.querySelector(".mpp-stat-count");
    if (
      !count ||
      typeof myProds !== "function" ||
      typeof pmxStat !== "function" ||
      typeof PMX === "undefined"
    ) {
      return;
    }

    const products = myProds();
    const statusKnown =
      products.length === 0 || Boolean(PMX.stat) || PMX.stS === 3;
    if (!statusKnown) {
      setTextIfChanged(count, "—");
      setLabelIfChanged(
        count,
        english
          ? "Checking product publication status"
          : "جارٍ التحقق من حالة نشر المنتجات",
      );
      return;
    }

    const published = products.filter((product) => pmxStat(product) === "on")
      .length;
    const formattedCount = new Intl.NumberFormat(
      english ? "en-US" : "ar-u-nu-latn",
    ).format(published);
    setTextIfChanged(count, formattedCount);
    setLabelIfChanged(
      count,
      english
        ? `${formattedCount} published products`
        : `${formattedCount} منتج منشور`,
    );
  }

  function sync() {
    if (location.hash.split("?")[0] !== "#dash/products") return;
    addPricingIcon();
    const root = document.getElementById("dc");
    if (root) enhanceHeader(root);
  }

  const observer = new MutationObserver(sync);
  const languageObserver = new MutationObserver(sync);
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }
  languageObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"],
  });
  window.addEventListener("hashchange", sync);
  sync();
})();
