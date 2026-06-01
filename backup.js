/* global JSZip */

function wlDataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(',');
  if (parts.length < 2) throw new Error('Bad data URL');
  const head = parts[0];
  const b64 = parts.slice(1).join(',');
  const mime = head.match(/data:([^;]+)/)?.[1] || 'application/octet-stream';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

function wlExtFromDataUrl(dataUrl) {
  const m = dataUrl.match(/^data:image\/(\w+);/i);
  if (!m) return 'bin';
  return m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
}

function wlMimeFromPath(p) {
  const ext = (p.split('.').pop() || '').toLowerCase();
  const map = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
  return map[ext] || 'application/octet-stream';
}

/** @returns {Promise<Blob>} */
async function wlBuildBackupZip(state) {
  const zip = new JSZip();
  const imgRoot = zip.folder('images');

  const items = [];
  for (const it of state.wishlist) {
    /** @type {Record<string, unknown>} */
    const row = {
      id: it.id,
      pageUrl: it.pageUrl,
      title: it.title,
      author: it.author,
      price: it.price,
      description: it.description,
      addedAt: it.addedAt,
      folderId: it.folderId ?? null,
      merchant: it.merchant || 'amazon.in',
      imageSourceUrl: it.imageSourceUrl || null,
    };
    let imageFile = null;
    if (it.imageDataUrl && /^data:image\//i.test(it.imageDataUrl)) {
      const ext = wlExtFromDataUrl(it.imageDataUrl);
      const fname = `${it.id}.${ext}`;
      imageFile = `images/${fname}`;
      imgRoot.file(fname, wlDataUrlToBlob(it.imageDataUrl));
    }
    row.imageFile = imageFile;
    items.push(row);
  }

  const payload = {
    format: 'amazon-local-wishlist',
    version: 1,
    exportedAt: new Date().toISOString(),
    folders: state.folders,
    items,
  };

  zip.file('wishlist-data.json', JSON.stringify(payload, null, 2));
  zip.file('index.html', wlBuildExportHtml(payload));
  return zip.generateAsync({ type: 'blob' });
}

function wlJsonForHtmlScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** @param {{ folders: object[], items: object[] }} payload */
function wlBuildExportHtml(payload) {
  const embedded = wlJsonForHtmlScript(payload);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>Wishlist backup</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, Segoe UI, Roboto, sans-serif; background: #f3f3f3; color: #0f1111; }
    header { padding: 20px 24px; background: #131921; color: #fff; }
    h1 { margin: 0; font-size: 22px; }
    .sub { margin: 8px 0 0; opacity: .85; font-size: 14px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 16px;
      padding: 20px 24px 40px;
      max-width: 1400px;
      margin: 0 auto;
    }
    .card {
      background: #fff; border-radius: 12px; overflow: hidden; border: 1px solid #d5d9d9;
      box-shadow: 0 1px 3px rgba(15,17,17,.12); display: flex; flex-direction: column;
    }
    .thumb-wrap {
      background: #f0f2f2; aspect-ratio: 3/4; display: flex; align-items: center; justify-content: center; padding: 12px;
    }
    .thumb { max-width: 100%; max-height: 100%; object-fit: contain; }
    .body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 6px; }
    .card-title { margin: 0; font-size: 15px; font-weight: 700; line-height: 1.35; }
    .meta { margin: 0; font-size: 13px; color: #565959; }
    .price { margin: 0; font-size: 16px; font-weight: 700; }
    .desc { margin: 0; font-size: 12px; color: #565959; line-height: 1.45; white-space: pre-wrap; max-height: 6.5em; overflow: hidden; }
    .added { margin: 0; font-size: 12px; color: #007185; }
    a.link { font-size: 13px; font-weight: 600; color: #007185; text-decoration: none; }
    a.link:hover { text-decoration: underline; }
    .folder { font-size: 12px; color: #565959; }
  </style>
</head>
<body>
  <header>
    <h1>Amazon local wishlist (export)</h1>
    <p class="sub">Open this file from the extracted backup folder so cover images load from the <code>images</code> folder.</p>
  </header>
  <div id="grid" class="grid"></div>
  <script id="wl-export-json" type="application/json">${embedded}</script>
  <script>
    (function () {
      var raw = document.getElementById('wl-export-json').textContent;
      var data = JSON.parse(raw);
      var folders = data.folders || [];
      var byFolder = Object.create(null);
      folders.forEach(function (f) { byFolder[f.id] = f.name; });
      var grid = document.getElementById('grid');
      data.items.forEach(function (it) {
        var card = document.createElement('article');
        card.className = 'card';
        var tw = document.createElement('div');
        tw.className = 'thumb-wrap';
        if (it.imageFile) {
          var im = document.createElement('img');
          im.className = 'thumb';
          im.alt = it.title || '';
          im.src = it.imageFile;
          tw.appendChild(im);
        }
        var body = document.createElement('div');
        body.className = 'body';
        var h = document.createElement('h2');
        h.className = 'card-title';
        h.textContent = it.title || 'Untitled';
        body.appendChild(h);
        if (it.author) {
          var au = document.createElement('p');
          au.className = 'meta';
          au.textContent = 'Author: ' + it.author;
          body.appendChild(au);
        }
        var srcLab = document.createElement('p');
        srcLab.className = 'folder';
        srcLab.textContent = 'Source: ' + (it.merchant || 'amazon.in');
        body.appendChild(srcLab);
        if (it.imageSourceUrl) {
          var iu = document.createElement('p');
          iu.className = 'folder';
          iu.textContent = 'Image URL: ' + it.imageSourceUrl;
          body.appendChild(iu);
        }
        if (it.folderId && byFolder[it.folderId]) {
          var fd = document.createElement('p');
          fd.className = 'folder';
          fd.textContent = 'Folder: ' + byFolder[it.folderId];
          body.appendChild(fd);
        }
        var pr = document.createElement('p');
        pr.className = 'price';
        pr.textContent = it.price || '';
        body.appendChild(pr);
        if (it.description) {
          var d = document.createElement('p');
          d.className = 'desc';
          d.textContent = it.description;
          body.appendChild(d);
        }
        var ad = document.createElement('p');
        ad.className = 'added';
        ad.textContent = 'Added: ' + (it.addedAt || '');
        body.appendChild(ad);
        if (it.pageUrl) {
          var a = document.createElement('a');
          a.className = 'link';
          a.href = it.pageUrl;
          a.target = '_blank';
          a.rel = 'noopener';
          a.textContent = 'Open product page';
          body.appendChild(a);
        }
        card.appendChild(tw);
        card.appendChild(body);
        grid.appendChild(card);
      });
    })();
  </script>
</body>
</html>`;
}

/**
 * @param {ArrayBuffer} buf
 * @returns {Promise<{ wishlist: object[], folders: object[] }>}
 */
async function wlParseBackupZip(buf) {
  const zip = await JSZip.loadAsync(buf);
  const file = zip.file('wishlist-data.json');
  if (!file) throw new Error('ZIP is missing wishlist-data.json.');
  const text = await file.async('string');
  const data = JSON.parse(text);
  if (data.format !== 'amazon-local-wishlist') throw new Error('Not an Amazon local wishlist backup.');
  const folders = Array.isArray(data.folders) ? data.folders : [];
  const rows = Array.isArray(data.items) ? data.items : [];

  const wishlist = [];
  for (const row of rows) {
    let imageDataUrl = null;
    if (row.imageFile) {
      const img = zip.file(row.imageFile);
      if (img) {
        const b64 = await img.async('base64');
        const mime = wlMimeFromPath(row.imageFile);
        imageDataUrl = 'data:' + mime + ';base64,' + b64;
      }
    }
    wishlist.push({
      id: row.id || crypto.randomUUID(),
      pageUrl: row.pageUrl || '',
      title: row.title || 'Untitled',
      author: row.author || '',
      price: row.price || '',
      description: row.description || '',
      addedAt: row.addedAt || new Date().toISOString(),
      folderId: row.folderId ?? null,
      imageDataUrl,
      merchant: row.merchant || 'amazon.in',
      imageSourceUrl: row.imageSourceUrl ?? null,
    });
  }
  return { wishlist, folders };
}

function wlTriggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
