import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { simpleParser } from './mail-parser.mjs';
import { createContactHandler } from '../server/contact.mjs';
import { createUpstashStore } from '../server/store.mjs';

const origin = 'https://portfolio.example';
const time = Date.UTC(2026, 10, 28, 16);
const environment = {
    SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_SECURE: 'true',
    SMTP_USER: 'sender@gmail.com', SMTP_PASS: 'abcd efgh ijkl mnop',
    CONTACT_EMAIL: 'owner@example.com', SITE_URL: origin,
};
const silent = { error() {}, warn() {}, info() {} };

function submission(overrides = {}) {
    return {
        name: 'Camille <Moreau>', email: 'visitor@example.org', subject: 'Une collaboration',
        message: 'Bonjour & merci.\nVoici une question <script>alert(1)</script> sur le portfolio.', website: '',
        requestId: randomUUID(), submittedAt: time, ...overrides,
    };
}

/** Fake SMTP transport: compiles the real MIME message and records it. */
function fakeSmtp({ fail = () => false } = {}) {
    const sent = [];
    const configs = [];
    const factory = (config) => {
        configs.push(config);
        return {
            async sendMail(options) {
                const to = typeof options.to === 'string' ? options.to : options.to.address;
                if (fail(to, sent.length)) throw Object.assign(new Error('boom'), { code: 'EAUTH' });
                const raw = (await new MailComposer(options).compile().build()).toString('utf8');
                sent.push({ options, raw, parsed: simpleParser(raw) });
                return { accepted: [to], messageId: options.messageId };
            },
            close() {},
        };
    };
    return { factory, sent, configs };
}

