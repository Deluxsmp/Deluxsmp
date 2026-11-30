(() => {
    if (window.mcpvpSupportComposer) return;
    window.mcpvpSupportComposer = true;
    window.MCPVPPage.onReady(() => {
        const scope = window.MCPVPPage.createScope();
        const $ = (root, selector) => root.querySelector(selector);
        const listen = (node, name, fn) => node?.addEventListener(name, fn, {signal: scope.signal});
        const request = async (url, signal) => {
            const response = await fetch(url, {credentials: 'same-origin', headers: {Accept: 'application/json'}, signal});
            if (response.redirected || !response.headers.get('content-type')?.includes('application/json')) throw new Error('Your session may have expired. Reload and sign in before continuing.');
            const data = await response.json();
            if (!response.ok) throw new Error(Object.values(data.errors ?? {}).flat()[0] || data.message || 'Unable to load this action. Try again.');
            return data;
        };
        document.querySelectorAll('[data-ticket-composer]').forEach(form => {
            const selection = $(form, '[data-composer-select]'), body = $(form, 'textarea[name=body]'), send = $(form, '[data-composer-send]'), suggest = $(form, '[data-composer-suggest]'), feedback = $(form, '[data-composer-feedback]');
            let ready = false, revision = 0, controller, timer, suggestionActive = false, suggestion = '', submitting = false;
            const fields = selector => [...form.querySelectorAll(selector)];
            const modDecision = $(form, '[data-mod-decision]');
            const modDrafts = {};
            let modDraftKey = null;
            function setup() {
                const escalation = form.closest('.support-ticket-composer').querySelector('[data-ticket-escalation]');
                const escalating = selection.value === 'escalate';
                fields('[data-composer-response]').forEach(response => { response.hidden = escalating; });
                if (escalation) escalation.hidden = !escalating;
                form.closest('.support-ticket-composer').querySelector('.support-composer-heading .support-hint').textContent = escalating ? 'Private to staff' : 'Sent as MCPVP';
                const value = selection.value, accept = value === 'unban', moderate = ['ban', 'temp_ban', 'mute'].includes(value);
                form.dataset.composerMode = value;
                for (const box of fields('[data-composer-options]')) {
                    const active = box.dataset.composerOptions === (accept ? 'accept' : moderate ? 'moderate' : value === 'close' ? 'close' : value === 'refer' ? 'refer' : '');
                    box.hidden = box.disabled = !active;
                }
                const mode = $(form, '[data-composer-condition]')?.value || 'normal';
                const condition = $(form, '[data-composer-condition-value]'); if (condition) condition.value = mode === 'normal' ? '' : mode;
                const duration = $(form, '[data-composer-duration]'); if (duration) { duration.hidden = !accept || mode === 'normal'; duration.querySelectorAll('input,select').forEach(input => { input.disabled = !accept || mode === 'normal'; input.required = accept && mode !== 'normal'; }); }
                if (moderate) {
                    const punishment = $(form, '[name=punishment]'); punishment.value = value; punishment.closest('.support-field').hidden = true;
                    const box = $(form, '[data-report-duration]'); box.hidden = value === 'ban'; box.querySelectorAll('input,select').forEach(input => { input.disabled = value === 'ban'; input.required = value !== 'ban'; });
                }
                $(form, '[data-composer-action]').value = value === 'refer' ? 'refer_' + $(form, '[name=referral_destination]').value : moderate ? 'moderate' : accept && mode !== 'normal' ? 'conditional_unban' : value;
                if (modDecision) {
                    const acceptingMod = value === 'close' && $(form, '[name=mod_decision]:checked')?.value === 'accept';
                    const modFields = $(form, '[data-mod-accept-fields]');
                    modFields.hidden = !acceptingMod;
                    modFields.querySelectorAll('input').forEach(input => { input.disabled = !acceptingMod; });
                    const nextKey = value === 'close' ? $(form, '[name=mod_decision]:checked')?.value : value;
                    if (nextKey !== modDraftKey) {
                        if (modDraftKey !== null) modDrafts[modDraftKey] = {body: body.value, suggested: suggestionActive};
                        else if (body.value.trim()) modDrafts[nextKey] = {body: body.value, suggested: false};
                        modDraftKey = nextKey;
                        body.value = modDrafts[nextKey]?.body || '';
                        suggestionActive = modDrafts[nextKey]?.suggested ?? (value === 'close');
                    }
                }
                suggest.hidden = value === 'respond' && !form.hasAttribute('data-composer-compact'); if (value === 'respond') suggestionActive = false;
                send.textContent = ({refer: 'Send referral & close', respond: 'Send reply', close: 'Close & send', mark_fixed: 'Mark fixed & send', confirm_bug: 'Confirm bug & send', unban: 'Accept appeal & send', deny_appeal: 'Deny appeal & send', temp_ban: 'Apply temp ban & send', ban: 'Apply ban & send', mute: 'Apply mute & send'})[value] || 'Send response';
                if (modDecision && value === 'close') send.textContent = $(form, '[name=mod_decision]:checked')?.value === 'accept' ? 'Accept & close request' : 'Deny & close request';
            }
            function invalidate() { ready = false; send.disabled = suggest.disabled = true; controller?.abort(); revision++; }
            async function prepare() {
                setup(); invalidate(); if (selection.value === 'escalate') return; const current = revision;
                const invalid = fields('[data-composer-options]:not([disabled]) input:not([type=hidden]),[data-composer-options]:not([disabled]) select').find(input => !input.disabled && !input.checkValidity());
                if (invalid) { feedback.textContent = 'Complete the selected action settings to continue.'; return; }
                feedback.textContent = 'Loading action…'; controller = new AbortController();
                const abort = () => controller?.abort(); scope.signal.addEventListener('abort', abort, {once: true});
                const url = new URL(form.dataset.prepare, location.origin);
                for (const key of ['action','accept_mode','condition','amount','unit','close_reason','punishment','duration_amount','duration_unit']) url.searchParams.delete(key);
                for (const key of ['action','accept_mode','condition','amount','unit','close_reason','punishment','duration_amount','duration_unit']) { const field = $(form, `[name="${key}"]`); if (field && !field.disabled && !field.closest('fieldset[disabled]')) url.searchParams.set(key, field.value); }
                if (modDecision && selection.value === 'close') {
                    url.searchParams.set('mod_decision', $(form, '[name=mod_decision]:checked').value);
                    if ($(form, '[name=mod_decision]:checked').value === 'accept') {
                        url.searchParams.set('mod_name', $(form, '[name=mod_name]').value);
                        url.searchParams.set('mod_disabled', $(form, '[name=mod_disabled]').checked ? '1' : '0');
                    }
                }
                try {
                    const data = await request(url, controller.signal); if (current !== revision || !form.isConnected) return;
                    suggestion = data.response || ''; $(form, '[data-composer-action]').value = data.action;
                    const bans = $(form, '[data-composer-bans]'); if (bans) bans.value = data.ban_snapshot || '';
                    const modsVersion = $(form, '[data-mods-version]'); if (modsVersion) modsVersion.value = data.mods_version ?? '';
                    const moderation = $(form, '[name=moderation_snapshot]'); if (moderation) moderation.value = data.moderation_snapshot || '';
                    const review = $(form, '[data-composer-review]'); if (review) {
                        review.value = data.review;
                        const list = $(form, '[data-composer-targets]'); list.replaceChildren();
                        for (const ticket of data.targets) { const li = document.createElement('li'), link = document.createElement('a'); link.href = `/support/tickets/${ticket.id}`; link.target = '_blank'; link.rel = 'noopener'; link.textContent = `#${ticket.id} · ${ticket.player} · ${ticket.subject}`; li.append(link); list.append(li); }
                        $(form, '[data-composer-target-count]').textContent = `· ${data.targets.length} tickets`;
                    }
                    $(form, '[data-composer-outcome]').textContent = data.outcome;
                    if (suggestionActive) { body.value = suggestion; body.dispatchEvent(new Event('change', {bubbles:true})); }
                    ready = true; send.disabled = false; suggest.disabled = !suggestion; feedback.textContent = '';
                } catch (error) { if (current === revision && error.name !== 'AbortError') feedback.textContent = error.message; }
                finally { scope.signal.removeEventListener('abort', abort); }
            }
            listen(form, 'input', event => {
                if (event.target === body) suggestionActive = false;
                if (event.target.matches('[name=amount],[name=duration_amount],[name=mod_name]')) { invalidate(); clearTimeout(timer); timer = setTimeout(prepare, 250); }
            });
            listen(form, 'change', event => {
                if (event.target.matches('[data-composer-select],[name=accept_mode],[name=unit],[name=duration_unit],[name=close_reason],[name=referral_destination],[name=mod_decision],[name=mod_disabled]')) { clearTimeout(timer); prepare(); }
            });
            listen(form, 'composer:replaced', () => { suggestionActive = false; });
            listen(suggest, 'click', () => { if (!ready) return; suggestionActive = true; body.value = suggestion; body.dispatchEvent(new Event('change', {bubbles:true})); body.focus(); });
            listen(form, 'submit', event => {
                if (!ready || submitting) { event.preventDefault(); event.stopImmediatePropagation(); if (!ready) feedback.textContent = 'Complete the action settings and wait for the preview to load.'; return; }
                submitting = true; send.disabled = true; send.textContent = 'Sending…';
            });
            listen(window, 'pageshow', event => { if (event.persisted) { submitting = false; prepare(); } });
            scope.signal.addEventListener('abort', () => { clearTimeout(timer); controller?.abort(); }, {once: true});
            prepare();
        });
        document.querySelectorAll('[data-composer-macros]').forEach(menu => {
            const form = menu.closest('form'), body = $(form, 'textarea[name=body]'), search = $(menu, '[data-composer-search]'), list = $(menu, '[data-composer-macro-list]'), status = $(menu, '[data-composer-macro-status]'), more = $(menu, '[data-composer-macro-more]');
            let page = 1, controller, timer, generation = 0;
            async function load(append = false) {
                controller?.abort(); controller = new AbortController(); const current = ++generation;
                if (!append) { page = 1; list.replaceChildren(); }
                status.textContent = 'Loading…'; more.disabled = true;
                const url = new URL(menu.dataset.feed, location.origin); url.searchParams.set('q', search.value); url.searchParams.set('page', String(page));
                try {
                    const data = await request(url, controller.signal); if (current !== generation || !menu.isConnected) return;
                    if (!append) list.replaceChildren();
                    for (const macro of data.items) {
                        const button = document.createElement('button'); button.type = 'button'; button.className = 'support-composer-macro';
                        const title = document.createElement('strong'), preview = document.createElement('span'); title.textContent = macro.name; preview.textContent = macro.body; button.append(title, preview);
                        listen(button, 'click', () => { if (macro.body.length > body.maxLength && body.maxLength > 0) { status.textContent = `This response exceeds the ${body.maxLength}-character limit for this field.`; return; } body.value = macro.body; form.dispatchEvent(new Event('composer:replaced')); body.dispatchEvent(new Event('input', {bubbles:true})); menu.open = false; body.focus(); }); list.append(button);
                    }
                    more.hidden = !data.has_more; status.textContent = list.children.length ? '' : 'No quick responses found.';
                } catch (error) { if (current === generation && error.name !== 'AbortError') { if (append) page--; status.textContent = error.message; } }
                finally { if (current === generation) more.disabled = false; }
            }
            listen(menu, 'toggle', () => { if (menu.open) { document.querySelectorAll('[data-composer-macros]').forEach(other => { if (other !== menu) other.open = false; }); load(); search.focus(); } });
            listen(search, 'input', () => { controller?.abort(); generation++; clearTimeout(timer); timer = setTimeout(() => load(), 180); });
            listen(more, 'click', () => { page++; load(true); });
            listen(document, 'click', event => { if (!menu.contains(event.target)) menu.open = false; });
            listen(menu, 'keydown', event => { if (event.key === 'Escape') { menu.open = false; $(menu, 'summary').focus(); } });
            scope.signal.addEventListener('abort', () => { clearTimeout(timer); controller?.abort(); }, {once: true});
        });
        document.querySelectorAll('[data-internal-composer]').forEach(form => {
            const action = $(form, '[name=action]'), button = $(form, '[data-internal-send]');
            if (!action || !button) return;
            const update = () => {
                const escalating = action.value === 'escalate';
                button.textContent = escalating ? 'Escalate to Developer' : (action.value === 'reply' ? 'Send reply' : action.selectedOptions[0].textContent + ' & send');
                const body = $(form, '[name=body]'), label = $(form, '[data-internal-body-label]');
                const hint = $(form, '[data-internal-escalation-hint]'), privacy = $(form, '[data-internal-privacy]');
                if (body) body.required = escalating || action.value === 'reply';
                if (label) label.textContent = escalating ? 'Reason for escalation' : 'Response to staff';
                if (hint) hint.hidden = !escalating;
                if (privacy) privacy.hidden = escalating;
            };
            listen(action, 'change', update); update();
        });
    });
})();
