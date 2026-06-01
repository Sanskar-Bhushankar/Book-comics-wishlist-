/**
 * Injected programmatically via two executeScript calls (Chrome forbids func+files together).
 * PDP-only: Amazon /dp/, Worthing /products/
 */
function wlUniversalTabScrape() {
  function t(el) {
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }
  function pick(sels, root = document) {
    for (const sel of sels) {
      const el = root.querySelector(sel);
      const x = t(el);
      if (x) return x;
    }
    return '';
  }
  function abs(src) {
    if (!src) return '';
    if (src.startsWith('//')) return `https:${src}`;
    if (src.startsWith('/')) return `${location.origin}${src}`;
    return src;
  }

  function worthingMainOfferRoot() {
    const single = document.querySelector('.product-single');
    if (single) return single;
    const pi = document.querySelector('[id^="ProductInfo-"], product-info');
    if (pi instanceof Element) return pi.closest('section, .shopify-section') || pi;
    return document.querySelector('main .product:first-of-type');
  }

  function normPriceStr(s) {
    return (s || '').replace(/\s+/g, ' ').trim();
  }

  function isWorthingTrashPrice(text) {
    const x = normPriceStr(text);
    if (!x) return true;
    if (/^save\s*-?\s*\d/i.test(x)) return true;
    if (/\bsave\b/i.test(x) && /%/.test(x) && !/rs\.?\s*\d/i.test(x) && !/₹\s*\d/.test(x)) return true;
    return false;
  }

  function looksWorthingMoneyish(text) {
    const x = normPriceStr(text);
    return /\brs\.?\s*[0-9,]+(?:\.[0-9]{2})?\b/i.test(x) || /₹\s*[0-9,]+(?:\.[0-9]{2})?/.test(x);
  }

  function worthingPickPriceFromDOM(rootEl) {
    const root =
      rootEl ||
      document.querySelector('.product-single') ||
      document.querySelector('[class*="product-single"]') ||
      document.querySelector('main .product') ||
      document.body;

    const selList = [
      '.price-item--sale .money',
      '[class*="price-item--sale"] .money',
      'product-price .money',
      '.product__price .money',
      '[class*="price"] .money:not(.compare-at)',
      '.sale-price .money',
      '.money.price',
      '.price:not(.badge) .money',
    ];

    for (const sel of selList) {
      for (const el of root.querySelectorAll(sel)) {
        const txt = normPriceStr(t(el));
        if (isWorthingTrashPrice(txt)) continue;
        if (!/\d/.test(txt)) continue;
        if (looksWorthingMoneyish(txt)) return txt;
      }
    }

    for (const el of root.querySelectorAll('.money')) {
      const txt = normPriceStr(t(el));
      if (!isWorthingTrashPrice(txt) && looksWorthingMoneyish(txt)) return txt;
    }

    const block = [...root.querySelectorAll('p, span, div')]
      .find((n) => /sale\s+price/i.test(normPriceStr(t(n)).slice(0, 40)));
    if (block) {
      const par = normPriceStr(t(block.parentElement));
      const m = par.match(/(?:Rs\.?\s*|₹\s*)([0-9,]+\.[0-9]{2})/i);
      if (m && m[0]) return m[0].trim();
    }

    return '';
  }

  function amazonPdpPayload() {
    const title = pick(['#productTitle', 'h1#title span', 'span#productTitle', 'h1.a-size-base-plus']);
    const by = document.querySelector('#bylineInfo, #contributorInfoID');
    let author = '';
    if (by) {
      const a = by.querySelector('a');
      author = a ? t(a) : t(by);
    }
    if (!author) author = pick(['.author .a-link-normal', '[data-hook="brand-link"]']);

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
        '#corePriceDisplay_mobile_feature_div .a-price .a-offscreen',
        '#apex_desktop .a-price .a-offscreen',
        'span[data-a-size="medium_plus"].a-price',
        '.a-price .a-offscreen',
      ]);
    }

    let desc = pick(['#bookDescription_feature_div span.a-size-base', '#bookDescription_feature_div']);
    if (!desc) {
      const bullets = document.querySelector('#feature-bullets');
      desc = bullets ? t(bullets).slice(0, 8000) : '';
    }
    if (!desc) desc = t(document.querySelector('#productDescription_feature_div')).slice(0, 8000);

    const detailRows = [];
    document.querySelectorAll('#detailBullets_feature_div li, #prodDetails tr').forEach((el) => {
      const s = t(el);
      if (s.length > 2) detailRows.push(s);
    });
    const parts = detailRows.slice(0, 40).join('\n').slice(0, 6000);
    const description = [desc, parts].filter(Boolean).join('\n\n---\n\n').slice(0, 14000);

    const img =
      document.querySelector('#landingImage') ||
      document.querySelector('#imgBlkFront') ||
      document.querySelector('#main-image-container img') ||
      document.querySelector('#main-image img') ||
      document.querySelector('.a-dynamic-image[data-a-dynamic-image]');
    let imageUrl =
      img?.getAttribute('data-old-hires') ||
      img?.getAttribute('data-a-dynamic-image') ||
      img?.src ||
      '';
    if (!imageUrl && img?.dataset) imageUrl = img.dataset.oldHires || img.dataset.dynamicImageAttribute || '';
    imageUrl = abs(imageUrl);

    return {
      merchant: 'amazon.in',
      pageUrl: location.href,
      title: title || 'Untitled',
      author,
      price,
      description,
      imageUrl,
    };
  }

  function worthingFromJsonLd() {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    let title = '';
    let imageUrl = '';
    let description = '';
    let priceDisp = '';

    function walk(node) {
      if (!node) return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (typeof node !== 'object') return;

      let types = node['@type'];
      if (types && !Array.isArray(types)) types = [types];
      const isProd = types && types.includes('Product');
      if (!isProd) {
        walk(node['@graph']);
        walk(node.mainEntity);
        walk(node.hasPart);
        return;
      }

      title = title || node.name || '';
      const img = node.image;
      if (typeof img === 'string') imageUrl = imageUrl || img;
      else if (Array.isArray(img) && img[0]) imageUrl = imageUrl || img[0];
      description = description || node.description || '';

      const offers = node.offers || node.aggregateOffer || null;
      if (offers) {
        const o = Array.isArray(offers) ? offers[0] : offers;
        if (typeof o.price === 'number')
          priceDisp = `${o.priceCurrency === 'USD' ? '$' : o.priceCurrency === 'INR' ? '₹' : ''}${o.price}`;
        else if (o.priceCurrency && o.price !== undefined && o.price !== '')
          priceDisp = `${o.priceCurrency} ${o.price}`;
      }

      walk(node.mainEntity);
    }

    scripts.forEach((s) => {
      try {
        const j = JSON.parse(s.textContent.trim());
        if (j && j['@graph']) walk(j['@graph']);
        else walk(j);
      } catch (_) {
        /* ignore */
      }
    });

    const ogImg = document.querySelector('meta[property="og:image"]')?.content;
    if (!imageUrl && ogImg) imageUrl = abs(ogImg);

    const ogTitle = document.querySelector('meta[property="og:title"]')?.content;
    if (!title && ogTitle) title = ogTitle.trim();

    let bodyDesc = '';
    const descBlk = document.querySelector('.product__description') || document.querySelector('[class*="product-single__description"]') || document.querySelector('.rte');
    if (descBlk) bodyDesc = t(descBlk).slice(0, 14000);

    const mergedDesc = description || bodyDesc;

    const offerRoot = worthingMainOfferRoot();
    let priceDom = worthingPickPriceFromDOM(offerRoot);
    let priceLd = '';
    if (priceDisp && !isWorthingTrashPrice(priceDisp)) priceLd = priceDisp;

    let price =
      priceDom ||
      priceLd ||
      pick(['.price-item--sale .money', '.price-item--regular .money'], offerRoot || document);
    if (isWorthingTrashPrice(price)) price = '';

    price = normPriceStr(price || '');

    const skuBody = document.body.innerText.slice(0, 80000);
    const skuM = skuBody.match(/SKU\s*[:-]\s*([^\s|,\n]+)/i);
    const skuTxt = skuM ? skuM[1] : '';

    const authorSku = skuTxt ? `SKU: ${skuTxt}` : '';

    return {
      merchant: 'worthing.in',
      pageUrl: location.href,
      title: title || pick(['h1.product-single__title', 'h1[class*="product"]', '.product-meta h1', 'h1']),
      author: authorSku,
      price,
      description: mergedDesc ? mergedDesc.slice(0, 14000) : bodyDesc.slice(0, 14000),
      imageUrl: abs(imageUrl),
    };
  }

  function worthingPdpPayload() {
    try {
      return worthingFromJsonLd();
    } catch {
      return {
        merchant: 'worthing.in',
        pageUrl: location.href,
        title: pick(['h1']),
        author: '',
        price: '',
        description: '',
        imageUrl: '',
      };
    }
  }

  const h = location.hostname;
  const path = location.pathname;

  const amazonPdp =
    /amazon\.in$/i.test(h) &&
    (/\/dp\/[A-Z0-9]{10}/i.test(path) ||
      /\/gp\/product\/[A-Z0-9]{10}/i.test(path) ||
      /[?&]dp=[A-Z0-9]{10}/i.test(location.search));

  const worthingPdp = /worthing\.in$/i.test(h) && /^\/products\//i.test(path);

  if (amazonPdp) return amazonPdpPayload();
  if (worthingPdp) return worthingPdpPayload();
  return null;
}
