/* Writes feeds/sample.json: the site's own pieces, laid out the way an affiliate product feed lists them
   (one row per colour, a category path, a colour name, a pattern). It stands in for a real store's feed
   until one is connected. Run: node pipeline/make-sample.mjs */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), site = join(here, '..');
const html = readFileSync(join(site, 'index.html'), 'utf8'), css = readFileSync(join(site, 'styles.css'), 'utf8');
const grab = (name) => {
  const at = html.indexOf(`const ${name} = [`), end = html.indexOf('\n    ];', at);
  return Function(`return ${html.slice(at + `const ${name} = `.length, end + 6)}`)();
};
const TOPS = grab('TOPS'), BOTTOMS = grab('BOTTOMS');
const token = (name) => (css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`)) || [])[1] || null;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* What a store's feed would say about each piece: where it sits in the menu, and its pattern */
const ABOUT = {
  tee: ['Men > Topwear > T-shirts', 'Solid'], breton: ['Men > Topwear > T-shirts', 'Striped'], ringer: ['Men > Topwear > T-shirts', 'Solid'],
  sweater: ['Men > Topwear > Sweaters', 'Solid'], stripe: ['Men > Topwear > Sweaters', 'Striped'],
  linen: ['Men > Topwear > Shirts', 'Solid'], gingham: ['Men > Topwear > Shirts', 'Checked'], hoodie: ['Men > Topwear > Sweatshirts', 'Solid'],
  'oc-skull': ['Men > Topwear > T-shirts', 'Graphic print'], 'oc-black': ['Men > Topwear > T-shirts', 'Solid'],
  'oc-rose': ['Men > Topwear > T-shirts', 'Graphic print'], 'oc-heart': ['Men > Topwear > T-shirts', 'Graphic print'],
  'oc-crew': ['Men > Topwear > Sweatshirts', 'Solid'], 'oc-restock': ['Men > Topwear > T-shirts', 'Typography'],
  'oc-varsity': ['Men > Topwear > Jackets', 'Colourblocked'], 'oc-hoodie': ['Men > Topwear > Sweatshirts', 'Graphic print'],
  'oc-zip': ['Men > Topwear > Sweatshirts', 'Solid'],
  pants: ['Men > Bottomwear > Trousers', 'Solid'], jeans: ['Men > Bottomwear > Jeans', 'Solid'],
};

const products = [];
const row = (part, it, j) => {
  const [category, pattern] = ABOUT[it.id];
  products.push({
    sku: `${it.id}-${slug(it.c[j])}`, group: it.id, title: it.n, brand: it.drop === 'offcut' ? 'Offcut' : 'VirtualFit',
    category, colour: it.c[j], colourHex: token(`sw-${it.id}-${j}`), colourHex2: token(`sw-${it.id}-${j}-t`), pattern,
    price: it.p ?? null, currency: it.p ? 'USD' : null, url: null, image: it.img || null, rank: products.length + 1,
    site: { part, id: it.id, j },
  });
};
TOPS.forEach((it) => it.c.forEach((_, j) => row('top', it, j)));
BOTTOMS.forEach((it) => it.c.forEach((_, j) => row('bottom', it, j)));

mkdirSync(join(here, 'feeds'), { recursive: true });
writeFileSync(join(here, 'feeds', 'sample.json'), JSON.stringify({ store: 'VirtualFit sample', note: 'The site’s own pieces, standing in for a store feed.', products }, null, 1) + '\n');
console.log(`feeds/sample.json: ${products.length} products`);
