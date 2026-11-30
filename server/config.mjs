import { isEmail } from '../contact-fields.mjs';

/** Returns an https origin (no path) or undefined. */
function toOrigin(value, { allowHttp = false } = {}) {
    if (!value || typeof value !== 'string') return undefined;
    try {
        const url = new URL(value.includes('://') ? value.trim() : `https://${value.trim()}`);
        if (url.username || url.password) return undefined;
        if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) return undefined;
        return url.origin;
    } catch {
        return undefined;
    }
}

/** Public URL of the deployed portfolio (used for links and the e-mail banner). */
export function siteOrigin(env) {
    return toOrigin(env.SITE_URL) || toOrigin(env.CONTACT_SITE_ORIGIN) || toOrigin(env.VERCEL_PROJECT_PRODUCTION_URL);
}

/** Origins allowed to POST to the contact endpoint (CSRF / cross-site protection). */
export function allowedOrigins(env, localOrigins = []) {
    return new Set([
        ...localOrigins,
        siteOrigin(env),
        toOrigin(env.CONTACT_SITE_ORIGIN),
        toOrigin(env.VERCEL_URL),
        toOrigin(env.VERCEL_BRANCH_URL),
        toOrigin(env.VERCEL_PROJECT_PRODUCTION_URL),
        ...String(env.CONTACT_EXTRA_ORIGINS || '').split(',').map((origin) => toOrigin(origin)),
    ].filter(Boolean));
}

/**
 * Mail transport configuration. SMTP (Gmail app password) has priority;
 * the Gmail API with OAuth 2.0 stays available for existing setups.
 */
export function mailConfig(env) {
    const smtpUser = env.SMTP_USER?.trim();
    const smtpPass = env.SMTP_PASS?.replace(/\s+/g, '');
    const gmail = {
        clientId: env.GMAIL_CLIENT_ID?.trim(),
        clientSecret: env.GMAIL_CLIENT_SECRET?.trim(),
        refreshToken: env.GMAIL_REFRESH_TOKEN?.trim(),
    };
    const sender = smtpUser && smtpPass ? smtpUser : env.CONTACT_FROM_EMAIL?.trim();
    const owner = env.CONTACT_EMAIL?.trim() || env.CONTACT_TO_EMAIL?.trim() || sender;
    if (!isEmail(sender) || !isEmail(owner)) return null;

    const base = {
        sender,
        owner,
        ownerName: env.CONTACT_OWNER_NAME?.trim() || 'Sévérin Cécé KOLIE',
        ownerTitle: env.CONTACT_OWNER_TITLE?.trim() || 'Cybersécurité, systèmes et réseaux',
        site: siteOrigin(env),
    };
    if (smtpUser && smtpPass) {
        const port = Number(env.SMTP_PORT || 465);
        if (![465, 587].includes(port)) return null;
        return {
            ...base,
            kind: 'smtp',
            smtp: {
                host: env.SMTP_HOST?.trim() || 'smtp.gmail.com',
                port,
                secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465,
                user: smtpUser,
                pass: smtpPass,
            },
        };
    }
    if (gmail.clientId && gmail.clientSecret && gmail.refreshToken) return { ...base, kind: 'gmail-api', gmail };
    return null;
}
