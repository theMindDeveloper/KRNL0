// Makes the habit icons' drawings from the list in src/shared/habitIcons.ts.
//   node scripts/gen-habit-icons.mjs <folder of @phosphor-icons/react>
// Phosphor Icons, MIT (https://phosphoricons.com). Only the drawings used are
// kept, so the app needs no icon package.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const from = process.argv[2];
if (!from) { console.error('Say where @phosphor-icons/react is.'); process.exit(1); }
const list = await import(new URL('../src/shared/habitIcons.ts', import.meta.url).href);
const pascal = (id) => id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('');
const out = [];
for (const group of list.HABIT_ICON_GROUPS) for (const id of Object.keys(group.icons)) {
  const src = readFileSync(join(from, 'dist/defs', `${pascal(id)}.es.js`), 'utf8');
  const bold = src.slice(src.indexOf('"bold"'), src.indexOf('"duotone"'));
  const paths = [...bold.matchAll(/ d: "([^"]+)"/g)].map((m) => m[1]);
  if (paths.length === 0) throw new Error(`no drawing for ${id}`);
  out.push(`  '${id}': '${paths.join('')}',`);
}
const licence = readFileSync(join(from, 'LICENSE'), 'utf8').trim().split('\n').map((l) => `// ${l}`.trimEnd()).join('\n');
writeFileSync(new URL('../src/renderer/components/nodes/HabitNode/habitIconPaths.ts', import.meta.url),
  `// Made by scripts/gen-habit-icons.mjs from Phosphor Icons (bold, 256 x 256). Do not edit.\n//\n${licence}\n\nexport const HABIT_ICON_PATHS: Readonly<Record<string, string>> = {\n${out.join('\n')}\n};\n`);
console.log(`${out.length} icons`);
