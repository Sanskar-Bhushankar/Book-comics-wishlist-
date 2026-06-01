(() => {
  const BTN_ID = 'worthing-local-wishlist-btn';
  const MENU_ID = 'wl-worthing-grid-ctx';

  function normStr(s) {
    return (s || '').replace(/\s+/g, ' ').trim();
  }

  /** “Save 0%” style badges vs real Rs./₹ money. */
  function isTrashWorthingMoney(text) {
    const x = normStr(text);
    if (!x) return true;
    if (/^save\s*-?\s*\d/i.test(x)) return true;
    if (/\bsave\b/i.test(x) && /%/.test(x) && !/\brs\.?\s*\d/i.test(x) && !/₹/.test(x)) return true;
    return false;
  }

  function looksRsMoney(text) {
    const x = normStr(text);
    return /\brs\.?\s*[0-9,]+(?:\.[0-9]{2})?\b/i.test(x) || /₹\s*[0-9,]+(?:\.[0-9]{2})?/.test(x);
  }

  function normPath(pathname) {
    return decodeURIComponent(pathname || '')
      .replace(/\/+$/, '')
      .toLowerCase();
  }

  function pathFromHref(hrefStr) {
    try {
      return new URL(hrefStr, location.origin).pathname;
    } catch {
      return '';
    }
  }

  function closeMenu() {
    document.getElementById(MENU_ID)?.remove();
  }

  function t(el) {
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function abs(u) {
    if (!u) return '';
    if (u.startsWith('//')) return `https:${u}`;
    if (u.startsWith('/')) return `${location.origin}${u}`;
    return u;
  }

  function isChromeLink(a) {
    return !!a.closest(
      'header, nav, .header, .header__menu, #shopify-section-header, .drawer, .menu-drawer, .mobile-nav, .announcement-bar, footer',
    );
  }

  function findProductTile(el) {
    if (!(el instanceof Element)) return null;
    return el.closest(
      [
        'product-recommendations li',
        'product-recommendations .grid__item',
        '#shopify-section-product-recommendations .grid__item',
        'section[id*="related-products"] .grid__item',
        '.related-products li.grid__item',
        '.complementary-products .grid__item',
        '.cart-recommendations .grid__item',
        'splide-slide .grid__item',
        'li.grid__item',
        '.grid__item',
        'li[class*="grid__item"]',
        '[data-product-id]',
        'product-card',
        '.card-wrapper.product-card-wrapper',
        '.collection-product-card',
        'li.product-grid__item',
        'li[class*="ProductGrid"]',
        'article.card--product',
        'article[class*="card--product"]',
        '.card--product',
        '.card-wrapper',
      ].join(','),
    );
  }

  function pickProductAnchorInTile(tile) {
    const candidates = [...tile.querySelectorAll('a[href*="/products/"]')].filter((a) => {
      if (isChromeLink(a)) return false;
      const h = (a.getAttribute('href') || '').trim();
      if (!h || h === '#' || h.toLowerCase().startsWith('javascript:')) return false;
      const cls = (a.className && String(a.className)) || '';
      if (/quick-view|quickview|quick_view|drawer|modal|no-js-hidden/i.test(cls)) return false;
      return true;
    });
    if (!candidates.length) return null;

    function score(a) {
      let s = 0;
      const cls = (a.className && String(a.className)) || '';
      if (cls.includes('full-unstyled-link')) s += 5;
      if (a.querySelector('h1, h2, h3, h4')) s += 3;
      const h = a.getAttribute('href') || '';
      if (!/[?&](variant|ref|utm)=/i.test(h)) s += 1;
      const tx = t(a).length;
      if (tx > 12) s += 1;
      return s;
    }

    candidates.sort((x, y) => score(y) - score(x));
    return candidates[0];
  }

  function pickPriceInsideShell(shell) {
    const nodes = [
      ...shell.querySelectorAll('.money, .price-item--sale, [class*="price-item"], .price'),
    ];

    /** Prefer elements that visibly look like ₹ / Rs. */
    let bestShort = '';

    for (const el of nodes) {
      const txt = normStr(t(el));
      if (isTrashWorthingMoney(txt)) continue;
      if (!/\d/.test(txt)) continue;
      if (!looksRsMoney(txt)) continue;
      if (txt.length < 60 && !bestShort) bestShort = txt;
    }

    if (bestShort) return bestShort;

    for (const el of shell.querySelectorAll('*')) {
      const txt = normStr(t(el));
      if (txt.length > 80 || txt.length < 6) continue;
      if (!looksRsMoney(txt)) continue;
      if (isTrashWorthingMoney(txt)) continue;
      return txt;
    }

    return '';
  }

  /**
   * @param {HTMLAnchorElement} link
   * @param {Element | null} tile - if passed, restricts image/title/price to this tile only
   */
  function listingPayloadFromLink(link, tile) {
    const raw = (link.getAttribute('href') || '').trim();
    if (!raw.includes('/products/')) return null;
    const href = new URL(raw, location.origin).href;

    let shell =
      tile ||
      findProductTile(link) ||
      link.closest('[class*="card-wrapper"], [class*="product-card"], li, article');

    if (shell) {
      const inner = findProductTile(shell);
      if (inner && inner !== shell) shell = inner;
    }
    if (!shell) shell = link.parentElement;

    const img =
      shell.querySelector(
        '.card__media img, .media img, .product-card__image img, [class*="product"] img, img',
      ) || link.querySelector('img');
    const rawSrc =
      img?.currentSrc ||
      img?.srcset?.split(',')[0]?.trim().split(/\s+/)[0] ||
      img?.src ||
      img?.dataset?.src ||
      '';
    const imgUrl = abs(rawSrc || '');

    let title = (img?.alt || '').trim();
    if (!title) {
      title = t(
        shell.querySelector(
          '.card__heading, .card__information h3, .product-card-title, h3 a, h3, h2, .full-unstyled-link',
        ),
      );
    }
    if (!title) title = t(link);

    let price = pickPriceInsideShell(shell);

    return {
      merchant: 'worthing.in',
      pageUrl: href,
      title: title.slice(0, 500) || 'Product',
      author: '',
      price,
      description: title.slice(0, 2000),
      imageUrl: imgUrl,
    };
  }

  function resolveListingProductFromEvent(e) {
    const target = e.target;
    if (!(target instanceof Element)) return null;

    const fromPoint = document.elementsFromPoint(e.clientX, e.clientY);
    for (const el of fromPoint) {
      if (!(el instanceof Element)) continue;

      const tile = findProductTile(el);
      if (tile) {
        const a = pickProductAnchorInTile(tile);
        if (a) return listingPayloadFromLink(a, tile);
      }

      const a = el.closest('a[href*="/products/"]');
      if (a && !isChromeLink(a)) {
        const tile2 = findProductTile(a);
        return listingPayloadFromLink(a, tile2);
      }
    }

    const link = target.closest('a[href*="/products/"]');
    if (link && !isChromeLink(link)) {
      return listingPayloadFromLink(link, findProductTile(link));
    }
    return null;
  }

  function showMenu(clientX, clientY, payload) {
    closeMenu();
    const d = document.createElement('div');
    d.id = MENU_ID;
    d.style.cssText =
      'position:fixed;z-index:2147483647;min-width:200px;background:#fff;border:1px solid #ccc;box-shadow:0 4px 12px rgba(0,0,0,.15);border-radius:8px;font:13px system-ui,Segoe UI,Roboto,sans-serif;padding:4px 0;';
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Add to local wishlist (this product)';
    b.style.cssText =
      'display:block;width:100%;text-align:left;padding:8px 12px;border:none;background:#fff;cursor:pointer;font:inherit;';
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
    (ev) => {
      if (!ev.target.closest(`#${MENU_ID}`)) closeMenu();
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

  document.addEventListener(
    'contextmenu',
    (e) => {
      if (!location.hostname.endsWith('worthing.in')) return;

      const isPdp = /^\/products\//i.test(location.pathname);

      if (isPdp) {
        if (e.target instanceof Element && e.target.closest('header, nav, footer, .drawer, .menu-drawer')) {
          return;
        }
      }

      let pay = null;
      const cand = resolveListingProductFromEvent(e);
      const here = normPath(location.pathname);

      if (!isPdp) {
        pay = cand && cand.pageUrl ? cand : null;
      } else {
        /** PDP: tile-resolved product only if URL path differs → “You may also like” clicks. */
        if (cand?.pageUrl) {
          const there = normPath(pathFromHref(cand.pageUrl));
          if (there && there !== here) pay = cand;
        }
        if (!pay && typeof wlUniversalTabScrape === 'function') {
          pay = wlUniversalTabScrape();
        }
      }

      if (!pay || !pay.pageUrl) return;

      e.preventDefault();
      e.stopPropagation();
      showMenu(e.clientX, e.clientY, pay);
    },
    true,
  );

  const isPdpInit = /^\/products\//i.test(location.pathname);
  if (isPdpInit) {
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
      border: '1px solid #334',
      background: '#eef2ff',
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
        if (!payload) throw new Error('Could not read this product.');
        const res = await chrome.runtime.sendMessage({ type: 'ADD_TO_WISHLIST', payload });
        if (res?.ok) {
          btn.textContent = 'Saved ✓';
          btn.style.background = '#a6f0c8';
        } else {
          btn.textContent = res?.error || 'Error';
          btn.style.background = '#ffb3b3';
        }
      } catch (err) {
        btn.textContent = 'Failed';
        btn.style.background = '#ffb3b3';
      }
      setTimeout(() => {
        btn.textContent = prev;
        btn.style.background = '#eef2ff';
        btn.disabled = false;
      }, 2200);
    });
    document.body.appendChild(btn);
  }
})();
