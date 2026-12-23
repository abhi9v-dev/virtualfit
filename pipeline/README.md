# VirtualFit weekly pipeline

Every week the site shows a fresh edit: the top 20 of each kind of piece (hoodies, T-shirts, shirts, jeans, trousers, cargos and so on) from each store. Last week's pieces are retired and the new ones come in. Everything here runs free, and it needs only Node 18 or later. There's nothing to install.

## What each file does

| File | Job |
|---|---|
| `fetch-feeds.mjs` | Downloads each store's feed (the links from your affiliate network) into `feeds/` |
| `refresh.mjs` | Keeps the top 20 per kind per store, retires what's gone, tags each piece, queues try-on pictures, works out what goes with what, and writes `../data/` |
| `make-sample.mjs` | Writes `feeds/sample.json` from the site's own pieces. It stands in for a store until a real feed is connected |
| `../js/stylist.js` | The match score and the rules behind it. The same file runs here and in the page |

What `refresh.mjs` writes to `../data/`:

- `catalogue.json` holds this week's pieces. `catalogue.js` is the same data, and it's the one the page loads.
- `history/<week>.json` keeps a copy of each week.
- `retired.json` lists every piece that has left, and when. Saved outfits can say a piece is no longer in the edit.
- `tryon-queue.json` lists pieces still waiting for a try-on picture of the model.

## Run it on your computer

```
node pipeline/make-sample.mjs
node pipeline/refresh.mjs
```

Then open `index.html`. Options for `refresh.mjs`:
- `--week 2026-W52` sets the week, which is otherwise the current one.
- `--per 20` sets how many pieces of each kind to keep.
- `--dry` reports what would change without writing anything.

## Connect a store

1. Join an affiliate network that carries the store (for example Cuelinks, EarnKaro or Admitad) and copy its product-feed link for men's clothing.
2. To try it, set the link in your shell, then run the downloader and the refresh. In PowerShell:
   ```
   $env:VF_FEEDS = "myntra https://the-feed-link"
   node pipeline/fetch-feeds.mjs
   node pipeline/refresh.mjs
   ```
   Put one store per line, as `store-name link`.
3. Feeds can be CSV or JSON. Each network names its columns differently, and `refresh.mjs` knows the common names (Product Name, Color, Selling Price, Deeplink, Image URL and so on). If a store's pieces come out as the wrong kind, add its column name to `ALIAS` in `refresh.mjs`.

Store pieces get their score and suggestions straight away. Showing them on the model needs a try-on picture, which is the next step. Until then they wait in `tryon-queue.json`.

## Put it online, free

1. Put the `virtualfit` folder in a public GitHub repository, with the folder as the repository's top level.
2. In Cloudflare, under *Workers & Pages*, choose *Create* and connect the repository. As a Worker (the newer setup), set the build command to `node pipeline/publish.mjs` and the deploy command to `npx wrangler deploy`; `wrangler.jsonc` tells it to serve `dist/`. As Pages, set the framework preset to *None*, the build command to `node pipeline/publish.mjs` and the build output directory to `dist`. Every commit is published.
   The build copies only the website into `dist/`: the page, its styles and scripts, `img/` and this week's catalogue. The pipeline, the feeds and the try-on test files stay in the repository and are not served.
3. In the repository's settings, under Secrets and variables, then Actions, add a secret named `VF_FEEDS` with your feed lines.
4. `.github/workflows/weekly.yml` runs every Monday at 06:00 in India. It refreshes the catalogue and commits it, and Cloudflare publishes the commit. You can also start it from the Actions tab.
