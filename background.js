chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'wl-save-pdp',
      title: 'Save product page to local wishlist',
      contexts: ['page'],
      documentUrlPatterns: [
        'https://www.amazon.in/*',
        'https://amazon.in/*',
        'https://www.worthing.in/*',
        'https://worthing.in/*',
      ],
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'wl-save-pdp' || tab?.id == null) return;
  await tryScrapeTabAndSave(tab.id);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'ADD_TO_WISHLIST') {
    addToWishlist(message.payload).then(sendResponse).catch((err) => {
      sendResponse({ ok: false, error: String(err?.message || err) });
    });
    return true;
  }
  if (message.type === 'PATCH_WISHLIST_ITEM') {
    patchWishlistItem(message.payload).then(sendResponse).catch((err) => {
      sendResponse({ ok: false, error: String(err?.message || err) });
    });
    return true;
  }
  if (message.type === 'ADD_FROM_ACTIVE_TAB') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const tab = tabs[0];
      if (!tab?.id) {
        sendResponse({ ok: false, error: 'No active tab.' });
        return;
      }
      const r = await tryScrapeTabAndSave(tab.id);
      sendResponse(r);
    });
    return true;
  }
});

async function tryScrapeTabAndSave(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['universal-page-scrape.js'],
    });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () =>
        typeof wlUniversalTabScrape === 'function' ? wlUniversalTabScrape() : null,
    });
    if (!result) {
      return { ok: false, error: 'Open a product page (Amazon /dp/… or Worthing /products/…).' };
    }
    return addToWishlist(result);
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

/**
 * @param {{ imageUrl: string, merchant?: string }} opts
 */
function imageFetchOpts(opts) {
  const merchant = opts.merchant || 'amazon.in';
  const headers =
    merchant === 'worthing.in'
      ? {
          Referer: 'https://www.worthing.in/',
          Origin: 'https://www.worthing.in',
          Accept: 'image/*,*/*',
        }
      : {
          Referer: 'https://www.amazon.in/',
          Accept: 'image/*,*/*',
        };
  return { credentials: 'omit', headers };
}

async function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * @param {{ merchant?: string, pageUrl: string, title: string, author?: string, price: string, description: string, imageUrl: string }} payload
 */
async function addToWishlist(payload) {
  const merchant = payload.merchant || 'amazon.in';
  let imageDataUrl = null;
  const src = payload.imageUrl || '';

  if (src) {
    try {
      const res = await fetch(src, imageFetchOpts({ merchant }));
      if (!res.ok) throw new Error(`Image fetch ${res.status}`);
      const blob = await res.blob();
      imageDataUrl = await blobToDataUrl(blob);
    } catch (e) {
      console.warn('Wishlist: could not download image', e);
    }
  }

  const item = {
    id: crypto.randomUUID(),
    pageUrl: payload.pageUrl,
    title: payload.title || 'Untitled',
    author: payload.author || '',
    price: payload.price || '',
    description: payload.description || '',
    addedAt: new Date().toISOString(),
    imageDataUrl,
    folderId: null,
    merchant,
    imageSourceUrl: src || null,
  };

  const { wishlist, wishlistFolders } = await chrome.storage.local.get({
    wishlist: [],
    wishlistFolders: [],
  });
  const list = Array.isArray(wishlist) ? wishlist : [];
  list.unshift(item);
  await chrome.storage.local.set({
    wishlist: list,
    wishlistFolders: Array.isArray(wishlistFolders) ? wishlistFolders : [],
  });
  return { ok: true, item };
}

/**
 * @param {{ id: string, patch: { price?: string, imageSourceUrl?: string|null, refreshImage?: boolean } }} payload
 */
async function patchWishlistItem(payload) {
  const raw = await chrome.storage.local.get({ wishlist: [] });
  const wishlist = Array.isArray(raw.wishlist) ? raw.wishlist : [];
  const idx = wishlist.findIndex((w) => w.id === payload.id);
  if (idx < 0) return { ok: false, error: 'Item not found.' };

  const it = wishlist[idx];
  const p = payload.patch || {};
  if (p.price !== undefined) it.price = p.price;
  if ('imageSourceUrl' in p) it.imageSourceUrl = p.imageSourceUrl ? String(p.imageSourceUrl).trim() : null;

  if (p.refreshImage) {
    const url = it.imageSourceUrl || '';
    if (!url) return { ok: false, error: 'No image URL to download.' };
    try {
      const res = await fetch(url, imageFetchOpts({ merchant: it.merchant || 'amazon.in' }));
      if (!res.ok) throw new Error(`Image fetch ${res.status}`);
      const blob = await res.blob();
      it.imageDataUrl = await blobToDataUrl(blob);
    } catch (e) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  wishlist[idx] = it;
  await chrome.storage.local.set({ wishlist });
  return { ok: true, item: it };
}
