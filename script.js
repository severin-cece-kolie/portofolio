const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function initNavigation() {
    const drawer = document.querySelector('#mobile-drawer');
    const overlay = document.querySelector('#mobile-drawer-overlay');
    const toggle = document.querySelector('#mobile-menu-toggle');
    const close = document.querySelector('#mobile-menu-close');
    const background = document.querySelectorAll('body > header, body > main, body > footer');
    const desktop = window.matchMedia('(min-width: 1024px)');

    function setOpen(open, restoreFocus = true) {
        drawer.inert = !open;
        drawer.classList.toggle('active', open);
        overlay.classList.toggle('active', open);
        toggle.setAttribute('aria-expanded', String(open));
        document.body.classList.toggle('drawer-open', open);
        background.forEach((element) => { element.inert = open; });
        if (open) close.focus({ preventScroll: true });
        else if (restoreFocus) toggle.focus({ preventScroll: true });
    }

    toggle.addEventListener('click', () => setOpen(true));
    close.addEventListener('click', () => setOpen(false));
    overlay.addEventListener('click', () => setOpen(false));
    desktop.addEventListener('change', () => {
        if (desktop.matches && !drawer.inert) setOpen(false, false);
    });

    drawer.addEventListener('click', (event) => {
        const link = event.target.closest('a[href^="#"]');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const section = document.querySelector(link.hash);
        if (!section) return;
        event.preventDefault();
        setOpen(false, false);
        if (location.hash !== link.hash) history.pushState(null, '', link.hash);
        section.scrollIntoView();
        const heading = section.querySelector('h2');
        if (heading) {
            heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
        }
    });

    drawer.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            setOpen(false);
            return;
        }
        if (event.key !== 'Tab') return;
        const available = drawer.querySelectorAll('button, a[href]');
        if (event.shiftKey && document.activeElement === available[0]) {
            event.preventDefault();
            available[available.length - 1].focus();
        } else if (!event.shiftKey && document.activeElement === available[available.length - 1]) {
            event.preventDefault();
            available[0].focus();
        }
    });

    const sections = [...document.querySelectorAll('main > section')];
    const links = document.querySelectorAll('.desktop-nav a, .drawer-nav a');
    const progress = document.querySelector('.reading-progress');
    let frame;
    let active;
    function update() {
        frame = null;
        const range = document.documentElement.scrollHeight - innerHeight;
        const fraction = range > 0 ? Math.max(0, Math.min(1, scrollY / range)) : 0;
        const marker = 76 + innerHeight * .2;
        const current = fraction >= .999 ? sections.at(-1) : sections.findLast((section) =>
            section.getBoundingClientRect().top <= marker);
        progress.style.transform = 'scaleX(' + fraction + ')';
        if (current === active) return;
        active = current;
        links.forEach((link) => {
            if (link.hash === '#' + active?.id) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
        });
    }
    function schedule() {
        if (!frame) frame = requestAnimationFrame(update);
    }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    new ResizeObserver(schedule).observe(document.querySelector('#main'));
    schedule();
}

function initCertificateDialog() {
    const dialog = document.querySelector('#certificate-dialog');
    if (typeof dialog.showModal !== 'function') return;
    const panel = dialog.querySelector('.certificate-panel');
    const title = document.querySelector('#certificate-title');
    const media = document.querySelector('#certificate-media');
    const external = document.querySelector('#certificate-external');
    const closeButton = document.querySelector('#certificate-close');
    let opener;
    let tween;
    let closing = false;

    function closeDialog() {
        if (!dialog.open || closing) return;
        closing = true;
        tween?.kill();
        if (window.gsap && !reducedMotion.matches) {
            tween = gsap.to(panel, {
                opacity: 0, y: 20, scale: .96, duration: .2, ease: 'power2.in',
                onComplete: () => dialog.close(),
            });
        } else dialog.close();
    }

    document.addEventListener('click', (event) => {
        const link = event.target.closest('a[data-preview]');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        opener = link;
        title.textContent = link.dataset.preview;
        external.href = link.href;
        const isPdf = new URL(link.href).pathname.toLowerCase().endsWith('.pdf');
        const preview = document.createElement(isPdf ? 'iframe' : 'img');
        if (isPdf) preview.title = link.dataset.preview;
        else preview.alt = link.dataset.preview;
        preview.src = link.href;
        media.replaceChildren(preview);
        document.body.classList.add('certificate-open');
        dialog.showModal();
        closeButton.focus({ preventScroll: true });
        if (window.gsap && !reducedMotion.matches) {
            tween = gsap.fromTo(panel, { opacity: 0, y: 36, scale: .9 }, {
                opacity: 1, y: 0, scale: 1, duration: .4, ease: 'power3.out', clearProps: 'transform,opacity',
            });
        }
    });

    closeButton.addEventListener('click', closeDialog);
    dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        closeDialog();
    });
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) closeDialog();
    });
    dialog.addEventListener('close', () => {
        closing = false;
        panel.style.removeProperty('transform');
        panel.style.removeProperty('opacity');
        document.body.classList.remove('certificate-open');
        media.replaceChildren();
        opener?.focus({ preventScroll: true });
    });
}

initNavigation();
initCertificateDialog();
document.querySelectorAll('.current-year').forEach((year) => { year.textContent = new Date().getFullYear(); });
