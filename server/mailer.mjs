import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { BANNER_CID } from './contact-email.mjs';

const tokenUrl = 'https://oauth2.googleapis.com/token';
const sendUrl = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const bannerFile = fileURLToPath(new URL('../images/email/accuse-reception.jpg', import.meta.url));

/** Converts a template message into a Nodemailer message object. */
export function toMailOptions(mail, config, messageId, index) {
    return {
        from: { name: config.ownerName, address: config.sender },
        sender: config.sender,
        to: mail.to,
        replyTo: mail.replyTo,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        messageId: `<${messageId}@${config.sender.split('@')[1]}>`,
        // Only our own banner file may be read from disk; never user-supplied paths or URLs.
        disableFileAccess: !mail.inlineBanner,
        disableUrlAccess: true,
        headers: index === 1
            ? { 'Auto-Submitted': 'auto-replied', 'X-Auto-Response-Suppress': 'All' }
            : { 'X-Auto-Response-Suppress': 'OOF' },
        attachments: mail.inlineBanner
            ? [{ filename: 'accuse-reception.jpg', path: bannerFile, cid: BANNER_CID, contentDisposition: 'inline' }]
            : [],
    };
}

function smtpSender(config, factory = nodemailer.createTransport) {
    const transport = factory({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.secure,
        requireTLS: !config.smtp.secure,
        auth: { user: config.smtp.user, pass: config.smtp.pass },
        tls: { minVersion: 'TLSv1.2', servername: config.smtp.host },
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 12000,
        disableUrlAccess: true,
    });
    return {
        async send(options) {
            const recipient = typeof options.to === 'string' ? options.to : options.to.address;
            const info = await transport.sendMail(options);
            return Array.isArray(info.accepted) && info.accepted.some((address) =>
                String(address?.address ?? address).toLowerCase() === recipient.toLowerCase());
        },
        close: () => transport.close?.(),
    };
}

function gmailApiSender(config, requestProvider = fetch) {
    let accessToken;
    async function post(url, init) {
        const response = await requestProvider(url, { ...init, method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000) });
        if (!response.ok) {
            await response.body?.cancel();
            return null;
        }
        return response.json();
    }
    return {
        async send(options) {
            if (!accessToken) {
                const token = await post(tokenUrl, {
                    body: new URLSearchParams({
                        client_id: config.gmail.clientId,
                        client_secret: config.gmail.clientSecret,
                        refresh_token: config.gmail.refreshToken,
                        grant_type: 'refresh_token',
                    }),
                });
                if (typeof token?.access_token !== 'string' || !token.access_token) return false;
                accessToken = token.access_token;
            }
            const raw = await new MailComposer(options).compile().build();
            const result = await post(sendUrl, {
                headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ raw: Buffer.from(raw).toString('base64url') }),
            });
            return typeof result?.id === 'string' && result.id.length > 0;
        },
        close() {},
    };
}

export function createMailer(config, { requestProvider, smtpFactory } = {}) {
    return config.kind === 'smtp' ? smtpSender(config, smtpFactory) : gmailApiSender(config, requestProvider);
}

/** Never throws: returns false and logs a redacted reason. */
export async function safeSend(mailer, options, label, logger = console) {
    try {
        return await mailer.send(options);
    } catch (error) {
        // Only the error code is logged: no addresses, message content or credentials.
        logger.error(`[contact] ${label} : échec d'envoi (${error?.code || error?.responseCode || error?.name || 'erreur'})`);
        return false;
    }
}
