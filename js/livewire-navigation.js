(() => {
    if (window.MCPVPPage) {
        return;
    }

    const root = document.documentElement;
    let navigationPending = false;
    let navigationVersion = 0;
    let pageReadyVersion = 0;
    let enterTimer = 0;
    const navigationSearchExcludedPaths = new Set([
        '/login',
        '/tiers',
        '/account/verify',
        '/account/verify-test',
    ]);

    const syncNavigationSearch = () => {
        const search = document.querySelector('[data-navigation-search]');

        if (! search) {
            return;
        }

        const path = window.location.pathname.replace(/\/+$/, '') || '/';
        search.hidden = navigationSearchExcludedPaths.has(path);
        const page = document.querySelector('[data-navigation-search-value]');
        const input = search.querySelector('input[name="q"]');
        if (page && input) input.value = page.dataset.navigationSearchValue;
    };

    const emitPageReady = () => {
        syncNavigationSearch();
        pageReadyVersion += 1;
        root.dataset.pageReadyVersion = String(pageReadyVersion);
        document.dispatchEvent(new CustomEvent('mcpvp:page-ready', {
            detail: { version: pageReadyVersion },
        }));
    };

    const settlePage = () => {
        const settlingVersion = navigationVersion;

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                if (!navigationPending || settlingVersion !== navigationVersion) {
                    return;
                }

                navigationPending = false;
                root.classList.remove('is-page-navigating', 'is-page-swapping');
                root.classList.add('is-page-entering');
                root.removeAttribute('aria-busy');

                emitPageReady();

                window.clearTimeout(enterTimer);
                enterTimer = window.setTimeout(() => {
                    if (settlingVersion === navigationVersion) {
                        root.classList.remove('is-page-entering');
                    }
                }, 280);
            });
        });
    };

    window.MCPVPPage = {
        get readyVersion() {
            return pageReadyVersion;
        },

        whenReady(callback) {
            if (navigationPending || document.readyState === 'loading') {
                document.addEventListener('mcpvp:page-ready', callback, { once: true });
                return;
            }

            queueMicrotask(callback);
        },

        onReady(callback) {
            document.addEventListener('mcpvp:page-ready', callback);

            if (pageReadyVersion > 0 && ! navigationPending) {
                queueMicrotask(callback);
            }
        },

        createScope(cleanup) {
            const controller = new AbortController();

            document.addEventListener('livewire:navigate', () => {
                controller.abort();
                cleanup?.();
            }, { once: true });

            return controller;
        },
    };

    document.addEventListener('livewire:navigate', () => {
        navigationVersion += 1;
        navigationPending = true;
        window.clearTimeout(enterTimer);
        root.classList.remove('is-page-entering');
        root.classList.add('is-page-navigating');
        root.setAttribute('aria-busy', 'true');

        document.querySelectorAll('details[open]').forEach((details) => {
            details.removeAttribute('open');
        });
    });

    document.addEventListener('livewire:navigating', (event) => {
        root.classList.add('is-page-swapping');

        const restoreTransitionState = () => {
            if (!navigationPending) {
                return;
            }

            // Livewire synchronizes <html> attributes during the swap, which
            // removes our temporary classes. Restore them before the browser
            // can paint the incoming page so it never flashes at full opacity.
            root.classList.remove('is-page-entering');
            root.classList.add('is-page-navigating', 'is-page-swapping');
            root.setAttribute('aria-busy', 'true');
        };

        if (typeof event.detail?.onSwap === 'function') {
            event.detail.onSwap(restoreTransitionState);
        }
    });

    document.addEventListener('livewire:navigated', () => {
        if (! navigationPending) {
            return;
        }

        settlePage();
    });

    document.addEventListener('DOMContentLoaded', () => {
        if (pageReadyVersion === 0) {
            navigationPending = false;
            emitPageReady();
        }
    }, { once: true });

    window.addEventListener('pageshow', () => {
        navigationVersion += 1;
        navigationPending = false;
        window.clearTimeout(enterTimer);
        root.classList.remove('is-page-navigating', 'is-page-swapping', 'is-page-entering');
        root.removeAttribute('aria-busy');
        syncNavigationSearch();
    });
})();
