const saveTabBtn = document.getElementById('saveTab');
const openWishlistBtn = document.getElementById('openWishlist');
const status = document.getElementById('status');
const recentGrid = document.getElementById('recentGrid');
const recentEmpty = document.getElementById('recentEmpty');
const importBtn = document.getElementById('importBtn');
const importFile = document.getElementById('importFile');
const exportBtn = document.getElementById('exportBtn');
const stCount = document.getElementById('stCount');
const stFolders = document.getElementById('stFolders');
const stSum = document.getElementById('stSum');
const stUnknown = document.getElementById('stUnknown');
const folderTotalsBody = document.getElementById('folderTotalsBody');

function formatShortDate(iso) {
  try {
    return new Date(iso).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return '';
  }
}

function merchantLabel(m) {
  if (m === 'worthing.in') return 'Worthing.in';
  if (m === 'amazon.in') return 'Amazon.in';
  return m || 'Other';
}

function refreshStats() {
  return wlGetState().then(({ wishlist, folders }) => {
    const n = wishlist.length;
    stCount.textContent = String(n);
    stFolders.textContent = String(folders.length);

    let sumAll = 0;
    let unknown = 0;
    const folderMap = Object.create(null);
    for (const f of folders) {
      folderMap[f.id] = { name: f.name, count: 0, sum: 0 };
    }
    const unc = { name: 'Uncategorized', count: 0, sum: 0 };

    for (const it of wishlist) {
      const num = wlParseInrNumeric(it.price);
      if (num === null) unknown++;
      else sumAll += num;

      const fid = it.folderId;
      if (!fid) {
        unc.count++;
        if (num !== null) unc.sum += num;
      } else if (folderMap[fid]) {
        folderMap[fid].count++;
        if (num !== null) folderMap[fid].sum += num;
      }
    }

    stSum.textContent =
      Number.isFinite(sumAll) ? (Math.round(sumAll * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 0 }) : '0';
    stUnknown.textContent = String(unknown);

    folderTotalsBody.innerHTML = '';
    function row(name, count, sum) {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td');
      td1.textContent = name;
      const td2 = document.createElement('td');
      td2.textContent = String(count);
      const td3 = document.createElement('td');
      td3.textContent =
        sum > 0 ? (Math.round(sum * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 0 }) : '—';
      tr.append(td1, td2, td3);
      folderTotalsBody.appendChild(tr);
    }

    row(unc.name, unc.count, unc.sum);
    for (const f of folders) {
      const b = folderMap[f.id];
      row(b.name, b.count, b.sum);
    }

    renderRecentInternal(wishlist);
  });
}

function renderRecentInternal(wishlist) {
  const last = wishlist.slice(0, 2);
  recentGrid.innerHTML = '';
  if (!last.length) {
    recentEmpty.classList.add('visible');
    return;
  }
  recentEmpty.classList.remove('visible');
  for (const it of last) {
    const card = document.createElement('article');
    card.className = 'recent-card';
    const tw = document.createElement('div');
    tw.className = 'recent-thumb';
    if (it.imageDataUrl) {
      const img = document.createElement('img');
      img.src = it.imageDataUrl;
      img.alt = '';
      tw.appendChild(img);
    } else {
      const ph = document.createElement('span');
      ph.className = 'recent-placeholder';
      ph.textContent = 'No cover';
      tw.appendChild(ph);
    }

    const meta = document.createElement('div');
    meta.className = 'recent-meta';
    const a = document.createElement('a');
    a.href = it.pageUrl;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = it.title || 'Untitled';

    const pr = document.createElement('span');
    pr.className = 'recent-price';
    pr.textContent = it.price || '—';

    const src = document.createElement('span');
    src.className = 'recent-date';
    src.textContent = merchantLabel(it.merchant);

    const dt = document.createElement('span');
    dt.className = 'recent-date';
    dt.textContent = formatShortDate(it.addedAt);

    meta.appendChild(a);
    meta.appendChild(pr);
    meta.appendChild(src);
    meta.appendChild(dt);
    card.appendChild(tw);
    card.appendChild(meta);
    recentGrid.appendChild(card);
  }
}

saveTabBtn.addEventListener('click', async () => {
  status.textContent = '';
  status.style.color = '';
  try {
    const res = await chrome.runtime.sendMessage({ type: 'ADD_FROM_ACTIVE_TAB' });
    if (res?.ok) {
      status.textContent = 'Saved.';
      status.style.color = '#067d62';
      await refreshStats();
    } else {
      status.textContent = res?.error || 'Could not save.';
      status.style.color = '#c45500';
    }
  } catch (e) {
    status.textContent = String(e?.message || e);
    status.style.color = '#c45500';
  }
});

openWishlistBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('wishlist.html') });
});

exportBtn.addEventListener('click', async () => {
  exportBtn.disabled = true;
  status.textContent = '';
  status.style.color = '';
  try {
    const state = await wlGetState();
    if (!state.wishlist.length) {
      status.textContent = 'Nothing to export yet.';
      status.style.color = '#c45500';
      return;
    }
    const blob = await wlBuildBackupZip(state);
    const day = new Date().toISOString().slice(0, 10);
    wlTriggerDownload(blob, `amazon-wishlist-backup-${day}.zip`);
    status.textContent = 'ZIP download started.';
    status.style.color = '#067d62';
  } catch (e) {
    status.textContent = String(e?.message || e);
    status.style.color = '#c45500';
  } finally {
    exportBtn.disabled = false;
  }
});

importBtn.addEventListener('click', () => importFile.click());

importFile.addEventListener('change', async () => {
  const file = importFile.files?.[0];
  importFile.value = '';
  if (!file) return;
  status.textContent = '';
  status.style.color = '';
  try {
    const buf = await file.arrayBuffer();
    const restored = await wlParseBackupZip(buf);
    const msg = [
      `Folders: ${restored.folders.length}`,
      `Products: ${restored.wishlist.length}`,
      'Replace everything currently stored?',
    ].join('\n');
    if (!confirm(msg)) return;
    await wlSetState({ wishlist: restored.wishlist, folders: restored.folders });
    status.textContent = 'Import complete.';
    status.style.color = '#067d62';
    await refreshStats();
  } catch (e) {
    status.textContent = String(e?.message || e);
    status.style.color = '#c45500';
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.wishlist || changes.wishlistFolders)) refreshStats();
});

refreshStats();
