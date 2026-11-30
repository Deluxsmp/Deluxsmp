/* Tier labels share the PHP palette. Observe only text/children, never our own
 * attributes, so lazy rows and Livewire navigation update without render loops. */
(() => {
    const selector = '.overall-tier,.kit-tier-label,.kit-rank-badge,.kit-rank,.kit-upgrade-champion-tier,.kit-upgrade-personal-tier,.overall-contributor strong,[data-stats-rank],.stats-tier-item strong,.player-name-tier,.ranking-top-kits strong,[data-tier-label],.am-tier-options label,.mc-tier-values label,[data-tier-threshold],[data-tier-threshold] option';
    function paint(element) {
        const label = (element.matches('select') ? element.value : element.textContent).trim().toUpperCase();
        const code = label.replace(/^(HIGH|MID|LOW) TIER ([1-6])$/, (_, position, tier) => position[0] + 'T' + tier);
        const valid = /^(?:[HML]T[1-6]|ST6|UNRANKED)$/.test(code);
        element.classList.toggle('tier-color-label', valid);
        if (valid) element.dataset.tierCode = code;
        else delete element.dataset.tierCode;
        if (element.matches('.kit-rank-badge') && valid) {
            const name = element.closest('.kit-item')?.querySelector('.kit-name');
            if (name) {
                name.dataset.tierCode = code;
                name.classList.add('tier-color-label');
            }
        }
        const container = element.closest('.kit-tile,.kit-upgrade-personal');
        if (container) {
            if (valid) container.dataset.tierCode = code;
            else delete container.dataset.tierCode;
        }
    }
    function scan(root) {
        if (root.nodeType !== 1 && root.nodeType !== 9) return;
        if (root.matches?.(selector)) paint(root);
        root.querySelectorAll(selector).forEach(paint);
    }
    document.addEventListener('change', event => {
        if (event.target.matches('[data-tier-threshold]')) paint(event.target);
    });
    scan(document);
    new MutationObserver(records => {
        const roots = new Set();
        for (const record of records) {
            const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
            const label = parent?.closest(selector);
            if (label) roots.add(label);
            for (const node of record.addedNodes) if (node.nodeType === 1) roots.add(node);
        }
        roots.forEach(scan);
    }).observe(document.documentElement, {subtree:true, childList:true, characterData:true});
})();
