(() => {
    if (window.mcpvpStaffDashboard) return;
    window.mcpvpStaffDashboard = true;
    const $ = (selector, scope = document) => scope.querySelector(selector);
    const make = (tag, cls, text) => { const element = document.createElement(tag); if (cls) element.className = cls; if (text !== undefined) element.textContent = text; return element; };
    const labels = {bug_report: 'Bug Report', ban_appeal: 'Ban Appeal', player_report: 'Player Report', support_ticket: 'Support Ticket', mod_request: 'Mod Request', escalation: 'Escalation', feature: 'Feature request'};
    let dirty = false, submitting = false, noteLoading = false, notePage = 1, macroPage = 1, macroAbort, timer, searchTimer, failures = 0, snapshot;
    const options = () => ({credentials: 'same-origin', headers: {'Accept': 'application/json', 'X-CSRF-TOKEN': $('meta[name="csrf-token"]')?.content || ''}});
    async function api(url, body, signal) {
        const opts = options();
        if (body !== undefined) { opts.method = 'POST'; opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
        if (signal) opts.signal = signal;
        const response = await fetch(url, opts);
        if ([401, 403].includes(response.status)) {
            for (const element of document.querySelectorAll('.staff-quick-responses,.staff-notifications')) { element.hidden = true; element.open = false; }
            throw new Error('Staff access is no longer available. Refresh this page.');
        }
        if (!response.ok || response.redirected) throw new Error(response.status === 429 ? 'Please wait a moment, then try again.' : 'Could not load or save this update. Please try again.');
        return response.status === 204 ? null : response.json();
    }
    function feedback(menu, text) { const target = $('.staff-quick-status', menu); if (target) target.textContent = text; }
    function failure(menu, error, retry) {
        feedback(menu, error.message || 'Could not load this list.');
        const button = make('button', 'staff-panel-more', 'Try again'); button.type = 'button';
        button.addEventListener('click', () => { button.remove(); retry(); });
        $('.staff-quick-status', menu).append(button);
    }
    async function loadMacros(append = false) {
        const menu = $('#staff-quick-responses'); if (!menu || menu.hidden) return;
        macroAbort?.abort(); macroAbort = new AbortController();
        if (!append) macroPage = 1;
        const query = new URLSearchParams({q: $('input', menu).value, page: macroPage});
        feedback(menu, 'Loading…'); $('[data-macro-more]', menu).disabled = true;
        try {
            const result = await api(`${menu.dataset.feed}?${query}`, undefined, macroAbort.signal);
            const list = $('.staff-quick-items', menu); if (!append) list.replaceChildren();
            for (const macro of result.items) {
                const button = make('button', 'staff-quick-row'); button.type = 'button';
                const copy = make('span', 'staff-quick-copy'); copy.append(make('strong', '', macro.name), make('span', '', macro.body));
                const indicator = make('span', 'staff-quick-feedback', 'Copy'); button.append(copy, indicator);
                button.addEventListener('click', async () => {
                    button.disabled = true; $('.staff-quick-manual', menu).hidden = true;
                    try {
                        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
                        await navigator.clipboard.writeText(macro.body);
                        indicator.textContent = 'Copied'; button.classList.add('is-copied'); feedback(menu, `Copied “${macro.name}”. Paste it wherever you need it.`);
                    } catch {
                        const manual = $('.staff-quick-manual', menu); manual.hidden = false;
                        $('textarea', manual).value = macro.body; $('textarea', manual).focus(); $('textarea', manual).select();
                        feedback(menu, 'Copy the selected message manually.');
                    } finally { button.disabled = false; }
                });
                list.append(button);
            }
            if (!list.children.length) list.append(make('p', 'staff-quick-empty', 'No quick responses found.'));
            $('[data-macro-more]', menu).hidden = !result.has_more;
            feedback(menu, '');
        } catch (error) { if (error.name !== 'AbortError') { if (append) macroPage--; failure(menu, error, () => loadMacros()); } }
        finally { $('[data-macro-more]', menu).disabled = false; }
    }
    function updateCount(menu, count) {
        const badge = $('.staff-notification-count', menu); badge.hidden = !count; badge.textContent = count > 99 ? '99+' : String(count);
        $('summary', menu).setAttribute('aria-label', `Notifications, ${count} unread`);
        $('[data-notification-total]', menu).textContent = `${count} unread`;
        $('[data-notifications-read-all]', menu).disabled = !count;
    }
    async function loadNotes(append = false, poll = false) {
        const menu = $('#staff-notifications'); if (!menu || menu.hidden || noteLoading || document.hidden) return;
        noteLoading = true;
        // Refresh the badge without replacing an open list while someone reads,
        // scrolls or navigates its links with the keyboard.
        const refreshList = !poll || !menu.open;
        if (!append && refreshList) notePage = 1;
        try {
            const result = await api(`${menu.dataset.feed}?page=${poll ? 1 : notePage}`);
            failures = 0; updateCount(menu, result.unread);
            if (refreshList) snapshot = result.snapshot;
            if (menu.open && refreshList) {
                const list = $('.staff-notification-items', menu); if (!append) list.replaceChildren();
                for (const item of result.items) {
                    const link = make('a', `staff-notification-item${item.unread ? ' is-unread' : ''}`); link.href = item.url;
                    const dot = make('span', 'staff-notification-dot'); dot.setAttribute('aria-label', item.unread ? 'Unread' : 'Read');
                    const content = make('span'); content.append(make('strong', '', item.title));
                    const meta = make('span', 'staff-notification-meta'); meta.append(make('span', `dash-badge dash-${item.type}`, labels[item.type] || 'Update'));
                    const date = new Date(item.created_at.replace(' ', 'T') + (item.created_at.includes('Z') ? '' : 'Z'));
                    meta.append(make('span', '', `${item.ticket_id ? '#'+item.ticket_id+' · ' : ''}${Number.isNaN(date.valueOf()) ? '' : date.toLocaleString()}`));
                    content.append(meta);
                    const state = item.kind === 'status' ? `Status: ${String(item.state || '').replaceAll('_', ' ')}. ` : ['resolved', 'reviewed'].includes(item.kind) ? `${item.kind[0].toUpperCase()+item.kind.slice(1)}. ` : '';
                    content.append(make('span', 'staff-notification-excerpt', state + (item.body || 'New ticket activity.')));
                    link.append(dot, content, make('span', '', '›'));
                    link.addEventListener('click', async event => {
                        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                        event.preventDefault();
                        try { await api(menu.dataset.read, {source_kind: item.source_kind, source_id: item.source_id}); location.assign(item.url); }
                        catch (error) { failure(menu, error, () => loadNotes()); }
                    });
                    list.append(link);
                }
                if (!list.children.length) list.append(make('p', 'staff-quick-empty', 'You’re all caught up. New activity on your tickets will appear here.'));
                $('[data-notification-more]', menu).hidden = !result.has_more; feedback(menu, '');
            }
        } catch (error) { failures++; if (append) notePage--; if (menu.open) failure(menu, error, () => loadNotes()); }
        finally { noteLoading = false; schedule(); }
    }
    function schedule() { clearTimeout(timer); timer = setTimeout(() => loadNotes(false, true), Math.min(300000, 30000 * 2 ** Math.min(failures, 4))); }
    function init() {
        dirty = false; submitting = false;
        const bell = $('#staff-notifications');
        if (bell) { bell.hidden = Boolean($('[data-staff-dashboard]')); if (bell.hidden) bell.open = false; }
        for (const button of document.querySelectorAll('[data-dashboard-no-js]')) button.hidden = true;
        const macros = $('#staff-quick-responses'); if (macros?.open) loadMacros();
        clearTimeout(timer); if (bell && !bell.hidden) loadNotes();
        // Capture saved values after a validation error too; navigating does not
        // silently discard text that the server returned to the form.
        if ($('[data-staff-dashboard] .support-errors') && $('[data-dashboard-editor]')) dirty = true;
    }
    document.addEventListener('toggle', event => {
        const menu = event.target;
        if (!['staff-quick-responses','staff-notifications'].includes(menu.id) || !menu.open) return;
        const other = $(menu.id === 'staff-quick-responses' ? '#staff-notifications' : '#staff-quick-responses'); if (other) other.open = false;
        if (menu.id === 'staff-quick-responses') loadMacros(); else loadNotes();
    }, true);
    document.addEventListener('input', event => {
        if (event.target.closest('[data-dashboard-editor]')) dirty = true;
        if (event.target.matches('#staff-quick-responses input')) { clearTimeout(searchTimer); searchTimer = setTimeout(() => loadMacros(), 180); }
    });
    document.addEventListener('change', event => {
        if (event.target.matches('[data-dashboard-auto-submit] select') && !event.target.matches('[data-support-sort]')) {
            const form = event.target.form;
            if (event.target.name === 'kind') $('[name=status]', form).value = 'pending';
            form.requestSubmit();
        }
        if (event.target.closest('[data-dashboard-editor]')) dirty = true;
    });
    document.addEventListener('submit', event => {
        if (event.target.matches('[data-dashboard-delete]') && !confirm('Delete this quick response?')) { event.preventDefault(); return; }
        if (event.target.matches('[data-dashboard-editor],[data-dashboard-delete]')) { submitting = true; dirty = false; }
    });
    document.addEventListener('click', async event => {
        for (const menu of document.querySelectorAll('.staff-quick-responses,.staff-notifications')) if (!menu.contains(event.target)) menu.open = false;
        if (event.target.closest('[data-macro-more]')) { macroPage++; loadMacros(true); }
        if (event.target.closest('[data-notification-more]')) { if (!noteLoading) { notePage++; loadNotes(true); } }
        const readAll = event.target.closest('[data-notifications-read-all]');
        if (readAll && snapshot) {
            readAll.disabled = true; const menu = $('#staff-notifications');
            try { await api(menu.dataset.read, {snapshot}); await loadNotes(); }
            catch (error) { readAll.disabled = false; failure(menu, error, () => loadNotes()); }
        }
    });
    document.addEventListener('keydown', event => {
        const menu = [...document.querySelectorAll('.staff-quick-responses,.staff-notifications')].find(menu => menu.open && menu.contains(event.target)); if (!menu) return;
        if (event.key === 'Escape') { menu.open = false; $('summary', menu).focus(); event.preventDefault(); }
        if (['ArrowDown','ArrowUp'].includes(event.key) && event.target.tagName !== 'TEXTAREA') {
            const items = [...menu.querySelectorAll('input,button:not(:disabled),a')].filter(element => element.getClientRects().length);
            if (items.length) { event.preventDefault(); const current = items.indexOf(document.activeElement); items[(current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); }
        }
    });
    document.addEventListener('livewire:navigate', event => { if (dirty && !submitting && !confirm('Discard unsaved changes?')) event.preventDefault(); });
    window.addEventListener('beforeunload', event => { if (dirty && !submitting) { event.preventDefault(); event.returnValue = ''; } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loadNotes(); else clearTimeout(timer); });
    document.addEventListener('livewire:navigated', init);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