async function setup(t, { env = environment, smtp = fakeSmtp(), requestProvider, ip = '203.0.113.9' } = {}) {
    const handler = createContactHandler({ env, smtpFactory: smtp.factory, requestProvider, now: () => time, logger: silent });
    const server = createServer((request, response) => {
        Object.defineProperty(request.socket, 'remoteAddress', { value: ip, configurable: true });
        return handler(request, response);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const url = `http://127.0.0.1:${server.address().port}/api/send-email`;
    const send = (data, options = {}) => fetch(url, {
        method: options.method || 'POST',
        headers: { Origin: options.origin ?? origin, 'Content-Type': 'application/json', ...options.headers },
        body: options.method === 'GET' ? undefined : typeof data === 'string' ? data : JSON.stringify(data),
    });
    return { send, smtp };
}

test('sends the owner notification then the visitor acknowledgement with the banner', async (t) => {
    const { send, smtp } = await setup(t);
    const input = submission();
    const response = await send(input);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.receipt, true);
    assert.match(body.reference, /^PF-20261128-[0-9A-F]{6}$/);

    assert.equal(smtp.configs[0].host, 'smtp.gmail.com');
    assert.equal(smtp.configs[0].port, 465);
    assert.equal(smtp.configs[0].secure, true);
    assert.equal(smtp.configs[0].auth.pass, 'abcdefghijklmnop', 'app password spaces are stripped');

    assert.equal(smtp.sent.length, 2);
    const [owner, visitor] = smtp.sent.map((mail) => mail.parsed);
    assert.equal(owner.headers.to, 'owner@example.com');
    assert.match(owner.headers['reply-to'], /visitor@example\.org/);
    assert.match(owner.headers.from, /sender@gmail\.com/);
    assert.equal(owner.headers.subject, `[Portfolio] Une collaboration — ${body.reference}`);
    assert.match(owner.html, /Camille &lt;Moreau&gt;/);
    assert.match(owner.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(owner.html, /<script>/);
    assert.match(owner.text, /Voici une question <script>alert\(1\)<\/script>/);
    assert.match(owner.text, new RegExp(body.reference));

    assert.match(visitor.headers.to, /visitor@example\.org/);
    assert.equal(visitor.headers['reply-to'], 'owner@example.com');
    assert.equal(visitor.headers.subject, 'Votre message a bien été reçu !');
    assert.equal(visitor.headers['auto-submitted'], 'auto-replied');
    assert.match(visitor.html, /src="https:\/\/portfolio\.example\/images\/email\/accuse-reception\.jpg"/);
    assert.match(visitor.html, /alt="Message bien reçu !/);
    assert.match(visitor.html, /Bonjour Camille,/);
    assert.match(visitor.html, /Récapitulatif de votre demande/);
    assert.match(visitor.html, new RegExp(body.reference));
    assert.match(visitor.html, /message automatique|envoyé automatiquement/);
    assert.doesNotMatch(visitor.html, /alert\(1\)/, 'the visitor copy never relays the free-text message');
    assert.match(visitor.text, /Bonjour Camille,\n\nMerci de m’avoir contacté via mon portfolio\./);
    assert.match(visitor.text, /- Référence : PF-/);
});

test('rejects header injection attempts and invalid fields', async (t) => {
    const { send, smtp } = await setup(t);
    for (const overrides of [
        { name: 'Eve\r\nBcc: victim@example.com' },
        { subject: 'Hello\nBcc: victim@example.com' },
        { email: 'visitor@example.org\r\nBcc: victim@example.com' },
        { email: 'a@b.c, victim@example.com' },
        { email: 'not-an-email' },
        { message: 'court' },
        { name: 'x'.repeat(121) },
    ]) {
        const response = await send(submission(overrides));
        assert.equal(response.status, 422, JSON.stringify(overrides));
        assert.equal((await response.json()).code, 'fields');
    }
    assert.equal(smtp.sent.length, 0);
});

test('enforces origin, method, content type, size and honeypot', async (t) => {
    const { send, smtp } = await setup(t);
    assert.equal((await send(submission(), { origin: 'https://evil.example' })).status, 403);
    assert.equal((await send(submission(), { origin: '' })).status, 403);
    assert.equal((await send(null, { method: 'GET' })).status, 405);
    assert.equal((await send(submission(), { headers: { 'Content-Type': 'text/plain' } })).status, 415);
    assert.equal((await send(submission({ message: 'x'.repeat(20000) }))).status, 413);
    assert.equal((await send(submission({ website: 'https://spam.example' }))).status, 422);
    assert.equal((await send('{not json')).status, 400);
    assert.equal((await send(submission({ requestId: 'nope' }))).status, 422);
    assert.equal((await send(submission({ submittedAt: time - 3 * 86400000 }))).status, 422);
    assert.equal(smtp.sent.length, 0);
});

test('accepts Vercel preview origins automatically', async (t) => {
    const env = { ...environment, SITE_URL: '', VERCEL_URL: 'portfolio-abc123.vercel.app', VERCEL_PROJECT_PRODUCTION_URL: 'portfolio.vercel.app' };
    const { send } = await setup(t, { env });
    assert.equal((await send(submission(), { origin: 'https://portfolio-abc123.vercel.app' })).status, 200);
    assert.equal((await send(submission(), { origin: 'https://portfolio.vercel.app' })).status, 200);
    assert.equal((await send(submission(), { origin: 'https://other.vercel.app' })).status, 403);
});

test('owner failure returns an error and never a false confirmation; retry does not duplicate', async (t) => {
    let failOwner = true;
    const smtp = fakeSmtp({ fail: (to) => failOwner && to === 'owner@example.com' });
    const { send } = await setup(t, { smtp });
    const input = submission();
    const first = await send(input);
    assert.equal(first.status, 502);
    assert.equal((await first.json()).code, 'send_failed');
    assert.equal(smtp.sent.length, 0, 'no acknowledgement when the owner was not notified');

    failOwner = false;
    const retry = await send(input);
    assert.equal(retry.status, 200);
    assert.equal(smtp.sent.length, 2);
    const again = await send(input);
    assert.equal(again.status, 200);
    assert.equal(smtp.sent.length, 2, 'an identical resubmission is idempotent');
});

test('acknowledgement failure is reported separately and retried alone', async (t) => {
    let failVisitor = true;
    const smtp = fakeSmtp({ fail: (to) => failVisitor && to === 'visitor@example.org' });
    const { send } = await setup(t, { smtp });
    const input = submission();
    const first = await send(input);
    assert.equal(first.status, 200);
    assert.deepEqual({ ...(await first.json()), reference: 'x' }, { ok: true, reference: 'x', receipt: false });
    assert.equal(smtp.sent.length, 1);

    failVisitor = false;
    const retry = await send(input);
    assert.equal((await retry.json()).receipt, true);
    assert.equal(smtp.sent.length, 2);
    assert.equal(smtp.sent.filter((mail) => mail.options.to === 'owner@example.com').length, 1, 'owner not notified twice');
});

test('reuse of a request id with different content is refused', async (t) => {
    const { send } = await setup(t);
    const input = submission();
    assert.equal((await send(input)).status, 200);
    assert.equal((await send({ ...input, subject: 'Autre chose' })).status, 409);
});

test('limits submissions per IP and per e-mail address', async (t) => {
    const { send, smtp } = await setup(t);
    for (let index = 0; index < 3; index += 1) {
        assert.equal((await send(submission({ email: `v${index}@example.org` }))).status, 200);
    }
    // 4th from the same address within 15 minutes is blocked... per address
    for (let index = 0; index < 3; index += 1) await send(submission({ email: 'same@example.org' }));
    const limited = await send(submission({ email: 'same@example.org' }));
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal((await limited.json()).code, 'rate_limited');
    assert.ok(smtp.sent.length <= 8);
});

test('reports a missing configuration without sending', async (t) => {
    const { send, smtp } = await setup(t, { env: { SITE_URL: origin } });
    const response = await send(submission());
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'unconfigured');
    assert.equal(smtp.sent.length, 0);
});

test('embeds the banner with CID when no public URL is known', async (t) => {
    const env = { ...environment, SITE_URL: '' };
    const { send, smtp } = await setup(t, { env });
    assert.equal((await send(submission(), { origin: 'https://portfolio.example' })).status, 403);
    const local = createContactHandler({ env, smtpFactory: smtp.factory, now: () => time, logger: silent, localOrigins: [origin] });
    const server = createServer(local);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const response = await fetch(`http://127.0.0.1:${server.address().port}/`, {
        method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(submission()),
    });
    assert.equal(response.status, 200);
    const visitor = smtp.sent[1];
    assert.match(visitor.parsed.html, /src="cid:accuse-reception@portfolio"/);
    assert.match(visitor.raw, /Content-Id: <accuse-reception@portfolio>/i);
    assert.match(visitor.raw, /Content-Type: image\/jpeg/);
});

test('supports the Gmail API (OAuth 2.0) transport', async (t) => {
    const env = {
        GMAIL_CLIENT_ID: 'id', GMAIL_CLIENT_SECRET: 'secret', GMAIL_REFRESH_TOKEN: 'refresh',
        CONTACT_FROM_EMAIL: 'sender@gmail.com', CONTACT_EMAIL: 'owner@example.com', SITE_URL: origin,
    };
    const raws = [];
    const requestProvider = async (url, init) => {
        if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access' });
        assert.equal(init.headers.Authorization, 'Bearer access');
        raws.push(Buffer.from(JSON.parse(init.body).raw, 'base64url').toString('utf8'));
        return Response.json({ id: randomUUID() });
    };
    const { send } = await setup(t, { env, requestProvider });
    assert.equal((await send(submission())).status, 200);
    assert.equal(raws.length, 2);
    assert.match(raws[0], /^To: owner@example\.com/m);
    assert.match(raws[1], /^Subject: =\?UTF-8\?/m);
});

test('requires a valid Turnstile token when enabled', async (t) => {
    const env = { ...environment, TURNSTILE_SECRET_KEY: 'secret' };
    const requestProvider = async (url, init) => {
        assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
        return Response.json({ success: init.body.get('response') === 'good' });
    };
    const { send, smtp } = await setup(t, { env, requestProvider });
    assert.equal((await send(submission())).status, 403);
    assert.equal((await send(submission({ turnstileToken: 'bad' }))).status, 403);
    assert.equal((await send(submission({ turnstileToken: 'good' }))).status, 200);
    assert.equal(smtp.sent.length, 2);
});

test('Upstash REST store implements counters and idempotency records', async () => {
    const data = new Map();
    const requestProvider = async (url, init) => {
        assert.equal(url, 'https://redis.example/pipeline');
        assert.equal(init.headers.Authorization, 'Bearer token');
        const results = JSON.parse(init.body).map(([command, key, ...args]) => {
            if (command === 'SET') {
                if (args.includes('NX') && data.has(key)) return { result: null };
                data.set(key, args[0]);
                return { result: 'OK' };
            }
            if (command === 'INCR') { data.set(key, String(Number(data.get(key) || 0) + 1)); return { result: Number(data.get(key)) }; }
            if (command === 'PTTL') return { result: 900000 };
            if (command === 'GET') return { result: data.get(key) ?? null };
            if (command === 'DEL') { data.delete(key); return { result: 1 }; }
            return { error: 'unknown' };
        });
        return Response.json(results);
    };
    const store = createUpstashStore({ url: 'https://redis.example/', token: 'token', requestProvider });
    assert.deepEqual(await store.incr('k', 900000), { count: 1, ttlMs: 900000 });
    assert.deepEqual(await store.incr('k', 900000), { count: 2, ttlMs: 900000 });
    assert.equal(await store.setIfAbsent('lock', 1, 1000), true);
    assert.equal(await store.setIfAbsent('lock', 1, 1000), false);
    await store.set('rec', { accepted: [0] }, 1000);
    assert.deepEqual(await store.get('rec'), { accepted: [0] });
});
