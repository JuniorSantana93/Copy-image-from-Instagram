const PHOTO_MENU_URLS = [
  "https://www.instagram.com/",
  "https://www.instagram.com/p/*",
  "https://www.imdb.com/*"
];
const PHOTO_MENU_ITEMS = [
  { id: "open-image-new-tab", message: "contextOpenImage" },
  { id: "save-image-as", message: "contextSaveImage" },
  { id: "copy-image", message: "copyImage" },
  { id: "copy-image-address", message: "contextCopyImageAddress" },
  { id: "search-image-google", message: "contextSearchImage" }
];

chrome.runtime.onInstalled.addListener(createPhotoContextMenu);

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "DOWNLOAD_CONTEXT_URL" && message.url) {
    downloadContextUrl(message.url)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message || "Could not start the download." }));
    return true;
  }
  if (message?.type !== "COPY_INSTAGRAM_IMAGE_URL" || !message.url) return;
  fetchImageAsBase64(message.url)
    .then((image) => sendResponse({ ok: true, ...image }))
    .catch((error) => sendResponse({ ok: false, error: error.message || chrome.i18n.getMessage("imageLoadFailed") || "Could not load the photo." }));
  return true;
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id || !PHOTO_MENU_ITEMS.some((item) => item.id === info.menuItemId)) return;
  chrome.tabs.sendMessage(tab.id, { type: "GET_PHOTO_CONTEXT_TARGET" }, (target) => {
    if (chrome.runtime.lastError || !target?.imageUrl) return;
    runPhotoContextAction(info.menuItemId, target.imageUrl, tab.id);
  });
});

function createPhotoContextMenu() {
  chrome.contextMenus.removeAll(() => {
    for (const item of PHOTO_MENU_ITEMS) {
      chrome.contextMenus.create({
        id: item.id,
        title: chrome.i18n.getMessage(item.message),
        contexts: ["page", "image"],
        documentUrlPatterns: PHOTO_MENU_URLS
      });
    }
  });
}

async function runPhotoContextAction(action, imageUrl, tabId) {
  try {
    switch (action) {
      case "open-image-new-tab":
        await chrome.tabs.create({ url: imageUrl });
        break;
      case "save-image-as":
        await downloadContextUrl(imageUrl);
        break;
      case "copy-image":
        chrome.tabs.sendMessage(tabId, { type: "COPY_CONTEXT_IMAGE", url: imageUrl });
        break;
      case "copy-image-address":
        chrome.tabs.sendMessage(tabId, { type: "COPY_CONTEXT_IMAGE_ADDRESS", url: imageUrl });
        break;
      case "search-image-google":
        await chrome.tabs.create({ url: `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(imageUrl)}` });
        break;
    }
  } catch {
    chrome.tabs.sendMessage(tabId, { type: "SHOW_CONTEXT_ERROR" });
  }
}

async function downloadContextUrl(url) {
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== "https:") throw new Error("Only secure HTTPS links can be downloaded.");
  await chrome.downloads.download({ url: parsedUrl.href, saveAs: true });
}

async function fetchImageAsBase64(url) {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) {
    const loadError = chrome.i18n.getMessage("imageLoadFailed") || "Could not load the photo.";
    throw new Error(`${loadError} (${response.status})`);
  }
  const blob = await response.blob();
  if (!blob.type.startsWith("image/")) throw new Error(chrome.i18n.getMessage("invalidImage") || "The selected address did not return an image.");

  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return { mimeType: blob.type, base64: btoa(binary) };
}

