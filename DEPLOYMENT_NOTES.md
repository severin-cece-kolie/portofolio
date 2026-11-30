# Portfolio — exploitation, déploiement et maintenance

Site statique (HTML, Tailwind CSS, GSAP) + une fonction serverless Node.js `api/send-email.js` sur Vercel (offre gratuite Hobby).
Node.js 22 LTS. Installation : `npm ci`.

```sh
npm run dev            # http://127.0.0.1:4173 (lit .env)
npm test               # 13 tests serveur (validation, injections, e-mails, quotas, idempotence)
npm run build          # génère dist/ (+ robots.txt, sitemap.xml, 404.html)
npm run preview        # sert dist/ avec les mêmes en-têtes de sécurité que Vercel
npm run test:e2e       # Playwright (Python) : 7 largeurs, CSP, menu, formulaire, 404 — serveur preview lancé
npm run check:secrets  # vérifie qu'aucun secret n'est présent dans le code ni dans dist/
```

## 1. Seule configuration manuelle obligatoire : le mot de passe d'application Gmail

Le site envoie via **Gmail SMTP** (`smtp.gmail.com:465`, SSL/TLS) avec un **mot de passe d'application** — jamais votre mot de passe Gmail.

1. Ouvrez https://myaccount.google.com/security avec `kseverin189@gmail.com` et activez la **Validation en deux étapes** (obligatoire pour les mots de passe d'application).
2. Ouvrez https://myaccount.google.com/apppasswords, nommez l'application « Portfolio Vercel » puis **Créer**. Copiez les 16 caractères affichés.
3. Vercel → projet **severin-cece-kolie** → Settings → Environment Variables → **Add** :
   - Key : `SMTP_PASS` — Value : les 16 caractères — Environments : Production **et** Preview — cochez **Sensitive**.
4. Vérifiez la variable existante `CONTACT_EMAIL` : elle doit contenir `kseverin189@gmail.com` (boîte qui reçoit les notifications). En cas de doute, éditez-la.
5. Redéployez (Deployments → ⋯ → Redeploy) pour que la variable soit prise en compte.

Variables déjà renseignées sur Vercel : `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SITE_URL`.
Les anciennes variables `EMAILJS_*` ne sont plus utilisées et peuvent être supprimées.

Pour tester en local : `Copy-Item .env.example .env`, renseignez `SMTP_USER`, `SMTP_PASS`, `CONTACT_EMAIL`, puis `npm run dev`. Le fichier `.env` est ignoré par Git.

Révocation : si le mot de passe d'application fuit, supprimez-le sur https://myaccount.google.com/apppasswords, créez-en un nouveau et mettez à jour `SMTP_PASS`.

### Alternative : API Gmail OAuth 2.0
Toujours supportée (utilisée seulement si `SMTP_USER`/`SMTP_PASS` sont vides) : `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `CONTACT_FROM_EMAIL`. L'application OAuth doit être **publiée** (en mode Test, le jeton expire après 7 jours).

## 2. Fonctionnement du formulaire

Chaque soumission valide déclenche deux envois distincts :

1. **Notification administrateur** → `CONTACT_EMAIL` : nom, e-mail, objet, message complet, date, référence `PF-AAAAMMJJ-XXXXXX`. `Reply-To` = visiteur : « Répondre » dans Gmail écrit directement au visiteur.
2. **Accusé de réception** → visiteur : objet « Votre message a bien été reçu ! », bannière `images/email/accuse-reception.jpg` (URL HTTPS absolue ; pièce jointe CID si aucune URL publique n'est connue), version texte brut, pied de page « message automatique ».

Règles : si la notification échoue, le visiteur voit une erreur (jamais de fausse confirmation) et son texte est conservé. Si seul l'accusé échoue, le visiteur en est informé (son message est bien arrivé). Une nouvelle tentative avec le même contenu ne renvoie que l'e-mail manquant (idempotence par identifiant de requête) : pas de doublon.

L'accusé ne recopie jamais le message libre du visiteur : le formulaire ne peut pas servir à faire porter un contenu arbitraire à un tiers.

## 3. Protections

- Validation stricte client + serveur (longueurs, caractères de contrôle, format d'e-mail, anti-injection d'en-têtes SMTP), corps limité à 16 Ko, JSON uniquement.
- Vérification de l'origine (`SITE_URL`, URL de production et de preview Vercel) : protection CSRF.
- Champ piège anti-robot, identifiant de requête unique, verrou anti double envoi.
- Quotas : 4 envois / 15 min et 12 / jour par IP, 3 / 15 min par adresse, 60 / jour au total (le compte Gmail gratuit plafonne vers 500 e-mails/jour ; 1 soumission = 2 e-mails).
- En-têtes (vercel.json) : CSP stricte sans `unsafe-inline`, HSTS, nosniff, Referrer-Policy, Permissions-Policy, X-Frame-Options, COOP.
- Journaux sans données personnelles ni secrets (référence + code d'erreur uniquement).

### Recommandé (gratuit, facultatif)
- **Limitation persistante** : Vercel → Storage / Marketplace → **Upstash Redis** (offre gratuite) → connecter au projet. Les variables `KV_REST_API_URL`/`KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_*`) sont détectées automatiquement. Sans elles, les quotas restent actifs mais par instance.
- **Cloudflare Turnstile** : https://dash.cloudflare.com → Turnstile → ajouter le site `severin-cece-kolie.vercel.app` → renseigner `TURNSTILE_SITE_KEY` et `TURNSTILE_SECRET_KEY` (Sensitive) sur Vercel puis redéployer. Le widget apparaît alors automatiquement dans le formulaire.

## 4. Déploiement Vercel (relié à GitHub)

Configuration dans `vercel.json` : install `npm ci`, build `npm run build`, sortie `dist/`, fonction `api/send-email.js` (Node.js, 30 s max).

- Une branche poussée sur GitHub → déploiement **Preview** automatique.
- Un push sur `main` → déploiement **Production** sur https://severin-cece-kolie.vercel.app.
  Attention : le workflow `.github/workflows/deploy-principal.yml` déploie aussi `main` sur votre serveur auto-hébergé.

Les URL de preview sont protégées par l'authentification Vercel (Deployment Protection) : ouvrez-les connecté à votre compte.

### Test réel après déploiement
1. Envoyez un message depuis le site avec une seconde adresse que vous contrôlez.
2. Vérifiez la boîte `kseverin189@gmail.com` (notification, bouton Répondre → visiteur) et la seconde boîte (accusé avec bannière). Regardez aussi les spams.
3. En cas d'erreur : Vercel → Logs, filtrez sur `[contact]` (EAUTH = mot de passe d'application invalide).

## 5. Restauration

- Les fichiers d'origine modifiés par la mission du 30/11/2026 sont copiés dans `.backups/avant-mission-20261130/` (dossier ignoré par Git).
- Avec Git : `git log` puis `git revert <commit>` (ou `git checkout <commit> -- <fichier>`).
- Sur Vercel : Deployments → choisir un déploiement précédent → **Promote to Production** (retour instantané).

## 6. Maintenance

- Mensuel : `npm audit` et `npm outdated` ; mettre à jour `nodemailer` et `gsap` puis `npm test`.
- Ajouter le certificat XSec dans `certificats/ctf-xsec.pdf` puis rebuild pour activer son bouton.
- Après modification du formulaire ou des e-mails : `npm test` + `npm run test:e2e`.
