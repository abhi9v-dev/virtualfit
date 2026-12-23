/* Copies the website, and nothing else, into dist/ for Cloudflare Pages: the page, its styles and scripts, its pictures
   and this week's catalogue. The pipeline, its feeds and the try-on test files stay in the repository only.
   Cloudflare runs it as the build command; to see the result on your computer: node pipeline/publish.mjs */
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(site, 'dist');
const parts = ['index.html', 'styles.css', 'tokens.css', 'base.css', '_headers', 'js', 'img', 'data/catalogue.js'];
rmSync(out, { recursive: true, force: true });
for (const p of parts) {
  if (!existsSync(join(site, p))) { console.error(`Missing ${p}: the site cannot be published without it.`); process.exit(1); }
  mkdirSync(dirname(join(out, p)), { recursive: true });
  cpSync(join(site, p), join(out, p), { recursive: true });
}
console.log(`Copied ${parts.length} parts of the site into dist/.`);
