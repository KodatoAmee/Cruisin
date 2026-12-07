// Gera dist/ a partir de web/: minifica o index.html e copia os scripts.
import { minify } from 'html-minifier-terser';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
const src = await readFile('web/index.html', 'utf8');
const out = await minify(src, { collapseWhitespace: true, removeComments: true, minifyCSS: true, minifyJS: true });
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', out);
const JS = ['app.js', 'garage-core.js', 'garage.js', 'rides.js'];
for (const f of JS) await copyFile('web/' + f, 'dist/' + f);
console.log(`dist/index.html ${out.length} bytes · ${JS.join(', ')} copiados`);
