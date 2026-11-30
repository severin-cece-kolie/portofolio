import { existsSync, readFileSync } from 'node:fs';

function escapeAttribute(value) {
    return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
}

/** Public URL used for canonical, Open Graph, sitemap and robots.txt. */
export function getSiteUrl(env = process.env) {
    const raw = env.PORTFOLIO_URL || env.SITE_URL ||
        (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
    if (!raw) return undefined;
    const canonical = new URL(raw);
    if (!['http:', 'https:'].includes(canonical.protocol) || canonical.username || canonical.password || canonical.search || canonical.hash) {
        throw new Error('PORTFOLIO_URL / SITE_URL doit être une URL HTTP(S) absolue sans identifiants, paramètres ni fragment.');
    }
    if (!canonical.pathname.endsWith('/')) canonical.pathname += '/';
    return canonical;
}

export function getPortfolioHtml() {
    let html = readFileSync('index.html', 'utf8');
    const documents = new Map();

    function hasPdf(file) {
        if (!documents.has(file)) {
            documents.set(file, existsSync(file) && readFileSync(file).subarray(0, 5).toString() === '%PDF-');
        }
        return documents.get(file);
    }

    html = html.replace(/<button type="button" class="terminal-button" disabled data-document="(certificats\/[a-z-]+\.pdf)" data-preview="([^"]+)">([^<]+)<\/button>/g,
        (button, file, title, label) => hasPdf(file)
            ? `<a class="terminal-button" href="${file}" data-preview="${title}" target="_blank" rel="noopener">${label}</a>`
            : ''); // pas de bouton inactif tant que le PDF n'est pas déposé
    html = html.replace(/\s*<span class="missing-doc" data-missing="(certificats\/[a-z-]+\.pdf)">PDF à compléter<\/span>/g,
        () => '');

    const canonical = getSiteUrl();
    if (canonical) {
        const url = escapeAttribute(canonical.href);
        html = html.replace(/<meta property="og:image" content="([^"]+)">/, (_, image) =>
            `<link rel="canonical" href="${url}">\n    <meta property="og:url" content="${url}">\n    <meta property="og:image" content="${escapeAttribute(new URL(image, canonical).href)}">`);
    }

    // Cloudflare Turnstile (free, optional): rendered only when a public site key is configured.
    const siteKey = process.env.TURNSTILE_SITE_KEY?.trim();
    if (siteKey) {
        if (!/^[0-9A-Za-z_-]{10,100}$/.test(siteKey)) throw new Error('TURNSTILE_SITE_KEY invalide.');
        html = html.replace('<div class="contact-turnstile" data-turnstile-slot hidden></div>',
            `<div class="contact-turnstile"><div class="cf-turnstile" data-sitekey="${siteKey}" data-theme="dark" data-language="fr" data-size="flexible"></div></div>`);
        html = html.replace('</head>', '    <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>\n</head>');
    }

    return html;
}
