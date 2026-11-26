// Gera dist/ a partir de web/: minifica o index.html e copia o app.js.
import { minify } from 'html-minifier-terser';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
const src = await readFile('web/index.html', 'utf8');
const out = await minify(src, { collapseWhitespace: true, removeComments: true, minifyCSS: true, minifyJS: true });
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', out);
await copyFile('web/app.js', 'dist/app.js');
console.log(`dist/index.html ${out.length} bytes · dist/app.js copiado`);
