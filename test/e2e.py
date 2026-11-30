"""End-to-end browser checks (Playwright). Usage: python3 test/e2e.py [base_url]
Requires a running server (npm run preview) and Chrome/Chromium."""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4173'
CHROME = os.environ.get('CHROME_PATH', '/usr/bin/google-chrome')
WIDTHS = [320, 375, 390, 768, 1024, 1440, 1920]
failures = []

def check(condition, label):
    print(('  ok   ' if condition else '  FAIL ') + label)
    if not condition:
        failures.append(label)

async def wait_state(page, state, timeout=20):
    """Polls without eval (the strict CSP forbids string evaluation, which is expected)."""
    for _ in range(int(timeout * 10)):
        if await page.get_attribute('#contact-feedback', 'data-state') == state:
            return True
        await page.wait_for_timeout(100)
    return False

async def fill(page, values):
    for name, value in values.items():
        await page.fill(f'#contact-form [name="{name}"]', value)

VALID = {'name': 'Camille Test', 'email': 'camille@example.org', 'subject': 'Essai automatisé', 'message': 'Bonjour, ceci est un message de test complet.'}

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME if os.path.exists(CHROME) else None)

        print('Layout, console et CSP par largeur')
        for width in WIDTHS:
            page = await browser.new_page(viewport={'width': width, 'height': 900})
            errors = []
            page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
            page.on('pageerror', lambda e: errors.append(str(e)))
            await page.goto(BASE + '/', wait_until='networkidle')
            await page.evaluate("async()=>{for(let y=0;y<document.body.scrollHeight;y+=500){window.scrollTo({top:y,behavior:'instant'});await new Promise(r=>setTimeout(r,60))}}")
            await page.wait_for_timeout(500)
            overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            check(overflow <= 0, f'{width}px : aucun débordement horizontal ({overflow}px)')
            check(not errors, f'{width}px : aucune erreur console/CSP {errors[:2]}')
            hidden = await page.evaluate("[...document.querySelectorAll('main h2')].filter(h=>getComputedStyle(h).opacity<0.5).length")
            check(hidden == 0, f'{width}px : tous les titres de section sont visibles après défilement')
            await page.close()

        print('Navigation mobile')
        page = await browser.new_page(viewport={'width': 375, 'height': 800})
        await page.goto(BASE + '/', wait_until='networkidle')
        await page.click('#mobile-menu-toggle')
        await page.wait_for_timeout(400)
        check(await page.get_attribute('#mobile-menu-toggle', 'aria-expanded') == 'true', 'le menu mobile s’ouvre')
        await page.keyboard.press('Escape')
        await page.wait_for_timeout(400)
        check(await page.get_attribute('#mobile-menu-toggle', 'aria-expanded') == 'false', 'Échap ferme le menu mobile')
        await page.close()

        print('Formulaire de contact')
        page = await browser.new_page(viewport={'width': 390, 'height': 900})
        await page.goto(BASE + '/#contact', wait_until='networkidle')
        await page.click('#submit-btn')
        check(await page.get_attribute('#user_email', 'aria-invalid') == 'true', 'champs vides signalés, aucun envoi')
        check(await page.get_attribute('#contact-feedback', 'data-state') == 'error', 'message d’erreur global affiché')
        await fill(page, {**VALID, 'email': 'pas-une-adresse'})
        await page.click('#submit-btn')
        check('valide' in (await page.text_content('#contact-email-error') or ''), 'adresse e-mail invalide refusée côté client')

        # Real server without mail configuration: must NOT show a success message.
        await fill(page, VALID)
        await page.click('#submit-btn')
        await wait_state(page, 'error')
        status = await page.text_content('#form-status')
        check('bien été envoyé' not in status, f'échec serveur => pas de fausse confirmation (« {status[:60]}… »)')
        check(await page.input_value('#message') == VALID['message'], 'le texte est conservé après un échec')
        check(await page.is_visible('#contact-direct'), 'le lien e-mail direct est proposé en secours')
        await page.close()

        # Simulated success (network mocked) to check loading state, double submit and reset.
        page = await browser.new_page(viewport={'width': 1440, 'height': 900})
        calls = []
        async def handle(route):
            calls.append(json.loads(route.request.post_data))
            await asyncio.sleep(1.2)
            await route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'reference': 'PF-20261130-ABC123', 'receipt': True}))
        await page.route('**/api/send-email', handle)
        await page.goto(BASE + '/#contact', wait_until='networkidle')
        await fill(page, VALID)
        await page.click('#submit-btn')
        await page.wait_for_timeout(200)
        check(await page.get_attribute('#submit-btn', 'data-state') == 'sending', 'indicateur de chargement pendant l’envoi')
        check(await page.is_disabled('#submit-btn'), 'bouton désactivé pendant l’envoi')
        await page.dispatch_event('#contact-form', 'submit')
        check(await wait_state(page, 'success', 10), 'état succès affiché')
        check(len(calls) == 1, f'une seule requête malgré la double soumission ({len(calls)})')
        check(calls[0].get('website') == '' and len(calls[0].get('requestId', '')) == 36, 'champ piège vide et identifiant unique transmis')
        check('PF-20261130-ABC123' in await page.text_content('#form-status'), 'confirmation avec la référence')
        check(await page.input_value('#user_name') == '', 'formulaire réinitialisé après succès')
        await page.close()

        print('Page 404')
        page = await browser.new_page()
        response = await page.goto(BASE + '/page-inexistante')
        check(response.status == 404 and 'Page introuvable' in await page.content(), 'page 404 personnalisée')
        await page.close()
        await browser.close()

    print(f"\n{'ÉCHECS : ' + str(len(failures)) if failures else 'Tous les tests E2E sont passés.'}")
    sys.exit(1 if failures else 0)

asyncio.run(main())
