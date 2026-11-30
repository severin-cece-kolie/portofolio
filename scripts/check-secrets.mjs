/* Fails if anything that looks like a credential is present in source files or in the public build. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const skip = new Set(['node_modules', '.git', '.backups', '.vercel']);
const textFile = /\.(?:m?js|cjs|json|html|css|md|txt|xml|ya?ml|svg|example)$|^\.env/;
const patterns = [
    ['clé privée', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
    ['secret client Google', /GOCSPX-[\w-]{20,}/],
    ['jeton de renouvellement Google', /\b1\/\/0[\w-]{30,}/],
    ['clé API Google', /AIza[0-9A-Za-z_-]{35}/],
    ['jeton Upstash', /\bA[A-Za-z0-9]{40,}=\b/],
    ['variable secrète renseignée', /^(?:SMTP_PASS|GMAIL_CLIENT_SECRET|GMAIL_REFRESH_TOKEN|TURNSTILE_SECRET_KEY|UPSTASH_REDIS_REST_TOKEN|KV_REST_API_TOKEN)=\S+/m],
];

const findings = [];
function walk(directory) {
    for (const name of readdirSync(directory)) {
        if (skip.has(name) || (name === '.env' && directory === '.')) continue;
        const path = join(directory, name);
        const info = statSync(path);
        if (info.isDirectory()) walk(path);
        else if (textFile.test(name) && info.size < 2_000_000) {
            const content = readFileSync(path, 'utf8');
            for (const [label, pattern] of patterns) if (pattern.test(content)) findings.push(`${path} : ${label}`);
        }
    }
}
walk('.');
if (findings.length) {
    console.error('Secrets potentiels détectés :\n' + findings.join('\n'));
    process.exit(1);
}
console.log('Aucun secret détecté dans les sources ni dans dist/ (le fichier .env local est ignoré par Git).');
