// Automations tab: switches and settings for the automatic emails
// (invoice reminders, review requests, weather alerts), a preview, and the send log.
// The emails themselves are sent by the admin-automations Edge Function (see ADMIN-SETUP.md).
(function () {
    'use strict';

    const KINDS = {
        invoice_reminder: 'Invoice reminder',
        review_request: 'Review request',
        weather_alert: 'Weather alert',
        test: 'Test email'
    };
    let ctx = null;            // { sb, toast, fail, esc, projects() }
    let settings = null;
    let log = [];
    let missing = false;       // update-6 hasn't been run yet
    let lastRun = null;        // { dryRun, results } from the last preview / run
    const SWITCH_FOR = { invoice_reminder: 'invoice_reminders_on', review_request: 'review_requests_on', weather_alert: 'weather_alerts_on' };

    const $ = sel => document.querySelector(sel);
    const esc = v => ctx.esc(v);

    function when(iso) {
        if (!iso) return '';
        return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    }
    function projectTitle(id) {
        const p = ctx.projects().find(p => p.id === id);
        return p ? p.title : '';
    }

    async function load() {
        const [s, l] = await Promise.all([
            ctx.sb.from('automation_settings').select('*').eq('id', 1).maybeSingle(),
            ctx.sb.from('automation_log').select('*').order('created_at', { ascending: false }).limit(40)
        ]);
        missing = Boolean(s.error);
        settings = s.data || null;
        log = l.error ? [] : l.data;
        render();
    }

    function toggle(name, on, title, text) {
        return `<label class="auto-switch">
            <input type="checkbox" data-switch="${name}" ${on ? 'checked' : ''}>
            <span class="auto-track" aria-hidden="true"></span>
            <span><strong>${esc(title)}</strong><span class="auto-state">${on ? 'On' : 'Off'}</span></span>
        </label>
        <p class="muted">${text}</p>`;
    }

    function render() {
        const el = $('#automations-body');
        if (!el) return;
        if (missing || !settings) {
            el.innerHTML = '<div class="empty">Run <strong>supabase/update-6-automations.sql</strong> in Supabase (see "Automatic emails" in ADMIN-SETUP.md), then refresh this page.</div>';
            return;
        }
        const s = settings;
        el.innerHTML = `
        <form id="auto-form" class="auto-grid">
            <section class="auto-card">
                ${toggle('invoice_reminders_on', s.invoice_reminders_on, 'Unpaid invoice reminders',
                    'Emails the client their payment link again <strong>3, 7 and 14 days</strong> after you add it to a project, until you tick <strong>Paid</strong>. Changing the link starts the count again.')}
            </section>

            <section class="auto-card">
                ${toggle('review_requests_on', s.review_requests_on, 'Review requests',
                    'Asks the client for a Google review a few days after a project is <strong>finished</strong> (every step done) and <strong>paid</strong>. Sent once per project.')}
                <label>Google review link <span class="hint">from your Google Business Profile: "Ask for reviews" &gt; copy link. Nothing is sent until this is filled in</span>
                    <input type="url" name="google_review_url" placeholder="https://g.page/r/…/review" value="${esc(s.google_review_url || '')}"></label>
                <label>Days to wait <input type="number" name="review_delay_days" min="1" max="30" value="${esc(s.review_delay_days)}"></label>
            </section>

            <section class="auto-card">
                ${toggle('weather_alerts_on', s.weather_alerts_on, 'Weather and airspace alerts',
                    'Emails <strong>you</strong> the wind and rain forecast 48 hours before a shoot, with the coordinates and links for an airspace check. Needs a shoot date and postcode on the project.')}
                <div class="row">
                    <label>Wind limit (mph) <input type="number" name="wind_limit_mph" min="1" max="80" step="1" value="${esc(s.wind_limit_mph)}"></label>
                    <label>Gust limit (mph) <input type="number" name="gust_limit_mph" min="1" max="100" step="1" value="${esc(s.gust_limit_mph)}"></label>
                    <label>Rain chance limit (%) <input type="number" name="rain_chance_limit" min="0" max="100" step="5" value="${esc(s.rain_chance_limit)}"></label>
                </div>
                <label class="check"><input type="checkbox" name="weather_only_bad" ${s.weather_only_bad ? 'checked' : ''}> Only email me when it's over a limit</label>
            </section>

            <section class="auto-card">
                <p class="section-label">Your email</p>
                <label>Send alerts to <span class="hint">weather alerts and test emails go here. Clients' replies to reminders also come here</span>
                    <input type="email" name="alert_email" placeholder="you@example.com" value="${esc(s.alert_email || '')}"></label>
                <div class="row auto-actions">
                    <button type="submit" class="btn btn-primary">Save settings</button>
                    <button type="button" class="btn" data-auto="test">Send me a test email</button>
                </div>
            </section>
        </form>

        <div class="panel-head sub-head">
            <div>
                <h2>Check before it sends</h2>
                <p class="muted">Emails go out by themselves every morning at about 7am. <strong>Preview</strong> shows what would go out today, even for switches that are off, without sending anything.</p>
            </div>
            <div class="panel-actions">
                <button class="btn" type="button" data-auto="preview">Preview</button>
                <button class="btn" type="button" data-auto="run" title="Send what's due now for the switches that are on">Send due emails now</button>
            </div>
        </div>
        <div id="auto-results" class="list">${renderResults()}</div>

        <div class="panel-head sub-head">
            <div>
                <h2>Sent</h2>
                <p class="muted">The last 40 automatic emails, and anyone who couldn't be emailed.</p>
            </div>
        </div>
        <div class="list">${renderLog()}</div>`;
    }

    function statusPill(status) {
        const cls = { sent: 'ok', 'would send': 'ok', failed: 'bad', skipped: 'warn' }[status] || '';
        return `<span class="auto-pill ${cls}">${esc(status)}</span>`;
    }

    function renderResults() {
        if (!lastRun) return '';
        if (!lastRun.results.length) {
            return `<div class="empty">${lastRun.dryRun ? 'Nothing is due today.' : 'Nothing was due, so nothing was sent.'}</div>`;
        }
        return lastRun.results.map(r => `<div class="list-row">
            <div class="list-main">
                <h3>${statusPill(r.status)} ${esc(KINDS[r.kind] || r.kind)} · ${esc(r.project)} <span class="code-pill">${esc(r.code)}</span></h3>
                <p>${esc(r.subject)}${r.to ? ` → ${esc(r.to)}` : ''}</p>
                ${r.detail ? `<p>${esc(r.detail)}</p>` : ''}
                ${lastRun.dryRun && SWITCH_FOR[r.kind] && !settings[SWITCH_FOR[r.kind]] ? '<p>This switch is off, so it won\'t actually be sent.</p>' : ''}
            </div>
        </div>`).join('');
    }

    function renderLog() {
        if (!log.length) return '<div class="empty">Nothing sent yet.</div>';
        return log.map(r => `<div class="list-row">
            <div class="list-main">
                <h3>${statusPill(r.status)} ${esc(KINDS[r.kind] || r.kind)}${r.project_id ? ` · ${esc(projectTitle(r.project_id) || 'deleted project')}` : ''}</h3>
                <p>${esc(when(r.created_at))}${r.to_email ? ` · ${esc(r.to_email)}` : ''}${r.subject ? ` · ${esc(r.subject)}` : ''}</p>
                ${r.detail ? `<p>${esc(r.detail)}</p>` : ''}
            </div>
        </div>`).join('');
    }

    async function saveSwitch(input) {
        const name = input.dataset.switch;
        const on = input.checked;
        input.disabled = true;
        try {
            const { error } = await ctx.sb.from('automation_settings').update({ [name]: on, updated_at: new Date().toISOString() }).eq('id', 1);
            if (error) throw error;
            settings[name] = on;
            input.closest('.auto-switch').querySelector('.auto-state').textContent = on ? 'On' : 'Off';
            ctx.toast(on ? 'Switched on' : 'Switched off');
        } catch (err) {
            input.checked = !on;
            ctx.fail(err, 'Could not change the switch');
        } finally {
            input.disabled = false;
        }
    }

    async function saveSettings(form) {
        const fd = new FormData(form);
        const num = (k, min, max) => {
            const n = Number(fd.get(k));
            if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Check the number in "${form.elements[k].closest('label').firstChild.textContent.trim()}"`);
            return n;
        };
        const reviewUrl = String(fd.get('google_review_url') || '').trim();
        if (reviewUrl && !/^https:\/\//i.test(reviewUrl)) throw new Error('The Google review link should start with https://');
        const alertEmail = String(fd.get('alert_email') || '').trim();
        const row = {
            google_review_url: reviewUrl || null,
            review_delay_days: num('review_delay_days', 1, 30),
            wind_limit_mph: num('wind_limit_mph', 1, 80),
            gust_limit_mph: num('gust_limit_mph', 1, 100),
            rain_chance_limit: num('rain_chance_limit', 0, 100),
            weather_only_bad: fd.get('weather_only_bad') === 'on',
            alert_email: alertEmail || null,
            updated_at: new Date().toISOString()
        };
        const { error } = await ctx.sb.from('automation_settings').update(row).eq('id', 1);
        if (error) throw error;
        Object.assign(settings, row);
        ctx.toast('Settings saved');
    }

    async function callFunction(body) {
        const { data, error } = await ctx.sb.functions.invoke('admin-automations', { body });
        if (error) {
            let msg = error.message;
            try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e) { /* keep msg */ }
            if (/Failed to send a request|FunctionsFetchError/i.test(msg)) msg = "Couldn't reach the admin-automations function. Is it deployed (see ADMIN-SETUP.md)?";
            if (/Not allowed|401/.test(msg)) msg += '. If you just redeployed the function, turn "Verify JWT" off again';
            throw new Error(msg);
        }
        return data;
    }

    async function busy(btn, label, fn) {
        const old = btn.textContent;
        btn.disabled = true;
        btn.textContent = label;
        try { await fn(); } catch (err) { ctx.fail(err, 'Automations'); } finally { btn.disabled = false; btn.textContent = old; }
    }

    function wire() {
        const panel = $('#tab-automations');
        panel.addEventListener('change', e => {
            const sw = e.target.closest('[data-switch]');
            if (sw) saveSwitch(sw);
        });
        panel.addEventListener('submit', async e => {
            e.preventDefault();
            const btn = e.target.querySelector('button[type=submit]');
            busy(btn, 'Saving…', () => saveSettings(e.target));
        });
        panel.addEventListener('click', e => {
            const btn = e.target.closest('[data-auto]');
            if (!btn) return;
            const action = btn.dataset.auto;
            if (action === 'test') {
                return busy(btn, 'Sending…', async () => {
                    const r = await callFunction({ action: 'test' });
                    ctx.toast(`Test email sent to ${r.to}`);
                    await load();
                });
            }
            if (action === 'preview') {
                return busy(btn, 'Checking…', async () => {
                    const r = await callFunction({ action: 'preview', only: ['invoice_reminder', 'review_request', 'weather_alert'] });
                    lastRun = { dryRun: true, results: r.results || [] };
                    $('#auto-results').innerHTML = renderResults();
                });
            }
            if (action === 'run') {
                const on = ['invoice_reminders_on', 'review_requests_on', 'weather_alerts_on'].filter(k => settings[k]);
                if (!on.length) return ctx.toast('All three switches are off, so there is nothing to send', true);
                if (!confirm('Send everything that is due now, for the switches that are on?')) return;
                return busy(btn, 'Sending…', async () => {
                    const r = await callFunction({ action: 'run' });
                    lastRun = { dryRun: false, results: r.results || [] };
                    await load();
                    const sent = lastRun.results.filter(x => x.status === 'sent').length;
                    ctx.toast(`${sent} email${sent === 1 ? '' : 's'} sent`);
                });
            }
        });
    }

    window.AdminAutomations = {
        // Called once after login by admin.js.
        init(context) {
            ctx = context;
            wire();
        },
        // Called whenever the dashboard reloads its data.
        refresh() {
            if (!ctx) return;
            load().catch(err => ctx.fail(err, 'Could not load automations'));
        }
    };
})();
