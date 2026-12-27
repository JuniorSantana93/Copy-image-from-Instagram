(() => {
  const SCRIPT_VERSION = "1.0.9";
  if (window.__copyInstagramImageScriptVersion === SCRIPT_VERSION) return;
  window.__copyInstagramImageScriptVersion = SCRIPT_VERSION;

  let lastPostRoot = null;
  let lastPostMenuButton = null;

  const cameraButtonObserver = new MutationObserver(addCameraButtons);
  cameraButtonObserver.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("load", (event) => {
    if (event.target?.tagName === "IMG") addCameraButtons();
  }, true);
  addCameraButtons();

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.('button, [role="button"]');
    if (!button) return;
    if (matchesLocalizedLabel(button, "moreOptionsLabels")) {
      lastPostRoot = findPostRoot(button);
      lastPostMenuButton = button;
      return;
    }
    if (matchesLocalizedLabel(button, "shareButtonLabels")) {
      lastPostRoot = null;
      lastPostMenuButton = null;
    }
  }, true);

  const postMenuObserver = new MutationObserver(addCopyImageMenuItem);
  postMenuObserver.observe(document.documentElement, { childList: true, subtree: true });
  addCopyImageMenuItem();
  let openPhotoContextMenu = null;
  document.addEventListener("contextmenu", handlePhotoContextMenu, true);
  document.addEventListener("pointerdown", closePhotoContextMenuFromOutside, true);
  document.addEventListener("keydown", closePhotoContextMenuFromKeyboard, true);
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "COPY_CONTEXT_IMAGE" && message.url) {
      copyImageUrl(message.url);
      sendResponse({ ok: true });
      return;
    }
    if (message?.type === "SHOW_CONTEXT_ERROR") {
      showToast(localizedMessage("contextDownloadFailed", "Could not start the download."));
    }
  });

  function handlePhotoContextMenu(event) {
    if (event.target.closest?.("[data-copy-instagram-photo-menu]")) return;
    const image = findImageAtPoint(event.clientX, event.clientY);
    if (!image) return;

    let post = null;
    if (isInstagramPage()) {
      if (/^\/direct(?:\/|$)/i.test(location.pathname) || image.closest('[role="dialog"]')) return;
      post = image.closest("article");
      if (!isPhotoPost(post) || !post.contains(image)) return;
    } else if (!isImdbPage()) {
      return;
    }

    const imageUrl = image.currentSrc || image.src;
    if (!imageUrl) return;
    event.preventDefault();
    event.stopPropagation();
    showPhotoContextMenu(event.clientX, event.clientY, imageUrl);
  }

  function isInstagramPage() {
    return /(^|\.)instagram\.com$/i.test(location.hostname);
  }

  function isImdbPage() {
    return /(^|\.)imdb\.com$/i.test(location.hostname);
  }

  function findImageAtPoint(x, y) {
    return document.elementsFromPoint(x, y)
      .map((element) => element.closest?.("img"))
      .find((image) => {
        if (!image || !isUsableContextImage(image)) return false;
        const rect = image.getBoundingClientRect();
        return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
      }) || null;
  }

  function isUsableContextImage(image) {
    if (!image?.isConnected || !(image.currentSrc || image.src)) return false;
    if (image.naturalWidth <= 150 || image.naturalHeight <= 150) return false;
    if (getComputedStyle(image).visibility === "hidden") return false;
    const rect = image.getBoundingClientRect();
    return rect.width > 80 && rect.height > 80;
  }

  function showPhotoContextMenu(x, y, imageUrl) {
    closePhotoContextMenu();
    const menu = document.createElement("div");
    menu.dataset.copyInstagramPhotoMenu = "true";
    menu.setAttribute("role", "menu");
    Object.assign(menu.style, {
      position: "fixed", zIndex: "2147483647", minWidth: "286px", maxWidth: "360px",
      padding: "4px 0", background: "#1f1f1f", color: "#f1f3f4",
      border: "1px solid #383838", borderRadius: "4px", boxShadow: "0 3px 10px #0008",
      font: '13px "Segoe UI", Arial, sans-serif', overflow: "hidden"
    });

    const items = [
      { key: "contextOpenImage", fallback: "Open image in new tab", action: () => window.open(imageUrl, "_blank", "noopener") },
      { key: "contextSaveImage", fallback: "Save image as...", action: () => saveContextImage(imageUrl) },
      { key: "copyImage", fallback: "Copy image", action: () => copyImageUrl(imageUrl) },
      { key: "contextCopyImageAddress", fallback: "Copy image address", action: () => copyContextImageAddress(imageUrl) },
      { key: "contextSearchImage", fallback: "Search image with Google", action: () => window.open(`https://lens.google.com/uploadbyurl?url=${encodeURIComponent(imageUrl)}`, "_blank", "noopener") }
    ];

    for (const item of items) {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.tabIndex = 0;
      button.textContent = localizedMessage(item.key, item.fallback);
      Object.assign(button.style, {
        display: "block", width: "100%", minHeight: "27px", padding: "5px 20px",
        border: "0", background: "transparent", color: "inherit", textAlign: "left",
        font: "inherit", lineHeight: "17px", whiteSpace: "nowrap", cursor: "default"
      });
      button.addEventListener("mouseenter", () => { button.style.background = "#3a3a3a"; });
      button.addEventListener("mouseleave", () => { button.style.background = "transparent"; });
      button.addEventListener("click", (clickEvent) => {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
        closePhotoContextMenu();
        item.action();
      });
      menu.append(button);
    }

    document.body.append(menu);
    const bounds = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - bounds.width - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - bounds.height - 4))}px`;
    openPhotoContextMenu = menu;
    menu.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
  }

  function closePhotoContextMenu() {
    openPhotoContextMenu?.remove();
    openPhotoContextMenu = null;
  }

  function closePhotoContextMenuFromOutside(event) {
    if (!event.target.closest?.("[data-copy-instagram-photo-menu]")) closePhotoContextMenu();
  }

  function closePhotoContextMenuFromKeyboard(event) {
    if (event.key === "Escape") closePhotoContextMenu();
  }

  async function saveContextImage(url) {
    try {
      const result = await chrome.runtime.sendMessage({ type: "DOWNLOAD_CONTEXT_URL", url });
      if (!result?.ok) throw new Error(result?.error || localizedMessage("contextDownloadFailed", "Could not start the download."));
    } catch (error) {
      showToast(error.message || localizedMessage("contextDownloadFailed", "Could not start the download."));
    }
  }

  async function copyContextImageAddress(url) {
    try {
      await navigator.clipboard.writeText(url);
      showToast(localizedMessage("contextImageAddressCopied", "Image address copied"));
    } catch (error) {
      showToast(error.message || localizedMessage("copyFailed", "Copy failed."));
    }
  }

  function addCameraButtons() {
    const buttons = [...document.querySelectorAll('button, [role="button"]')];
    const openPostMenu = findOpenPostMenu();
    for (const shareButton of buttons) {
      if (openPostMenu?.contains(shareButton)) continue;
      if (!matchesLocalizedLabel(shareButton, "shareButtonLabels")) continue;

      const post = findPostRoot(shareButton) || shareButton.closest("article") || shareButton.parentElement.parentElement;
      if (!isPhotoPost(post)) continue;
      if (post.querySelector('[data-copy-instagram-camera="true"]')) continue;

      const cameraButton = shareButton.cloneNode(true);
      cameraButton.removeAttribute("data-testid");
      cameraButton.dataset.copyInstagramCamera = "true";
      const copyImageLabel = localizedMessage("copyImage", "Copy image");
      cameraButton.setAttribute("aria-label", copyImageLabel);
      cameraButton.setAttribute("title", copyImageLabel);
      cameraButton.setAttribute("type", "button");
      cameraButton.style.display = "inline-flex";
      cameraButton.style.alignItems = "center";
      cameraButton.style.justifyContent = "center";
      cameraButton.style.flex = "0 0 auto";
      cameraButton.replaceChildren(createCameraIcon());
      cameraButton.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        copyPostImage(post, shareButton);
      });

      const saveButton = buttons.find((button) => matchesLocalizedLabel(button, "saveButtonLabels") && post?.contains(button));
      insertAfterShareCount(shareButton, saveButton, cameraButton, post);
    }
  }

  function addCopyImageMenuItem() {
    if (!lastPostMenuButton?.isConnected || !isPhotoPost(lastPostRoot)) return;
    const menu = findOpenPostMenu();
    if (!menu || menu.querySelector('[data-copy-instagram-menu-copy="true"]')) return;
    const copyLinkItem = [...menu.querySelectorAll('[role="menuitem"], button, [role="button"]')]
      .find((item) => matchesLocalizedText(item.innerText || "", "copyLinkLabels"));
    if (!copyLinkItem) return;

    const copyImageItem = copyLinkItem.cloneNode(true);
    copyImageItem.removeAttribute("href");
    copyImageItem.removeAttribute("data-testid");
    copyImageItem.dataset.copyInstagramMenuCopy = "true";
    copyImageItem.setAttribute("role", copyLinkItem.getAttribute("role") || "button");
    const copyImageLabel = localizedMessage("copyImage", "Copy image");
    copyImageItem.setAttribute("aria-label", copyImageLabel);
    copyImageItem.tabIndex = 0;
    copyImageItem.style.cursor = "pointer";
    copyImageItem.style.borderRadius = "8px";
    copyImageItem.addEventListener("mouseenter", () => {
      copyImageItem.style.backgroundColor = "rgba(255, 255, 255, 0.1)";
    });
    copyImageItem.addEventListener("mouseleave", () => {
      copyImageItem.style.backgroundColor = "";
    });
    copyImageItem.addEventListener("focus", () => {
      copyImageItem.style.backgroundColor = "rgba(255, 255, 255, 0.1)";
    });
    copyImageItem.addEventListener("blur", () => {
      copyImageItem.style.backgroundColor = "";
    });
    copyImageItem.querySelectorAll("svg, img, [role='img']").forEach((icon) => icon.remove());

    const label = copyImageItem.querySelector("span");
    if (label) label.textContent = copyImageLabel;
    else copyImageItem.textContent = copyImageLabel;

    const post = lastPostRoot;
    const menuButton = lastPostMenuButton;
    copyImageItem.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      copyPostImage(post, menuButton);
    });
    copyLinkItem.parentElement.insertBefore(copyImageItem, copyLinkItem);
  }

  function findOpenPostMenu() {
    const candidates = [...document.querySelectorAll('[role="dialog"], [role="menu"], [data-visualcompletion="ignore-dynamic"]')];
    return candidates.reverse().find((node) => matchesLocalizedText(node.innerText || "", "copyLinkLabels"));
  }

  function insertAfterShareCount(shareButton, saveButton, cameraButton, post) {
    const directSiblings = [...(shareButton.parentElement?.children || [])];
    const shareIndex = directSiblings.indexOf(shareButton);
    const adjacentCount = directSiblings.slice(shareIndex + 1, shareIndex + 3).find(isShareCountElement);
    if (adjacentCount) {
      adjacentCount.after(cameraButton);
      return;
    }

    if (!post.closest('[role="dialog"]')) {
      shareButton.after(cameraButton);
      return;
    }

    if (saveButton && post.contains(saveButton)) {
      const ancestors = new Set();
      for (let node = shareButton; node && post.contains(node); node = node.parentElement) ancestors.add(node);
      for (let node = saveButton; node && post.contains(node); node = node.parentElement) {
        if (!ancestors.has(node)) continue;
        const shareBranch = getChildBranch(node, shareButton);
        const saveBranch = getChildBranch(node, saveButton);
        if (shareBranch && saveBranch && shareBranch.parentElement === saveBranch.parentElement) {
          shareBranch.after(cameraButton);
          return;
        }
      }
    }

    shareButton.after(cameraButton);
  }

  function isShareCountElement(element) {
    const label = (element.innerText || element.textContent || "").trim();
    return /^\d[\d.,\s\u00a0]*(?:mil(?:h(?:ão|ões))?|k|m)?(?:\s+(?:compartilhamentos?|shares?))?$/i.test(label);
  }

  function getChildBranch(ancestor, descendant) {
    let branch = descendant;
    while (branch?.parentElement && branch.parentElement !== ancestor) branch = branch.parentElement;
    return branch?.parentElement === ancestor ? branch : null;
  }

  function getAccessibleLabel(button) {
    const nestedLabels = [...button.querySelectorAll("[aria-label], [title], [alt]")]
      .map((node) => `${node.getAttribute("aria-label") || ""} ${node.getAttribute("title") || ""} ${node.getAttribute("alt") || ""}`)
      .join(" ");
    return `${button.getAttribute("aria-label") || ""} ${button.getAttribute("title") || ""} ${button.innerText || ""} ${nestedLabels}`.toLowerCase();
  }

  function localizedMessage(key, fallback = "") {
    try {
      return typeof chrome !== "undefined" ? (chrome.i18n?.getMessage(key) || fallback) : fallback;
    } catch {
      return fallback;
    }
  }

  function localizedLabels(key) {
    return localizedMessage(key).split("|").map((label) => label.trim().toLowerCase()).filter(Boolean);
  }

  function matchesLocalizedLabel(element, key) {
    const label = getAccessibleLabel(element);
    return localizedLabels(key).some((candidate) => label.includes(candidate));
  }

  function matchesLocalizedText(text, key) {
    const normalized = text.toLowerCase();
    return localizedLabels(key).some((candidate) => normalized.includes(candidate));
  }

  function createCameraIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "#ffffff");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");

    const body = document.createElementNS(svg.namespaceURI, "rect");
    body.setAttribute("x", "3");
    body.setAttribute("y", "3");
    body.setAttribute("width", "18");
    body.setAttribute("height", "18");
    body.setAttribute("rx", "5");
    const lens = document.createElementNS(svg.namespaceURI, "circle");
    lens.setAttribute("cx", "12");
    lens.setAttribute("cy", "12");
    lens.setAttribute("r", "4");
    const flash = document.createElementNS(svg.namespaceURI, "circle");
    flash.setAttribute("cx", "17.4");
    flash.setAttribute("cy", "6.7");
    flash.setAttribute("r", "0.8");
    svg.append(body, lens, flash);
    return svg;
  }

  async function copyPostImage(post, anchor = null) {
    const url = getPostImageUrl(post) || findNearestImageUrl(anchor);
    await copyImageUrl(url);
  }

  async function copyImageUrl(url) {
    if (!url) {
      showToast(localizedMessage("imageNotFound", "Could not find a photo in this post."));
      return;
    }
    try {
      const result = await chrome.runtime.sendMessage({ type: "COPY_INSTAGRAM_IMAGE_URL", url });
      if (!result?.ok) throw new Error(result?.error || localizedMessage("copyFailed", "Could not copy the photo."));
      await writeImageToClipboard(result.base64, result.mimeType);
      showToast(localizedMessage("imageCopied", "Image copied"));
    } catch (error) {
      showToast(error.message || localizedMessage("copyFailed", "Could not copy the photo."));
    }
  }

  async function writeImageToClipboard(base64, mimeType) {
    if (!base64 || !mimeType?.startsWith("image/")) {
      throw new Error(localizedMessage("serviceWorkerNoImageData", "The image data was not returned."));
    }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    const bitmap = await createImageBitmap(new Blob([bytes], { type: mimeType }));
    try {
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error(localizedMessage("imageProcessingError", "Could not process the photo."));
      context.drawImage(bitmap, 0, 0);
      const png = await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error(localizedMessage("imageConversionError", "Could not convert the photo to PNG."))), "image/png");
      });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    } finally {
      bitmap.close();
    }
  }

  function findPostRoot(node) {
    const article = node?.closest("article");
    if (article) return article;
    for (let ancestor = node?.parentElement, depth = 0; ancestor && depth < 12; ancestor = ancestor.parentElement, depth += 1) {
      if (getPostImageUrl(ancestor)) return ancestor;
    }
    return null;
  }

  function isPhotoPost(root) {
    if (!root || root.querySelector("video")) return false;
    return [...root.querySelectorAll("img")].some((image) =>
      image.currentSrc && image.naturalWidth > 150 && image.naturalHeight > 150 &&
      getVisibleImageArea(image, root) > 0 && getComputedStyle(image).visibility !== "hidden"
    );
  }

  function getPostImageUrl(root) {
    if (!root) return null;
    const images = [...root.querySelectorAll("img")]
      .filter((image) => {
        if (!image.currentSrc || image.naturalWidth <= 150 || image.naturalHeight <= 150) return false;
        return getVisibleImageArea(image, root) > 0 && getComputedStyle(image).visibility !== "hidden";
      });
    images.sort((a, b) => getVisibleImageArea(b, root) - getVisibleImageArea(a, root));
    return images[0]?.currentSrc || images[0]?.src || null;
  }

  function getVisibleImageArea(image, root) {
    const rect = image.getBoundingClientRect();
    let left = rect.left;
    let top = rect.top;
    let right = rect.right;
    let bottom = rect.bottom;

    for (let ancestor = image.parentElement; ancestor && ancestor !== root.parentElement; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor);
      if (/hidden|clip|scroll|auto/.test(style.overflowX)) {
        const bounds = ancestor.getBoundingClientRect();
        left = Math.max(left, bounds.left);
        right = Math.min(right, bounds.right);
      }
      if (/hidden|clip|scroll|auto/.test(style.overflowY)) {
        const bounds = ancestor.getBoundingClientRect();
        top = Math.max(top, bounds.top);
        bottom = Math.min(bottom, bounds.bottom);
      }
      if (ancestor === root) break;
    }

    return Math.max(0, right - left) * Math.max(0, bottom - top);
  }

  function findNearestImageUrl(anchor) {
    if (!anchor) return null;
    const anchorRect = anchor.getBoundingClientRect();
    const candidates = [...document.querySelectorAll("img")]
      .filter((image) => image.currentSrc && image.naturalWidth > 150 && image.naturalHeight > 150)
      .map((image) => {
        const rect = image.getBoundingClientRect();
        const dx = Math.max(rect.left - anchorRect.right, anchorRect.left - rect.right, 0);
        const dy = Math.max(rect.top - anchorRect.bottom, anchorRect.top - rect.bottom, 0);
        return { image, distance: Math.hypot(dx, dy), area: rect.width * rect.height };
      })
      .filter((candidate) => candidate.area > 0)
      .sort((a, b) => a.distance - b.distance || b.area - a.area);
    return candidates[0]?.image.currentSrc || null;
  }

  function showToast(text) {
    document.querySelectorAll("[data-copy-instagram-toast]").forEach((toast) => toast.remove());
    const toast = document.createElement("div");
    toast.dataset.copyInstagramToast = "true";
    toast.textContent = text;
    Object.assign(toast.style, {
      position: "fixed", left: "50%", bottom: "32px", transform: "translateX(-50%)",
      zIndex: "2147483647", padding: "12px 18px", background: "#262626", color: "white",
      borderRadius: "8px", font: "14px Arial, sans-serif", boxShadow: "0 2px 12px #0008"
    });
    document.body.append(toast);
    setTimeout(() => toast.remove(), 2600);
  }
})();

