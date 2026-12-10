// Gera dist/ a partir de web/: minifica o index.html e copia os scripts e web/vendor/.
import { minify } from 'html-minifier-terser';
import { readFile, writeFile, mkdir, copyFile, cp } from 'node:fs/promises';
const src = await readFile('web/index.html', 'utf8');
const out = await minify(src, { collapseWhitespace: true, removeComments: true, minifyCSS: true, minifyJS: true });
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', out);
const JS = ['app.js', 'garage-core.js', 'garage.js', 'rides.js'];
for (const f of JS) await copyFile('web/' + f, 'dist/' + f);
// supabase-js fica em web/vendor/ (sem depender de CDN externo).
await cp('web/vendor', 'dist/vendor', { recursive: true });
console.log(`dist/index.html ${out.length} bytes · ${JS.join(', ')} e vendor/ copiados`);
