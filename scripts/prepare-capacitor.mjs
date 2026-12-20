// Stage the Vite build output for Capacitor: the Android shell must start
// at mobile.html, so it is copied over index.html in the staged directory.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const distDir = resolve(root, 'dist');
const outDir = resolve(root, 'capacitor-www');
const mobileHtml = resolve(distDir, 'mobile.html');

if (!existsSync(mobileHtml)) {
    console.error('dist/mobile.html not found — run `npm run build` first.');
    process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
// Skip the web server's pre-gzipped copies — Android would treat them as
// duplicate resources next to the originals.
cpSync(distDir, outDir, { recursive: true, filter: (src) => !src.endsWith('.gz') });
writeFileSync(resolve(outDir, 'index.html'), readFileSync(mobileHtml));

console.log(`Capacitor web assets staged in ${outDir}`);
