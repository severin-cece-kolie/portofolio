import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPortfolioHtml, getSiteUrl } from './portfolio-html.mjs';

const html = getPortfolioHtml();
const styles = readFileSync('styles.css', 'utf8');
const references = [
    ...[...html.matchAll(/\b(?:href|src)="([^"#]+)"/g)].map((match) => match[1]),
    ...[...styles.matchAll(/url\("([^"]+)"\)/g)].map((match) => match[1]),
    ...[...html.matchAll(/\bsrcset="([^"]+)"/g)].flatMap((match) => (
        match[1].split(',').map((candidate) => candidate.trim().split(/\s+/)[0])
    )),
    ...[...html.matchAll(/property="og:image" content="([^"]+)"/g)].map((match) => match[1]),
];

for (const reference of new Set(references)) {
    if (reference === 'tailwind.css' || /^[a-z]+:/i.test(reference)) continue;
    if (!existsSync(reference)) throw new Error(`Fichier référencé introuvable : ${reference}`);
}

for (const file of ['script.js', 'motion.js', 'contact-form.mjs', 'contact-fields.mjs', 'api/send-email.js',
    'server/config.mjs', 'server/contact.mjs', 'server/contact-email.mjs', 'server/mailer.mjs', 'server/store.mjs', 'server/turnstile.mjs']) {
    const check = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
    if (check.error) throw check.error;
    if (check.status !== 0) process.exit(check.status ?? 1);
}

const tailwind = spawnSync(process.execPath, [
    'node_modules/tailwindcss/lib/cli.js', '-i', 'src/tailwind.css', '-o', 'tailwind.css', '--minify',
], { stdio: 'inherit' });
if (tailwind.error) throw tailwind.error;
if (tailwind.status !== 0) process.exit(tailwind.status ?? 1);

const output = fileURLToPath(new URL('../dist', import.meta.url));
if (resolve('dist') !== output) throw new Error('Lancer le build depuis la racine du portfolio.');
rmSync(output, { recursive: true, force: true });
mkdirSync(output);
for (const file of ['styles.css', 'tailwind.css', 'script.js', 'motion.js', 'contact-form.mjs', 'contact-fields.mjs', 'favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', '404.html', 'images', 'fonts', 'cv', 'certificats', 'vendor']) {
    if (existsSync(file)) cpSync(file, `dist/${file}`, { recursive: true });
}
writeFileSync('dist/index.html', html);

// SEO files
const site = getSiteUrl();
writeFileSync('dist/robots.txt', ['User-agent: *', 'Allow: /', 'Disallow: /api/',
    ...(site ? [`Sitemap: ${new URL('sitemap.xml', site).href}`] : []), ''].join('\n'));
if (site) {
    const today = new Date().toISOString().slice(0, 10);
    writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${site.href}</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>1.0</priority></url>
</urlset>
`);
}

const pending = new Set([...html.matchAll(/data-missing="([^"]+)"/g)].map((match) => match[1]));
for (const file of pending) console.warn(`Certificat à compléter : ${file}`);
if (!site) console.warn('PORTFOLIO_URL / SITE_URL absent : URL canonique et sitemap non générés (automatique sur Vercel).');
console.log('Portfolio disponible dans dist/.');
