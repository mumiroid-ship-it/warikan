// 確認用に、全ファイルを1つのHTMLにまとめる（配布には使わない）。
import { readFileSync, writeFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const js = read('src/logic/settle.js').replace(/^export /gm, '') + '\n' +
  read('src/app.js').replace(/^import .*$/gm, '');
const html = read('index.html')
  .replace(/<meta http-equiv="Content-Security-Policy".*?>\n/, '')
  .replace(/<link rel="(icon|apple-touch-icon|manifest)".*?>\n/g, '')
  .replace('<link rel="stylesheet" href="src/style.css">', () => `<style>\n${read('src/style.css')}</style>`)
  .replace('<script type="module" src="src/app.js"></script>', () => `<script>\n${js}\n</script>`);
writeFileSync(process.argv[2] ?? 'preview.html', html);
