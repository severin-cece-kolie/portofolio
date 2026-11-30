import { contactFields, normalizeContact, validateContact } from './contact-fields.mjs';

const form = document.querySelector('#contact-form');
const submit = document.querySelector('#submit-btn');
const label = document.querySelector('#submit-label');
const feedback = document.querySelector('#contact-feedback');
const status = document.querySelector('#form-status');
const direct = document.querySelector('#contact-direct');
const fallback = document.querySelector('#mail-fallback');
const address = fallback.textContent.trim();
const names = Object.keys(contactFields);
const fields = Object.fromEntries(names.map((name) => [name, form.elements.namedItem(name)]));
const errors = Object.fromEntries(names.map((name) => [name, document.querySelector(`#contact-${name}-error`)]));
const touched = new Set();
const submissionLifetime = 24 * 60 * 60 * 1000;
let attempt;
let sending = false;
let sent = false;

function getValues() {
    return normalizeContact(Object.fromEntries(names.map((name) => [name, fields[name].value])));
}

function showFieldError(name, message = '') {
    errors[name].textContent = message;
    errors[name].hidden = !message;
    if (message) fields[name].setAttribute('aria-invalid', 'true');
    else fields[name].removeAttribute('aria-invalid');
}

function showFeedback(state = '', message = '', showDirect = false) {
    if (state) feedback.dataset.state = state;
    else delete feedback.dataset.state;
    status.textContent = message;
    direct.hidden = !showDirect;
}

function setSending(value) {
    sending = value;
    if (value) submit.setAttribute('aria-busy', 'true');
    else submit.removeAttribute('aria-busy');
    submit.disabled = value || sent;
    submit.dataset.state = value ? 'sending' : sent ? 'sent' : 'ready';
    label.textContent = value ? 'Envoi en cours' : sent ? 'Envoyé' : 'Envoyer';
    for (const field of Object.values(fields)) field.readOnly = value;
}

function setDraft(values) {
    const body = `${values.name} <${values.email}>\n\n${values.message}`;
    const params = new URLSearchParams({ subject: values.subject, body });
    if (params.toString().length > 1800) params.delete('body');
    fallback.href = `mailto:${address}?${params.toString().replace(/\+/g, '%20')}`;
}

for (const name of names) {
    fields[name].addEventListener('blur', () => {
        if (sent || sending) return;
        touched.add(name);
        showFieldError(name, validateContact(getValues())[name]);
    });
    fields[name].addEventListener('input', () => {
        if (sent) {
            sent = false;
            setSending(false);
            showFeedback();
        }
        if (touched.has(name)) showFieldError(name, validateContact(getValues())[name]);
    });
}

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending || sent) return;

    const values = getValues();
    const validation = validateContact(values);
    names.forEach((name) => {
        touched.add(name);
        showFieldError(name, validation[name]);
    });
    if (Object.keys(validation).length) {
        showFeedback('error', 'Vérifiez les champs indiqués avant d’envoyer votre message.');
        fields[Object.keys(validation)[0]].focus();
        return;
    }

    setDraft(values);
    showFeedback('pending', 'Envoi sécurisé de votre message en cours…');
    setSending(true);
    try {
        const fingerprint = JSON.stringify(values);
        if (attempt?.fingerprint !== fingerprint || Date.now() - attempt.submittedAt >= submissionLifetime) {
            attempt = { fingerprint, requestId: crypto.randomUUID(), submittedAt: Date.now() };
        }
        const turnstileToken = form.elements.namedItem('cf-turnstile-response')?.value;
        const response = await fetch(form.action, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
                ...values, website: form.elements.namedItem('website').value,
                requestId: attempt.requestId, submittedAt: attempt.submittedAt,
                ...(turnstileToken ? { turnstileToken } : {}),
            }),
            signal: AbortSignal.timeout(30000),
        });
        const result = await response.json().catch(() => null);
        if (response.ok && result?.ok === true) {
            sent = true;
            attempt = undefined;
            form.reset();
            touched.clear();
            names.forEach((name) => showFieldError(name));
            const firstName = values.name.split(/\s+/)[0];
            const reference = typeof result.reference === 'string' ? ` Référence : ${result.reference}.` : '';
            showFeedback('success', result.receipt === false
                ? `Merci ${firstName}, votre message m’est bien parvenu.${reference} L’accusé de réception n’a cependant pas pu être remis à ${values.email} : vérifiez cette adresse.`
                : `Merci ${firstName}, votre message a bien été envoyé. Un accusé de réception vient de vous être adressé à ${values.email}.${reference}`, false);
            status.focus({ preventScroll: true });
        } else if (result?.code === 'fields') {
            const first = names.find((name) => typeof result.errors?.[name] === 'string');
            names.forEach((name) => showFieldError(name, result.errors?.[name] || ''));
            showFeedback('error', 'Vérifiez les champs indiqués avant d’envoyer votre message.');
            if (first) {
                setSending(false);
                fields[first].focus();
            }
        } else if (result?.code === 'captcha') {
            showFeedback('error', 'La vérification anti-robot a échoué ou a expiré. Validez-la à nouveau puis renvoyez. Votre texte est conservé.');
        } else if (result?.code === 'in_progress') {
            showFeedback('error', 'Votre message est déjà en cours d’envoi. Patientez quelques secondes avant de réessayer.');
        } else if (response.status === 429) {
            const minutes = Math.max(1, Math.ceil(Number(result?.retryAfter || 900) / 60));
            showFeedback('error', `Trop d’envois récents. Réessayez dans ${minutes} minute${minutes > 1 ? 's' : ''}. Votre texte est conservé.`, true);
        } else if (result?.code === 'unconfigured') {
            showFeedback('error', 'Le service d’envoi est momentanément indisponible. Votre texte est conservé.', true);
        } else {
            showFeedback('error', 'L’envoi n’a pas pu être confirmé. Votre texte est conservé : vous pouvez réessayer sans risque de doublon.', true);
        }
        if (!sent) window.turnstile?.reset?.();
    } catch {
        showFeedback('error', 'Connexion interrompue. Votre texte est conservé. Vous pouvez réessayer.', true);
    } finally {
        setSending(false);
    }
});

form.noValidate = true;
submit.disabled = false;
