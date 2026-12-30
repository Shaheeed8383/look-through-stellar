// Builds site/ (for hosting) and, with --one-file, preview.html that opens by itself.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['web/main.js'], bundle: true, minify: true, format: 'esm', platform: 'browser', write: false,
  define: { global: 'globalThis' }, conditions: ['browser'],
  // Only the hash is needed, not the rest of the library.
  alias: { circomlibjs: './node_modules/circomlibjs/src/poseidon_wasm.js' },
  banner: { js: 'globalThis.process ??= { browser: true, env: {}, version: "" };' },
});
const js = outputFiles[0].text.replaceAll('</script', '<\\/script');
const css = readFileSync('web/style.css', 'utf8').replace('__FONT__', readFileSync('web/font.woff2', 'base64')).replace('__DISPLAY__', readFileSync('web/unbounded.woff2', 'base64'));
const page = (extra) => readFileSync('web/index.html', 'utf8').replace('__CSS__', () => css).replace('__POSTER__', 'data:image/jpeg;base64,' + readFileSync('docs/video.jpg', 'base64')).replace('__JS__', () => extra + js);
const names = ['lookthrough.wasm', 'lookthrough.zkey', 'verification_key.json'];
mkdirSync('site/keys', { recursive: true });
for (const n of names) cpSync('keys/' + n, 'site/keys/' + n);
writeFileSync('site/index.html', page(''));
if (process.argv.includes('--one-file')) {
  const keys = Object.fromEntries(names.map((n) => [n, readFileSync('keys/' + n, 'base64')]));
  writeFileSync('preview.html', page(`globalThis.LOOK_KEYS=${JSON.stringify(keys)};globalThis.LOOK_DEPLOYMENT=${existsSync('site/deployment.json') ? readFileSync('site/deployment.json', 'utf8') : 'null'};`));
}
