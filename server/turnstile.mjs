const verifyUrl = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Cloudflare Turnstile is optional: enabled only when TURNSTILE_SECRET_KEY is set. */
export function turnstileEnabled(env) {
    return Boolean(env.TURNSTILE_SECRET_KEY?.trim());
}

export async function verifyTurnstile(env, token, ip, idempotencyKey, requestProvider = fetch) {
    if (typeof token !== 'string' || !token || token.length > 2048) return false;
    try {
        const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY.trim(), response: token, idempotency_key: idempotencyKey });
        if (ip && ip !== 'unknown') body.set('remoteip', ip);
        const response = await requestProvider(verifyUrl, {
            method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) return false;
        const result = await response.json();
        return result?.success === true;
    } catch {
        return false;
    }
}
