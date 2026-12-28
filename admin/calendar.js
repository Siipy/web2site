// Calendar tab: your shoots, the dates clients have asked for, and the days they can pick.
// Clients ask at ascotphotography.uk/book/ and nothing is booked until you confirm it here.
// Needs supabase/update-shoot-booking.sql (see ADMIN-SETUP.md, "Shoot booking and calendar").
(function () {
    'use strict';

    const BOOK_PAGE = 'https://ascotphotography.uk/book/';
    const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const PART_OF_DAY = { morning: 'morning', afternoon: 'afternoon', sunset: 'around sunset' };
    const POSTCODE = /\b[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}\b/i;

    let kit = null;           // shared by admin.js
    let settings = null;      // stays null until update-shoot-booking.sql has been run
    let marked = new Map();   // days that differ from your usual week: '2027-01-14' -> { free, note }
    let requests = [];        // dates clients have asked for, each with its enquiry as .lead
    let month = '';           // the month on show, e.g. '2027-01'
    let picked = '';          // the day whose details are open, e.g. '2027-01-14'

    const $ = sel => document.querySelector(sel);
    const esc = v => kit.esc(v);
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    const firstName = lead => lead.name.trim().split(/\s+/)[0];

    // ---------- Dates ----------
    // Days are kept as '2027-01-14' and worked out at noon UTC, so clock changes can't shift them.
    const asDate = day => new Date(`${day}T12:00:00Z`);
    const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
    function addDays(day, n) {
        const d = asDate(day);
        d.setUTCDate(d.getUTCDate() + n);
        return d.toISOString().slice(0, 10);
    }
    function addMonths(m, n) {
        const d = asDate(`${m}-01`);
        d.setUTCMonth(d.getUTCMonth() + n);
        return d.toISOString().slice(0, 7);
    }
    const weekday = day => asDate(day).getUTCDay() || 7;   // 1 = Monday … 7 = Sunday, as in the database
    // The month this week ends in, so the last days of a month don't open on a page of dead days.
    const thisMonth = () => addDays(today(), 7 - weekday(today())).slice(0, 7);
    const words = (day, style) => asDate(day).toLocaleDateString('en-GB', { timeZone: 'UTC', ...style }).replace(',', '');
    const longDay = day => words(day, { weekday: 'long', day: 'numeric', month: 'long' });
    const shortDay = day => words(day, { weekday: 'short', day: 'numeric', month: 'short' });

    // ---------- What's happening on a day ----------
    // The same rules as free_shoot_dates() in the database, which decides what clients really see.
    const usuallyFree = day => settings.usual_days.includes(weekday(day));
    const isFree = day => (marked.has(day) ? marked.get(day).free : usuallyFree(day));
    const firstDay = () => addDays(today(), settings.notice_days);
    const lastDay = () => addDays(today(), settings.window_days);
    const shootsOn = day => kit.state.projects
        .filter(p => p.job_date === day)
        .sort((a, b) => (a.job_time || '~').localeCompare(b.job_time || '~', 'en', { numeric: true }));
    const canPick = day => settings.requests_on && isFree(day) && !shootsOn(day).length && day >= firstDay() && day <= lastDay();
    const waiting = () => requests.filter(r => r.status === 'new' && r.lead.status !== 'closed');
    const askedFor = day => waiting().filter(r => r.shoot_date === day || r.backup_date === day);
    const requestFor = project => requests.find(r => r.project_id === project.id);
    const holdNote = lead => `Held for ${lead.name}`;

    function whyPickable(day) {
        if (day < today()) return 'This day has passed';
        if (shootsOn(day).length) return "Clients can't pick it, because you have a shoot";
        if (!isFree(day)) return "Clients can't pick it";
        if (!settings.requests_on) return 'Online date requests are switched off';
        if (day < firstDay()) return `Clients have to ask ${plural(settings.notice_days, 'day')} ahead`;
        if (day > lastDay()) return `Clients can pick it from ${shortDay(addDays(day, -settings.window_days))}`;
        return 'Clients can pick it';
    }

    // ---------- Loading ----------
    async function load() {
        const [s, d, r] = await Promise.all([
            kit.sb.from('booking_settings').select('*').eq('id', 1).maybeSingle(),
            kit.sb.from('booking_days').select('day, free, note').gte('day', addDays(today(), -60)),
            kit.sb.from('shoot_requests').select('*, lead:chat_leads(id, name, email, phone, service, location, timing, details, site, channel, status, created_at)').order('shoot_date')
        ]);
        const error = s.error || d.error || r.error;
        settings = error ? null : s.data;
        if (!settings) {
            $('#calendar-body').innerHTML = `<div class="empty">${error && !/PGRST2|42P01/.test(error.code)
                ? `The calendar didn't load (${esc(error.message)}). Refresh the page to try again.`
                : 'Run <strong>supabase/update-shoot-booking.sql</strong> in Supabase (see "Shoot booking and calendar" in ADMIN-SETUP.md), then refresh this page.'}</div>`;
            return;
        }
        marked = new Map(d.data.map(row => [row.day, row]));
        requests = r.data;
        picked = picked || today();
        month = month || thisMonth();
        $('#add-shoot-btn').hidden = false;
        if (!$('#cal-month')) buildPage();
        render();
    }

    function buildPage() {
        $('#calendar-body').innerHTML = `
            <section class="auto-card cal-switch" id="cal-switch"></section>
            <div id="cal-requests"></div>
            <div class="cal-layout">
                <section class="auto-card" id="cal-month"></section>
                <div class="cal-side">
                    <section class="auto-card" id="cal-day"></section>
                    <section class="auto-card" id="cal-next"></section>
                </div>
            </div>
            <div class="panel-head sub-head">
                <div>
                    <h2>Days clients can pick</h2>
                    <p class="muted">Start from your usual week, then change single days in the calendar above. A day with a shoot is never offered.</p>
                </div>
            </div>
            <div class="auto-grid" id="cal-settings"></div>`;
    }

    // ---------- Drawing the tab ----------
    function render() {
        renderSwitch();
        renderRequests();
        renderMonth();
        renderDay();
        renderNext();
        renderSettings();
    }

    function renderSwitch() {
        const on = settings.requests_on;
        $('#cal-switch').innerHTML = `
            <label class="auto-switch">
                <input type="checkbox" data-cal-requests-on ${on ? 'checked' : ''}>
                <span class="auto-track" aria-hidden="true"></span>
                <span><strong>Let clients ask for dates online</strong><span class="auto-state">${on ? 'On' : 'Off'}</span></span>
            </label>
            <p class="muted">${on
                ? `Clients see your free days at <a href="${BOOK_PAGE}" target="_blank" rel="noopener">ascotphotography.uk/book</a> and ask for one. You confirm each request here.`
                : 'While this is off, the booking page shows no dates and points people to the contact form.'}</p>`;
    }

    function requestTitle(r) {
        const part = PART_OF_DAY[r.part_of_day];
        return `${shortDay(r.shoot_date)}${part ? `, ${part}` : ''}${r.backup_date ? `, or ${shortDay(r.backup_date)}` : ''}`;
    }

    function dayProblem(day) {
        const shoots = shootsOn(day);
        if (day < today()) return 'This date has passed.';
        if (shoots.length) return `You already have a shoot on ${shortDay(day)}: ${shoots.map(p => p.title).join(', ')}.`;
        const mark = marked.get(day);
        if (mark && !mark.free) return `You marked ${shortDay(day)} as not free${mark.note ? ` (${mark.note})` : ''}.`;
        return '';
    }

    function renderRequests() {
        const list = waiting();
        const count = $('#calendar-count');
        count.hidden = !list.length;
        count.textContent = list.length;
        $('#cal-requests').innerHTML = list.length ? `
            <p class="section-label">${plural(list.length, 'date request')} waiting for you</p>
            <div class="list">${list.map(requestRow).join('')}</div>` : '';
    }

    function requestRow(r) {
        const { lead } = r;
        const mark = marked.get(r.shoot_date);
        const held = mark && !mark.free && mark.note === holdNote(lead);
        const problem = held ? '' : dayProblem(r.shoot_date);
        const canHold = !held && !problem;
        return `<div class="list-row">
            <div class="list-main">
                <h3>${esc(requestTitle(r))}${lead.status === 'replied' ? ' <span class="status-pill">You replied</span>' : ''}${held ? ' <span class="status-pill">Day held</span>' : ''}</h3>
                <p>${esc([lead.name, lead.service, lead.location].filter(Boolean).join(' · '))}</p>
                ${lead.details ? `<p>${esc(lead.details.length > 160 ? `${lead.details.slice(0, 160)}…` : lead.details)}</p>` : ''}
                ${problem ? `<p class="cal-problem">${esc(problem)}</p>` : ''}
            </div>
            <div class="list-actions">
                <button class="btn btn-small btn-primary" type="button" data-cal-confirm="${esc(r.lead_id)}">Confirm…</button>
                <button class="btn btn-small" type="button" data-cal-decline="${esc(r.lead_id)}">Can't do it…</button>
                ${canHold ? `<button class="btn btn-small" type="button" data-cal-hold="${esc(r.lead_id)}" title="Stops other clients asking for this day while you sort out the quote">Hold the day</button>` : ''}
                <button class="btn btn-small" type="button" data-cal-lead="${esc(r.lead_id)}">View</button>
            </div>
        </div>`;
    }

    function renderMonth() {
        const first = `${month}-01`;
        const start = addDays(first, 1 - weekday(first));
        const end = addDays(`${addMonths(month, 1)}-01`, -1);
        const days = [];
        for (let day = start; day <= end || days.length % 7; day = addDays(day, 1)) days.push(day);
        const hadFocus = $('#cal-month').contains(document.activeElement);
        $('#cal-month').innerHTML = `
            <div class="cal-head">
                <button type="button" class="icon-btn" data-cal-move="-1" aria-label="Previous month">‹</button>
                <h3 aria-live="polite">${esc(words(first, { month: 'long', year: 'numeric' }))}</h3>
                <button type="button" class="icon-btn" data-cal-move="1" aria-label="Next month">›</button>
                <span class="spacer"></span>
                <button type="button" class="btn btn-small" data-cal-today>Today</button>
            </div>
            <div class="cal-grid">
                ${WEEK.map(d => `<span class="cal-weekday" aria-hidden="true">${d}</span>`).join('')}
                ${days.map(dayCell).join('')}
            </div>
            <p class="cal-key">
                <span><i class="can-pick"></i>Clients can pick</span>
                <span><i class="not-free"></i>Not free</span>
                <span><i class="shoot"></i>Shoot</span>
                <span><i class="asked"></i>Asked for</span>
            </p>`;
        if (hadFocus) {
            const again = $(`#cal-month [data-day="${picked}"]`);
            if (again) again.focus();
        }
    }

    function dayCell(day) {
        const shoots = shootsOn(day);
        const asked = askedFor(day);
        const note = marked.has(day) ? marked.get(day).note : '';
        const look = [
            !day.startsWith(month) && 'other-month', day < today() && 'past', day === today() && 'today',
            day === picked && 'picked', !isFree(day) && 'not-free', canPick(day) && 'can-pick'
        ].filter(Boolean).join(' ');
        const label = [
            longDay(day), ...shoots.map(p => `shoot: ${p.title}`), ...asked.map(r => `${r.lead.name} has asked for it`), note, whyPickable(day)
        ].filter(Boolean).join('. ');
        return `<button type="button" class="cal-day ${look}" data-day="${day}" aria-pressed="${day === picked}" aria-label="${esc(label)}">
            <span class="cal-num">${Number(day.slice(8))}</span>
            ${shoots.map(p => `<span class="cal-chip shoot">${esc([p.job_time, p.title].filter(Boolean).join(' '))}</span>`).join('')}
            ${asked.map(r => `<span class="cal-chip asked">${esc(r.lead.name)}${r.shoot_date === day ? '' : ' (backup)'}</span>`).join('')}
            ${note ? `<span class="cal-note">${esc(note)}</span>` : ''}
        </button>`;
    }

    // The client's full address if they gave one, unless the shoot has since moved somewhere else.
    function shootAddress(project) {
        const plain = text => String(text || '').toLowerCase().replace(/\s/g, '');
        const r = requestFor(project);
        const typed = r && r.lead.location;
        return typed && plain(typed).includes(plain(project.job_location)) ? typed : project.job_location;
    }

    function shootCard(p) {
        const client = kit.state.clients.find(c => c.id === p.client_id);
        const address = shootAddress(p);
        return `<div class="cal-shoot">
            <strong>${esc(p.title)}</strong>
            <p class="muted">${esc([p.job_time, client && client.name, address].filter(Boolean).join(' · ') || 'No time or place yet')}</p>
            <div class="list-actions">
                <button class="btn btn-small" type="button" data-cal-open="${esc(p.id)}">Open</button>
                ${address ? `<a class="btn btn-small" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(address)}" target="_blank" rel="noopener">Map</a>` : ''}
                ${client && client.phone ? `<a class="btn btn-small" href="tel:${esc(client.phone)}">Call</a>` : ''}
            </div>
        </div>`;
    }

    function renderDay() {
        const mark = marked.get(picked);
        const free = isFree(picked);
        $('#cal-day').innerHTML = `
            <h3>${esc(longDay(picked))}</h3>
            ${shootsOn(picked).map(shootCard).join('')}
            ${askedFor(picked).map(r => `<p class="cal-asked">${esc(r.lead.name)} has asked for this day${r.shoot_date === picked ? '' : ' as a backup'}.
                <button type="button" class="link-btn" data-cal-confirm="${esc(r.lead_id)}" data-cal-on="${picked}">Confirm…</button></p>`).join('')}
            <label class="auto-switch">
                <input type="checkbox" data-cal-free ${free ? 'checked' : ''} ${picked < today() ? 'disabled' : ''}>
                <span class="auto-track" aria-hidden="true"></span>
                <span><strong>${free ? 'Free' : 'Not free'}</strong><span class="auto-state">${esc(whyPickable(picked))}</span></span>
            </label>
            <label>Note <span class="hint">only you see it</span>
                <input type="text" data-cal-note maxlength="200" value="${esc(mark && mark.note ? mark.note : '')}"></label>
            <button type="button" class="btn" data-cal-add="${picked}">+ Add a shoot on this day</button>`;
    }

    function renderNext() {
        const next = kit.state.projects.filter(p => p.job_date && p.job_date >= today())
            .sort((a, b) => a.job_date.localeCompare(b.job_date)).slice(0, 5);
        $('#cal-next').innerHTML = `
            <h3>Coming up</h3>
            ${next.length ? next.map(p => `<button type="button" class="cal-next" data-day="${esc(p.job_date)}">
                <strong>${esc(shortDay(p.job_date))}</strong> ${esc([p.job_time, p.title].filter(Boolean).join(' · '))}</button>`).join('')
                : '<p class="muted">No shoots booked yet.</p>'}`;
    }

    function renderSettings() {
        $('#cal-settings').innerHTML = `
            <section class="auto-card">
                <p class="section-label">Your usual week</p>
                <div class="cal-week">${WEEK.map((d, i) => `<label><input type="checkbox" data-cal-weekday="${i + 1}" ${settings.usual_days.includes(i + 1) ? 'checked' : ''}>${d}</label>`).join('')}</div>
                <div class="row">
                    <label>Notice you need <span class="hint">days</span><input type="number" data-cal-number="notice_days" min="0" max="60" value="${esc(settings.notice_days)}"></label>
                    <label>How far ahead they can ask <span class="hint">days</span><input type="number" data-cal-number="window_days" min="7" max="365" value="${esc(settings.window_days)}"></label>
                </div>
            </section>
            <form class="auto-card" id="cal-range">
                <p class="section-label">Change several days at once</p>
                <div class="row">
                    <label>From <input type="date" name="from" required min="${today()}"></label>
                    <label>To <input type="date" name="to" required min="${today()}"></label>
                </div>
                <div class="row">
                    <label>Make them <select name="as">
                        <option value="busy">Not free</option>
                        <option value="free">Free</option>
                        <option value="usual">Back to my usual week</option>
                    </select></label>
                    <label>Note <span class="hint">optional, e.g. "Holiday"</span><input type="text" name="note" maxlength="200"></label>
                </div>
                <div class="row auto-actions"><button type="submit" class="btn">Change these days</button></div>
            </form>`;
    }

    // ---------- Saving free days and settings ----------
    async function saveSettings(change) {
        kit.check(await kit.sb.from('booking_settings').update({ ...change, updated_at: new Date().toISOString() }).eq('id', 1));
        Object.assign(settings, change);
        render();
    }

    async function markDays(days, free, note) {
        const rows = days.map(day => ({ day, free, note: note || null, updated_at: new Date().toISOString() }));
        kit.check(await kit.sb.from('booking_days').upsert(rows));
        rows.forEach(row => marked.set(row.day, row));
    }
    async function clearDays(from, to) {
        kit.check(await kit.sb.from('booking_days').delete().gte('day', from).lte('day', to));
        [...marked.keys()].filter(day => day >= from && day <= to).forEach(day => marked.delete(day));
    }
    // A single day that matches the usual week again needs no entry of its own.
    async function setDay(day, free, note) {
        if (free === usuallyFree(day) && !note) await clearDays(day, day);
        else await markDays([day], free, note);
    }

    async function changeRange(form) {
        const { from, to, as, note } = Object.fromEntries(new FormData(form));
        if (to < from) throw new Error('The last day is before the first day');
        const days = [];
        for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
        if (days.length > 366) throw new Error('Choose a year or less at a time');
        if (as === 'usual') await clearDays(from, to);
        else await markDays(days, as === 'free', note.trim());
        kit.toast(`Changed ${plural(days.length, 'day')}`);
        month = from.slice(0, 7);
        picked = from;
        render();
    }

    // Ends a hold once the request is settled: a shoot blocks the day by itself, and a no frees it.
    async function releaseHold(r) {
        const mark = marked.get(r.shoot_date);
        if (mark && mark.note === holdNote(r.lead)) await clearDays(r.shoot_date, r.shoot_date);
    }

    // ---------- Emails to the client ----------
    // Sent by the enquiry-reply function, so they look like your other replies and show in Enquiries.
    async function sendEmail(lead, subject, body) {
        const { error } = await kit.sb.functions.invoke('enquiry-reply', { body: { action: 'send', lead_id: lead.id, subject, body } });
        if (!error) return;
        let message = error.message;
        try { message = (await error.context.json()).error || message; } catch (e) { /* keep the message */ }
        if (/Failed to send a request|not found/i.test(message)) message = "Couldn't reach the enquiry-reply function. Is it deployed (see ADMIN-SETUP.md)?";
        throw new Error(message);
    }

    // ascotvisuals writes as "we" and never names anyone. dylanalcoy.com stays personal.
    const isAscot = lead => lead.site !== 'dylanalcoy';
    const signOff = lead => (isAscot(lead) ? 'The ascotvisuals team\nhello@ascotphotography.uk' : 'Dylan');

    function confirmMessage(lead, { day, time, place, link }) {
        const we = isAscot(lead);
        return [
            `Hi ${firstName(lead)},`,
            "You're booked in. Here are the details:",
            [`Date: ${longDay(day)}`, time && `Time: ${time}`, place && `Place: ${place}`].filter(Boolean).join('\n'),
            `You can see how it's going here, and the weather forecast in the week before:\n${link}`,
            `${we ? 'We check' : 'I check'} the forecast before every shoot. If the weather isn't right for it, ${we ? "we'll" : "I'll"} move it to the next day that suits you, at no extra cost. If you need to change the date yourself, just let ${we ? 'us' : 'me'} know at least 48 hours before.`,
            signOff(lead)
        ].join('\n\n');
    }

    function declineMessage(r) {
        const { lead } = r;
        const we = isAscot(lead) ? 'we' : 'I';
        const asked = [r.shoot_date, r.backup_date].filter(Boolean);
        const gap = day => Math.abs(asDate(day) - asDate(r.shoot_date));
        const free = [];
        for (let day = firstDay(); day <= lastDay(); day = addDays(day, 1)) {
            if (isFree(day) && !shootsOn(day).length && !asked.includes(day)) free.push(day);
        }
        const nearest = free.sort((a, b) => gap(a) - gap(b)).slice(0, 4).sort();
        return [
            `Hi ${firstName(lead)},`,
            `Thanks for asking about ${asked.map(longDay).join(' or ')}. Sorry, ${we} can't make ${asked.length > 1 ? 'either of those' : 'that date'}.`,
            nearest.length ? `These are the closest days ${we} have free:\n${nearest.map(day => `- ${longDay(day)}`).join('\n')}` : '',
            `Just reply with the one that suits you${settings.requests_on ? `, or see all the free days at ${BOOK_PAGE}` : ''}.`,
            signOff(lead)
        ].filter(Boolean).join('\n\n');
    }

    function drawerFoot(label) {
        return `<div class="drawer-foot">
            <span class="spacer"></span>
            <button type="button" class="btn" data-drawer-cancel>Cancel</button>
            <button type="submit" class="btn btn-primary">${esc(label)}</button>
        </div>`;
    }

    // ---------- Confirming: an enquiry becomes a shoot ----------
    // r is the date request, if there is one. Any other enquiry can be booked in the same way.
    function openBooking(lead, r, onDay) {
        const code = kit.makeCode(lead.service || 'Shoot');
        const link = kit.portalLink(code);
        const postcode = (lead.location || '').match(POSTCODE);
        const part = r ? PART_OF_DAY[r.part_of_day] : '';
        const choices = r ? [r.shoot_date, r.backup_date].filter(Boolean) : [];

        kit.openDrawer(r ? 'Confirm the shoot' : 'Book a shoot', `
            <div class="stack" data-cal-booking>
                <p class="muted">${esc([lead.name, lead.service, lead.location].filter(Boolean).join(' · '))}</p>
                ${lead.status === 'new' ? `<p class="cal-tip">You haven't replied to this enquiry yet. If ${esc(firstName(lead))} still needs a quote, send that first and confirm once it's accepted.
                    <button type="button" class="link-btn" data-cal-lead="${esc(lead.id)}">Open the enquiry</button></p>` : ''}
                <div class="row cal-row">
                    <label>Date <input type="date" name="day" required value="${esc(onDay || choices[0] || '')}"></label>
                    <label>Time <span class="hint">shown as you type it</span><input type="text" name="time" maxlength="40" placeholder="10:00" value="${esc(part ? part[0].toUpperCase() + part.slice(1) : '')}"></label>
                </div>
                ${choices.length > 1 ? `<p class="muted">They asked for ${choices.map(day => `<button type="button" class="link-btn" data-cal-use="${day}">${esc(shortDay(day))}</button>`).join(' or ')}.</p>` : ''}
                <p class="cal-problem" data-cal-warning hidden></p>
                <div class="row">
                    <label>Postcode or place <span class="hint">for the weather check</span><input type="text" name="place" maxlength="120" placeholder="SL5 7JX" value="${esc(postcode ? postcode[0].toUpperCase() : lead.location || '')}"></label>
                    <label>Project name <span class="hint">the client sees it</span><input type="text" name="title" required maxlength="120" value="${esc(lead.service && lead.service !== 'Something else' ? `${lead.service} shoot` : 'Your shoot')}"></label>
                </div>
                <p class="section-label">Tell ${esc(firstName(lead))}</p>
                <label class="check"><input type="checkbox" name="email" checked> Email ${esc(lead.email)}</label>
                <div class="stack" data-cal-email>
                    <label>Subject <input type="text" name="subject" maxlength="200"></label>
                    <label>Message <textarea name="message" rows="18"></textarea></label>
                    <p class="cal-problem" data-cal-stale hidden>You changed the message, so it may not match the details above. <button type="button" class="link-btn" data-cal-rewrite>Write it again</button></p>
                </div>
            </div>
            ${drawerFoot('Book the shoot')}
        `, async () => {
            const day = field('day').value;
            kit.check(await kit.sb.rpc('book_shoot', {
                p_lead: lead.id, p_date: day, p_time: field('time').value, p_place: field('place').value,
                p_title: field('title').value, p_code: code, p_status: kit.headlineFor(kit.standardSteps()), p_steps: kit.standardSteps()
            }));
            picked = day;
            month = day.slice(0, 7);
            const [subject, message] = [field('subject').value.trim(), field('message').value.trim()];
            let unsent = null;
            if (field('email').checked) await sendEmail(lead, subject, message).catch(err => { unsent = err; });
            // The shoot is saved by now, so a hold that won't clear is only worth a note in the console.
            if (r) await releaseHold(r).catch(err => console.warn('The hold on the day is still there.', err));
            await kit.reload();
            if (unsent) setTimeout(() => openUnsent(lead, subject, message, unsent), 0);   // once this drawer has closed
            else kit.toast(`Booked for ${longDay(day)}`);
        });

        const box = $('#drawer-form [data-cal-booking]');
        const button = $('#drawer-form button[type=submit]');
        const field = name => box.querySelector(`[name=${name}]`);
        let edited = false;   // once you change the message it's yours, so nothing overwrites it
        const update = () => {
            const day = field('day').value;
            const problem = day ? dayProblem(day) : '';
            const own = r && marked.has(day) && marked.get(day).note === holdNote(lead);
            box.querySelector('[data-cal-warning]').hidden = !problem || own;
            box.querySelector('[data-cal-warning]').textContent = `${problem} You can still book it.`;
            box.querySelector('[data-cal-stale]').hidden = !edited;
            box.querySelector('[data-cal-email]').hidden = !field('email').checked;
            button.textContent = field('email').checked ? 'Book and send email' : 'Book the shoot';
            if (edited || !day) return;
            field('subject').value = `You're booked in for ${longDay(day)}`;
            field('message').value = confirmMessage(lead, {
                day, link, time: field('time').value.trim(),
                place: lead.location && (lead.location.match(POSTCODE) || [''])[0].toUpperCase() === field('place').value.trim().toUpperCase() ? lead.location : field('place').value.trim()
            });
        };
        box.addEventListener('input', e => {
            if (['subject', 'message'].includes(e.target.name)) edited = true;
            else update();
        });
        box.addEventListener('click', e => {
            const use = e.target.closest('[data-cal-use]');
            if (use) { field('day').value = use.dataset.calUse; update(); }
            if (e.target.closest('[data-cal-rewrite]')) { edited = false; update(); }
            if (e.target.closest('[data-cal-lead]')) kit.openLead(lead);
        });
        update();
    }

    function openUnsent(lead, subject, message, err) {
        kit.openDrawer("Booked, but the email didn't send", `
            <div class="stack" data-cal-unsent>
                <p class="muted">The shoot is in your calendar, but ${esc(lead.name)} hasn't been told. ${esc(err.message)}</p>
                <label>Subject <input type="text" name="subject" maxlength="200" value="${esc(subject)}"></label>
                <label>Message <textarea name="message" rows="15">${esc(message)}</textarea></label>
                <div class="row">
                    <button type="button" class="btn" data-cal-copy>Copy the message</button>
                    <a class="btn" href="mailto:${encodeURIComponent(lead.email)}?subject=${encodeURIComponent(subject)}&amp;body=${encodeURIComponent(message)}">Open in my email app</a>
                </div>
            </div>
            ${drawerFoot('Try again')}
        `, async form => {
            await sendEmail(lead, form.elements.subject.value.trim(), form.elements.message.value.trim());
            kit.toast(`Sent to ${lead.name}`);
            await kit.reload();
        });
        $('#drawer-form [data-cal-copy]').addEventListener('click', async () => {
            await navigator.clipboard.writeText($('#drawer-form').elements.message.value);
            kit.toast('Copied');
        });
    }

    // ---------- Saying no ----------
    function openDecline(r) {
        const { lead } = r;
        kit.openDrawer("Can't do this date", `
            <div class="stack" data-cal-no>
                <p class="muted">${esc(lead.name)} asked for ${esc(requestTitle(r))}. This takes it off your list. The enquiry itself stays in Enquiries.</p>
                <label class="check"><input type="checkbox" name="email" checked> Email ${esc(lead.email)}</label>
                <div class="stack" data-cal-email>
                    <label>Subject <input type="text" name="subject" maxlength="200" value="${esc(`Your shoot on ${longDay(r.shoot_date)}`)}"></label>
                    <label>Message <textarea name="message" rows="16">${esc(declineMessage(r))}</textarea></label>
                </div>
            </div>
            ${drawerFoot('Send and take off my list')}
        `, async form => {
            const { email, subject, message } = form.elements;
            if (email.checked) await sendEmail(lead, subject.value.trim(), message.value.trim());
            kit.check(await kit.sb.from('shoot_requests').update({ status: 'declined', decided_at: new Date().toISOString() }).eq('lead_id', r.lead_id));
            await releaseHold(r);
            kit.toast(email.checked ? `Told ${lead.name}` : 'Taken off your list');
            await kit.reload();
        });
        $('#drawer-form [data-cal-no]').addEventListener('change', e => {
            if (e.target.name !== 'email') return;
            $('#drawer-form [data-cal-email]').hidden = !e.target.checked;
            $('#drawer-form button[type=submit]').textContent = e.target.checked ? 'Send and take off my list' : 'Take off my list';
        });
    }

    // ---------- Inside an enquiry: book it, or go to the shoot it became ----------
    function addToEnquiry(lead, slot) {
        if (!settings) return;
        const r = requests.find(r => r.lead_id === lead.id);
        const shoot = r && kit.state.projects.find(p => p.id === r.project_id);
        const box = document.createElement('div');
        box.className = 'cal-enquiry';
        box.innerHTML = shoot
            ? `<span class="muted">Booked for ${esc(shoot.job_date ? longDay(shoot.job_date) : 'a date to be agreed')}.</span> <button type="button" class="btn btn-small" data-open>Open the shoot</button>`
            : r && r.status === 'new'
                ? `<button type="button" class="btn" data-book>Confirm ${esc(shortDay(r.shoot_date))}…</button> <button type="button" class="btn" data-no>Can't do it…</button>`
                : '<button type="button" class="btn" data-book>Book a shoot…</button>';
        box.addEventListener('click', e => {
            if (e.target.closest('[data-open]')) kit.openProject(shoot.id);
            if (e.target.closest('[data-book]')) openBooking(lead, r);
            if (e.target.closest('[data-no]')) openDecline(r);
        });
        slot.before(box);
    }

    // ---------- Clicks and changes ----------
    function pick(day, inMonth) {
        picked = day;
        month = inMonth;
        renderMonth();
        renderDay();
    }

    async function busy(el, fn) {
        el.disabled = true;
        try {
            await fn();
        } catch (err) {
            kit.fail(err, 'Could not save');
            render();
        } finally {
            el.disabled = false;
        }
    }

    function onClick(e) {
        const el = e.target.closest('button');
        if (!el) return;
        const d = el.dataset;
        const request = id => requests.find(r => r.lead_id === id);
        if (d.day) pick(d.day, el.closest('.cal-grid') ? month : d.day.slice(0, 7));
        else if (d.calMove) { month = addMonths(month, Number(d.calMove)); renderMonth(); }
        else if ('calToday' in d) pick(today(), thisMonth());
        else if (d.calConfirm) openBooking(request(d.calConfirm).lead, request(d.calConfirm), d.calOn);
        else if (d.calDecline) openDecline(request(d.calDecline));
        else if (d.calLead) kit.openLead(request(d.calLead).lead);
        else if (d.calOpen) kit.openProject(d.calOpen);
        else if (d.calAdd) kit.newShoot(d.calAdd);
        else if (d.calHold) {
            const r = request(d.calHold);
            busy(el, async () => { await markDays([r.shoot_date], false, holdNote(r.lead)); kit.toast(`${shortDay(r.shoot_date)} is held`); render(); });
        }
    }

    function onChange(e) {
        const el = e.target;
        const d = el.dataset;
        if ('calRequestsOn' in d) {
            busy(el, async () => { await saveSettings({ requests_on: el.checked }); kit.toast(el.checked ? 'Clients can now ask for dates' : 'Switched off'); });
        } else if ('calFree' in d || 'calNote' in d) {
            const note = $('#cal-day [data-cal-note]').value.trim();
            busy(el, async () => { await setDay(picked, $('#cal-day [data-cal-free]').checked, note); render(); });
        } else if (d.calWeekday) {
            const usual_days = [...document.querySelectorAll('[data-cal-weekday]:checked')].map(box => Number(box.dataset.calWeekday));
            busy(el, () => saveSettings({ usual_days }));
        } else if (d.calNumber) {
            if (!el.reportValidity() || el.value === '') return;
            busy(el, async () => { await saveSettings({ [d.calNumber]: Number(el.value) }); kit.toast('Saved'); });
        }
    }

    document.addEventListener('admin:ready', e => {
        kit = e.detail;
        const panel = $('#tab-calendar');
        panel.addEventListener('click', onClick);
        panel.addEventListener('change', onChange);
        panel.addEventListener('submit', ev => {
            ev.preventDefault();
            busy(ev.target.querySelector('button[type=submit]'), () => changeRange(ev.target));
        });
        $('#add-shoot-btn').addEventListener('click', () => kit.newShoot(picked < today() ? today() : picked));
    });
    document.addEventListener('admin:data-loaded', () => load().catch(err => kit.fail(err, 'Could not load the calendar')));
    document.addEventListener('admin:lead-opened', e => addToEnquiry(e.detail.lead, e.detail.slot));
})();
