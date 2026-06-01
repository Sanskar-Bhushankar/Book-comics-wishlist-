const addTab = document.getElementById('addTab');
const openWishlist = document.getElementById('openWishlist');
const status = document.getElementById('status');
const recentGrid = document.getElementById('recentGrid');
const recentEmpty = document.getElementById('recentEmpty');
const importBtn = document.getElementById('importBtn');
const importFile = document.getElementById('importFile');
const exportBtn = document.getElementById('exportBtn');

function formatShortDate(iso) {
  try {
    return new Date(iso).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return '';
  }
}

async function renderRecent() {
  const { wishlist } = await wlGetState();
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

    const dt = document.createElement('span');
    dt.className = 'recent-date';
    dt.textContent = formatShortDate(it.addedAt);

    meta.appendChild(a);
    meta.appendChild(pr);
    meta.appendChild(dt);
    card.appendChild(tw);
    card.appendChild(meta);
    recentGrid.appendChild(card);
  }
}

function scrapeInTab(tabId) {
  return chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      function t(el) {
        return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
      }
      function pick(sels) {
        for (const sel of sels) {
          const el = document.querySelector(sel);
          if (el && t(el)) return t(el);
        }
        return '';
      }
      const title = pick(['#productTitle', 'h1#title span', 'span#productTitle']);
      const by = document.querySelector('#bylineInfo, #contributorInfoID');
      let author = '';
      if (by) {
        const a = by.querySelector('a');
        author = a ? t(a) : t(by);
      }
      const whole = document.querySelector('.a-price .a-price-whole');
      const frac = document.querySelector('.a-price .a-price-fraction');
      let price = '';
      if (whole) {
        const w = whole.innerText.trim().replace(/^[^\d]*|[^\d]*$/g, '') || whole.textContent.trim();
        const f = frac ? frac.textContent.trim() : '';
        const sym = pick(['.a-price-symbol', '.a-price .a-price-symbol']) || '₹';
        price = `${sym}${w}${f ? `.${f}` : ''}`.trim();
      } else {
        price = pick([
          '#corePrice_feature_div .a-price .a-offscreen',
          '#apex_desktop .a-price .a-offscreen',
          '.a-price .a-offscreen',
        ]);
      }
      const bookDesc = pick(['#bookDescription_feature_div span.a-size-base', '#bookDescription_feature_div']);
      const bullets = document.querySelector('#feature-bullets');
      const descPart = bookDesc.slice(0, 8000) || (bullets ? t(bullets).slice(0, 8000) : '');
      const descEl = document.querySelector('#productDescription_feature_div');
      const fallback = descPart || t(descEl).slice(0, 8000);
      const detailRows = [];
      document.querySelectorAll('#detailBullets_feature_div li, #prodDetails tr').forEach((el) => {
        const s = t(el);
        if (s.length > 2) detailRows.push(s);
      });
      const description = [fallback, detailRows.slice(0, 40).join('\n')].filter(Boolean).join('\n\n---\n\n').slice(0, 14000);

      const imgEl =
        document.querySelector('#landingImage') ||
        document.querySelector('#imgBlkFront') ||
        document.querySelector('#main-image-container img');
      let imageUrl =
        imgEl?.getAttribute('data-old-hires') ||
        imgEl?.getAttribute('data-a-dynamic-image') ||
        imgEl?.src ||
        '';
      if (imageUrl.startsWith('//')) imageUrl = `https:${imageUrl}`;
      else if (imageUrl.startsWith('/')) imageUrl = `${location.origin}${imageUrl}`;

      return {
        pageUrl: location.href,
        title,
        author,
        price,
        description,
        imageUrl,
      };
    },
  });
}

addTab.addEventListener('click', async () => {
  status.textContent = '';
  status.style.color = '';
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    status.textContent = 'No active tab.';
    status.style.color = '#c45500';
    return;
  }
  try {
    const [{ result }] = await scrapeInTab(tab.id);
    const okUrl =
      /\/dp\/[A-Z0-9]{10}/i.test(tab.url || '') ||
      /\/gp\/product\/[A-Z0-9]{10}/i.test(tab.url || '');
    if (!result?.title && !okUrl) {
      status.textContent = 'Open an Amazon.in product page (URL contains /dp/… or /gp/product/…).';
      status.style.color = '#c45500';
      return;
    }
    const res = await chrome.runtime.sendMessage({ type: 'ADD_TO_WISHLIST', payload: result });
    if (res?.ok) {
      status.textContent = 'Saved to wishlist.';
      status.style.color = '#067d62';
      await renderRecent();
    } else {
      status.textContent = res?.error || 'Could not save.';
      status.style.color = '#c45500';
    }
  } catch (e) {
    status.textContent = String(e?.message || e);
    status.style.color = '#c45500';
  }
});

openWishlist.addEventListener('click', () => {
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
    await renderRecent();
  } catch (e) {
    status.textContent = String(e?.message || e);
    status.style.color = '#c45500';
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.wishlist || changes.wishlistFolders)) renderRecent();
});

renderRecent();
