/* Entrance, scroll and interaction animations for the static portfolio. */
function animateHero(gsap) {
    const hero = document.querySelector('#hero');
    const entrances = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } });
    entrances
        .from('.hero-word', { opacity: .24, y: 38, rotateX: -34, duration: .64, stagger: .14 })
        .from('.hero-subtitle', { opacity: .24, y: 14, duration: .42 }, '-=.32')
        .from('.hero-terminal', { opacity: 0, y: 32, duration: .67 }, '-=.34')
        .from('.hero-portrait', { opacity: 0, scale: .79, duration: .62 }, '<.09')
        .from('.hero-actions a', { opacity: 0, y: 16, duration: .42, stagger: .12 }, '<.2');

    const typing = gsap.timeline({ paused: true });
    const sources = [...hero.querySelectorAll('.type-line')];
    const overlays = sources.map((source) => {
        const output = document.createElement('span');
        output.className = 'type-output';
        output.setAttribute('aria-hidden', 'true');
        source.after(output);
        source.classList.add('is-typing');
        const text = source.textContent.trim();
        const position = { value: 0 };
        typing.to(position, {
            value: text.length,
            duration: Math.max(.5, text.length * .024),
            ease: 'none',
            onStart: () => { output.dataset.cursor = ''; },
            onUpdate: () => { output.textContent = text.slice(0, Math.ceil(position.value)); },
            onComplete: () => {
                output.textContent = text;
                delete output.dataset.cursor;
            },
        }, '+=.16');
        return output;
    });

    const halo = gsap.to('.hero-halo:not(.hero-halo-inner)', {
        rotate: 360, duration: 5.7, repeat: -1, ease: 'none', paused: true,
    });
    const pulse = gsap.to('.hero-halo-inner', {
        rotate: -70, scale: 1.13, opacity: .42, duration: 1.65, repeat: -1, yoyo: true,
        ease: 'sine.inOut', paused: true,
    });
    const network = createHeroNetwork(hero);
    let heroVisible = false;
    let startTyping;
    let typingStarted = false;
    function sync() {
        const active = heroVisible && !document.hidden;
        entrances.paused(!active);
        halo.paused(!active);
        pulse.paused(!active);
        network.setActive(active);
        if (active && !startTyping) {
            startTyping = gsap.delayedCall(.72, () => {
                typingStarted = true;
                typing.play();
            });
        }
        startTyping?.paused(!active);
        typing.paused(!active || !typingStarted);
    }

    const observer = new IntersectionObserver(([entry]) => {
        heroVisible = entry.isIntersecting;
        sync();
    }, { threshold: .12 });
    observer.observe(hero);
    document.addEventListener('visibilitychange', sync);
    return () => {
        observer.disconnect();
        document.removeEventListener('visibilitychange', sync);
        startTyping?.kill();
        network.destroy();
        overlays.forEach((output) => output.remove());
        sources.forEach((source) => source.classList.remove('is-typing'));
    };
}

