export const contactFields = {
    name: { label: 'Votre nom', min: 2, max: 120, empty: 'Indiquez votre nom.' },
    email: { label: 'Votre adresse e-mail', max: 254, empty: 'Indiquez votre adresse e-mail.' },
    subject: { label: 'L’objet', min: 2, max: 160, empty: 'Indiquez l’objet de votre message.' },
    message: { label: 'Votre message', min: 10, max: 5000, empty: 'Écrivez votre message.' },
};

export function isEmail(value) {
    return typeof value === 'string' && value.length <= 254 &&
        /^[^\s@<>,;:"()[\]\\]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(value);
}

export function normalizeContact(input) {
    return Object.fromEntries(Object.keys(contactFields).map((field) => {
        const value = typeof input?.[field] === 'string' ? input[field].trim() : '';
        return [field, field === 'message' ? value.replace(/\r\n?/g, '\n') : value];
    }));
}

export function validateContact(values) {
    const errors = {};
    for (const [field, rule] of Object.entries(contactFields)) {
        const value = values[field];
        if (!value) errors[field] = rule.empty;
        else if (value.length > rule.max) errors[field] = `${rule.label} doit contenir au plus ${rule.max} caractères.`;
        else if (field === 'email' && !isEmail(value)) errors[field] = 'Saisissez une adresse valide, par exemple nom@exemple.fr.';
        else if (rule.min && value.length < rule.min) errors[field] = `${rule.label} doit contenir au moins ${rule.min} caractères.`;
        else if (field !== 'message' && /[\u0000-\u001f\u007f]/.test(value)) errors[field] = `${rule.label} doit tenir sur une ligne.`;
        else if (field === 'message' && /[\u0000-\u0008\u000b-\u001f\u007f]/.test(value)) errors[field] = 'Votre message contient des caractères illisibles.';
    }
    return errors;
}
