// Gera dist/ a partir de web/: regenera o CSS do KoDS, embute kods.css e theme.css no index.html,
// minifica e copia o app.js e web/vendor/. É o dist/ que vai para a Vercel.
import { minify } from 'html-minifier-terser';
import { readFile, writeFile, mkdir, copyFile, cp } from 'node:fs/promises';
await import('./kods.mjs');
let src = await readFile('web/index.html', 'utf8');
for (const f of ['kods.css', 'theme.css']) {
  const tag = `<link rel="stylesheet" href="${f}">`;
  if (!src.includes(tag)) throw new Error('web/index.html sem ' + tag);
  const css = await readFile('web/' + f, 'utf8');
  src = src.replace(tag, () => `<style>${css}</style>`);
}
const out = await minify(src, { collapseWhitespace: true, removeComments: true, minifyCSS: true, minifyJS: true });
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', out);
await copyFile('web/app.js', 'dist/app.js');
// supabase-js fica em web/vendor/ (sem depender de CDN externo).
await cp('web/vendor', 'dist/vendor', { recursive: true });
console.log(`dist/index.html ${out.length} bytes (com KoDS embutido) · dist/app.js e dist/vendor/ copiados`);
