/*
 * Small key/value store used for rate limiting and idempotency.
 * - Upstash Redis REST (free tier, persistent across serverless instances) when configured.
 * - In-memory fallback otherwise (per instance: resets on cold start).
 */

export function createMemoryStore(now = Date.now) {
    const data = new Map();
    function sweep(time) {
        for (const [key, entry] of data) if (entry.until <= time) data.delete(key);
    }
    return {
        persistent: false,
        async incr(key, windowMs) {
            const time = now();
            sweep(time);
            const entry = data.get(key) || { value: 0, until: time + windowMs };
            entry.value += 1;
            data.set(key, entry);
            return { count: entry.value, ttlMs: entry.until - time };
        },
        async get(key) {
            const time = now();
            sweep(time);
            const entry = data.get(key);
            return entry ? entry.value : null;
        },
        async set(key, value, ttlMs) {
            data.set(key, { value, until: now() + ttlMs });
        },
        async setIfAbsent(key, value, ttlMs) {
            const time = now();
            sweep(time);
            if (data.has(key)) return false;
            data.set(key, { value, until: time + ttlMs });
            return true;
        },
        async del(key) {
            data.delete(key);
        },
    };
}

export function createUpstashStore({ url, token, requestProvider = fetch }) {
    const endpoint = url.replace(/\/+$/, '');
    async function pipeline(commands) {
        const response = await requestProvider(`${endpoint}/pipeline`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(commands),
            redirect: 'error',
            signal: AbortSignal.timeout(3000),
        });
        if (!response.ok) throw new Error(`upstash ${response.status}`);
        const results = await response.json();
        const failed = results.find((entry) => entry.error);
        if (failed) throw new Error('upstash command');
        return results.map((entry) => entry.result);
    }
    return {
        persistent: true,
        async incr(key, windowMs) {
            const [, count, ttl] = await pipeline([
                ['SET', key, '0', 'PX', String(windowMs), 'NX'],
                ['INCR', key],
                ['PTTL', key],
            ]);
            return { count: Number(count), ttlMs: Math.max(0, Number(ttl)) };
        },
        async get(key) {
            const [value] = await pipeline([['GET', key]]);
            return value === null || value === undefined ? null : JSON.parse(value);
        },
        async set(key, value, ttlMs) {
            await pipeline([['SET', key, JSON.stringify(value), 'PX', String(ttlMs)]]);
        },
        async setIfAbsent(key, value, ttlMs) {
            const [result] = await pipeline([['SET', key, JSON.stringify(value), 'PX', String(ttlMs), 'NX']]);
            return result === 'OK';
        },
        async del(key) {
            await pipeline([['DEL', key]]);
        },
    };
}

/** Uses the persistent store and silently falls back to memory if it is unreachable. */
export function createStore(env, { requestProvider = fetch, now = Date.now, logger = console } = {}) {
    const memory = createMemoryStore(now);
    const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
    const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
    if (!url || !token || !/^https:\/\//.test(url)) return memory;
    const remote = createUpstashStore({ url, token, requestProvider });
    const wrapped = { persistent: true };
    for (const method of ['incr', 'get', 'set', 'setIfAbsent', 'del']) {
        wrapped[method] = async (...args) => {
            try {
                return await remote[method](...args);
            } catch (error) {
                logger.warn(`[contact] stockage persistant indisponible, repli mémoire (${error.message})`);
                return memory[method](...args);
            }
        };
    }
    return wrapped;
}
