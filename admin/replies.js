// AI reply drafts for enquiries: draft review + one-tap send in each enquiry,
// and a private "Prices & auto-replies" editor on the Enquiries tab.
// Talks to the "enquiry-reply" Edge Function (see ADMIN-SETUP.md, "AI reply drafts").
(function () {
    'use strict';

    const FN = 'enquiry-reply';
    const UNITS = ['each', 'per hour', 'per mile', 'per visit', 'per month', 'percent'];
    const STATE_PILL = {
        pending: null,
        drafting: ['Drafting…', 'reply-drafting'],
        ready: ['Draft ready', 'reply-ready'],
        failed: ['Draft failed', 'reply-failed'],
        sent: ['Reply sent', 'reply-sent']
    };
    const replies = new Map();   // lead_id -> lead_replies row
    let tableMissing = false;
    let kit = null;

    const $ = sel => document.querySelector(sel);
    const esc = v => kit.esc(v);
    const when = iso => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const money = n => '£' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 });

    async function callFn(body) {
        const { data } = await kit.sb.auth.getSession();
        const token = data.session && data.session.access_token;
        const c = window.SITE_CONFIG;
        let res;
        try {
            res = await fetch(`${c.supabaseUrl.replace(/\/$/, '')}/functions/v1/${FN}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', apikey: c.supabaseAnonKey, Authorization: `Bearer ${token}` },
                body: JSON.stringify(body)
            });
        } catch (err) {
            throw new Error('Could not reach the enquiry-reply function. Is it deployed? (see ADMIN-SETUP.md)');
        }
        let out = {};
        try { out = await res.json(); } catch (e) { /* not JSON */ }
        if (res.status === 404) throw new Error('The enquiry-reply function is not deployed yet (see ADMIN-SETUP.md)');
        if (res.status === 401 && !out.error) throw new Error('Turn off "Verify JWT" for enquiry-reply in Supabase, then try again');
        if (!res.ok) throw new Error(out.error || out.msg || out.message || `Function error (${res.status})`);
        return out;
    }

    async function loadReplies() {
        const { data, error } = await kit.sb.from('lead_replies').select('*');
        tableMissing = Boolean(error);
        replies.clear();
        (data || []).forEach(r => replies.set(r.lead_id, r));
    }

    // ---------- Enquiry list: a pill on each row ----------
    async function decorateList() {
        await loadReplies();
        document.querySelectorAll('#lead-list [data-view-lead]').forEach(btn => {
            const row = btn.closest('.list-row');
            const h3 = row && row.querySelector('h3');
            if (!h3) return;
            h3.querySelectorAll('.reply-pill').forEach(p => p.remove());
            const r = replies.get(btn.dataset.viewLead);
            const pill = r && STATE_PILL[r.state];
            if (pill) h3.insertAdjacentHTML('beforeend', ` <span class="status-pill reply-pill ${pill[1]}">${pill[0]}</span>`);
        });
    }

    function addPricesButton() {
        const head = $('#tab-leads .panel-head');
        if (!head || $('#prices-btn')) return;
        const btn = document.createElement('button');
        btn.className = 'btn';
        btn.type = 'button';
        btn.id = 'prices-btn';
        btn.textContent = 'Prices & auto-replies';
        btn.addEventListener('click', openPricesEditor);
        head.appendChild(btn);
    }

    // ---------- Inside an enquiry: the draft and Send ----------
    function renderReplyBox(lead, slot) {
        if (tableMissing) {
            slot.innerHTML = '<p class="muted">Run <strong>supabase/update-7-ai-replies.sql</strong> in Supabase to get AI reply drafts here.</p>';
            return;
        }
        const r = replies.get(lead.id) || { state: 'pending' };
        const ack = r.ack_sent_at ? `<p class="muted">Holding email sent ${esc(when(r.ack_sent_at))}.</p>` : '';
        let html = `<p class="section-label">Reply</p>${ack}`;

        if (r.state === 'drafting') {
            html += '<p class="muted reply-wait">Writing a draft… this takes a few seconds.</p>';
        } else if (r.state === 'sent') {
            html += `<p class="muted">Sent to ${esc(r.sent_to || lead.email)} on ${esc(when(r.sent_at))}.</p>
                <div class="reply-sent-box"><strong>${esc(r.subject)}</strong>\n\n${esc(r.body)}</div>
                <button type="button" class="btn btn-small" data-reply-redraft>Write another reply</button>`;
        } else if (r.state === 'ready' || (r.body && r.state !== 'pending')) {
            const q = r.quote;
            html += `${q ? `<p class="muted">Quote in this draft: <strong>${esc(money(q.total))}</strong> from your price list. Edit anything before sending.</p>` : '<p class="muted">No quote in this draft. Edit anything before sending.</p>'}
                <label>Subject<input type="text" data-reply-subject value="${esc(r.subject || '')}" maxlength="200"></label>
                <label>Message<textarea data-reply-body rows="14">${esc(r.body || '')}</textarea></label>
                <button type="button" class="btn btn-primary reply-send" data-reply-send>Send to ${esc(lead.email)}</button>
                <details class="reply-redo">
                    <summary>Rewrite the draft</summary>
                    <label>What should change? <span class="hint">Optional, e.g. "offer the Signature package" or "I'm free on the 14th"</span>
                        <input type="text" data-reply-notes maxlength="800"></label>
                    <button type="button" class="btn btn-small" data-reply-draft>Rewrite with AI</button>
                </details>`;
        } else {
            html += `${r.state === 'failed' ? `<p class="form-msg error">The last draft failed: ${esc(r.error || 'unknown error')}</p>` : ''}
                <p class="muted">No draft yet. The AI writes a reply using your private price list. Nothing is sent until you press Send.</p>
                <label>Anything it should know? <span class="hint">Optional</span><input type="text" data-reply-notes maxlength="800"></label>
                <button type="button" class="btn btn-primary" data-reply-draft>Write a draft</button>`;
        }
        html += '<p class="form-msg" data-reply-msg role="status"></p>';
        slot.innerHTML = html;

        if (r.state === 'drafting') waitForDraft(lead, slot);
        wireReplyBox(lead, slot);
    }

    function waitForDraft(lead, slot, tries = 0) {
        setTimeout(async () => {
            if (!slot.isConnected) return;
            const { data } = await kit.sb.from('lead_replies').select('*').eq('lead_id', lead.id).maybeSingle();
            if (data) replies.set(lead.id, data);
            if (data && data.state === 'drafting' && tries < 15) return waitForDraft(lead, slot, tries + 1);
            if (data && data.state === 'drafting') {
                // Stuck (the function was probably not deployed when the enquiry came in).
                data.state = 'pending';
            }
            renderReplyBox(lead, slot);
        }, 3000);
    }

    function wireReplyBox(lead, slot) {
        const msg = slot.querySelector('[data-reply-msg]');
        const say = (text, isError) => { msg.textContent = text; msg.classList.toggle('error', Boolean(isError)); };
        // Enter in these boxes shouldn't save and close the enquiry.
        slot.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });
        const subject = slot.querySelector('[data-reply-subject]');
        const body = slot.querySelector('[data-reply-body]');

        // Keep your edits even if you close the enquiry without sending.
        [subject, body].forEach(el => el && el.addEventListener('change', async () => {
            const r = replies.get(lead.id) || {};
            r.subject = subject.value;
            r.body = body.value;
            await kit.sb.from('lead_replies').update({ subject: subject.value, body: body.value, updated_at: new Date().toISOString() }).eq('lead_id', lead.id);
        }));

        const draftBtn = slot.querySelector('[data-reply-draft]');
        if (draftBtn) draftBtn.addEventListener('click', async () => {
            const notes = slot.querySelector('[data-reply-notes]');
            draftBtn.disabled = true;
            say('Writing a draft…');
            try {
                await callFn({ action: 'draft', lead_id: lead.id, instructions: notes ? notes.value.trim() : '' });
                await loadReplies();
                renderReplyBox(lead, slot);
                decorateList();
            } catch (err) {
                draftBtn.disabled = false;
                say(err.message, true);
            }
        });

        const redraft = slot.querySelector('[data-reply-redraft]');
        if (redraft) redraft.addEventListener('click', () => {
            const r = replies.get(lead.id);
            replies.set(lead.id, { ...r, state: 'ready' });
            renderReplyBox(lead, slot);
        });

        const send = slot.querySelector('[data-reply-send]');
        if (send) send.addEventListener('click', async () => {
            if (!subject.value.trim() || !body.value.trim()) return say('Add a subject and a message first.', true);
            if (!confirm(`Send this reply to ${lead.email}?`)) return;
            send.disabled = true;
            send.textContent = 'Sending…';
            try {
                await callFn({ action: 'send', lead_id: lead.id, subject: subject.value, body: body.value });
                kit.toast(`Reply sent to ${lead.name}`);
                lead.status = 'replied';
                const status = slot.closest('form') && slot.closest('form').querySelector('select[name=status]');
                if (status) status.value = 'replied';
                await loadReplies();
                renderReplyBox(lead, slot);
                kit.reload();
            } catch (err) {
                send.disabled = false;
                send.textContent = `Send to ${lead.email}`;
                say(err.message, true);
            }
        });
    }

    // ---------- Prices & auto-replies editor ----------
    function priceRow(p) {
        return `<div class="price-row${p.active === false ? ' faded' : ''}" data-price-id="${esc(p.id || '')}">
            <div class="price-top">
                <input type="text" name="name" value="${esc(p.name || '')}" placeholder="What it is" aria-label="Name" required>
                <button type="button" class="icon-btn" data-price-remove aria-label="Remove">&times;</button>
            </div>
            <div class="price-mid">
                <label class="price-amount"><span>${p.unit === 'percent' ? '%' : '£'}</span><input type="number" name="price" step="0.01" value="${esc(p.price ?? '')}" aria-label="Price" required></label>
                <select name="unit" aria-label="Unit">${UNITS.map(u => `<option${u === p.unit ? ' selected' : ''}>${u}</option>`).join('')}</select>
                <label class="check"><input type="checkbox" name="active"${p.active === false ? '' : ' checked'}> Use</label>
            </div>
            <div class="price-bottom">
                <input type="text" name="category" value="${esc(p.category || '')}" placeholder="Group" aria-label="Group" list="price-groups">
                <input type="text" name="notes" value="${esc(p.notes || '')}" placeholder="What's included (the AI reads this)" aria-label="Notes">
            </div>
        </div>`;
    }

    async function openPricesEditor() {
        const [prices, settings] = await Promise.all([
            kit.sb.from('price_list').select('*').order('sort', { ascending: true }).order('name', { ascending: true }),
            kit.sb.from('ai_settings').select('*').eq('id', 1).maybeSingle()
        ]);
        if (prices.error || settings.error) {
            return kit.toast('Run supabase/update-7-ai-replies.sql in Supabase first (see ADMIN-SETUP.md)', true);
        }
        const s = settings.data || {};
        const groups = [...new Set(prices.data.map(p => p.category).filter(Boolean))];
        kit.openDrawer('Prices & auto-replies', `
            <div class="setup-status" data-setup-status><span class="muted">Checking setup…</span></div>

            <p class="section-label">When an enquiry arrives</p>
            <label class="check"><input type="checkbox" name="auto_draft"${s.auto_draft ? ' checked' : ''}> Write an AI draft reply straight away</label>
            <label class="check"><input type="checkbox" name="holding_ack"${s.holding_ack ? ' checked' : ''}> Email the client a short "thanks, I'll be in touch" note (ascotvisuals ones are branded and include what they sent)</label>
            <label class="check"><input type="checkbox" name="email_auto_reply"${s.email_auto_reply !== false ? ' checked' : ''}> When someone emails hello@ascotphotography.uk, the AI sends them a first reply (no prices or dates)</label>
            <details>
                <summary>Edit the holding email</summary>
                <div class="stack nested">
                    <label>Subject<input type="text" name="holding_subject" value="${esc(s.holding_subject || '')}"></label>
                    <label>Message <span class="hint">{name} becomes their first name. Used for dylanalcoy.com enquiries; ascotvisuals ones get a fixed branded "we" version.</span><textarea name="holding_text" rows="6">${esc(s.holding_text || '')}</textarea></label>
                </div>
            </details>

            <p class="section-label">What the AI knows</p>
            <label>This week <span class="hint">Availability, holidays, anything to mention. Leave empty if nothing.</span><textarea name="extra_info" rows="3" placeholder="e.g. Free most weekdays in December, away 22-28 Dec.">${esc(s.extra_info || '')}</textarea></label>
            <label>Pricing rules <span class="hint">Call-out, deposits, anything the quote should follow</span><textarea name="pricing_rules" rows="5">${esc(s.pricing_rules || '')}</textarea></label>
            <label>Sign-off<textarea name="signature" rows="3">${esc(s.signature || '')}</textarea></label>
            <div class="row">
                <label>Replies go to<input type="email" name="reply_to" value="${esc(s.reply_to || '')}"></label>
                <label>Most AI drafts a day<input type="number" name="daily_limit" min="1" max="200" value="${esc(s.daily_limit || 30)}"></label>
            </div>

            <p class="section-label">Your prices</p>
            <p class="muted">Private: only you and the AI drafts see these. They never appear on the website. The starting figures are suggestions from the pricing research, so change them to suit you.</p>
            <datalist id="price-groups">${groups.map(g => `<option value="${esc(g)}">`).join('')}</datalist>
            <div class="price-list" data-price-list>${prices.data.map(priceRow).join('')}</div>
            <button type="button" class="btn btn-small" data-price-add>+ Add a price</button>
            <div class="drawer-foot">
                <span class="spacer"></span>
                <button type="button" class="btn" data-drawer-cancel>Cancel</button>
                <button type="submit" class="btn btn-primary">Save</button>
            </div>
        `, async form => {
            const fd = new FormData(form);
            const settingsUpdate = {
                auto_draft: form.querySelector('[name=auto_draft]').checked,
                holding_ack: form.querySelector('[name=holding_ack]').checked,
                ...('email_auto_reply' in s ? { email_auto_reply: form.querySelector('[name=email_auto_reply]').checked } : {}),
                holding_subject: String(fd.get('holding_subject') || '').trim() || 'Thanks for your enquiry',
                holding_text: String(fd.get('holding_text') || '').trim(),
                extra_info: String(fd.get('extra_info') || '').trim(),
                pricing_rules: String(fd.get('pricing_rules') || '').trim(),
                signature: String(fd.get('signature') || '').trim(),
                reply_to: String(fd.get('reply_to') || '').trim(),
                daily_limit: Math.max(1, Math.min(200, Number(fd.get('daily_limit')) || 30)),
                updated_at: new Date().toISOString()
            };
            kit.check(await kit.sb.from('ai_settings').update(settingsUpdate).eq('id', 1));

            const rows = [...form.querySelectorAll('.price-row')].map((el, i) => {
                const row = {
                    name: el.querySelector('[name=name]').value.trim(),
                    price: Number(el.querySelector('[name=price]').value) || 0,
                    unit: el.querySelector('[name=unit]').value,
                    category: el.querySelector('[name=category]').value.trim() || 'Other',
                    notes: el.querySelector('[name=notes]').value.trim() || null,
                    active: el.querySelector('[name=active]').checked,
                    sort: (i + 1) * 10,
                    updated_at: new Date().toISOString()
                };
                if (el.dataset.priceId) row.id = el.dataset.priceId;
                return row;
            }).filter(r => r.name);
            const keep = new Set(rows.filter(r => r.id).map(r => r.id));
            const gone = prices.data.filter(p => !keep.has(p.id)).map(p => p.id);
            if (gone.length) kit.check(await kit.sb.from('price_list').delete().in('id', gone));
            const existing = rows.filter(r => r.id);
            const added = rows.filter(r => !r.id);
            if (existing.length) kit.check(await kit.sb.from('price_list').upsert(existing));
            if (added.length) kit.check(await kit.sb.from('price_list').insert(added));
            kit.toast('Prices and settings saved');
        });

        const form = $('#drawer-form');
        const list = form.querySelector('[data-price-list]');
        list.addEventListener('click', e => {
            const rm = e.target.closest('[data-price-remove]');
            if (rm) rm.closest('.price-row').remove();
        });
        list.addEventListener('change', e => {
            if (e.target.name === 'unit') e.target.closest('.price-row').querySelector('.price-amount span').textContent = e.target.value === 'percent' ? '%' : '£';
            if (e.target.name === 'active') e.target.closest('.price-row').classList.toggle('faded', !e.target.checked);
        });
        form.querySelector('[data-price-add]').addEventListener('click', () => {
            list.insertAdjacentHTML('beforeend', priceRow({ unit: 'each', active: true }));
            list.lastElementChild.querySelector('input').focus();
        });
        showSetupStatus(form.querySelector('[data-setup-status]'));
    }

    async function showSetupStatus(box) {
        try {
            const st = await callFn({ action: 'status' });
            const item = (ok, text) => `<li class="${ok ? 'ok' : 'todo'}">${ok ? '✓' : '○'} ${text}</li>`;
            box.innerHTML = `<ul class="setup-list">
                ${item(true, 'Reply function deployed')}
                ${item(st.openai, st.openai ? 'OpenAI key added' : 'Add the OPENAI_API_KEY secret')}
                ${item(st.resend, st.resend ? 'Resend key added' : 'Add the RESEND_API_KEY secret to send emails')}
                ${item(Boolean(st.from), st.from ? `Emails come from ${esc(st.from)}` : 'Add the EMAIL_FROM secret')}
            </ul>
            ${st.resend && st.from ? '<button type="button" class="btn btn-small" data-test-email>Send me a test email</button>' : ''}`;
            const test = box.querySelector('[data-test-email]');
            if (test) test.addEventListener('click', async () => {
                test.disabled = true;
                try {
                    const out = await callFn({ action: 'test' });
                    kit.toast(`Test email sent to ${out.to}`);
                } catch (err) {
                    kit.toast(err.message, true);
                }
                test.disabled = false;
            });
        } catch (err) {
            box.innerHTML = `<p class="form-msg error">${esc(err.message)}</p>`;
        }
    }

    // ---------- Hooks from admin.js ----------
    document.addEventListener('admin:ready', e => {
        kit = e.detail;
        addPricesButton();
    });
    document.addEventListener('admin:leads-rendered', () => { if (kit) decorateList(); });
    document.addEventListener('admin:lead-opened', async e => {
        if (!kit) return;
        const { lead, slot } = e.detail;
        slot.innerHTML = '<p class="muted">Loading reply…</p>';
        const { data, error } = await kit.sb.from('lead_replies').select('*').eq('lead_id', lead.id).maybeSingle();
        tableMissing = Boolean(error);
        if (data) replies.set(lead.id, data);
        renderReplyBox(lead, slot);
    });
})();
