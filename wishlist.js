const grid = document.getElementById('grid');
const empty = document.getElementById('empty');
const tpl = document.getElementById('cardTpl');
const refreshBtn = document.getElementById('refresh');
const clearAllBtn = document.getElementById('clearAll');
const exportZipBtn = document.getElementById('exportZip');
const folderListEl = document.getElementById('folderList');
const createFolderBtn = document.getElementById('createFolder');
const filterLabel = document.getElementById('filterLabel');
const openDashBtn = document.getElementById('openDash');

const CARD_MENU_ID = 'wl-card-ctx-menu';
const editOverlay = document.getElementById('editOverlay');
const editPrice = document.getElementById('editPrice');
const editImgUrl = document.getElementById('editImgUrl');
const editRefetch = document.getElementById('editRefetch');
const editSave = document.getElementById('editSave');
const editCancel = document.getElementById('editCancel');

/** @type {'all' | 'none' | string} none = uncategorized */
let activeFolderFilter = 'all';
/** @type {string | null} */
let editingItemId = null;

function merchantLabel(m) {
  if (m === 'worthing.in') return 'Worthing.in';
  if (m === 'amazon.in') return 'Amazon.in';
  return m || 'Amazon.in';
}

function closeCardMenu() {
  document.getElementById(CARD_MENU_ID)?.remove();
}

/** @param {Record<string, unknown>} item stored wishlist row */
function showWishlistCardMenu(x, y, item) {
  closeCardMenu();
  const d = document.createElement('div');
  d.id = CARD_MENU_ID;
  d.style.cssText =
    'position:fixed;z-index:2147483647;min-width:220px;background:#fff;border:1px solid #d5d9d9;box-shadow:0 4px 12px rgba(0,0,0,.18);border-radius:8px;font:13px system-ui,Segoe UI,Roboto,sans-serif;padding:4px 0;';

  function mk(label, handler) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText =
      'display:block;width:100%;text-align:left;padding:8px 12px;border:none;background:#fff;cursor:pointer;font:inherit;color:#0f1111;';
    b.addEventListener('mouseenter', () => {
      b.style.background = '#f0f2f2';
    });
    b.addEventListener('mouseleave', () => {
      b.style.background = '#fff';
    });
    b.addEventListener('click', () => {
      closeCardMenu();
      handler();
    });
    return b;
  }

  d.appendChild(
    mk('Edit image URL & price…', () => {
      openEditModal(item);
    }),
  );
  document.body.appendChild(d);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const mx = Math.min(x, vw - d.offsetWidth - 8);
  const my = Math.min(y, vh - d.offsetHeight - 8);
  d.style.left = `${Math.max(4, mx)}px`;
  d.style.top = `${Math.max(4, my)}px`;
}

document.addEventListener(
  'click',
  (e) => {
    if (!(e.target instanceof Element)) return;
    if (!e.target.closest(`#${CARD_MENU_ID}`)) closeCardMenu();
  },
  true,
);

function openEditModal(item) {
  editingItemId = item.id;
  editPrice.value = item.price || '';
  editImgUrl.value = item.imageSourceUrl || '';
  editRefetch.checked = false;
  editOverlay.classList.remove('hidden');
}

function closeEditModal() {
  editingItemId = null;
  editOverlay.classList.add('hidden');
}

editCancel.addEventListener('click', closeEditModal);

editOverlay.addEventListener('click', (e) => {
  if (e.target === editOverlay) closeEditModal();
});

editSave.addEventListener('click', async () => {
  if (!editingItemId) return;
  const res = await chrome.runtime.sendMessage({
    type: 'PATCH_WISHLIST_ITEM',
    payload: {
      id: editingItemId,
      patch: {
        price: editPrice.value,
        imageSourceUrl: editImgUrl.value.trim() || null,
        refreshImage: editRefetch.checked,
      },
    },
  });
  if (res?.ok) {
    closeEditModal();
    await load();
  } else {
    alert(res?.error || 'Could not save.');
  }
});

function formatDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

function folderNameMap(folders) {
  const m = Object.create(null);
  for (const f of folders) m[f.id] = f.name;
  return m;
}

function filteredItems(wishlist) {
  if (activeFolderFilter === 'all') return wishlist;
  if (activeFolderFilter === 'none') return wishlist.filter((it) => !it.folderId);
  return wishlist.filter((it) => it.folderId === activeFolderFilter);
}

function renderFolderSidebar(state) {
  const { wishlist, folders } = state;
  folderListEl.innerHTML = '';

  const unc = wishlist.filter((it) => !it.folderId).length;
  const all = wishlist.length;

  function addLi(key, label, count, isActive) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'folder-item' + (isActive ? ' active' : '');
    btn.textContent = `${label} (${count})`;
    btn.addEventListener('click', () => {
      activeFolderFilter = key;
      wlRender(state);
    });
    li.appendChild(btn);
    folderListEl.appendChild(li);
  }

  addLi('all', 'All items', all, activeFolderFilter === 'all');
  addLi('none', 'Uncategorized', unc, activeFolderFilter === 'none');

  for (const f of folders) {
    const c = wishlist.filter((it) => it.folderId === f.id).length;
    const li = document.createElement('li');
    li.className = 'folder-li';
    const row = document.createElement('div');
    row.className = 'folder-li-row';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'folder-item folder-item-named' + (activeFolderFilter === f.id ? ' active' : '');
    btn.textContent = `${f.name} (${c})`;
    btn.addEventListener('click', () => {
      activeFolderFilter = f.id;
      wlRender(state);
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'folder-delete';
    del.title = 'Delete folder';
    del.setAttribute('aria-label', `Delete folder ${f.name}`);
    del.textContent = '×';
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm(`Delete folder “${f.name}”? Items will move to Uncategorized.`)) return;
      const s = await wlGetState();
      s.folders = s.folders.filter((x) => x.id !== f.id);
      for (const it of s.wishlist) {
        if (it.folderId === f.id) it.folderId = null;
      }
      await wlSetState(s);
      if (activeFolderFilter === f.id) activeFolderFilter = 'all';
      wlRender(await wlGetState());
    });

    row.appendChild(btn);
    row.appendChild(del);
    li.appendChild(row);
    folderListEl.appendChild(li);
  }
}

