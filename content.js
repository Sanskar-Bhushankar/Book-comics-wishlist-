(() => {
  const BTN_ID = 'amazon-local-wishlist-btn';
  const MENU_ID = 'wl-amazon-grid-ctx';

  function closeMenu() {
    document.getElementById(MENU_ID)?.remove();
  }

  function text(el) {
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function showMenu(clientX, clientY, payload) {
    closeMenu();
    const d = document.createElement('div');
    d.id = MENU_ID;
    d.style.cssText =
      'position:fixed;z-index:2147483647;min-width:200px;background:#fff;border:1px solid #d5d9d9;box-shadow:0 4px 12px rgba(0,0,0,.15);border-radius:8px;font:13px system-ui,Segoe UI,Roboto,sans-serif;padding:4px 0;';
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Add to local wishlist (this product)';
    b.style.cssText =
      'display:block;width:100%;text-align:left;padding:8px 12px;border:none;background:#fff;cursor:pointer;font:inherit;color:#0f1111;';
    b.addEventListener('mouseenter', () => {
      b.style.background = '#f0f2f2';
    });
    b.addEventListener('mouseleave', () => {
      b.style.background = '#fff';
    });
    b.addEventListener('click', async () => {
      closeMenu();
      try {
        const res = await chrome.runtime.sendMessage({ type: 'ADD_TO_WISHLIST', payload });
        if (!res?.ok) alert(res?.error || 'Save failed');
      } catch (err) {
        alert(String(err?.message || err));
      }
    });
    d.appendChild(b);
    document.body.appendChild(d);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mx = Math.min(clientX, vw - d.offsetWidth - 8);
    const my = Math.min(clientY, vh - d.offsetHeight - 8);
    d.style.left = `${Math.max(4, mx)}px`;
    d.style.top = `${Math.max(4, my)}px`;
  }

  document.addEventListener(
    'click',
    (e) => {
      if (!e.target.closest(`#${MENU_ID}`)) closeMenu();
    },
    true,
  );
  document.addEventListener(
    'scroll',
    () => {
      closeMenu();
    },
    true,
  );

  function scrapeAmazonSearchCard(card) {
    const asin = card.getAttribute('data-asin');
    if (!asin || asin === '') return null;
    const a =
      card.querySelector('h2 a[href*="/dp/"]') ||
      card.querySelector('a.a-link-normal[href*="/dp/"]') ||
      card.querySelector(`a[href*="/dp/${asin}"]`);
    if (!a) return null;
    const href = new URL(a.href, location.origin).href;

    const img = card.querySelector('img.s-image, img[data-image-latency]');
    let imageUrl = img?.src || img?.getAttribute('data-src') || '';
    if (imageUrl.startsWith('//')) imageUrl = `https:${imageUrl}`;

    const price =
      text(card.querySelector('.a-price .a-offscreen')) ||
      (() => {
        const w = card.querySelector('.a-price .a-price-whole');
        const sym = text(card.querySelector('.a-price-symbol')) || '₹';
        const f = text(card.querySelector('.a-price-fraction'));
        return w ? `${sym}${text(w)}${f ? `.${f}` : ''}` : '';
      })();

    let title = text(card.querySelector('h2 a span, h2 span')).slice(0, 500);
    if (!title) title = text(card.querySelector('.a-text-normal')).slice(0, 500);

    return {
      merchant: 'amazon.in',
      pageUrl: href,
      title: title || 'Amazon product',
      author: '',
      price,
      description: title.slice(0, 2000),
      imageUrl,
    };
  }

  document.addEventListener(
    'contextmenu',
    (e) => {
      if (!/amazon\.in$/i.test(location.hostname)) return;
      if (document.querySelector('#dp')?.contains(e.target)) return;
      const card = e.target.closest('[data-asin]:not([data-asin=""])');
      if (!card) return;
      const pay = scrapeAmazonSearchCard(card);
      if (!pay) return;
      e.preventDefault();
      e.stopPropagation();
      showMenu(e.clientX, e.clientY, pay);
    },
    true,
  );

  function ensureProductButton() {
    if (document.getElementById(BTN_ID)) return;
    const btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.textContent = 'Add to local wishlist';
    Object.assign(btn.style, {
      position: 'fixed',
      right: '16px',
      bottom: '16px',
      zIndex: '2147483646',
      padding: '10px 14px',
      fontSize: '14px',
      fontWeight: '600',
      borderRadius: '8px',
      border: '1px solid #c45500',
      background: '#ffd814',
      color: '#0f1111',
      cursor: 'pointer',
      boxShadow: '0 2px 8px rgba(0,0,0,.2)',
    });
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const prev = btn.textContent;
      btn.textContent = 'Saving…';
      try {
        const payload =
          typeof wlUniversalTabScrape === 'function' ? wlUniversalTabScrape() : null;
        if (!payload) throw new Error('Could not read product on this page.');
        const res = await chrome.runtime.sendMessage({ type: 'ADD_TO_WISHLIST', payload });
        if (res?.ok) {
          btn.textContent = 'Saved ✓';
          btn.style.background = '#7fda69';
        } else {
          btn.textContent = res?.error || 'Error';
          btn.style.background = '#ffcccc';
        }
      } catch (err) {
        btn.textContent = 'Failed';
        btn.style.background = '#ffcccc';
      }
      setTimeout(() => {
        btn.textContent = prev;
        btn.style.background = '#ffd814';
        btn.disabled = false;
      }, 2200);
    });
    document.body.appendChild(btn);
  }

  const isProductPage =
    /\/dp\/[A-Z0-9]{10}/i.test(location.pathname) ||
    /\/gp\/product\/[A-Z0-9]{10}/i.test(location.pathname) ||
    /[?&]dp=[A-Z0-9]{10}/i.test(location.search);
  if (isProductPage) {
    ensureProductButton();
  }
})();
