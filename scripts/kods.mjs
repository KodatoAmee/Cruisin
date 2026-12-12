// Gera web/kods.css a partir de kods/tokens.json (cópia do design system KoDS).
// Uso: node scripts/kods.mjs   (roda sozinho no npm run build)
// Todas as variáveis saem com o prefixo --kods- para não colidir com as do Cruisin’.
import { readFile, writeFile } from 'node:fs/promises';

const t = JSON.parse(await readFile('kods/tokens.json', 'utf8'));
const src = JSON.parse(await readFile('kods/source.json', 'utf8'));
const v = n => `--kods-${n}`;
const ref = x => typeof x === 'string' ? x.replace(/\{([a-z0-9-]+)\}/g, (_, n) => `var(${v(n)})`) : x;

const themes = t.color.themes.map(x => x.id);
const flat = [], perTheme = Object.fromEntries(themes.map(id => [id, []]));
for (const tok of t.color.tokens) {
  if (tok.value && typeof tok.value === 'object') for (const id of themes) perTheme[id].push(`${v(tok.name)}:${tok.value[id]}`);
  else flat.push(`${v(tok.name)}:${ref(tok.value)}`);
}
for (const [k, fam] of Object.entries(t.type.families)) flat.push(`${v('font-' + k)}:${fam}`);
for (const g of t.type.groups) for (const s of g.styles)
  flat.push(`${v('type-' + s.name)}:${s.fontWeight} ${s.fontSize}/${s.lineHeight} var(${v('font-' + g.family)})`);
for (const grp of ['spacing', 'radius', 'size', 'z']) for (const tok of t[grp].tokens) flat.push(`${v(tok.name)}:${tok.value}`);
for (const tok of t.shadow.tokens) for (const id of themes) perTheme[id].push(`${v(tok.name)}:${tok.value[id]}`);

const block = (sel, decl) => `${sel}{\n  ${decl.join(';\n  ')};\n}\n`;
const light = perTheme.light, dark = perTheme.dark;
const css = `/* Gerado por scripts/kods.mjs a partir do KoDS (${t.name}), versão do artefato ${src.version}. Não edite à mão. */
${block(':root', [...flat, ...light, 'color-scheme:light'])}
${block(':root[data-theme="dark"]', [...dark, 'color-scheme:dark'])}
@media (prefers-color-scheme:dark){
${block(':root:not([data-theme="light"])', [...dark, 'color-scheme:dark'])}}
`;
await writeFile('web/kods.css', css);
console.log(`web/kods.css gerado (KoDS ${src.version}, ${t.color.tokens.length} cores)`);
