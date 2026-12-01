// Dylan Alcoy dashboard: the print shop. Marks gallery photos as for sale, with a
// Stripe payment link for each size. Kept separate from admin.js on purpose.
(function () {
    'use strict';

    // Sizes that match a camera's 3:2 shape, so nothing gets cropped.
    // Prices are left empty on purpose: they're yours to set (see PRINT-SHOP-SETUP.md).
    const SUGGESTED_SIZES = [
        { label: '20 × 30 cm (8 × 12 in)', price: '', url: '' },
        { label: '30 × 45 cm (12 × 18 in)', price: '', url: '' },
        { label: '40 × 60 cm (16 × 24 in)', price: '', url: '' }
    ];

    const $ = sel => document.querySelector(sel);
    const state = { photos: [], listings: [] };
    let sb = null;
    let loadedFor = null;
    let drawerSubmit = null;
    let drawerDelete = null;

    function esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }
    function showView(name) {
        ['setup', 'login', 'denied', 'app'].forEach(v => { $(`#${v}-view`).hidden = v !== name; });
    }
    function toast(message, isError = false) {
        const el = document.createElement('div');
        el.className = `toast${isError ? ' error' : ''}`;
        el.textContent = message;
        $('#toasts').appendChild(el);
        setTimeout(() => el.remove(), isError ? 7000 : 3000);
    }
    function fail(err, what) {
        console.error(err);
        toast(`${what}: ${err && err.message ? err.message : 'something went wrong'}`, true);
    }
    function check({ data, error }) {
        if (error && /print_listings|get_prints|schema cache|does not exist/i.test(error.message || '')) {
            throw new Error('The print shop table is missing. Run supabase/update-8-print-shop.sql (see PRINT-SHOP-SETUP.md), then refresh');
        }
        if (error) throw error;
        return data;
    }
    function photoOf(listing) {
        return state.photos.find(p => p.id === listing.gallery_item_id);
    }
    function thumb(photo) {
        return photo ? (photo.thumbnail || photo.src) : '';
    }
    function sizesSummary(listing) {
        const sizes = listing.sizes || [];
        const ready = sizes.filter(s => s.url);
        if (!sizes.length) return '<p class="warn">No sizes yet</p>';
        const prices = sizes.map(s => s.price).filter(Boolean);
        const missing = sizes.length - ready.length;
        return `<p class="price-line">${sizes.length} size${sizes.length === 1 ? '' : 's'}${prices.length ? ` · ${esc(prices.join(' / '))}` : ''}</p>
            ${missing ? `<p class="warn">${missing} without a payment link (shows "coming soon")</p>` : ''}
            ${prices.length < sizes.length ? '<p class="warn">Price not set on some sizes</p>' : ''}`;
    }

    // ---------- Load ----------
    async function loadAll() {
        try {
            const [photos, listings] = await Promise.all([
                sb.from('gallery_items').select('id,title,description,src,thumbnail,published,category,priority,created_at')
                    .eq('category', 'photo').order('priority', { ascending: true }).order('created_at', { ascending: false }),
                sb.from('print_listings').select('*').order('priority', { ascending: true }).order('created_at', { ascending: false })
            ]);
            state.photos = check(photos);
            state.listings = check(listings);
        } catch (err) {
            fail(err, 'Could not load');
        }
        render();
    }

    function render() {
        const shop = $('#shop-list');
        if (!state.listings.length) {
            shop.innerHTML = '<div class="empty" style="grid-column:1/-1">Nothing for sale yet. Pick a photo below and click "Sell as print".</div>';
        } else {
            shop.innerHTML = state.listings.map((l, i) => {
                const photo = photoOf(l);
                const hidden = !l.published || (photo && !photo.published);
                return `<article class="card${hidden ? ' hidden-item' : ''}">
                    <div class="card-thumb">
                        ${thumb(photo) ? `<img src="${esc(thumb(photo))}" alt="" loading="lazy">` : ''}
                        <span class="badge sale">${l.published ? 'For sale' : 'Not showing'}${photo && !photo.published ? ' · photo hidden in gallery' : ''}</span>
                        <span class="badge right">#${i + 1}</span>
                    </div>
                    <div class="card-body">
                        <h3>${esc(l.title || (photo && photo.title) || 'Untitled')}</h3>
                        ${sizesSummary(l)}
                    </div>
                    <div class="card-actions">
                        <button class="icon-btn" type="button" data-move="${i}" data-dir="-1" aria-label="Move earlier" ${i === 0 ? 'disabled' : ''}>↑</button>
                        <button class="icon-btn" type="button" data-move="${i}" data-dir="1" aria-label="Move later" ${i === state.listings.length - 1 ? 'disabled' : ''}>↓</button>
                        <span class="spacer"></span>
                        <button class="btn btn-small" type="button" data-edit="${esc(l.id)}">Edit</button>
                    </div>
                </article>`;
            }).join('');
        }

        const listed = new Set(state.listings.map(l => l.gallery_item_id));
        const photos = state.photos.filter(p => !listed.has(p.id));
        $('#photo-list').innerHTML = photos.length ? photos.map(p => `
            <article class="card${p.published ? '' : ' hidden-item'}">
                <div class="card-thumb">
                    ${thumb(p) ? `<img src="${esc(thumb(p))}" alt="" loading="lazy">` : ''}
                    ${p.published ? '' : '<span class="badge">Hidden in gallery</span>'}
                </div>
                <div class="card-body"><h3>${esc(p.title)}</h3></div>
                <div class="card-actions"><span class="spacer"></span>
                    <button class="btn btn-small btn-primary" type="button" data-sell="${esc(p.id)}">Sell as print</button>
                </div>
            </article>`).join('')
            : '<div class="empty" style="grid-column:1/-1">Every gallery photo is already in the shop.</div>';
    }

    // ---------- Drawer ----------
    function openDrawer(title, html, onSubmit, onDelete) {
        $('#drawer-title').textContent = title;
        $('#drawer-form').innerHTML = html;
        drawerSubmit = onSubmit;
        drawerDelete = onDelete || null;
        $('#drawer-backdrop').hidden = false;
        $('#drawer').classList.add('open');
        $('#drawer').setAttribute('aria-hidden', 'false');
    }
    function closeDrawer() {
        $('#drawer').classList.remove('open');
        $('#drawer').setAttribute('aria-hidden', 'true');
        $('#drawer-backdrop').hidden = true;
        drawerSubmit = null;
        drawerDelete = null;
    }

    function sizeRow(size) {
        return `<div class="size-row">
            <label>Size<input type="text" name="size-label" value="${esc(size.label)}" placeholder="e.g. 30 × 45 cm" maxlength="60"></label>
            <label>Your price<input type="text" name="size-price" value="${esc(size.price)}" placeholder="£ ___" maxlength="20"></label>
            <button class="icon-btn" type="button" data-remove-size aria-label="Remove this size" title="Remove this size">&times;</button>
            <label class="url">Stripe payment link<input type="url" name="size-url" value="${esc(size.url)}" placeholder="https://buy.stripe.com/…" inputmode="url"></label>
        </div>`;
    }

    function openEditor(listing, photoId) {
        const photo = state.photos.find(p => p.id === (listing ? listing.gallery_item_id : photoId));
        const l = listing || { title: '', title_fr: '', story: '', story_fr: '', edition_size: null, sizes: SUGGESTED_SIZES, published: true };
        const html = `
            ${thumb(photo) ? `<img class="preview" src="${esc(thumb(photo))}" alt="">` : ''}
            <p class="placeholder-note">Prices are yours to set. Work out each one from your print partner's cost plus shipping and Stripe's fee (PRINT-SHOP-SETUP.md has a worksheet). A size with no payment link shows as "coming soon".</p>
            <label>Title <span class="hint">Leave empty to use the gallery title: "${esc(photo ? photo.title : '')}"</span><input type="text" name="title" value="${esc(l.title)}" maxlength="120"></label>
            <label>Title in French <span class="hint">Optional</span><input type="text" name="title_fr" value="${esc(l.title_fr)}" maxlength="120"></label>
            <label>About this photo <span class="hint">Where and when, a line or two. Empty uses the gallery description.</span><textarea name="story" maxlength="600">${esc(l.story)}</textarea></label>
            <label>About this photo, in French <span class="hint">Optional</span><textarea name="story_fr" maxlength="600">${esc(l.story_fr)}</textarea></label>
            <label>Edition size <span class="hint">e.g. 25 for a limited edition. Leave empty for an open edition.</span><input type="number" name="edition_size" min="1" max="9999" value="${esc(l.edition_size || '')}"></label>
            <p class="section-label">Sizes and payment links</p>
            <div class="size-rows" id="size-rows">${(l.sizes || []).map(sizeRow).join('')}</div>
            <div class="size-actions">
                <button class="btn btn-small" type="button" data-add-size>+ Add size</button>
                <button class="btn btn-small" type="button" data-suggested>Use suggested sizes</button>
            </div>
            <label class="check"><input type="checkbox" name="published" ${l.published ? 'checked' : ''}> Show on the Prints page</label>
            <div class="drawer-foot">
                ${listing ? '<button type="button" class="btn btn-danger" data-delete>Remove from shop</button>' : ''}
                <span class="spacer"></span>
                <button type="button" class="btn" data-cancel>Cancel</button>
                <button type="submit" class="btn btn-primary">${listing ? 'Save' : 'Add to shop'}</button>
            </div>`;

        openDrawer(listing ? 'Edit print' : 'Sell as print', html, async form => {
            const f = form.elements;
            const labels = [...form.querySelectorAll('[name=size-label]')];
            const sizes = labels.map((el, i) => ({
                label: el.value.trim(),
                price: form.querySelectorAll('[name=size-price]')[i].value.trim(),
                url: form.querySelectorAll('[name=size-url]')[i].value.trim()
            })).filter(s => s.label || s.price || s.url);
            for (const s of sizes) {
                if (!s.label) throw new Error('Every size needs a name, e.g. "30 × 45 cm"');
                if (s.url && !/^https:\/\/\S+$/i.test(s.url)) throw new Error(`The link for ${s.label} should start with https://`);
            }
            const odd = sizes.find(s => s.url && !/^https:\/\/(buy\.stripe\.com|checkout\.stripe\.com)\//i.test(s.url));
            if (odd) toast(`The link for ${odd.label} isn't a Stripe link. Saved anyway; double-check it opens the right checkout.`, true);
            const edition = parseInt(f.edition_size.value, 10);
            const row = {
                title: f.title.value.trim() || null,
                title_fr: f.title_fr.value.trim() || null,
                story: f.story.value.trim() || null,
                story_fr: f.story_fr.value.trim() || null,
                edition_size: edition > 0 ? edition : null,
                sizes,
                published: f.published.checked,
                updated_at: new Date().toISOString()
            };
            if (listing) {
                check(await sb.from('print_listings').update(row).eq('id', listing.id));
            } else {
                const last = state.listings.reduce((m, x) => Math.max(m, x.priority || 0), 0);
                check(await sb.from('print_listings').insert({ ...row, gallery_item_id: photo.id, priority: last + 10 }));
            }
            toast(listing ? 'Print saved' : 'Added to the shop');
            await loadAll();
        }, listing ? async () => {
            if (!confirm('Remove this print from the shop? The photo stays in your gallery.')) return;
            try {
                check(await sb.from('print_listings').delete().eq('id', listing.id));
                closeDrawer();
                toast('Removed from the shop');
                await loadAll();
            } catch (err) { fail(err, 'Could not remove'); }
        } : null);
    }

    async function move(index, dir) {
        const target = index + dir;
        if (target < 0 || target >= state.listings.length) return;
        const items = state.listings.slice();
        [items[index], items[target]] = [items[target], items[index]];
        const changed = [];
        items.forEach((item, i) => {
            const priority = (i + 1) * 10;
            if (item.priority !== priority) { item.priority = priority; changed.push(item); }
        });
        state.listings = items;
        render();
        try {
            await Promise.all(changed.map(item => sb.from('print_listings').update({ priority: item.priority }).eq('id', item.id).then(check)));
        } catch (err) {
            fail(err, 'Could not save the order');
            loadAll();
        }
    }

    // ---------- Events ----------
    function wire() {
        $('#shop-list').addEventListener('click', e => {
            const mv = e.target.closest('[data-move]');
            if (mv) return move(Number(mv.dataset.move), Number(mv.dataset.dir));
            const ed = e.target.closest('[data-edit]');
            if (ed) openEditor(state.listings.find(l => l.id === ed.dataset.edit));
        });
        $('#photo-list').addEventListener('click', e => {
            const sell = e.target.closest('[data-sell]');
            if (sell) openEditor(null, sell.dataset.sell);
        });
        $('#drawer-form').addEventListener('click', e => {
            if (e.target.closest('[data-cancel]')) return closeDrawer();
            if (e.target.closest('[data-delete]') && drawerDelete) return drawerDelete();
            if (e.target.closest('[data-add-size]')) return $('#size-rows').insertAdjacentHTML('beforeend', sizeRow({ label: '', price: '', url: '' }));
            if (e.target.closest('[data-suggested]')) {
                const rows = $('#size-rows');
                const hasData = [...rows.querySelectorAll('input')].some(i => i.value.trim());
                if (hasData && !confirm('Replace the sizes you have with the suggested ones?')) return;
                rows.innerHTML = SUGGESTED_SIZES.map(sizeRow).join('');
                return;
            }
            const rm = e.target.closest('[data-remove-size]');
            if (rm) rm.closest('.size-row').remove();
        });
        $('#drawer-form').addEventListener('submit', async e => {
            e.preventDefault();
            if (!drawerSubmit) return;
            const btn = e.target.querySelector('button[type=submit]');
            const label = btn.textContent;
            btn.disabled = true;
            btn.textContent = 'Saving…';
            try {
                await drawerSubmit(e.target);
                closeDrawer();
            } catch (err) {
                fail(err, 'Could not save');
            } finally {
                btn.disabled = false;
                btn.textContent = label;
            }
        });
        $('#drawer-close').addEventListener('click', closeDrawer);
        $('#drawer-backdrop').addEventListener('click', closeDrawer);
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawerSubmit) closeDrawer(); });
    }

    async function route(session) {
        if (!session) { loadedFor = null; return showView('login'); }
        if (loadedFor === session.user.id) return;
        const { data: ok, error } = await sb.rpc('is_admin');
        if (error || !ok) return showView('denied');
        loadedFor = session.user.id;
        showView('app');
        loadAll();
    }

    function start() {
        if (!window.siteDb || !window.siteDb.enabled() || !window.supabase) return showView('setup');
        sb = window.supabase.createClient(window.SITE_CONFIG.supabaseUrl, window.SITE_CONFIG.supabaseAnonKey);
        wire();
        sb.auth.onAuthStateChange((event, session) => {
            if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') return;
            setTimeout(() => route(session), 0);
        });
    }

    start();
})();
