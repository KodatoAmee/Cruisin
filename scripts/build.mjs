// Gera dist/ a partir de web/: minifica o index.html, copia o app.js e a função /api/meteostat (com lib/).
import { minify } from 'html-minifier-terser';
import { readFile, writeFile, mkdir, copyFile, cp } from 'node:fs/promises';
const src = await readFile('web/index.html', 'utf8');
const out = await minify(src, { collapseWhitespace: true, removeComments: true, minifyCSS: true, minifyJS: true });
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', out);
await copyFile('web/app.js', 'dist/app.js');
await cp('api', 'dist/api', { recursive: true });
await cp('lib', 'dist/lib', { recursive: true });
console.log(`dist/index.html ${out.length} bytes · dist/app.js, dist/api e dist/lib copiados`);
