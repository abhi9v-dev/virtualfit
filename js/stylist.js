/* VirtualFit stylist: tags a product from its feed fields and scores a top against a bottom.
   Rules only: colour (lightness contrast, hue, neutrals), pattern, how dressed-up each half is, and fit.
   The same file runs in the page (window.VFStylist) and in the weekly refresh (globalThis.VFStylist). */
(() => {
  /* ---------- Colour: a name from a feed to a colour, then to OKLab ---------- */
  const NAMED = {
    white: '#f4f4f1', 'off white': '#efeae0', 'off-white': '#efeae0', ecru: '#ece4d2', cream: '#efe6cf', bone: '#e6dfd0', ivory: '#f1ecdf',
    oat: '#d9ccb4', oatmeal: '#d9ccb4', sand: '#d5c4a1', beige: '#d8c3a0', stone: '#c8bca6', khaki: '#b8a77e', camel: '#b88a57', tan: '#c19a6b',
    brown: '#6b4a33', chocolate: '#4a3326', coffee: '#5b4030', rust: '#a4502e', mustard: '#c99a2e', yellow: '#e2c044', orange: '#d9772f',
    ash: '#c9c9c7', heather: '#a9a9a7', 'grey melange': '#a9a9a7', 'light grey': '#c4c5c7', grey: '#8d8f92', gray: '#8d8f92', 'washed grey': '#7a7b7e',
    charcoal: '#3d3f43', 'washed charcoal': '#4e4f52', 'dark grey': '#55575b', black: '#1d1e21', 'jet black': '#151618',
    navy: '#28324f', 'navy blue': '#28324f', 'dark blue': '#2d3b66', blue: '#3c5fa8', 'royal blue': '#2f4fb5', sky: '#a9c4dc', 'sky blue': '#a9c4dc', 'light blue': '#b5cbe0', powder: '#c3d3e3',
    indigo: '#2f3f63', 'dark wash': '#2a3654', 'mid wash': '#5b7091', 'light wash': '#8fa3bf', 'stone wash': '#9aaabf', teal: '#2f6f73', turquoise: '#3a9ca0',
    green: '#3f7a4f', 'bottle green': '#22483a', forest: '#2f4a3a', 'forest green': '#2f4a3a', olive: '#6b6b45', sage: '#a7b29a', mint: '#b9dcc8', 'army green': '#4f5537',
    red: '#b0302c', maroon: '#5e1f24', burgundy: '#5a1e2b', wine: '#5a1e2b', pink: '#e4a5b4', 'dusty pink': '#cfa0a3', lavender: '#b9addb', purple: '#5b3b7a', lilac: '#c4b0d8',
  };
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const lab = (hex) => {
    const n = parseInt(String(hex).replace('#', ''), 16), r = lin((n >> 16) & 255), g = lin((n >> 8) & 255), b = lin(n & 255);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { L, C: Math.hypot(A, B), h: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360, A, B };
  };
  const hexOfName = (name) => {
    const k = String(name || '').toLowerCase().trim();
    if (NAMED[k]) return NAMED[k];
    /* "Washed Navy Blue" finds navy blue; the longest name inside wins */
    let best = null;
    for (const key in NAMED) if (k.includes(key) && (!best || key.length > best.length)) best = key;
    return best ? NAMED[best] : null;
  };
  const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
  const dist = (a, b) => Math.hypot(a.L - b.L, a.A - b.A, a.B - b.B);

  /* ---------- Tagging: the feed's category, title and attributes to what the rules need ---------- */
  const TYPES = [
    /* bottoms first: "t-shirt" holds "shirt", and "track pants" must not read as trousers */
    ['jeans', 'bottom', 2, /\bjeans?\b|denim (pant|trouser)/],
    ['cargos', 'bottom', 1.5, /cargo/],
    ['joggers', 'bottom', 1, /jogger|track ?pant|sweat ?pant|trackpant/],
    ['shorts', 'bottom', 1, /\bshorts?\b/],
    ['formal trousers', 'bottom', 3.5, /formal (trouser|pant)|dress (trouser|pant)|suit (trouser|pant)/],
    ['chinos', 'bottom', 2.5, /chino/],
    ['trousers', 'bottom', 2.5, /trouser|\bpants?\b/],
    ['hoodie', 'top', 1, /hood/],
    ['jacket', 'top', 1.5, /varsity|bomber/],
    ['blazer', 'top', 4, /blazer/],
    ['jacket', 'top', 2, /jacket|overshirt|shacket/],
    ['sweatshirt', 'top', 1.5, /sweatshirt|crew ?neck/],
    ['sweater', 'top', 2.5, /sweater|jumper|pullover|knit|cardigan/],
    ['polo', 'top', 2, /\bpolo\b/],
    ['t-shirt', 'top', 1.5, /long ?sleeve/],
    ['t-shirt', 'top', 1, /t-?shirt|\btees?\b/],
    ['shirt', 'top', 3, /shirt/],
  ];
  const PATTERNS = [['check', /check|gingham|plaid|tartan/], ['stripe', /stripe|breton/], ['print', /print|graphic|typograph|slogan|logo print|camo|floral/], ['block', /colou?r ?block/]];
  const tag = (p) => {
    const words = `${p.category || ''} ${p.title || ''}`.toLowerCase();
    const t = TYPES.find(([, , , re]) => re.test(words)) || ['t-shirt', 'top', 1];
    const patWords = `${p.pattern || ''} ${p.title || ''}`.toLowerCase();
    const pat = (PATTERNS.find(([, re]) => re.test(patWords)) || ['plain'])[0];
    const names = String(p.colour || '').split(/\s*[/&,]\s*|\s+and\s+/).filter(Boolean);
    const hexes = [p.colourHex || hexOfName(names[0]), p.colourHex2 || (names[1] ? hexOfName(names[1]) : null)];
    const fit = /oversiz|boxy|relaxed|baggy|wide/.test(`${p.fit || ''} ${p.title || ''}`.toLowerCase()) ? 'loose' : /slim|skinny|muscle/.test(`${p.fit || ''} ${p.title || ''}`.toLowerCase()) ? 'slim' : p.fit ? 'regular' : null;
    return { type: t[0], part: t[1], formality: t[2], pattern: pat, colours: names, hex: hexes[0], hex2: hexes[1], denim: t[0] === 'jeans', fit };
  };

  /* ---------- The score: every rule gives points on a slope, never a fixed step, so two outfits score the same only when they
     really are alike. The points are added up and eased onto 30 to 98; the two biggest are the reasons ---------- */
  const label = (s) => (s >= 85 ? 'Strong match' : s >= 73 ? 'Good match' : s >= 60 ? 'Works' : 'Hard to pull off');
  const lc = (s) => String(s || '').toLowerCase();
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  /* A line through points [x, y], level past its ends */
  const slope = (x, pts) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
    return pts[pts.length - 1][1];
  };
  /* How much of a colour it is, from 0 (white, grey, black) to 1 (red); denim is worn like a neutral, so it counts for half */
  const strength = (c, denim) => clamp((c.C - 0.012) / 0.07) * (denim ? 0.5 : 1);
  const isBlue = (c) => c.C > 0.03 && c.h > 225 && c.h < 290;
  /* Two hues side by side: close ones agree, those a third of the way round clash, opposites are bold but hold */
  const HUES = [[0, 5], [30, 3], [60, -6], [100, -13], [140, -8], [180, -1]];
  const CONTRAST = [[0, -13], [0.06, -10], [0.12, -4], [0.2, 2], [0.35, 7], [0.5, 10], [0.62, 12], [0.74, 10]];
  const DRESS = [[0, 6], [0.5, 4], [1, 0], [1.5, -4], [2, -10], [3, -18]];
  /* How much of a top its second colour covers */
  const SHARE = { stripe: 0.4, check: 0.35, block: 0.35 };

  function score(top, bottom) {
    const T = top.tags || tag(top), B = bottom.tags || tag(bottom), why = [];
    const add = (d, text) => { if (Math.abs(d) >= 0.05) why.push({ d, text }); };
    if (T.hex && B.hex) {
      const ct = lab(T.hex), c2 = T.hex2 ? lab(T.hex2) : null, cb = lab(B.hex);
      /* From across a room a stripe or a check reads as the mix of its two colours */
      const topL = c2 ? ct.L + (c2.L - ct.L) * (SHARE[T.pattern] || 0.08) : ct.L, dL = Math.abs(topL - cb.L);
      let d = slope(dL, CONTRAST);
      const dark = dL < 0.14 && topL < 0.42 && cb.L < 0.42;
      const kt = strength(ct, false), kb = strength(cb, B.denim), both = Math.min(kt, kb), lead = Math.abs(kt - kb);
      /* All black, or black and charcoal, is a look of its own; dark green on dark navy is only murky */
      if (dark) d *= Math.max(kt, kb) < 0.2 ? 0.35 : 0.6;
      add(d, dL >= 0.38 ? 'Light against dark, so the two halves read clearly.'
        : dL >= 0.18 ? 'Enough contrast between top and bottom.'
          : dark ? 'All dark: sleek, but the outfit loses its shape.'
            : dL >= 0.09 ? 'Top and bottom are close in shade, so the line between them is soft.'
              : 'Top and bottom are nearly the same shade, so they run together.');

      /* One colour leading, two colours meeting, or neutrals all through */
      add(7 * lead, Math.max(kt, kb) < 0.25 ? '' : `The ${lc(kt > kb ? T.colours[0] : B.colours[0])} ${kt > kb ? T.type : B.type} ${B.type === 'jeans' && kb > kt ? 'bring' : /s$/.test(kt > kb ? T.type : B.type) ? 'bring' : 'brings'} the colour, and the other half lets it lead.`);
      if (both > 0.05) {
        const g = hueGap(ct.h, cb.h), fit = slope(g, HUES);
        add(fit * both, fit > 0 ? 'Close colours, an easy tonal look.' : g > 150 ? 'Opposite colours: bold, for when you want to stand out.' : 'Two different colours that pull against each other.');
      }
      if (kt < 0.2 && kb < 0.2) add(3 * (1 - Math.max(kt, kb) / 0.2), 'Two neutrals, which always go together.');
      /* A warm half against a cool one, such as oat with navy */
      const warmth = -(ct.B * cb.B) / 0.0016;
      if (warmth > 0) add(3 * clamp(warmth), `A ${ct.B > cb.B ? 'warm top against cool' : 'cool top against warm'} ${B.type} gives the outfit some depth.`);

      /* The second colour of a stripe, a check or a trim: it can pick up the bottom, or clash with it. To pick it up it has to be
         the same colour, not only as dark: greys match greys, and a hue matches its own hue */
      if (c2) {
        const k2 = strength(c2, false), g2 = hueGap(c2.h, cb.h), near = dist(c2, cb);
        const same = c2.C < 0.02 && cb.C < 0.02 ? 1 : Math.min(c2.C, cb.C) >= 0.02 ? clamp((45 - g2) / 20) : 0;
        if (same && near < 0.14) add(8 * same * (1 - near / 0.14) ** 0.6, `The ${lc(T.colours[1] || 'second colour')} in the top picks up the ${lc(B.colours[0])} ${B.type}.`);
        else if (Math.min(k2, kb) > 0.05) { const fit = slope(g2, HUES); if (fit < 0) add(0.6 * fit * Math.min(k2, kb), `The ${lc(T.colours[1] || 'second colour')} in the top pulls against the ${lc(B.colours[0])}.`); }
      }
      /* Blue close to blue jeans: a near-miss double denim. Black and grey jeans are not blue */
      if (B.denim && isBlue(cb) && isBlue(ct) && dL < 0.2) add(-8 * (1 - dL / 0.2), 'A blue this close to the denim looks like a near-miss.');
    }
    const busy = (p) => p.pattern !== 'plain' && p.pattern !== 'block';
    if (busy(T) && busy(B)) add(-14, 'Two patterns compete for attention.');
    else if (busy(T) && T.pattern === 'print' && B.formality >= 2.5) add(-2, `A graphic top sits better with jeans than with ${B.type}.`);
    else if (busy(T) && B.pattern === 'plain') add(3, `A ${T.pattern === 'print' ? 'printed' : 'patterned'} top over plain ${B.type} keeps it calm.`);
    /* Jeans stretch half a step either way: they take a T-shirt and a shirt alike */
    const gap = Math.max(0, Math.abs(T.formality - B.formality) - (B.denim ? 0.5 : 0)), under = T.formality < B.formality, dress = slope(gap, DRESS);
    add(dress, gap >= 2 ? `A ${under ? 'casual top with dressy trousers' : 'dressy top with very casual trousers'} looks mismatched.`
      : gap > 1 ? `The ${under ? 'trousers are a little dressier than the top' : 'top is a little dressier than the trousers'}.`
        : 'Both halves are about equally dressed up.');
    if (T.fit === 'loose' && B.fit === 'loose') add(-4, 'Loose on top and below: a lot of volume.');
    const sum = why.reduce((a, w) => a + w.d, 0), raw = 68 + (sum > 0 ? 31 : 38) * Math.tanh(sum / 29), s = Math.round(raw);
    why.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    return { score: s, raw, label: label(s), reasons: why.filter((w) => w.text).slice(0, 2).map((w) => w.text) };
  }

  /* The best few of the other half for one piece: each garment once, in its best colour;
     with fewer garments than places, their next-best colours fill the rest */
  function recommend(piece, pool, n = 6) {
    const isTop = (piece.tags || tag(piece)).part === 'top', all = [];
    for (const other of pool) {
      if (other === piece || (other.tags || tag(other)).part === (isTop ? 'top' : 'bottom')) continue;
      all.push({ product: other, ...(isTop ? score(piece, other) : score(other, piece)) });
    }
    all.sort((a, b) => b.raw - a.raw);
    const seen = new Set(), first = [], rest = [];
    for (const r of all) { const key = r.product.group || r.product.id; (seen.has(key) ? rest : first).push(r); seen.add(key); }
    return [...first, ...rest].slice(0, n).sort((a, b) => b.raw - a.raw);
  }

  globalThis.VFStylist = { tag, score, recommend, label, hexOfName };
})();