function createHeroNetwork(hero) {
    const canvas = hero.querySelector('#hero-network');
    const context = canvas.getContext('2d');
    if (!context) return { setActive() {}, destroy() {} };

    let seed = 7869;
    function random() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    const nodes = Array.from({ length: 57 }, (_, index) => ({
        x: random(), y: random(), phase: random() * 2 * Math.PI, bright: index % 5 === 0,
    }));
    const events = new AbortController();
    let width = 0;
    let height = 0;
    let compact = false;
    let active = false;
    let frame = 0;
    let last = 0;
    let time = 0;
    let pointer;

    function draw(now) {
        frame = 0;
        if (!active) return;
        if (now - last < (compact ? 42 : 28)) {
            frame = requestAnimationFrame(draw);
            return;
        }
        time += Math.min(now - last, 42) * .001;
        last = now;
        const reach = compact ? 106 : 155;
        if (pointer?.until < now) pointer = undefined;
        const positions = nodes.slice(0, compact ? 25 : nodes.length).map((node) => {
            let x = node.x * width + Math.sin(time * .86 + node.phase) * (compact ? 7 : 16);
            let y = node.y * height + Math.cos(time * .72 + node.phase) * (compact ? 9 : 18);
            if (pointer) {
                const dx = x - pointer.x;
                const dy = y - pointer.y;
                const distance = Math.hypot(dx, dy);
                const weight = Math.max(0, 1 - distance / (reach * 1.2));
                x += dx * weight * .45;
                y += dy * weight * .45;
            }
            return { x, y, bright: node.bright };
        });

        context.clearRect(0, 0, width, height);
        positions.forEach((node, index) => {
            for (let next = index + 1; next < positions.length; next += 1) {
                const other = positions[next];
                const distance = Math.hypot(node.x - other.x, node.y - other.y);
                if (distance >= reach) continue;
                context.globalAlpha = (1 - distance / reach) * .57;
                context.strokeStyle = node.bright ? '#20fb9b' : '#00c9ed';
                context.beginPath();
                context.moveTo(node.x, node.y);
                context.lineTo(other.x, other.y);
                context.stroke();
            }
            if (pointer) {
                const distance = Math.hypot(node.x - pointer.x, node.y - pointer.y);
                if (distance < reach * 1.27) {
                    context.globalAlpha = (1 - distance / (reach * 1.27)) * .88;
                    context.strokeStyle = '#5affab';
                    context.beginPath();
                    context.moveTo(pointer.x, pointer.y);
                    context.lineTo(node.x, node.y);
                    context.stroke();
                }
            }
            context.globalAlpha = node.bright ? .93 : .72;
            context.fillStyle = node.bright ? '#81ffaf' : '#5ee9ff';
            context.beginPath();
            context.arc(node.x, node.y, node.bright ? 2.8 : 1.65, 0, 2 * Math.PI);
            context.fill();
        });

        if (pointer) {
            context.globalAlpha = .92;
            context.strokeStyle = '#77ffaf';
            context.fillStyle = '#a4ffca';
            context.beginPath();
            context.arc(pointer.x, pointer.y, 8 + Math.sin(time * 3) * 2, 0, 2 * Math.PI);
            context.stroke();
            context.beginPath();
            context.arc(pointer.x, pointer.y, 2.1, 0, 2 * Math.PI);
            context.fill();
        }
        context.globalAlpha = 1;
        frame = requestAnimationFrame(draw);
    }

    function resize() {
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        compact = width < 768;
        const ratio = Math.min(window.devicePixelRatio || 1, compact ? 1.3 : 1.6);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    function pointAt(event) {
        const bounds = canvas.getBoundingClientRect();
        pointer = {
            x: event.clientX - bounds.left,
            y: event.clientY - bounds.top,
            until: event.pointerType === 'touch' ? performance.now() + 1200 : Infinity,
        };
    }
    hero.addEventListener('pointermove', (event) => {
        if (event.pointerType !== 'touch') pointAt(event);
    }, { passive: true, signal: events.signal });
    hero.addEventListener('pointerdown', pointAt, { passive: true, signal: events.signal });
    hero.addEventListener('pointerleave', (event) => {
        if (event.pointerType !== 'touch') pointer = undefined;
    }, { signal: events.signal });

    return {
        setActive(value) {
            active = value;
            if (active && !frame) frame = requestAnimationFrame(draw);
            if (!active) {
                cancelAnimationFrame(frame);
                frame = 0;
            }
        },
        destroy() {
            this.setActive(false);
            observer.disconnect();
            events.abort();
            context.clearRect(0, 0, width, height);
        },
    };
}

function animateScroll(gsap, ScrollTrigger, context) {
    const headings = document.querySelectorAll('main > section:not(#hero) > div:first-of-type');
    const panels = document.querySelectorAll([
        '#about > .grid > div > :is(p, div)',
        '#experience .timeline-entry .timeline-card',
        '#projects .motion-project',
        '#skills > .grid > div',
        '#certs .certificate-card',
        '#certs > div:last-child',
        '#certs > div:last-child > .grid > div',
        '#contact > .grid > div',
    ].join(','));
    const events = new AbortController();

    const reveal = context.add(null, (elements) => {
        gsap.to(elements, {
            opacity: 1, x: 0, y: 0, duration: .58, ease: 'power3.out',
            stagger: .09, overwrite: 'auto', clearProps: 'opacity',
        });
    });
    headings.forEach((heading) => {
        gsap.from(heading.children, {
            opacity: 0, y: 25, duration: .55, stagger: .09, ease: 'power3.out',
            scrollTrigger: { trigger: heading, start: 'top 92%', once: true },
        });
    });
    gsap.set(panels, { opacity: 0, y: 32 });
    const desktop = window.matchMedia('(min-width: 64rem)').matches;
    if (desktop) {
        gsap.set('#experience .timeline-left .timeline-card', { x: -18 });
        gsap.set('#experience .timeline-right .timeline-card', { x: 18 });
    }
    const cardObserver = new IntersectionObserver((entries) => {
        const entering = entries.filter((entry) => entry.intersectionRatio >= .08).map((entry) => entry.target);
        if (!entering.length) return;
        entering.forEach((panel) => cardObserver.unobserve(panel));
        reveal(entering);
    }, { threshold: .08 });
    for (const panel of panels) {
        cardObserver.observe(panel);
        panel.addEventListener('focusin', () => {
            cardObserver.unobserve(panel);
            reveal(panel);
        }, { once: true, signal: events.signal });
    }

    gsap.fromTo('.timeline-draw', { scaleY: 0 }, {
        scaleY: 1, ease: 'none',
        scrollTrigger: { trigger: '.timeline-container', start: 'top 82%', end: 'bottom 66%', scrub: .4 },
    });
    const markers = document.querySelectorAll('.timeline-marker');
    markers.forEach((marker) => {
        ScrollTrigger.create({
            trigger: marker, start: 'center 86%', end: 'max',
            onEnter: () => marker.classList.add('is-lit'),
            onLeaveBack: () => marker.classList.remove('is-lit'),
            onRefresh: (trigger) => marker.classList.toggle('is-lit', trigger.progress > 0),
        });
    });

    const format = new Intl.NumberFormat('fr-FR');
    const counters = [...document.querySelectorAll('[data-count]')];
    ScrollTrigger.create({
        trigger: '.event-stats', start: 'top 88%', once: true,
        onEnter: context.add(null, () => counters.forEach((counter) => {
            const value = { amount: 0 };
            gsap.to(value, {
                amount: Number(counter.dataset.count), duration: .85, ease: 'power2.out',
                onUpdate: () => { counter.textContent = format.format(Math.round(value.amount)); },
            });
        })),
    });

    return () => {
        events.abort();
        cardObserver.disconnect();
        markers.forEach((marker) => marker.classList.remove('is-lit'));
        counters.forEach((counter) => { counter.textContent = format.format(Number(counter.dataset.count)); });
    };
}

function animateCards(gsap) {
    const events = new AbortController();
    const signal = events.signal;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const projectCards = document.querySelectorAll('.motion-project');
    const touchCards = [...projectCards, ...document.querySelectorAll('.certificate-card')];
    const timeouts = new Map();

    projectCards.forEach((card) => {
        const rotateX = gsap.quickTo(card, 'rotationX', { duration: .32, ease: 'power2.out' });
        const rotateY = gsap.quickTo(card, 'rotationY', { duration: .32, ease: 'power2.out' });
        gsap.set(card, { transformPerspective: 820 });
        card.addEventListener('pointermove', (event) => {
            if (!fine.matches || event.pointerType === 'touch') return;
            const bounds = card.getBoundingClientRect();
            const x = (event.clientX - bounds.left) / bounds.width - .5;
            const y = (event.clientY - bounds.top) / bounds.height - .5;
            rotateX(-y * 15);
            rotateY(x * 17);
        }, { passive: true, signal });
        card.addEventListener('pointerleave', () => {
            rotateX(0);
            rotateY(0);
        }, { signal });
    });

    touchCards.forEach((card) => {
        card.addEventListener('pointerdown', (event) => {
            if (event.pointerType !== 'touch') return;
            clearTimeout(timeouts.get(card));
            card.classList.add('is-touched');
            timeouts.set(card, setTimeout(() => {
                card.classList.remove('is-touched');
                timeouts.delete(card);
            }, 760));
        }, { passive: true, signal });
    });

    return () => {
        events.abort();
        timeouts.forEach((timer, card) => {
            clearTimeout(timer);
            card.classList.remove('is-touched');
        });
    };
}

if (window.gsap && window.ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
    gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', (context) => {
        document.documentElement.classList.add('has-motion');
        const clean = [animateHero(gsap), animateScroll(gsap, ScrollTrigger, context), animateCards(gsap)];
        document.fonts?.ready.then(() => ScrollTrigger.refresh());
        return () => {
            document.documentElement.classList.remove('has-motion');
            clean.forEach((callback) => callback());
        };
    });
}
