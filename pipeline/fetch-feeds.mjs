/* Downloads each store's product feed into pipeline/feeds before the weekly refresh.
   The feed links come from the affiliate network's dashboard and are kept out of the code:
   set VF_FEEDS to one feed per line, "store-name https://feed-link", as a GitHub secret (or in your shell to try it).
   With VF_FEEDS unset it does nothing, and the refresh uses whatever is already in pipeline/feeds. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'feeds');
const lines = (process.env.VF_FEEDS || '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
if (!lines.length) { console.log('VF_FEEDS is not set: keeping the feeds already in pipeline/feeds.'); process.exit(0); }
mkdirSync(dir, { recursive: true });
let failed = 0;
for (const line of lines) {
  const [store, url] = line.split(/\s+/);
  if (!/^[a-z0-9-]+$/i.test(store || '') || !/^https:\/\//.test(url || '')) { console.error(`Skipped a line: write it as "store-name https://feed-link".`); failed++; continue; }
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text(), json = /json/.test(res.headers.get('content-type') || '') || /^\s*[[{]/.test(text);
    writeFileSync(join(dir, `${store}.${json ? 'json' : 'csv'}`), text);
    console.log(`${store}: ${(text.length / 1024).toFixed(0)} KB`);
  } catch (e) { console.error(`${store}: could not download (${e.message})`); failed++; }
}
/* one store failing drops out for that week; the others still refresh */
if (failed === lines.length) process.exit(1);
