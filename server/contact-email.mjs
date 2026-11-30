/* E-mail templates: owner notification + visitor acknowledgement (HTML + plain text). */

const TIME_ZONE = 'Africa/Conakry';
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone: TIME_ZONE });
const dayFormat = new Intl.DateTimeFormat('fr-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TIME_ZONE });

export const BANNER_PATH = '/images/email/accuse-reception.jpg';
export const BANNER_CID = 'accuse-reception@portfolio';
const BANNER_ALT = 'Message bien reçu ! Merci pour votre message. J’ai bien reçu votre demande et je vous répondrai dans les plus brefs délais.';

export function escapeHtml(value) {
    return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

/** Short, stable, human-readable reference derived from the request id (same id ⇒ same reference). */
export function referenceFor(requestId, submittedAt) {
    const day = dayFormat.format(submittedAt).replaceAll('-', '');
    return `PF-${day}-${requestId.replaceAll('-', '').slice(0, 6).toUpperCase()}`;
}

export function firstName(name) {
    return name.trim().split(/\s+/)[0] || name;
}

const font = "font-family:'Inter','Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const mono = "font-family:'JetBrains Mono',Consolas,'Courier New',monospace";

function layout({ preheader, banner, body, footer, site, title }) {
    const brand = site
        ? `<a href="${escapeHtml(site)}" style="color:#00e05a;text-decoration:none">&lt;severin-cece-kolie/&gt;</a>`
        : '&lt;severin-cece-kolie/&gt;';
    return `<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(title)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>
  body{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
  img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic}
  a{color:#4353c4}
  @media only screen and (max-width:620px){
    .container{width:100%!important}
    .px{padding-left:22px!important;padding-right:22px!important}
    .label{display:block!important;width:auto!important;padding-bottom:0!important}
    .value{display:block!important;padding-top:2px!important}
    .h1{font-size:22px!important}
  }
</style>
</head>
<body style="margin:0;padding:0;background:#eef1f8">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#eef1f8">${escapeHtml(preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#eef1f8">
<tr><td align="center" style="padding:28px 12px">
<!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="container" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:600px;background:#ffffff;border:1px solid #dfe3f0;border-radius:14px;overflow:hidden">
  <tr><td style="background:#030712;padding:14px 28px;${mono};font-size:13px;line-height:18px;color:#00e05a" class="px">${brand}</td></tr>
  ${banner || ''}
  <tr><td class="px" style="padding:30px 36px 8px;${font};font-size:15px;line-height:24px;color:#27304a">${body}</td></tr>
  <tr><td class="px" style="padding:10px 36px 30px;${font}">${footer}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}

function detailsTable(rows) {
    return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 22px;background:#f5f6fc;border:1px solid #e3e6f3;border-radius:10px">
<tr><td style="padding:14px 18px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="table-layout:fixed">
${rows.map(([label, value, isMono]) => `<tr>
<td class="label" width="110" style="width:110px;padding:6px 12px 6px 0;vertical-align:top;${font};font-size:13px;line-height:20px;color:#69718c">${escapeHtml(label)}</td>
<td class="value" style="padding:6px 0;vertical-align:top;${isMono ? mono : font};font-size:14px;line-height:20px;color:#141a2e;font-weight:600;word-break:break-word;overflow-wrap:anywhere">${value}</td>
</tr>`).join('')}
</table>
</td></tr></table>`;
}

function button(href, label) {
    return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:4px 0 8px"><tr>
<td style="border-radius:8px;background:#030712">
<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${href}" style="height:44px;v-text-anchor:middle;width:260px" arcsize="18%" fillcolor="#030712" stroke="f"><center style="color:#00e05a;font-family:Arial,sans-serif;font-size:14px;font-weight:bold">${escapeHtml(label)}</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><a href="${href}" style="display:inline-block;padding:12px 22px;${mono};font-size:14px;line-height:20px;font-weight:700;color:#00e05a;text-decoration:none;border-radius:8px">${escapeHtml(label)}</a><!--<![endif]-->
</td></tr></table>`;
}

export function visitorEmail({ fields, reference, date, config, bannerSrc }) {
    const { name, subject } = fields;
    const hello = firstName(name);
    const site = config.site;
    const banner = `<tr><td style="background:#eef0fb;padding:0;line-height:0;font-size:0">
<img src="${escapeHtml(bannerSrc)}" width="600" alt="${escapeHtml(BANNER_ALT)}" style="display:block;width:100%;max-width:600px;height:auto;border:0;background:#eef0fb;${font};font-size:16px;line-height:24px;color:#1c2340">
</td></tr>`;
    const body = `
<h1 class="h1" style="margin:0 0 16px;${font};font-size:24px;line-height:32px;color:#141a2e;font-weight:700">Bonjour ${escapeHtml(hello)},</h1>
<p style="margin:0 0 14px">Merci de m’avoir contacté via mon portfolio.</p>
<p style="margin:0 0 14px">Je vous confirme la bonne réception de votre message et vous remercie pour l’intérêt que vous portez à mon travail.</p>
<p style="margin:0 0 22px">Je prendrai connaissance de votre demande et vous répondrai dans les meilleurs délais.</p>
<p style="margin:0 0 4px;${font};font-size:13px;line-height:20px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#4353c4">Récapitulatif de votre demande</p>
${detailsTable([
        ['Nom', escapeHtml(name)],
        ['Objet', escapeHtml(subject)],
        ['Date', escapeHtml(date)],
        ['Référence', escapeHtml(reference), true],
    ])}
<p style="margin:0 0 18px">Au plaisir d’échanger avec vous.</p>
<p style="margin:0">Cordialement,</p>
<p style="margin:10px 0 0;line-height:22px"><strong style="color:#141a2e">${escapeHtml(config.ownerName)}</strong><br>
<span style="color:#69718c">${escapeHtml(config.ownerTitle)}</span>${site ? `<br><a href="${escapeHtml(site)}" style="color:#4353c4;text-decoration:underline">${escapeHtml(site.replace(/^https:\/\//, ''))}</a>` : ''}</p>`;
    const footer = `<p style="margin:18px 0 0;padding-top:16px;border-top:1px solid #e6e9f3;font-size:12px;line-height:18px;color:#8a91a8">
Ce message vous a été envoyé automatiquement suite à votre demande sur le portfolio de ${escapeHtml(config.ownerName)}. Merci de ne pas modifier l’objet si vous répondez, afin de conserver la référence ${escapeHtml(reference)}.</p>`;

    const text = [
        `Bonjour ${hello},`,
        'Merci de m’avoir contacté via mon portfolio.',
        'Je vous confirme la bonne réception de votre message et vous remercie pour l’intérêt que vous portez à mon travail.',
        'Je prendrai connaissance de votre demande et vous répondrai dans les meilleurs délais.',
        ['Récapitulatif de votre demande :', `- Nom : ${name}`, `- Objet : ${subject}`, `- Date : ${date}`, `- Référence : ${reference}`].join('\n'),
        'Au plaisir d’échanger avec vous.',
        ['Cordialement,', '', config.ownerName, config.ownerTitle, site].filter((line) => line !== undefined).join('\n'),
        '—\nMessage automatique : merci de ne pas modifier l’objet si vous répondez.',
    ].join('\n\n');

    return {
        subject: 'Votre message a bien été reçu !',
        text,
        html: layout({ title: 'Votre message a bien été reçu !', preheader: `Référence ${reference} — je vous réponds dans les meilleurs délais.`, banner, body, footer, site }),
    };
}

export function ownerEmail({ fields, reference, date, config }) {
    const { name, email, subject, message } = fields;
    const reply = `mailto:${encodeURIComponent(email).replace('%40', '@')}?subject=${encodeURIComponent(`Re: ${subject} [${reference}]`)}`;
    const body = `
<p style="margin:0 0 6px;${mono};font-size:12px;line-height:18px;color:#12a150">// nouveau_message.log</p>
<h1 class="h1" style="margin:0 0 18px;${font};font-size:24px;line-height:32px;color:#141a2e;font-weight:700">Nouveau message depuis le portfolio</h1>
${detailsTable([
        ['Nom', escapeHtml(name)],
        ['E-mail', `<a href="mailto:${escapeHtml(email)}" style="color:#4353c4">${escapeHtml(email)}</a>`],
        ['Objet', escapeHtml(subject)],
        ['Date', escapeHtml(date)],
        ['Référence', escapeHtml(reference), true],
    ])}
<p style="margin:0 0 6px;${font};font-size:13px;line-height:20px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#4353c4">Message</p>
<div style="margin:0 0 24px;padding:16px 18px;background:#f8f9fd;border-left:3px solid #00c853;border-radius:6px;color:#141a2e;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere">${escapeHtml(message).replaceAll('\n', '<br>')}</div>
${button(escapeHtml(reply), `Répondre à ${firstName(name)}`)}`;
    const footer = `<p style="margin:18px 0 0;padding-top:16px;border-top:1px solid #e6e9f3;font-size:12px;line-height:18px;color:#8a91a8">
Le bouton « Répondre » de votre messagerie s’adresse directement à ${escapeHtml(email)} (en-tête Reply-To). Un accusé de réception automatique a été adressé au visiteur.</p>`;
    const text = [
        'Nouveau message depuis le portfolio',
        [`Nom : ${name}`, `E-mail : ${email}`, `Objet : ${subject}`, `Date : ${date}`, `Référence : ${reference}`].join('\n'),
        `Message :\n${message}`,
        `Répondre : utilisez « Répondre » dans Gmail (Reply-To : ${email}).`,
    ].join('\n\n');
    return {
        subject: `[Portfolio] ${subject} — ${reference}`,
        text,
        html: layout({ title: 'Nouveau message depuis le portfolio', preheader: `${name} : ${subject}`, body, footer, site: config.site }),
    };
}

/** Builds the two messages; index 0 = owner notification, index 1 = visitor acknowledgement. */
export function contactEmails(fields, submittedAt, config, requestId) {
    const reference = referenceFor(requestId, submittedAt);
    const date = `${dateFormat.format(submittedAt)} (heure de Conakry)`;
    const useCid = !config.site;
    const bannerSrc = useCid ? `cid:${BANNER_CID}` : `${config.site}${BANNER_PATH}`;
    const owner = ownerEmail({ fields, reference, date, config });
    const visitor = visitorEmail({ fields, reference, date, config, bannerSrc });
    return {
        reference,
        messages: [
            { to: config.owner, replyTo: { name: fields.name, address: fields.email }, ...owner },
            { to: { name: fields.name, address: fields.email }, replyTo: config.owner, ...visitor, inlineBanner: useCid },
        ],
    };
}