function setFilterBanner(folders) {
  const names = folderNameMap(folders);
  let line = '';
  if (activeFolderFilter === 'all') line = 'Showing: all items';
  else if (activeFolderFilter === 'none') line = 'Showing: Uncategorized only';
  else line = `Showing folder: ${names[activeFolderFilter] || 'Unknown'}`;
  filterLabel.textContent =
    `${line} · Right‑click any card → edit saved image URL & price (downloads cover when checked).`;
}

function fillFolderSelect(select, folders, selectedId, itemIdForLabel) {
  select.innerHTML = '';
  select.setAttribute('aria-label', 'Move item to folder');
  const unc = document.createElement('option');
  unc.value = '';
  unc.textContent = 'Uncategorized';
  select.appendChild(unc);
  for (const f of folders) {
    const opt = document.createElement('option');
    opt.value = f.id;
    opt.textContent = f.name;
    select.appendChild(opt);
  }
  select.value = selectedId || '';
  const label = select.closest('.folder-row')?.querySelector('.fld-label');
  if (label && itemIdForLabel) label.setAttribute('for', `fld-${itemIdForLabel}`);
  select.id = `fld-${itemIdForLabel}`;
}

function renderGrid(items, folders) {
  grid.innerHTML = '';
  if (!items.length) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  for (const item of items) {
    const node = tpl.content.cloneNode(true);
    const cardEl = node.querySelector('.card');
    const img = node.querySelector('.thumb');
    const title = node.querySelector('.card-title');
    const meta = node.querySelector('.meta');
    const price = node.querySelector('.price');
    const desc = node.querySelector('.desc');
    const added = node.querySelector('.added');
    const link = node.querySelector('.link');
    const remove = node.querySelector('.remove');
    const sel = node.querySelector('.folder-select');

    if (!cardEl) continue;

    if (item.imageDataUrl) {
      img.src = item.imageDataUrl;
      img.alt = item.title || 'Cover';
    } else {
      img.removeAttribute('src');
      img.alt = 'No cover saved';
      img.style.opacity = '0.35';
    }

    title.textContent = item.title || 'Untitled';
    const metaBits = [`Source: ${merchantLabel(item.merchant)}`];
    if (item.author) metaBits.unshift(`Author: ${item.author}`);
    meta.textContent = metaBits.join(' · ');
    price.textContent = item.price || '';
    desc.textContent = item.description || '';
    added.textContent = `Added: ${formatDate(item.addedAt)}`;
    link.href = item.pageUrl;

    cardEl.dataset.itemId = item.id;

    cardEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showWishlistCardMenu(e.clientX, e.clientY, item);
    });

    fillFolderSelect(sel, folders, item.folderId, item.id);
    sel.addEventListener('change', async () => {
      const s = await wlGetState();
      const found = s.wishlist.find((w) => w.id === item.id);
      if (found) found.folderId = sel.value || null;
      await wlSetState(s);
      wlRender(await wlGetState());
    });

    remove.addEventListener('click', async () => {
      const s = await wlGetState();
      await wlSetState({ wishlist: s.wishlist.filter((w) => w.id !== item.id), folders: s.folders });
      wlRender(await wlGetState());
    });

    grid.appendChild(node);
  }
}

function wlRender(state) {
  closeCardMenu();
  setFilterBanner(state.folders);
  renderFolderSidebar(state);
  renderGrid(filteredItems(state.wishlist), state.folders);
}

async function load() {
  wlRender(await wlGetState());
}

openDashBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});

createFolderBtn.addEventListener('click', async () => {
  const name = prompt('Folder name?', '');
  if (!name || !name.trim()) return;
  const s = await wlGetState();
  s.folders.push({
    id: crypto.randomUUID(),
    name: name.trim(),
    createdAt: new Date().toISOString(),
  });
  await wlSetState(s);
  activeFolderFilter = s.folders[s.folders.length - 1].id;
  wlRender(await wlGetState());
});

refreshBtn.addEventListener('click', load);

clearAllBtn.addEventListener('click', async () => {
  if (!confirm('Remove all saved products and folders from this extension?')) return;
  await chrome.storage.local.set({ wishlist: [], wishlistFolders: [] });
  activeFolderFilter = 'all';
  await load();
});

exportZipBtn.addEventListener('click', async () => {
  exportZipBtn.disabled = true;
  try {
    const state = await wlGetState();
    if (!state.wishlist.length) {
      alert('Nothing to export yet.');
      return;
    }
    const blob = await wlBuildBackupZip(state);
    const day = new Date().toISOString().slice(0, 10);
    wlTriggerDownload(blob, `amazon-wishlist-backup-${day}.zip`);
  } catch (e) {
    alert(String(e?.message || e));
  } finally {
    exportZipBtn.disabled = false;
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.wishlist || changes.wishlistFolders)) load();
});

load();
