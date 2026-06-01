/** @typedef {{ id: string, name: string, createdAt: string }} WishlistFolder */
/** @typedef {{ id: string, pageUrl: string, title: string, author: string, price: string, description: string, addedAt: string, imageDataUrl: string | null, folderId: string | null, merchant?: string, imageSourceUrl?: string | null }} WishlistItem */

/**
 * @returns {Promise<{ wishlist: WishlistItem[], folders: WishlistFolder[] }>}
 */
async function wlGetState() {
  const raw = await chrome.storage.local.get({ wishlist: [], wishlistFolders: [] });
  const wishlist = Array.isArray(raw.wishlist)
    ? raw.wishlist.map((it) => ({
        ...it,
        folderId: it.folderId ?? null,
        merchant: it.merchant || 'amazon.in',
        imageSourceUrl: it.imageSourceUrl ?? null,
      }))
    : [];
  const folders = Array.isArray(raw.wishlistFolders) ? raw.wishlistFolders : [];
  return { wishlist, folders };
}

/**
 * @param {{ wishlist: WishlistItem[], folders: WishlistFolder[] }} state
 */
async function wlSetState(state) {
  await chrome.storage.local.set({
    wishlist: state.wishlist,
    wishlistFolders: state.folders,
  });
}
