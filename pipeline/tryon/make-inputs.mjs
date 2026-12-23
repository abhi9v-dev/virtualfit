/* Builds the test inputs: three photos of the model (tee, sweater and hoodie poses) at 576x864, and the nine
   Offcut flat-lays on white. Run: node make-inputs.mjs <pptr root> <model.webp> <offcut dir> <out dir> */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';
const [,, root, modelPath, ocDir, out] = process.argv;
const require = createRequire(root + '/noop.js');
const puppeteer = (await import(pathToFileURL(require.resolve('puppeteer-core')).href)).default;
const browser = await puppeteer.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--allow-file-access-from-files'] });
const p = await browser.newPage();
await p.goto(pathToFileURL(out + '/blank.html').href);
const FIG_X = [0.37, 25.0, 49.86, 74.77, 99.35];
const PIECES = { skull: 0, black: 0, rose: 0, heart: 0, crew: 1, restock: 1, varsity: 1, hoodie: 3, zip: 3 };
const files = await p.evaluate(async (modelUrl, ocBase, FIG_X, PIECES) => {
  const load = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });
  const res = {};
  const sheet = await load(modelUrl), W = sheet.naturalWidth, H = sheet.naturalHeight, sw = W / 5.13, sh = H / 1.1176;
  for (const f of [0, 1, 3]) {
    /* head to below the hem: crop rows 10-1020 of the figure, centred on a 576x864 canvas, the sides filled with the wall */
    const cx = (FIG_X[f] / 100) * (W - sw), cy = H - sh, c = document.createElement('canvas'); c.width = 576; c.height = 864;
    const g = c.getContext('2d'), s = 864 / 1010, dw = sw * s;
    g.drawImage(sheet, cx, cy + 10, sw, 1010, 0, 0, 1, 1);
    const tl = g.getImageData(0, 0, 1, 1).data; g.fillStyle = `rgb(${tl[0]},${tl[1]},${tl[2]})`; g.fillRect(0, 0, 576, 864);
    g.imageSmoothingQuality = 'high';
    g.drawImage(sheet, cx, cy + 10, sw, 1010, (576 - dw) / 2, 0, dw, 864);
    /* soften the seam where the photo meets the fill */
    res[`person/fig${f}.png`] = c.toDataURL('image/png');
  }
  for (const k in PIECES) {
    const im = await load(`${ocBase}/${k}.webp`), c = document.createElement('canvas'); c.width = 768; c.height = 1024;
    const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 768, 1024);
    const s = Math.min(691 / im.naturalWidth, 921 / im.naturalHeight); g.imageSmoothingQuality = 'high';
    g.drawImage(im, (768 - im.naturalWidth * s) / 2, (1024 - im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s);
    /* the wooden hanger in the hoodie photos is not part of the piece */
    if (k === 'hoodie' || k === 'zip') {
      const d = g.getImageData(0, 0, 768, 330), D = d.data, tan = (i) => D[i] > 110 && D[i] - D[i + 2] > 40 && D[i] >= D[i + 1];
      const dark = (x, y) => { if (x < 0 || x >= 768) return false; const i = (y * 768 + x) * 4; return D[i] + D[i + 1] + D[i + 2] < 150; };
      for (let y = 0; y < 330; y++) for (let x = 0; x < 768; x++) {
        const i = (y * 768 + x) * 4; if (!tan(i)) continue;
        /* inside the hood it becomes the hood's black, above it the white of the page */
        const v = dark(x - 40, y) && dark(x + 40, y) ? 27 : 255; D[i] = D[i + 1] = D[i + 2] = v;
      }
      g.putImageData(d, 0, 0);
    }
    res[`garment/${k}.png`] = c.toDataURL('image/png');
  }
  return res;
}, pathToFileURL(modelPath).href, pathToFileURL(ocDir).href, FIG_X, PIECES);
for (const d of ['person', 'garment']) mkdirSync(`${out}/vf-tryon-test/${d}`, { recursive: true });
for (const [name, url] of Object.entries(files)) writeFileSync(`${out}/vf-tryon-test/${name}`, Buffer.from(url.split(',')[1], 'base64'));
writeFileSync(`${out}/vf-tryon-test/manifest.json`, JSON.stringify(Object.entries(PIECES).map(([k, f]) => ({ garment: `garment/${k}.png`, person: `person/fig${f}.png`, category: 'tops', photo: 'flat-lay' })), null, 1));
console.log(Object.keys(files).join(' '));
await browser.close();
