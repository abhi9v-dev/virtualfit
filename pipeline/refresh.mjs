/* The weekly refresh. Reads every store feed in pipeline/feeds (JSON or CSV), keeps the top 20 of each
   kind of piece per store, retires last week's pieces that are gone, tags the new ones, queues the ones
   that still need a try-on picture, works out what goes with what, and writes the catalogue the site reads.
   Run: node pipeline/refresh.mjs [--week 2026-W51] [--per 20] [--dry] [--feeds dir] [--data dir]
   Needs nothing but Node 18 or later. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, basename, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), site = join(here, '..');
await import(pathToFileURL(join(site, 'js', 'stylist.js')).href);
const { tag, recommend } = globalThis.VFStylist;

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? dflt : process.argv[i + 1] ?? true; };
const isoWeek = (d) => {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y = t.getUTCFullYear(), w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
};
const data = arg('data', join(site, 'data')), feedDir = arg('feeds', join(here, 'feeds'));
const WEEK = arg('week', isoWeek(new Date())), PER = Number(arg('per', 20)), DRY = process.argv.includes('--dry');
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* ---------- Reading feeds: affiliate networks name their columns differently, so each field has its aliases ---------- */
const ALIAS = {
  sku: ['sku', 'product_id', 'productid', 'id', 'item_id'], title: ['title', 'name', 'product_name', 'productname'], brand: ['brand', 'brand_name'],
  category: ['category', 'category_path', 'categorypath', 'product_type', 'categories'], colour: ['colour', 'color', 'base_colour', 'basecolour'],
  colourHex: ['colourhex', 'colorhex'], colourHex2: ['colourhex2', 'colorhex2'], pattern: ['pattern', 'print_or_pattern'], fit: ['fit', 'fit_type'],
  price: ['price', 'sale_price', 'selling_price', 'offer_price'], currency: ['currency'], url: ['url', 'product_url', 'deeplink', 'link', 'affiliate_url'],
  image: ['image', 'image_url', 'imageurl', 'image_link'], rank: ['rank', 'popularity', 'position'], group: ['group', 'style_id', 'parent_id'],
};
const pick = (row, field) => { for (const a of ALIAS[field]) for (const k in row) if (k.toLowerCase().replace(/[\s-]/g, '_') === a && row[k] !== '' && row[k] != null) return row[k]; return null; };
const parseCsv = (text) => {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
};
const readFeed = (file) => {
  const text = readFileSync(file, 'utf8');
  if (extname(file) === '.csv') return { store: basename(file, '.csv'), products: parseCsv(text) };
  const j = JSON.parse(text);
  return Array.isArray(j) ? { store: basename(file, '.json'), products: j } : j;
};

const files = existsSync(feedDir) ? readdirSync(feedDir).filter((f) => /\.(json|csv)$/.test(f)).map((f) => join(feedDir, f)) : [];
if (!files.length) { console.error('No feeds in pipeline/feeds. Run node pipeline/make-sample.mjs for the sample one.'); process.exit(1); }

/* ---------- This week's pieces: the top PER of each kind, per store ---------- */
const products = [];
for (const file of files) {
  const feed = readFeed(file), store = feed.store || basename(file);
  const rows = feed.products.map((r, i) => {
    const p = {
      sku: String(pick(r, 'sku') ?? i + 1), title: pick(r, 'title'), brand: pick(r, 'brand'), category: pick(r, 'category'), colour: pick(r, 'colour'),
      colourHex: pick(r, 'colourHex'), colourHex2: pick(r, 'colourHex2'), pattern: pick(r, 'pattern'), fit: pick(r, 'fit'),
      price: pick(r, 'price') == null ? null : Number(pick(r, 'price')), currency: pick(r, 'currency'), url: pick(r, 'url'), image: pick(r, 'image'),
      rank: Number(pick(r, 'rank') ?? i + 1), group: pick(r, 'group'), site: r.site || null,
    };
    if (!p.title) return null;
    p.store = store;
    p.id = `${slug(store)}:${slug(p.sku)}`;
    p.group = `${slug(store)}:${slug(p.group || p.title)}`;
    p.tags = tag(p);
    return p;
  }).filter(Boolean);
  /* rank within each kind; a garment's colours count as one piece, so 20 hoodies means 20 hoodies, not 5 in 4 colours */
  const byType = new Map();
  for (const p of rows.sort((a, b) => a.rank - b.rank)) {
    const t = p.tags.type, groups = byType.get(t) || new Map();
    if (!groups.has(p.group) && groups.size >= PER) continue;
    groups.set(p.group, [...(groups.get(p.group) || []), p]);
    byType.set(t, groups);
  }
  for (const groups of byType.values()) for (const g of groups.values()) products.push(...g);
}

/* ---------- Against last week: what is new, what stays, what is retired ---------- */
const read = (f, d) => (existsSync(join(data, f)) ? JSON.parse(readFileSync(join(data, f), 'utf8')) : d);
const prev = read('catalogue.json', { week: null, products: [] }), retired = read('retired.json', []), queue = read('tryon-queue.json', []);
const prevIds = new Set(prev.products.map((p) => p.id)), nowIds = new Set(products.map((p) => p.id));
const added = products.filter((p) => !prevIds.has(p.id)), gone = prev.products.filter((p) => !nowIds.has(p.id));
for (const p of gone) retired.push({ id: p.id, title: p.title, colour: p.colour, store: p.store, retired: WEEK });

/* ---------- Try-on: a piece the page already dresses him in is ready; any other waits for the weekly batch ---------- */
const queued = new Map(queue.map((q) => [q.id, q]));
for (const p of products) {
  if (p.site) { p.tryon = 'in-page'; continue; }
  const q = queued.get(p.id);
  p.tryon = q ? q.status : 'queued';
  if (!q) queued.set(p.id, { id: p.id, image: p.image, part: p.tags.part, status: 'queued', added: WEEK });
}
for (const id of queued.keys()) if (!nowIds.has(id)) queued.delete(id);

/* ---------- What goes with what: each piece's best six of the other half ---------- */
for (const p of products) p.goes = recommend(p, products, 6).map((r) => ({ id: r.product.id, score: r.score }));

const catalogue = { week: WEEK, made: new Date().toISOString(), stores: [...new Set(products.map((p) => p.store))], per: PER, products };
console.log(`${WEEK}: ${products.length} pieces from ${files.length} feed(s); ${added.length} new, ${gone.length} retired, ${[...queued.values()].filter((q) => q.status === 'queued').length} waiting for a try-on picture.`);
if (DRY) process.exit(0);
mkdirSync(join(data, 'history'), { recursive: true });
const json = JSON.stringify(catalogue);
writeFileSync(join(data, 'catalogue.json'), json + '\n');
/* the page reads this one: a script tag works even when the page is opened straight from disk */
writeFileSync(join(data, 'catalogue.js'), `window.VF_CATALOGUE = ${json};\n`);
writeFileSync(join(data, 'history', `${WEEK}.json`), json + '\n');
writeFileSync(join(data, 'retired.json'), JSON.stringify(retired, null, 1) + '\n');
writeFileSync(join(data, 'tryon-queue.json'), JSON.stringify([...queued.values()], null, 1) + '\n');
