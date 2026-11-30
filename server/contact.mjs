import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { normalizeContact, validateContact } from '../contact-fields.mjs';
import { allowedOrigins, mailConfig } from './config.mjs';
import { contactEmails } from './contact-email.mjs';
import { createMailer, safeSend, toMailOptions } from './mailer.mjs';
import { createStore } from './store.mjs';
import { turnstileEnabled, verifyTurnstile } from './turnstile.mjs';

const maximumBodyBytes = 16 * 1024;
const shortWindow = 15 * 60 * 1000;
const hour = 60 * 60 * 1000;
const day = 24 * hour;
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// Gmail personal accounts allow ~500 messages/day; each submission sends two.
const limits = {
    ip: [4, shortWindow],
    ipDay: [12, day],
    email: [3, shortWindow],
    global: [60, day],
};

function hash(value) {
    return createHash('sha256').update(value).digest('base64url').slice(0, 32);
}

function writeJson(response, status, data, headers = {}) {
    response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...headers,
    });
    response.end(JSON.stringify(data));
}

async function readBody(request) {
    if (Number(request.headers['content-length']) > maximumBodyBytes) return { tooLarge: true };
    if (request.body !== undefined) {
        if (typeof request.body === 'object' && request.body !== null && !Buffer.isBuffer(request.body)) {
            return Buffer.byteLength(JSON.stringify(request.body)) > maximumBodyBytes
                ? { tooLarge: true } : { value: request.body };
        }
        const raw = String(request.body ?? '');
        return Buffer.byteLength(raw) > maximumBodyBytes ? { tooLarge: true } : { value: JSON.parse(raw) };
    }

    const chunks = [];
    let bytes = 0;
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        bytes += chunk.length;
        if (bytes > maximumBodyBytes) {
            request.resume();
            return { tooLarge: true };
        }
        chunks.push(chunk);
    }
    return { value: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
}

function getClientIp(request, env) {
    const peer = request.socket?.remoteAddress || 'unknown';
    const proxyIp = request.headers['x-real-ip'];
    if (env.CONTACT_TRUST_PROXY === '1' && loopback.has(peer) && typeof proxyIp === 'string' && isIP(proxyIp)) {
        return proxyIp;
    }
    if (env.VERCEL === '1') {
        // On Vercel these headers are set by the edge network and cannot be spoofed by the client.
        for (const header of ['x-vercel-forwarded-for', 'x-real-ip']) {
            const value = String(request.headers[header] || '').split(',')[0].trim();
            if (isIP(value)) return value;
        }
    }
    return peer;
}

export function createContactHandler({
    env = process.env, requestProvider = fetch, smtpFactory, now = Date.now, localOrigins = [], logger = console, store,
} = {}) {
    const origins = allowedOrigins(env, localOrigins);
    const kv = store || createStore(env, { requestProvider, now, logger });

    async function rateLimited(ip, email) {
        const checks = [
            ['global', limits.global],
            [`ip:${hash(ip)}`, limits.ip],
            [`ipd:${hash(ip)}`, limits.ipDay],
            [`em:${hash(email.toLowerCase())}`, limits.email],
        ];
        let wait = 0;
        for (const [key, [limit, window]] of checks) {
            const { count, ttlMs } = await kv.incr(`rl:${key}`, window);
            if (count > limit) wait = Math.max(wait, Math.ceil(ttlMs / 1000) || 60);
        }
        return wait;
    }

    return async function handleContact(request, response) {
        if (request.method !== 'POST') return writeJson(response, 405, { code: 'method' }, { Allow: 'POST' });
        if (!origins.has(request.headers.origin)) return writeJson(response, 403, { code: 'origin' });
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
            return writeJson(response, 415, { code: 'invalid' });
        }

        let parsed;
        try { parsed = await readBody(request); }
        catch { return writeJson(response, 400, { code: 'invalid' }); }
        if (parsed.tooLarge) return writeJson(response, 413, { code: 'too_large' });
        const input = parsed.value;
        if (!input || typeof input !== 'object' || Array.isArray(input) || input.website !== '') {
            return writeJson(response, 422, { code: 'invalid' });
        }

        const fields = normalizeContact(input);
        const errors = validateContact(fields);
        if (Object.keys(errors).length) return writeJson(response, 422, { code: 'fields', errors });
        const time = now();
        const { requestId, submittedAt } = input;
        if (typeof requestId !== 'string' || !requestIdPattern.test(requestId) || !Number.isSafeInteger(submittedAt) ||
            submittedAt < time - day || submittedAt > time + shortWindow) {
            return writeJson(response, 422, { code: 'request_id' });
        }

        const config = mailConfig(env);
        if (!config) {
            logger.error('[contact] configuration e-mail absente ou invalide');
            return writeJson(response, 503, { code: 'unconfigured' });
        }

        const id = requestId.toLowerCase();
        const fingerprint = hash(JSON.stringify([fields, submittedAt]));
        const recordKey = `sub:${id}`;
        const lockKey = `lock:${id}`;
        let record = await kv.get(recordKey);
        if (record && record.fingerprint !== fingerprint) return writeJson(response, 409, { code: 'request_id' });
        const { reference, messages } = contactEmails(fields, submittedAt, config, id);
        if (record?.accepted?.includes(0) && record.accepted.includes(1)) {
            return writeJson(response, 200, { ok: true, reference, receipt: true });
        }
        if (!(await kv.setIfAbsent(lockKey, 1, 60 * 1000))) return writeJson(response, 409, { code: 'in_progress' });

        try {
            const ip = getClientIp(request, env);
            if (!record) {
                if (turnstileEnabled(env) && !(await verifyTurnstile(env, input.turnstileToken, ip, id, requestProvider))) {
                    return writeJson(response, 403, { code: 'captcha' });
                }
                const wait = await rateLimited(ip, fields.email);
                if (wait) return writeJson(response, 429, { code: 'rate_limited', retryAfter: wait }, { 'Retry-After': String(wait) });
                record = { fingerprint, accepted: [] };
            }

            const mailer = createMailer(config, { requestProvider, smtpFactory });
            try {
                // 1) Owner notification first: without it the message is NOT considered received.
                if (!record.accepted.includes(0)) {
                    const ok = await safeSend(mailer, toMailOptions(messages[0], config, `${id}-0`, 0), `${reference} notification`, logger);
                    if (!ok) {
                        await kv.set(recordKey, record, day);
                        return writeJson(response, 502, { code: 'send_failed' });
                    }
                    record.accepted.push(0);
                    await kv.set(recordKey, record, day);
                }
                // 2) Visitor acknowledgement: failure is reported but the message itself is delivered.
                if (!record.accepted.includes(1)) {
                    const ok = await safeSend(mailer, toMailOptions(messages[1], config, `${id}-1`, 1), `${reference} accusé`, logger);
                    if (ok) record.accepted.push(1);
                    await kv.set(recordKey, record, day);
                }
            } finally {
                mailer.close();
            }
            const receipt = record.accepted.includes(1);
            logger.info(`[contact] ${reference} : notification envoyée, accusé ${receipt ? 'envoyé' : 'en échec'}`);
            return writeJson(response, 200, { ok: true, reference, receipt });
        } finally {
            await kv.del(lockKey);
        }
    };
}
