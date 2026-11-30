(() => {
    let entranceFallback;
    function prepare() {
        const root = document.documentElement;
        root.classList.add('home-motion');
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            root.classList.add('home-motion-pending');
        }
        window.clearTimeout(entranceFallback);
        entranceFallback = window.setTimeout(() => root.classList.remove('home-motion-pending'), 1800);
    }

    async function mount() {
        const root = document.documentElement;
        const section = document.querySelector('.home-section');
        if (!section || section.dataset.motionReady === 'true') return;
        section.dataset.motionReady = 'true';
        root.classList.add('home-motion');
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        const running = new Map();
        const revealed = new WeakSet();
        const ease = 'cubic-bezier(.18,.78,.24,1)';
        let observer;
        const scope = window.MCPVPPage.createScope(() => {
            stop();
            root.classList.remove('home-motion');
            delete section.dataset.motionReady;
        });
        const canMove = () => !scope.signal.aborted && !reduced.matches && typeof document.body.animate === 'function';

        section.querySelectorAll('.match-server-icon img').forEach(image => {
            const update = () => image.parentElement.classList.toggle('has-icon', image.complete && image.naturalWidth > 0);
            image.addEventListener('load', update, { signal:scope.signal });
            image.addEventListener('error', update, { signal:scope.signal });
            update();
        });

        function animate(element, from = {}, delay = 0, duration = 600) {
            if (!element || !canMove() || element.offsetHeight === 0) return;
            running.get(element)?.cancel();
            const opacity = getComputedStyle(element).opacity;
            const animation = element.animate([
                { opacity:0, translate:'0 12px', ...from },
                { opacity, translate:'0 0', scale:'1 1' },
            ], { duration, delay, easing:ease, fill:'backwards' });
            running.set(element, animation);
            animation.onfinish = animation.oncancel = () => {
                if (running.get(element) === animation) running.delete(element);
            };
        }

        function revealPodium(panel, delay = 0) {
            if (!panel || panel.hidden) return;
            panel.querySelectorAll('.podium-laurel').forEach((laurel, i) => {
                animate(laurel, { translate:`${i ? 14 : -14}px 0` }, delay + 40, 850);
            });
            animate(panel.querySelector('.podium-ambience'), { translate:'0 0' }, delay, 750);
            panel.querySelectorAll('.podium-card').forEach((card, i) => {
                const start = delay + i * 85;
                animate(card, { translate:'0 22px' }, start, 680);
                animate(card.querySelector('.podium-name'), { translate:'0 -6px' }, start + 85, 460);
                animate(card.querySelector('.podium-avatar'), { translate:'0 12px', scale:'.97' }, start + 115, 560);
                animate(card.querySelector('.podium-place'), { translate:'0 6px' }, start + 145, 500);
            });
            animate(panel.querySelector('.podium-spacer'), { translate:'0 0', scale:'.45 1' }, delay + 330, 600);
            panel.querySelectorAll('.top-list-item').forEach((row, i) => {
                animate(row, { translate:'0 12px' }, delay + 400 + i * 70, 550);
            });
        }

        function revealSection(section, delay = 0) {
            section.classList.remove('home-reveal-pending');
            revealed.add(section);
            if (!canMove()) return;
            animate(section, { translate:'0 12px' }, delay, 600);
            if (section.classList.contains('live-matches')) {
                animate(section.querySelector('.matches-header'), { translate:'0 8px' }, delay, 500);
                section.querySelectorAll('.match-row').forEach((row, i) => {
                    animate(row, { translate:'-10px 0' }, delay + 90 + i * 55, 520);
                });
            } else if (section.classList.contains('home-feature-panels')) {
                section.querySelectorAll('.home-feature-panel').forEach((card, i) => {
                    animate(card, { translate:'0 16px' }, delay + i * 90, 650);
                });
            } else if (section.classList.contains('recent-news')) {
                animate(section.querySelector('.recent-news__title'), { translate:'0 8px' }, delay, 500);
                section.querySelectorAll('.recent-news__card').forEach((card, i) => {
                    animate(card, { translate:'0 16px' }, delay + 90 + i * 90, 650);
                });
            } else if (section.classList.contains('server-locations')) {
                animate(section.querySelector('.server-locations__header'), { translate:'0 8px' }, delay, 500);
                animate(section.querySelector('.server-locations__map-column'), { translate:'-14px 0' }, delay + 80, 700);
                section.querySelectorAll('.server-locations__region').forEach((row, i) => {
                    animate(row, { translate:'-10px 0' }, delay + 130 + i * 55, 520);
                });
            }
        }

        function stop() {
            window.clearTimeout(entranceFallback);
            running.forEach(animation => animation.cancel());
            running.clear();
            observer?.disconnect();
            root.classList.remove('home-motion-pending');
            document.querySelectorAll('.home-reveal-pending').forEach(element => element.classList.remove('home-reveal-pending'));
        }
        reduced.addEventListener('change', stop, { signal:scope.signal });
        window.addEventListener('pagehide', stop, { signal:scope.signal });

        // Give the existing skin renderer a short head start so characters enter with their cards.
        const panel = document.querySelector('[data-home-leaderboard-panel]:not([hidden])');
        const waitForSkins = new Promise(resolve => {
            if (!canMove() || !panel?.querySelector('.podium-avatar--loading')) return resolve();
            let timeout;
            const skins = new MutationObserver(() => {
                if (!panel.querySelector('.podium-avatar--loading')) finish();
            });
            const finish = () => {
                skins.disconnect();
                clearTimeout(timeout);
                scope.signal.removeEventListener('abort', finish);
                resolve();
            };
            scope.signal.addEventListener('abort', finish, { once:true });
            skins.observe(panel, { attributes:true, subtree:true, attributeFilter:['class'] });
            timeout = window.setTimeout(finish, 450);
        });
        await waitForSkins;
        if (scope.signal.aborted) return;
        if (!canMove()) { stop(); return; }

        try {
            // Remove the loading mask before reading each element's resting opacity.
            // Animation setup runs synchronously, so this does not expose an intermediate frame.
            root.classList.remove('home-motion-pending');
            animate(document.querySelector('.navbar-content'), { translate:'0 -8px' }, 0, 520);
            animate(document.querySelector('.search-container'), { translate:'0 8px' }, 80, 520);
            animate(document.querySelector('.home-well'), { translate:'0 0' }, 130, 440);
            animate(document.querySelector('.top-players-title'), { translate:'0 10px' }, 190, 600);
            revealPodium(panel, 270);
            animate(document.querySelector('.leaderboard-wrap'), { translate:'0 8px' }, 820, 520);

            const sections = document.querySelectorAll('.client-download,.live-matches,.home-feature-panels,.recent-news,.server-locations,footer');
            if ('IntersectionObserver' in window) {
                observer = new IntersectionObserver(entries => {
                    let index = 0;
                    entries.forEach(entry => {
                        if (!entry.isIntersecting) return;
                        observer.unobserve(entry.target);
                        if (!revealed.has(entry.target)) revealSection(entry.target, index++ * 65);
                    });
                }, { threshold:.05 });
                sections.forEach(section => {
                    if (section.getBoundingClientRect().top < innerHeight) revealSection(section, 900);
                    else {
                        section.classList.add('home-reveal-pending');
                        observer.observe(section);
                    }
                });
            }

            // The existing switch still owns the selection; animate whichever panel it reveals.
            document.querySelector('.home-leaderboard-switch')?.addEventListener('click', event => {
                if (!event.target.closest('[data-home-leaderboard-version]')) return;
                running.forEach((animation, element) => {
                    if (element.closest('.home-leaderboard-panel')) animation.cancel();
                });
                revealPodium(document.querySelector('[data-home-leaderboard-panel]:not([hidden])'));
            }, { signal:scope.signal });
            document.addEventListener('focusin', event => {
                const section = event.target.closest('.home-reveal-pending');
                if (section) {
                    observer?.unobserve(section);
                    revealSection(section);
                }
            }, { signal:scope.signal });
        } finally {
            root.classList.remove('home-motion-pending');
        }
    }

    window.MCPVPHomeMotion = { prepare, mount };
})();
