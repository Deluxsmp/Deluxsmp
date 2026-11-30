(() => {
    let observer;
    let queue = Promise.resolve();

    function initialize() {
        observer?.disconnect();
        if (!window.SkinRenderAPI) return;
        observer = new IntersectionObserver(entries => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                const image = entry.target;
                observer.unobserve(image);
                queue = queue.then(async () => {
                    if (!image.isConnected || image.dataset.characterRendered) return;
                    try {
                        const rendered = await window.SkinRenderAPI.renderSkin(image.dataset.bedrockSkin, {
                            pose: 'pose1', frame: 'upper', cropRatio: 0.72, width: 256, height: 256,
                        });
                        if (image.isConnected) {
                            image.src = rendered;
                            image.dataset.characterRendered = 'true';
                        }
                    } catch {
                        // Keep the existing head when the skin or WebGL is unavailable.
                    }
                });
            }
        }, { rootMargin: '200px' });
        document.querySelectorAll('[data-bedrock-skin]:not([data-character-rendered])').forEach(image => observer.observe(image));
    }

    document.addEventListener('DOMContentLoaded', initialize);
    document.addEventListener('livewire:navigated', initialize);
    document.addEventListener('livewire:navigating', () => observer?.disconnect());
})();
