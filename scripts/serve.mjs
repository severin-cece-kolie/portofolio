import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, relative, resolve, sep } from 'node:path';
import { loadEnvFile } from 'node:process';
import { pipeline } from 'node:stream/promises';
import { createGzip, gzipSync } from 'node:zlib';
import { getPortfolioHtml } from './portfolio-html.mjs';
import { readFileSync } from 'node:fs';
import { createContactHandler } from '../server/contact.mjs';

// Same security headers as production (vercel.json), minus HTTPS-only directives on local HTTP.
const securityHeaders = Object.fromEntries(JSON.parse(readFileSync('vercel.json', 'utf8')).headers
    .find((rule) => rule.source === '/(.*)').headers
    .filter(({ key }) => key !== 'Strict-Transport-Security')
    .map(({ key, value }) => [key, key === 'Content-Security-Policy' ? value.replace(/;\s*upgrade-insecure-requests/, '') : value]));

if (existsSync('.env')) loadEnvFile('.env');

const isPreview = process.argv[2] === 'dist';
const root = resolve(isPreview ? 'dist' : '.');
const host = '127.0.0.1';
const port = Number(process.env.PORT || 4173);
const handleContact = createContactHandler({ localOrigins: [`http://${host}:${port}`, `http://localhost:${port}`] });
const types = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg',
    '.png': 'image/png', '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
};
const compressible = new Set(['.html', '.css', '.js', '.mjs', '.svg']);

function assetHeaders(request, type, size, canCompress) {
    const gzip = canCompress && size >= 1024 && String(request.headers['accept-encoding'] || '')
        .split(',').some((encoding) => /^gzip(?:\s*;|$)/i.test(encoding.trim()) && !/;\s*q=0(?:\.0+)?\s*$/i.test(encoding));
    return {
        'Content-Type': type,
        ...(canCompress ? { Vary: 'Accept-Encoding' } : {}),
        ...(gzip ? { 'Content-Encoding': 'gzip' } : { 'Content-Length': size }),
    };
}

const server = createServer({ requestTimeout: 15000 }, async (request, response) => {
    for (const [key, value] of Object.entries(securityHeaders)) response.setHeader(key, value);
    try {
        const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
        if (pathname === '/api/send-email') {
            await handleContact(request, response);
            return;
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            response.writeHead(405, { Allow: 'GET, HEAD' }).end();
            return;
        }
        const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
        const local = relative(root, file);
        const isAsset = /^(?:index\.html|404\.html|robots\.txt|sitemap\.xml|styles\.css|tailwind\.css|script\.js|motion\.js|contact-(?:form|fields)\.mjs|favicon\.svg|favicon-32\.png|apple-touch-icon\.png)$/.test(local)
            || ['images', 'fonts', 'cv', 'certificats', 'vendor'].includes(local.split(sep)[0]);
        const extension = extname(file).toLowerCase();
        const contentType = types[extension];
        if (!isAsset || !contentType) {
            const notFound = resolve(root, '404.html');
            if (request.method === 'GET' && existsSync(notFound)) {
                response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
                createReadStream(notFound).pipe(response);
            } else response.writeHead(404).end();
            return;
        }

        if (!isPreview && local === 'index.html') {
            const html = getPortfolioHtml();
            const headers = assetHeaders(request, contentType, Buffer.byteLength(html), true);
            response.writeHead(200, headers);
            response.end(request.method === 'HEAD' ? undefined : headers['Content-Encoding'] ? gzipSync(html) : html);
            return;
        }

        const info = await stat(file);
        if (!info.isFile()) {
            response.writeHead(404).end();
            return;
        }
        const headers = assetHeaders(request, contentType, info.size, compressible.has(extension));
        response.writeHead(200, headers);
        if (request.method === 'HEAD') response.end();
        else if (headers['Content-Encoding']) await pipeline(createReadStream(file), createGzip(), response);
        else await pipeline(createReadStream(file), response);
    } catch (error) {
        if (response.headersSent) response.destroy();
        else response.writeHead(error.code === 'ENOENT' ? 404 : error instanceof URIError ? 400 : 500).end();
    }
});

server.listen(port, host, () => console.log(`Portfolio : http://${host}:${port}/`));
