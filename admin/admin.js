// Dylan Alcoy site dashboard: gallery, clients and projects, stored in Supabase.
// Photos and files go to the S3 bucket once it's connected (see s3.js), and to Supabase storage until then.
(function () {
    'use strict';

    const BUCKET = 'gallery';
    const MAX_IMAGE_SIDE = 2560;   // photos are shrunk to this size before upload
    const JPEG_QUALITY = 0.88;
    const THUMB_SIDE = 1200;       // small copy used in the homepage grid and for video covers
    const THUMB_QUALITY = 0.8;
    const ICONS = ['camera', 'image', 'eye', 'clapperboard', 'video', 'calendar', 'package', 'send', 'download', 'star', 'check', 'circle'];
    const STATUS_LABELS = { completed: 'Done', current: 'Happening now', pending: 'Not started' };
    const STANDARD_STEPS = [
        { title: 'Shoot Booked', icon: 'calendar', description: 'Your shoot is booked in. See you soon!' },
        { title: 'Shoot Completed', icon: 'camera', description: 'Your session has been completed successfully.' },
        { title: 'Photo Editing in Progress', icon: 'image', description: "We're carefully selecting and editing the best shots." },
        { title: 'Draft Gallery Ready', icon: 'eye', description: 'Your preview gallery is ready for review.' },
        { title: 'Final Delivery', icon: 'package', description: 'Your final files are ready to download.' }
    ];

    const $ = sel => document.querySelector(sel);
    const s3 = window.AdminS3;
    const views = ['setup', 'login', 'reset', 'denied', 'app'];
    const state = { gallery: [], clients: [], projects: [], leads: null, usageToday: null, convos: null };
    const LEAD_STATUS = { new: 'New', replied: 'Replied', closed: 'Closed' };
    const SITE_NAMES = { dylanalcoy: 'dylanalcoy.com', ascotvisuals: 'ascotvisuals' };
    const CHANNEL_NAMES = { chat: 'chat', form: 'contact form', email: 'email', booking: 'date request' };
    let leadFilter = 'all';
    function leadSource(l) {
        return `${SITE_NAMES[l.site] || l.site || 'ascotvisuals'} · ${CHANNEL_NAMES[l.channel] || 'chat'}`;
    }
    let sb = null;
    let loadedFor = null;
    let automationsReady = false;
    let recovering = /type=recovery/.test(window.location.hash);

    // ---------- Small helpers ----------
    function esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }
    function showView(name) {
        views.forEach(v => { $(`#${v}-view`).hidden = v !== name; });
    }
    function toast(message, isError = false) {
        const el = document.createElement('div');
        el.className = `toast${isError ? ' error' : ''}`;
        el.textContent = message;
        $('#toasts').appendChild(el);
        setTimeout(() => el.remove(), isError ? 6000 : 3000);
    }
    function fail(err, what) {
        console.error(err);
        toast(`${what}: ${err && err.message ? err.message : 'something went wrong'}`, true);
    }
    function check({ data, error }) {
        if (error && /column|function .* does not exist|schema cache/i.test(error.message || '')) {
            throw new Error(`${error.message}. Run the newest file in the supabase folder (see ADMIN-SETUP.md), then refresh`);
        }
        if (error) throw error;
        return data;
    }
    function todayIso() {
        return new Date().toISOString();
    }
    function dateInputValue(iso) {
        return iso ? String(iso).slice(0, 10) : '';
    }
    function prettyDate(iso) {
        return iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    }
    function titleFromFilename(name) {
        return name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled';
    }
    function isHttpUrl(value) {
        return /^https?:\/\/\S+$/i.test((value || '').trim());
    }
    function storagePrefix() {
        return `${window.SITE_CONFIG.supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${BUCKET}/`;
    }

    // ---------- Photo upload ----------
    async function prepareImage(file, maxSide = MAX_IMAGE_SIDE, quality = JPEG_QUALITY) {
        if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
            return { blob: file, ext: file.type === 'image/gif' ? 'gif' : 'svg', type: file.type, resizable: false };
        }
        let bitmap;
        try {
            bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        } catch (e) {
            throw new Error(`"${file.name || 'This photo'}" can't be opened. If it's an iPhone HEIC photo, export it as JPEG first.`);
        }
        const longest = Math.max(bitmap.width, bitmap.height);
        const scale = Math.min(1, maxSide / longest);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close && bitmap.close();
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (!blob) throw new Error(`"${file.name || 'This photo'}" couldn't be converted.`);
        return { blob, ext: 'jpg', type: 'image/jpeg', resizable: true, longest };
    }

    function fileSlug(name) {
        return titleFromFilename(name || 'photo').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'photo';
    }

    // A file this dashboard uploaded, as opposed to a pasted link.
    function isUploaded(url) {
        return Boolean(url) && (url.startsWith(storagePrefix()) || s3.owns(url));
    }

    async function storeBlob({ blob, ext, type }, slug, folder = '') {
        if (s3.on) return (await s3.upload(blob, { name: `${slug}.${ext}`, type, folder: 'gallery' })).url;
        const path = `${folder}${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${slug}.${ext}`;
        check(await sb.storage.from(BUCKET).upload(path, blob, { contentType: type, cacheControl: '31536000' }));
        return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    }

    // Full-size photo (for the lightbox) plus a small copy for the homepage grid.
    async function uploadPhoto(file) {
        const slug = fileSlug(file.name);
        const full = await prepareImage(file);
        const src = await storeBlob(full, slug);
        if (!full.resizable) return { src, thumbnail: null };
        try {
            const small = await prepareImage(file, THUMB_SIDE, THUMB_QUALITY);
            return { src, thumbnail: await storeBlob(small, `${slug}-small`) };
        } catch (err) {
            console.warn('Could not make the small copy; the full photo will be used instead.', err);
            return { src, thumbnail: null };
        }
    }

    // Delivery photos. The folder is part of the photo's address, so it's random rather than the client's code.
    async function uploadDeliveryPhoto(file) {
        const slug = fileSlug(file.name);
        const folder = `delivery/${crypto.randomUUID()}/`;
        const full = await prepareImage(file);
        const src = await storeBlob(full, slug, folder);
        let thumb = null;
        if (full.resizable) {
            try { thumb = await storeBlob(await prepareImage(file, THUMB_SIDE, THUMB_QUALITY), `${slug}-small`, folder); } catch (e) { /* use the full photo */ }
        }
        return { src, thumb, title: titleFromFilename(file.name) };
    }

    // A still from a second into the video, or null if this browser can't play it.
    async function videoFrame(file) {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.src = URL.createObjectURL(file);
        try {
            const reached = (event, start) => new Promise((resolve, reject) => {
                video.addEventListener(event, resolve, { once: true });
                video.addEventListener('error', () => reject(new Error("This video can't be played here")), { once: true });
                setTimeout(() => reject(new Error('The video took too long to open')), 20000);
                if (start) start();
            });
            await reached('loadeddata');
            await reached('seeked', () => { video.currentTime = Math.min(1, video.duration / 2); });
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            canvas.getContext('2d').drawImage(video, 0, 0);
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
            return await prepareImage(blob, THUMB_SIDE, THUMB_QUALITY);
        } catch (err) {
            console.warn('No cover image from this video.', err);
            return null;
        } finally {
            URL.revokeObjectURL(video.src);
            video.removeAttribute('src');
        }
    }

    // Client files in S3: the untouched original for downloading, plus smaller copies for looking at.
    async function uploadDeliveryFile(file, project, onProgress) {
        const slug = fileSlug(file.name);
        const item = { kind: 'file', name: file.name, size: file.size, title: titleFromFilename(file.name) };
        let web = null;
        let thumb = null;
        if (file.type.startsWith('image/')) {
            try {
                const full = await prepareImage(file);
                if (full.resizable) {
                    web = full;
                    thumb = await prepareImage(file, THUMB_SIDE, THUMB_QUALITY);
                }
                item.kind = 'photo';
            } catch (err) {
                console.warn('No preview for this photo; clients can still download it.', err);
            }
        } else if (file.type.startsWith('video/')) {
            item.kind = 'video';
            thumb = await videoFrame(file);
        }
        const store = async (field, blob, name, type, progress) => {
            item[field] = (await s3.upload(blob, { name, type, folder: 'clients', project, onProgress: progress })).key;
        };
        const uploads = [store('key', file, file.name, file.type, onProgress)];
        if (web) uploads.push(store('webKey', web.blob, `${slug}-web.jpg`, web.type));
        if (thumb) uploads.push(store('thumbKey', thumb.blob, `${slug}-small.jpg`, thumb.type));
        const failed = (await Promise.allSettled(uploads)).find(u => u.status === 'rejected');
        if (failed) {
            await removeS3(deliveryKeys([item]));
            throw failed.reason;
        }
        return { item, preview: thumb && thumb.blob };
    }
    function deliveryKeys(items) {
        return items.flatMap(d => [d.key, d.webKey, d.thumbKey]).filter(Boolean);
    }
    async function removeS3(keys) {
        try {
            await s3.remove(keys);
        } catch (err) {
            fail(err, 'Some files are still in S3');
        }
    }

    // Video covers only ever show in the grid, so they're stored small.
    async function uploadCover(file) {
        return storeBlob(await prepareImage(file, THUMB_SIDE, THUMB_QUALITY), `${fileSlug(file.name)}-cover`);
    }

    // Deletes files this dashboard uploaded. Call it after saving the change that stopped using them:
    // a file that another photo or project still links to is kept.
    let warnedAboutFiles = false;
    async function removeUploaded(urls) {
        const files = [...new Set(urls)].filter(isUploaded).map(url => {
            const inS3 = s3.owns(url);
            const address = inS3 ? s3.keyOf(url) : url.slice(storagePrefix().length);
            return { inS3, address, name: inS3 ? address : decodeURIComponent(address) };
        });
        if (!files.length) return;
        let saved;
        try {
            saved = JSON.stringify([
                check(await sb.from('gallery_items').select('*')),
                check(await sb.from('projects').select('*'))
            ]);
        } catch (err) {
            return fail(err, 'Removed here, but the photo file is still online');
        }
        const unused = files.filter(f => !saved.includes(f.address) && !saved.includes(f.name));
        if (unused.length < files.length) toast('The file stays online, because another photo or project still links to it');

        const keys = unused.filter(f => f.inS3).map(f => f.name);
        if (keys.length) await removeS3(keys);
        const paths = unused.filter(f => !f.inS3).map(f => f.name);
        if (!paths.length) return;
        const { data, error } = await sb.storage.from(BUCKET).remove(paths);
        // Without permission to see a file, Supabase leaves it there and gives no error.
        if (!error && data.length === paths.length) return;
        console.warn('Could not remove old files', paths, error);
        if (!warnedAboutFiles) toast('Removed here, but the photo file may still be online. Run supabase/update-delete-photos.sql (see ADMIN-SETUP.md)', true);
        warnedAboutFiles = true;
    }

    // ---------- Drawer ----------
    let drawerSubmit = null;
    let drawerWarning = null;   // returns what to ask before closing, if closing would lose something
    let drawerDiscard = null;   // runs if the drawer closes without saving
    function openDrawer(title, html, onSubmit) {
        $('#drawer-title').textContent = title;
        $('#drawer-form').innerHTML = html;
        drawerSubmit = onSubmit;
        $('#drawer-backdrop').hidden = false;
        $('#drawer').classList.add('open');
        $('#drawer').setAttribute('aria-hidden', 'false');
        const first = $('#drawer-form').querySelector('input:not([type=radio]):not([type=file]), textarea, select');
        if (first) setTimeout(() => first.focus(), 50);
    }
    function closeDrawer() {
        $('#drawer').classList.remove('open');
        $('#drawer').setAttribute('aria-hidden', 'true');
        $('#drawer-backdrop').hidden = true;
        drawerSubmit = null;
        const discard = drawerDiscard;
        drawerWarning = drawerDiscard = null;
        if (discard) discard();
    }
    // Closing by hand (Cancel, ✕, Escape or a click outside).
    function askCloseDrawer() {
        const warning = drawerWarning && drawerWarning();
        if (warning && !confirm(warning)) return;
        closeDrawer();
    }
    function drawerFoot(saveLabel, withDelete) {
        return `<div class="drawer-foot">
            ${withDelete ? '<button type="button" class="btn btn-danger" data-drawer-delete>Delete</button>' : ''}
            <span class="spacer"></span>
            <button type="button" class="btn" data-drawer-cancel>Cancel</button>
            <button type="submit" class="btn btn-primary">${esc(saveLabel)}</button>
        </div>`;
    }
    async function runSave(form, fn) {
        const btn = form.querySelector('button[type=submit]');
        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Saving…';
        try {
            await fn();
            closeDrawer();
        } catch (err) {
            fail(err, 'Could not save');
        } finally {
            btn.disabled = false;
            btn.textContent = label;
        }
    }

    // ---------- Data ----------
    async function loadAll() {
        try {
            const [gallery, clients, projects] = await Promise.all([
                sb.from('gallery_items').select('*').order('priority', { ascending: true }).order('created_at', { ascending: false }),
                sb.from('clients').select('*').order('name', { ascending: true }),
                sb.from('projects').select('*').order('updated_at', { ascending: false }),
                s3.refresh()
            ]);
            state.gallery = check(gallery);
            state.clients = check(clients);
            state.projects = check(projects);
            await loadLeads();
            renderAll();
            if (window.AdminAutomations) window.AdminAutomations.refresh();
        } catch (err) {
            fail(err, 'Could not load your data');
        }
    }
    function renderAll() {
        renderGallery();
        renderStorage();
        renderSmallCopiesButton();
        renderProjects();
        renderClients();
        renderLeads();
        renderConvos();
        document.dispatchEvent(new CustomEvent('admin:data-loaded'));   // for admin/calendar.js
    }

    // Kept apart from loadAll so the rest of the dashboard works before update-3-chat-leads.sql is run.
    async function loadLeads() {
        const [leads, usage, convos] = await Promise.all([
            sb.from('chat_leads').select('*').order('created_at', { ascending: false }).limit(200),
            sb.from('chat_usage').select('count').eq('bucket', 'site').eq('day', new Date().toLocaleDateString('en-CA', { timeZone: 'UTC' })).maybeSingle(),
            sb.from('chat_conversations').select('*').order('updated_at', { ascending: false }).limit(100)
        ]);
        state.convos = convos.error ? null : convos.data;
        state.leads = leads.error ? null : leads.data;
        state.usageToday = usage.error ? null : (usage.data ? usage.data.count : 0);
    }

    // ================= FILE STORAGE =================
    function renderStorage() {
        const { configured, bucket, error } = s3.info;
        $('#storage-status').textContent = configured
            ? `New photos are saved to your S3 bucket (${bucket}).`
            : error
                ? `Couldn't check your S3 bucket (${error.message}), so new photos are saved to Supabase for now.`
                : 'New photos are saved to Supabase.';
        $('#storage-test').hidden = !configured;
    }
    async function testStorage() {
        const btn = $('#storage-test');
        btn.disabled = true;
        btn.textContent = 'Testing…';
        try {
            await s3.test();
            toast('S3 is working: gallery files are public and client files are private.');
        } catch (err) {
            fail(err, 'S3 test');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Test S3';
        }
    }

    // ================= GALLERY =================
    function itemThumb(item) {
        return item.category === 'video' ? (item.thumbnail || '') : (item.thumbnail || item.src);
    }

    function renderGallery() {
        const list = $('#gallery-list');
        if (!state.gallery.length) {
            list.innerHTML = '<div class="empty" style="grid-column:1/-1">No photos yet. Add your first one above.</div>';
            return;
        }
        list.innerHTML = state.gallery.map((item, i) => `
            <article class="card${item.published ? '' : ' hidden-item'}">
                <div class="card-thumb">
                    ${itemThumb(item) ? `<img src="${esc(itemThumb(item))}" alt="" loading="lazy">` : ''}
                    <span class="badge">${item.category === 'video' ? '▶ Video' : 'Photo'}${item.published ? '' : ' · Hidden'}</span>
                    <span class="badge right">#${i + 1}</span>
                </div>
                <div class="card-body">
                    <h3>${esc(item.title)}</h3>
                    ${item.description ? `<p>${esc(item.description)}</p>` : ''}
                </div>
                <div class="card-actions">
                    <button class="icon-btn" type="button" data-move="${i}" data-dir="-1" title="Move earlier" aria-label="Move earlier" ${i === 0 ? 'disabled' : ''}>↑</button>
                    <button class="icon-btn" type="button" data-move="${i}" data-dir="1" title="Move later" aria-label="Move later" ${i === state.gallery.length - 1 ? 'disabled' : ''}>↓</button>
                    <span class="spacer"></span>
                    <button class="btn btn-small" type="button" data-edit-item="${esc(item.id)}">Edit</button>
                </div>
            </article>`).join('');
    }

    async function moveItem(index, dir) {
        const target = index + dir;
        if (target < 0 || target >= state.gallery.length) return;
        const items = state.gallery.slice();
        [items[index], items[target]] = [items[target], items[index]];
        const changed = [];
        items.forEach((item, i) => {
            const priority = (i + 1) * 10;
            if (item.priority !== priority) {
                item.priority = priority;
                changed.push(item);
            }
        });
        state.gallery = items;
        renderGallery();
        try {
            await Promise.all(changed.map(item => sb.from('gallery_items').update({ priority: item.priority }).eq('id', item.id).then(check)));
        } catch (err) {
            fail(err, 'Could not save the new order');
            loadAll();
        }
    }

    function topPriority() {
        const min = state.gallery.reduce((m, it) => Math.min(m, it.priority), Infinity);
        return Number.isFinite(min) ? min - 10 : 100;
    }

    function openItemEditor(item) {
        const isNew = !item;
        item = item || { title: '', description: '', category: 'photo', src: '', thumbnail: '', published: true };
        openDrawer(isNew ? 'Add to gallery' : 'Edit gallery item', `
            <div class="segmented" role="radiogroup" aria-label="Type">
                <label><input type="radio" name="category" value="photo" ${item.category !== 'video' ? 'checked' : ''}>Photo</label>
                <label><input type="radio" name="category" value="video" ${item.category === 'video' ? 'checked' : ''}>Video</label>
            </div>

            <div data-for="photo" class="stack">
                <img class="preview" id="photo-preview" src="${esc(item.category !== 'video' ? item.src : '')}" alt="" ${item.category !== 'video' && item.src ? '' : 'hidden'}>
                <label>${isNew ? 'Choose a photo' : 'Replace the photo'}<input type="file" name="photoFile" accept="image/*"></label>
                <p class="or">or</p>
                <label>Paste a link to a photo <span class="hint">e.g. from Google Drive or S3</span>
                    <input type="url" name="photoUrl" placeholder="https://…" value="${esc(item.category !== 'video' && !isUploaded(item.src) ? item.src : '')}"></label>
            </div>

            <div data-for="video" class="stack">
                ${s3.on ? `
                <label>${isNew ? 'Choose a video' : 'Replace the video'} <span class="hint">an .mp4 made for the web; under 100 MB plays smoothly</span>
                    <input type="file" name="videoFile" accept="video/mp4,video/webm"></label>
                <p class="or">or</p>` : ''}
                <label>Video link <span class="hint">an .mp4 link, e.g. from archive.org or S3</span>
                    <input type="url" name="videoUrl" placeholder="https://….mp4" value="${esc(item.category === 'video' && !isUploaded(item.src) ? item.src : '')}"></label>
                <img class="preview" id="cover-preview" src="${esc(item.thumbnail || '')}" alt="" ${item.thumbnail ? '' : 'hidden'}>
                <label>Cover image ${s3.on ? '<span class="hint">leave empty to use a still from the video you chose</span>' : ''}<input type="file" name="coverFile" accept="image/*"></label>
                <p class="or">or</p>
                <label>Paste a link to the cover image
                    <input type="url" name="coverUrl" placeholder="https://…" value="${esc(item.thumbnail && !isUploaded(item.thumbnail) ? item.thumbnail : '')}"></label>
            </div>

            <label>Title <span class="hint">shown on the photo, e.g. "Coast - 2025"</span>
                <input type="text" name="title" required maxlength="120" value="${esc(item.title)}"></label>
            <label>Description <span class="hint">optional, shown when someone opens the photo</span>
                <textarea name="description" maxlength="600">${esc(item.description || '')}</textarea></label>
            <label class="check"><input type="checkbox" name="published" ${item.published ? 'checked' : ''}> Show on the website</label>
            ${drawerFoot(isNew ? 'Add to gallery' : 'Save changes', !isNew)}
        `, async form => {
            const fd = new FormData(form);
            const category = fd.get('category');
            const title = String(fd.get('title') || '').trim();
            const row = {
                title,
                description: String(fd.get('description') || '').trim() || null,
                category,
                published: fd.get('published') === 'on'
            };
            const photoFile = form.elements.photoFile.files[0];
            const coverFile = form.elements.coverFile.files[0];
            const oldFiles = [];

            if (category === 'photo') {
                const pasted = String(fd.get('photoUrl') || '').trim();
                if (photoFile) Object.assign(row, await uploadPhoto(photoFile));
                else if (pasted) row.src = pasted;
                else if (!isNew && item.category === 'photo' && item.src) row.src = item.src;
                else throw new Error('Choose a photo or paste a link to one');
                if (row.src !== item.src) oldFiles.push(item.src);
                // Keep the existing small copy while the photo itself is unchanged.
                if (!('thumbnail' in row)) row.thumbnail = (item.category === 'photo' && row.src === item.src) ? (item.thumbnail || null) : null;
                if (item.thumbnail && row.thumbnail !== item.thumbnail) oldFiles.push(item.thumbnail);
            } else {
                const videoFile = form.elements.videoFile && form.elements.videoFile.files[0];
                const videoUrl = String(fd.get('videoUrl') || '').trim();
                const keepVideo = !isNew && item.category === 'video' && isUploaded(item.src);
                if (!videoFile && !keepVideo && !isHttpUrl(videoUrl)) throw new Error('Paste the video link (it should start with https://)');
                const pastedCover = String(fd.get('coverUrl') || '').trim();
                const still = videoFile && !coverFile && !pastedCover ? await videoFrame(videoFile) : null;
                if (coverFile) row.thumbnail = await uploadCover(coverFile);
                else if (pastedCover) row.thumbnail = pastedCover;
                else if (still) row.thumbnail = await storeBlob(still, `${fileSlug(videoFile.name)}-cover`);
                else if (!isNew && item.thumbnail) row.thumbnail = item.thumbnail;
                else throw new Error('Add a cover image so the video has a picture in the gallery');
                if (videoFile) {
                    const btn = form.querySelector('button[type=submit]');
                    const { url } = await s3.upload(videoFile, {
                        name: videoFile.name, type: videoFile.type, folder: 'gallery',
                        onProgress: p => { btn.textContent = `Uploading ${Math.round(p * 100)}%`; }
                    });
                    row.src = url;
                } else {
                    row.src = videoUrl || item.src;
                }
                if (item.category === 'video' && row.src !== item.src) oldFiles.push(item.src);
                if (item.thumbnail && row.thumbnail !== item.thumbnail) oldFiles.push(item.thumbnail);
                if (item.category === 'photo' && item.src) oldFiles.push(item.src);
            }
            if (row.src && !isHttpUrl(row.src)) throw new Error('Links should start with https://');

            if (isNew) {
                row.priority = topPriority();
                check(await sb.from('gallery_items').insert(row));
                toast(`Added "${title}" to the gallery`);
            } else {
                check(await sb.from('gallery_items').update(row).eq('id', item.id));
                toast(`Saved "${title}"`);
            }
            await removeUploaded(oldFiles);
            await loadAll();
        });

        const form = $('#drawer-form');
        const syncType = () => {
            const type = form.querySelector('input[name=category]:checked').value;
            form.querySelectorAll('[data-for]').forEach(el => { el.hidden = el.dataset.for !== type; });
        };
        form.querySelectorAll('input[name=category]').forEach(r => r.addEventListener('change', syncType));
        syncType();
        const preview = (input, img) => input.addEventListener('change', () => {
            const file = input.files[0];
            if (!file) return;
            img.src = URL.createObjectURL(file);
            img.hidden = false;
        });
        preview(form.elements.photoFile, $('#photo-preview'));
        preview(form.elements.coverFile, $('#cover-preview'));

        const del = form.querySelector('[data-drawer-delete]');
        if (del) del.addEventListener('click', async () => {
            if (!confirm(`Delete "${item.title}" from the gallery? This can't be undone.`)) return;
            try {
                check(await sb.from('gallery_items').delete().eq('id', item.id));
                await removeUploaded([item.src, item.thumbnail]);
                closeDrawer();
                toast(`Deleted "${item.title}"`);
                await loadAll();
            } catch (err) {
                fail(err, 'Could not delete');
            }
        });
    }

    async function bulkUpload(files) {
        const photos = Array.from(files).filter(f => f.type.startsWith('image/'));
        if (!photos.length) return;
        const msg = $('#bulk-msg');
        msg.classList.remove('error');
        let priority = topPriority() - (photos.length - 1) * 10;
        let done = 0;
        const problems = [];
        for (const file of photos) {
            msg.textContent = `Uploading ${done + 1} of ${photos.length}…`;
            try {
                const { src, thumbnail } = await uploadPhoto(file);
                check(await sb.from('gallery_items').insert({ title: titleFromFilename(file.name), category: 'photo', src, thumbnail, priority, published: true }));
                priority += 10;
                done++;
            } catch (err) {
                console.error(err);
                problems.push(err.message || file.name);
            }
        }
        msg.textContent = problems.length
            ? `Added ${done} of ${photos.length}. Problems: ${problems.join(' ')}`
            : `Added ${done} photo${done === 1 ? '' : 's'} to the top of the gallery. Click Edit on each to give it a proper title.`;
        msg.classList.toggle('error', problems.length > 0);
        $('#bulk-input').value = '';
        await loadAll();
    }

    // Photos uploaded before small copies existed, and large video covers, can be shrunk in one go.
    function needsSmallCopy(item) {
        if (item.category === 'photo') return !item.thumbnail && Boolean(item.src) && item.src.startsWith(storagePrefix());
        return Boolean(item.thumbnail) && item.thumbnail.startsWith(storagePrefix())
            && /\.(jpe?g|png|webp)$/i.test(item.thumbnail) && !/-(small|cover)\.jpg$/.test(item.thumbnail);
    }

    function renderSmallCopiesButton() {
        const btn = $('#small-copies-btn');
        if (!btn || btn.disabled) return;
        const count = state.gallery.filter(needsSmallCopy).length;
        btn.hidden = count === 0;
        btn.textContent = `Speed up ${count} older photo${count === 1 ? '' : 's'}`;
    }

    async function makeSmallCopies() {
        const btn = $('#small-copies-btn');
        const msg = $('#bulk-msg');
        const todo = state.gallery.filter(needsSmallCopy);
        if (!todo.length) return;
        btn.disabled = true;
        msg.classList.remove('error');
        let done = 0;
        const problems = [];
        for (const item of todo) {
            msg.textContent = `Making small copies: ${done + 1} of ${todo.length}…`;
            const original = item.category === 'photo' ? item.src : item.thumbnail;
            try {
                const res = await fetch(original);
                if (!res.ok) throw new Error(`download failed (${res.status})`);
                const small = await prepareImage(await res.blob(), THUMB_SIDE, THUMB_QUALITY);
                const slug = fileSlug(decodeURIComponent(original.split('/').pop()).replace(/^\d+-[a-z0-9]+-/, ''));
                if (!small.resizable) {
                    // GIF/SVG: nothing to shrink, but mark photos as handled so they aren't offered again.
                    if (item.category === 'photo') check(await sb.from('gallery_items').update({ thumbnail: item.src }).eq('id', item.id));
                } else if (item.category === 'photo') {
                    const thumbnail = await storeBlob(small, `${slug}-small`);
                    check(await sb.from('gallery_items').update({ thumbnail }).eq('id', item.id));
                } else {
                    const thumbnail = await storeBlob(small, `${slug}-cover`);
                    check(await sb.from('gallery_items').update({ thumbnail }).eq('id', item.id));
                    await removeUploaded([item.thumbnail]);
                }
                done++;
            } catch (err) {
                console.error(err);
                problems.push(`"${item.title}": ${err.message || 'failed'}.`);
            }
        }
        msg.textContent = problems.length
            ? `Sped up ${done} of ${todo.length}. Problems: ${problems.join(' ')}`
            : `Done. ${done} photo${done === 1 ? '' : 's'} will now load faster on your homepage.`;
        msg.classList.toggle('error', problems.length > 0);
        btn.disabled = false;
        await loadAll();
    }

    // ================= CLIENTS =================
    function clientName(id) {
        const c = state.clients.find(c => c.id === id);
        return c ? c.name : '';
    }

    function renderClients() {
        const list = $('#client-list');
        if (!state.clients.length) {
            list.innerHTML = '<div class="empty">No clients yet.</div>';
            return;
        }
        list.innerHTML = state.clients.map(c => {
            const count = state.projects.filter(p => p.client_id === c.id).length;
            const contact = [c.email, c.phone].filter(Boolean).map(esc).join(' · ');
            return `<div class="list-row">
                <div class="list-main">
                    <h3>${esc(c.name)}</h3>
                    <p>${contact || 'No contact details'} · ${count} project${count === 1 ? '' : 's'}</p>
                </div>
                <div class="list-actions">
                    <button class="btn btn-small" type="button" data-new-project-for="${esc(c.id)}">+ Project</button>
                    <button class="btn btn-small" type="button" data-edit-client="${esc(c.id)}">Edit</button>
                </div>
            </div>`;
        }).join('');
    }

    function openClientEditor(client) {
        const isNew = !client;
        client = client || { name: '', email: '', phone: '', notes: '' };
        openDrawer(isNew ? 'New client' : 'Edit client', `
            <label>Name <input type="text" name="name" required maxlength="120" value="${esc(client.name)}"></label>
            <div class="row">
                <label>Email <input type="email" name="email" value="${esc(client.email || '')}"></label>
                <label>Phone <input type="tel" name="phone" value="${esc(client.phone || '')}"></label>
            </div>
            <label>Notes <span class="hint">only you can see these</span>
                <textarea name="notes">${esc(client.notes || '')}</textarea></label>
            ${drawerFoot(isNew ? 'Add client' : 'Save changes', !isNew)}
        `, async form => {
            const fd = new FormData(form);
            const row = {
                name: String(fd.get('name')).trim(),
                email: String(fd.get('email') || '').trim() || null,
                phone: String(fd.get('phone') || '').trim() || null,
                notes: String(fd.get('notes') || '').trim() || null
            };
            if (isNew) check(await sb.from('clients').insert(row));
            else check(await sb.from('clients').update(row).eq('id', client.id));
            toast(isNew ? `Added ${row.name}` : `Saved ${row.name}`);
            await loadAll();
        });
        const del = $('#drawer-form [data-drawer-delete]');
        if (del) del.addEventListener('click', async () => {
            if (!confirm(`Delete ${client.name}? Their projects are kept, just without a client attached.`)) return;
            try {
                check(await sb.from('clients').delete().eq('id', client.id));
                closeDrawer();
                toast(`Deleted ${client.name}`);
                await loadAll();
            } catch (err) {
                fail(err, 'Could not delete');
            }
        });
    }

    // ================= PROJECTS =================
    function projectProgress(steps) {
        if (!steps.length) return 0;
        return Math.round(steps.filter(s => s.status === 'completed').length / steps.length * 100);
    }
    function portalLink(code) {
        return `https://ascotphotography.uk/portal/?code=${encodeURIComponent(code)}`;
    }

    function paymentPill(p) {
        if (!p.payment_url) return '';
        return p.paid
            ? ' <span class="status-pill status-paid">Paid</span>'
            : ` <span class="status-pill status-new">Unpaid${p.payment_amount ? ` ${esc(p.payment_amount)}` : ''}</span>`;
    }
    // Before update-5 is run the new project columns don't exist yet.
    function hasUpdate5() {
        return !state.projects.length || 'delivery' in state.projects[0];
    }

    // Before update-6 is run the shoot date/location columns don't exist yet.
    function hasUpdate6() {
        return state.projects.length ? 'job_date' in state.projects[0] : hasUpdate5();
    }
    function shootPill(p) {
        if (!p.job_date) return '';
        const d = new Date(`${p.job_date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
        return ` <span class="status-pill" title="${esc(p.job_location || '')}">Shoot ${esc(d)}</span>`;
    }

    function renderProjects() {
        const list = $('#project-list');
        if (!state.projects.length) {
            list.innerHTML = '<div class="empty">No projects yet.</div>';
            return;
        }
        list.innerHTML = state.projects.map(p => {
            const steps = Array.isArray(p.steps) ? p.steps : [];
            const pct = projectProgress(steps);
            const client = clientName(p.client_id);
            const finished = steps.length > 0 && steps.every(s => s.status === 'completed');
            return `<div class="list-row">
                <div class="list-main">
                    <h3>${esc(p.title)} <span class="code-pill">${esc(p.code)}</span>${isShortCode(p.code) ? ' <span class="status-pill" title="Press Edit, then New code, for a longer one">Short code</span>' : ''}${shootPill(p)}${paymentPill(p)}${Array.isArray(p.delivery) && p.delivery.length ? ` <span class="status-pill">${p.delivery.length} photo${p.delivery.length === 1 ? '' : 's'}</span>` : ''}</h3>
                    <p>${client && client !== p.title ? `${esc(client)} · ` : ''}${esc(p.current_status || 'No status yet')}</p>
                    <div class="progress" title="${pct}% done"><span style="width:${pct}%"></span></div>
                </div>
                <div class="list-actions">
                    ${finished ? '' : `<button class="btn btn-small" type="button" data-advance="${esc(p.id)}" title="Mark the current step done and move on to the next">✓ Next step</button>`}
                    <button class="btn btn-small" type="button" data-copy-link="${esc(p.code)}">Copy client link</button>
                    <button class="btn btn-small" type="button" data-edit-project="${esc(p.id)}">Edit</button>
                </div>
            </div>`;
        }).join('');
    }

    function nextStepState(steps) {
        steps = steps.map(s => ({ ...s }));
        const cur = steps.findIndex(s => s.status === 'current');
        if (cur >= 0) {
            steps[cur].status = 'completed';
            steps[cur].date = todayIso();
        }
        const next = steps.findIndex((s, i) => i > cur && s.status === 'pending');
        if (next >= 0) {
            steps[next].status = 'current';
            steps[next].date = todayIso();
        }
        return steps;
    }
    function headlineFor(steps) {
        const current = steps.find(s => s.status === 'current');
        if (current) return current.title;
        if (steps.length && steps.every(s => s.status === 'completed')) return 'Project complete';
        const done = steps.filter(s => s.status === 'completed');
        return done.length ? done[done.length - 1].title : 'Not started yet';
    }

    async function advanceProject(id) {
        const p = state.projects.find(p => p.id === id);
        if (!p) return;
        const steps = nextStepState(Array.isArray(p.steps) ? p.steps : []);
        const status = headlineFor(steps);
        try {
            check(await sb.from('projects').update({ steps, current_status: status, updated_at: todayIso() }).eq('id', id));
            toast(`${p.title}: now "${status}"`);
            await loadAll();
        } catch (err) {
            fail(err, 'Could not update the project');
        }
    }

    // Eight random characters after the name, so nobody can work a code out. No 0/O or 1/I/L: they're easy to mix up.
    function makeCode(title) {
        const base = (title || 'PROJECT').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'PROJ';
        const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
        const random = Array.from(crypto.getRandomValues(new Uint32Array(8)), n => chars[n % chars.length]).join('');
        return `${base}-${random.slice(0, 4)}-${random.slice(4)}`;
    }
    const isShortCode = code => code.replace(/-/g, '').length < 10;

    function standardSteps() {
        return STANDARD_STEPS.map((s, i) => ({ ...s, status: i === 0 ? 'current' : 'pending', date: i === 0 ? todayIso() : null }));
    }

    // presetDate: a new shoot added from a day in the calendar.
    function openProjectEditor(project, presetClientId, presetDate) {
        const isNew = !project;
        project = project || {
            client_id: presetClientId || null, code: '', title: clientName(presetClientId) || '', current_status: '',
            steps: presetDate ? standardSteps() : [], job_date: presetDate || null
        };
        let steps = (Array.isArray(project.steps) ? project.steps : []).map(s => ({ ...s }));
        const extras = hasUpdate5();
        const shoot = hasUpdate6() && (isNew || 'job_date' in project);
        // The shoot time, and the shoot showing in the portal, come with update-shoot-booking.sql.
        const timed = shoot && (state.projects.length ? 'job_time' in state.projects[0] : Boolean(presetDate));
        const originalDelivery = Array.isArray(project.delivery) ? project.delivery : [];
        let delivery = originalDelivery.map(d => ({ ...d }));
        let uploading = 0;
        const s3Folder = project.id || crypto.randomUUID();
        const newKeys = new Set();   // S3 files uploaded while this drawer is open

        const clientOptions = ['<option value="">No client</option>']
            .concat(state.clients.map(c => `<option value="${esc(c.id)}" ${c.id === project.client_id ? 'selected' : ''}>${esc(c.name)}</option>`))
            .join('');

        openDrawer(presetDate ? 'New shoot' : isNew ? 'New project' : 'Edit project', `
            <label>Client <select name="client_id">${clientOptions}</select></label>
            <label>Project name <span class="hint">e.g. "Wedding photos". Shown under the client's name in the portal</span>
                <input type="text" name="title" required maxlength="120" value="${esc(project.title)}"></label>
            <label>Tracking code <span class="hint">${!isNew && isShortCode(project.code)
                ? 'this one is short: press New code, save, then send the client their new link'
                : 'the client types this into the Client Portal'}</span>
                <div class="row" style="flex-wrap:nowrap">
                    <input type="text" name="code" required maxlength="20" pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*" title="Letters and numbers only" style="text-transform:uppercase;font-family:ui-monospace,monospace" value="${esc(project.code)}">
                    <button type="button" class="btn" id="gen-code" style="flex:0 0 auto">New code</button>
                </div></label>
            <label>Status headline <span class="hint">leave empty to use the current step's title</span>
                <input type="text" name="current_status" maxlength="160" placeholder="Automatic" value="${esc(project.current_status && project.current_status !== headlineFor(steps) ? project.current_status : '')}"></label>

            ${shoot ? `
            <p class="section-label">Shoot</p>
            <div class="row">
                <label>Shoot date <span class="hint">${timed ? "shows in the client's portal" : 'for the weather alert'}</span><input type="date" name="job_date" value="${esc(project.job_date || '')}"></label>
                ${timed ? `<label>Time <span class="hint">shown as you type it</span><input type="text" name="job_time" maxlength="40" placeholder="10:00" value="${esc(project.job_time || '')}"></label>` : ''}
                <label>Postcode or place <span class="hint">${timed ? 'clients only see the area' : 'e.g. SL5 7JX'}</span><input type="text" name="job_location" maxlength="120" placeholder="SL5 7JX" value="${esc(project.job_location || '')}"></label>
            </div>
            <label class="check"><input type="checkbox" name="auto_emails" ${project.auto_emails === false ? '' : 'checked'}> Automatic emails to this client (payment reminders, review request)</label>
            ` : ''}

            <p class="section-label">Progress steps</p>
            <div class="steps" id="steps"></div>
            <div class="row">
                <button type="button" class="btn" id="add-step">+ Add step</button>
                <button type="button" class="btn" id="standard-steps">Use standard steps</button>
            </div>
            ${extras ? `
            <p class="section-label">Payment</p>
            <label>Payment link <span class="hint">paste a Stripe payment link (or any pay page). Leave empty to hide</span>
                <input type="url" name="payment_url" placeholder="https://buy.stripe.com/…" value="${esc(project.payment_url || '')}"></label>
            <div class="row">
                <label>Amount <span class="hint">shown as typed</span><input type="text" name="payment_amount" maxlength="40" placeholder="£150" value="${esc(project.payment_amount || '')}"></label>
                <label>Button text <input type="text" name="payment_label" maxlength="40" placeholder="Pay deposit" value="${esc(project.payment_label || '')}"></label>
            </div>
            <label class="check"><input type="checkbox" name="paid" ${project.paid ? 'checked' : ''}> Paid (the client sees "Paid, thank you" instead of the button)</label>

            <p class="section-label">Delivery gallery</p>
            <p class="muted">${s3.on
                ? "Photos, videos and other files added here show in the client's portal. They're kept private in your S3 bucket, and the client downloads the full-size originals. Anyone with the code can see them."
                : "Photos added here show in the client's portal, where they can view and download each one. Anyone with the code can see them."}</p>
            <div class="delivery-grid" id="delivery-grid"></div>
            <div class="row">
                <label class="btn" style="flex:0 0 auto">${s3.on ? '+ Add files' : '+ Add photos'}<input type="file" id="delivery-input" ${s3.on ? '' : 'accept="image/*"'} multiple hidden></label>
                <span class="muted" id="delivery-msg"></span>
            </div>
            <label>"Download all" link <span class="hint">${s3.on ? 'optional. The portal already has a button that downloads everything above' : 'optional, e.g. a WeTransfer, Google Drive or Dropbox link to the full-size files'}</span>
                <input type="url" name="download_url" placeholder="https://…" value="${esc(project.download_url || '')}"></label>
            ` : '<p class="muted">Run <strong>supabase/update-5-portal-payments-enquiries.sql</strong> in Supabase to add payment links and delivery galleries here.</p>'}
            ${drawerFoot(isNew ? 'Create project' : 'Save changes', !isNew)}
        `, async form => {
            const fd = new FormData(form);
            const code = String(fd.get('code')).trim().toUpperCase();
            const clash = state.projects.find(p => p.code.toUpperCase() === code && p.id !== project.id);
            if (clash) throw new Error(`The code ${code} is already used by "${clash.title}"`);
            const cleanSteps = steps
                .filter(s => (s.title || '').trim())
                .map(s => {
                    const out = { title: s.title.trim(), status: s.status || 'pending', date: s.date || null, description: (s.description || '').trim(), icon: s.icon || 'circle' };
                    if ((s.url || '').trim()) {
                        if (!isHttpUrl(s.url)) throw new Error(`The link on "${out.title}" should start with https://`);
                        out.url = s.url.trim();
                        out.urlLabel = (s.urlLabel || '').trim() || 'View';
                    }
                    return out;
                });
            const row = {
                client_id: fd.get('client_id') || null,
                title: String(fd.get('title')).trim(),
                code,
                current_status: String(fd.get('current_status') || '').trim() || headlineFor(cleanSteps),
                steps: cleanSteps,
                updated_at: todayIso()
            };
            if (extras) {
                if (uploading) throw new Error('Wait for the files to finish uploading');
                for (const field of ['payment_url', 'download_url']) {
                    const v = String(fd.get(field) || '').trim();
                    if (v && !isHttpUrl(v)) throw new Error('Links should start with https://');
                    row[field] = v || null;
                }
                row.payment_amount = String(fd.get('payment_amount') || '').trim() || null;
                row.payment_label = String(fd.get('payment_label') || '').trim() || null;
                row.paid = fd.get('paid') === 'on';
                row.delivery = delivery;
            }
            if (shoot) {
                row.job_date = String(fd.get('job_date') || '') || null;
                if (timed) row.job_time = String(fd.get('job_time') || '').trim() || null;
                row.job_location = String(fd.get('job_location') || '').trim() || null;
                row.auto_emails = fd.get('auto_emails') === 'on';
            }
            if (isNew) check(await sb.from('projects').insert(row));
            else check(await sb.from('projects').update(row).eq('id', project.id));
            if (extras) {
                const kept = new Set(delivery.map(d => d.src));
                await removeUploaded(originalDelivery.filter(d => d.src && !kept.has(d.src)).flatMap(d => [d.src, d.thumb]));
                const keptKeys = new Set(deliveryKeys(delivery));
                drawerDiscard = null;
                await removeS3([...newKeys, ...deliveryKeys(originalDelivery)].filter(k => !keptKeys.has(k)));
            }
            toast(isNew ? `Created ${row.title} (${code})` : `Saved ${row.title}`);
            await loadAll();
        });

        const form = $('#drawer-form');
        const stepsEl = $('#steps');
        if (!project.code) form.elements.code.value = makeCode(project.title);
        $('#gen-code').addEventListener('click', () => { form.elements.code.value = makeCode(form.elements.title.value); });

        function renderSteps() {
            if (!steps.length) {
                stepsEl.innerHTML = '<div class="empty">No steps yet. Add your own, or start from the standard ones.</div>';
                return;
            }
            stepsEl.innerHTML = steps.map((s, i) => `
                <div class="step status-${esc(s.status || 'pending')}" data-i="${i}">
                    <div class="step-top">
                        <span class="step-num">${i + 1}</span>
                        <select data-field="status" aria-label="Step status" style="width:auto">
                            ${Object.entries(STATUS_LABELS).map(([v, l]) => `<option value="${v}" ${s.status === v ? 'selected' : ''}>${l}</option>`).join('')}
                        </select>
                        <span class="spacer"></span>
                        <button type="button" class="icon-btn" data-step-move="-1" aria-label="Move step up" ${i === 0 ? 'disabled' : ''}>↑</button>
                        <button type="button" class="icon-btn" data-step-move="1" aria-label="Move step down" ${i === steps.length - 1 ? 'disabled' : ''}>↓</button>
                        <button type="button" class="icon-btn" data-step-remove aria-label="Remove step">✕</button>
                    </div>
                    <div class="row">
                        <label style="flex:2 1 12rem">Step <input type="text" data-field="title" value="${esc(s.title || '')}" placeholder="e.g. Shoot Completed"></label>
                        <label>Date <input type="date" data-field="date" value="${esc(dateInputValue(s.date))}"></label>
                    </div>
                    <label>Message to the client <textarea data-field="description" rows="2">${esc(s.description || '')}</textarea></label>
                    <div class="row">
                        <label>Icon <select data-field="icon">${ICONS.map(ic => `<option ${s.icon === ic ? 'selected' : ''}>${ic}</option>`).join('')}</select></label>
                        <label style="flex:2 1 12rem">Link <span class="hint">optional, e.g. their gallery</span><input type="url" data-field="url" value="${esc(s.url || '')}" placeholder="https://…"></label>
                    </div>
                    <label>Link button text <input type="text" data-field="urlLabel" value="${esc(s.urlLabel || '')}" placeholder="View Gallery"></label>
                </div>`).join('');
        }

        stepsEl.addEventListener('input', e => {
            const stepEl = e.target.closest('.step');
            const field = e.target.dataset.field;
            if (!stepEl || !field) return;
            const s = steps[Number(stepEl.dataset.i)];
            if (field === 'date') s.date = e.target.value ? `${e.target.value}T12:00:00Z` : null;
            else s[field] = e.target.value;
            if (field === 'status') {
                stepEl.className = `step status-${s.status}`;
                if (s.status !== 'pending' && !s.date) {
                    s.date = todayIso();
                    stepEl.querySelector('[data-field=date]').value = dateInputValue(s.date);
                }
            }
        });
        stepsEl.addEventListener('click', e => {
            const stepEl = e.target.closest('.step');
            if (!stepEl) return;
            const i = Number(stepEl.dataset.i);
            if (e.target.closest('[data-step-remove]')) {
                steps.splice(i, 1);
                renderSteps();
            } else if (e.target.closest('[data-step-move]')) {
                const j = i + Number(e.target.closest('[data-step-move]').dataset.stepMove);
                if (j < 0 || j >= steps.length) return;
                [steps[i], steps[j]] = [steps[j], steps[i]];
                renderSteps();
            }
        });
        $('#add-step').addEventListener('click', () => {
            steps.push({ title: '', status: steps.length ? 'pending' : 'current', date: steps.length ? null : todayIso(), description: '', icon: 'circle' });
            renderSteps();
            const inputs = stepsEl.querySelectorAll('[data-field=title]');
            inputs[inputs.length - 1].focus();
        });
        $('#standard-steps').addEventListener('click', () => {
            if (steps.length && !confirm('Replace the current steps with the standard ones?')) return;
            steps = standardSteps();
            renderSteps();
        });
        renderSteps();

        if (extras) {
            const grid = $('#delivery-grid');
            const msg = $('#delivery-msg');
            const previews = {};   // S3 key of a private small copy -> a link that shows it here
            const tileImage = d => (d.key ? previews[d.thumbKey] : d.thumb || d.src);
            const renderDelivery = () => {
                grid.innerHTML = delivery.length
                    ? delivery.map((d, i) => {
                        const name = esc(d.name || d.title || 'File');
                        const image = tileImage(d);
                        return `<div class="delivery-tile" title="${name}">
                            ${image ? `<img src="${esc(image)}" alt="" loading="lazy">` : `<span class="delivery-name">${name}</span>`}
                            ${d.kind === 'video' ? '<span class="delivery-kind">▶</span>' : ''}
                            <button type="button" class="icon-btn" data-remove-photo="${i}" aria-label="Remove ${name}">✕</button>
                        </div>`;
                    }).join('')
                    : `<div class="empty">${s3.on ? 'No files yet.' : 'No photos yet.'}</div>`;
            };
            s3.viewUrls(delivery.map(d => d.thumbKey).filter(Boolean))
                .then(urls => { Object.assign(previews, urls); renderDelivery(); })
                .catch(err => fail(err, 'Could not load the previews'));
            const drawerOpenFor = drawerSubmit;
            const stillOpen = () => drawerSubmit === drawerOpenFor;
            drawerWarning = () => (uploading ? 'Files are still uploading. Close and lose them?'
                : newKeys.size ? "The files you just uploaded aren't saved. Close and delete them?" : '');
            drawerDiscard = () => { if (newKeys.size) removeS3([...newKeys]); };
            renderDelivery();
            grid.addEventListener('click', e => {
                const rm = e.target.closest('[data-remove-photo]');
                if (!rm) return;
                delivery.splice(Number(rm.dataset.removePhoto), 1);
                renderDelivery();
            });
            $('#delivery-input').addEventListener('change', async e => {
                const files = [...e.target.files];
                e.target.value = '';
                const code = String(form.elements.code.value || 'project').trim() || 'project';
                uploading += files.length;
                let done = 0;
                const problems = [];
                for (const file of files) {
                    const label = `Uploading ${done + 1} of ${files.length}`;
                    msg.textContent = `${label}…`;
                    try {
                        if (s3.on) {
                            const { item, preview } = await uploadDeliveryFile(file, s3Folder, p => { msg.textContent = `${label}: ${Math.round(p * 100)}%`; });
                            const keys = deliveryKeys([item]);
                            // The drawer was closed mid-upload, so nothing will ever point at this file.
                            if (!stillOpen()) return removeS3(keys);
                            keys.forEach(k => newKeys.add(k));
                            if (preview) previews[item.thumbKey] = URL.createObjectURL(preview);
                            delivery.push(item);
                        } else {
                            delivery.push(await uploadDeliveryPhoto(file, code));
                        }
                        renderDelivery();
                    } catch (err) {
                        fail(err, `Could not upload ${file.name}`);
                        if (!stillOpen()) return;
                        problems.push(file.name);
                    }
                    uploading--;
                    done++;
                }
                const added = files.length - problems.length;
                msg.textContent = [
                    added ? `Uploaded ${added} of ${files.length}. Press Save to publish.` : '',
                    problems.length ? `Not uploaded: ${problems.join(', ')}.` : ''
                ].join(' ').trim();
            });
        }

        const del = form.querySelector('[data-drawer-delete]');
        if (del) del.addEventListener('click', async () => {
            const files = originalDelivery.filter(d => d.key);
            const filesNote = files.length ? ` Its ${files.length} delivered file${files.length === 1 ? '' : 's'} will also be deleted from S3, including the originals.` : '';
            if (!confirm(`Delete the project "${project.title}" (${project.code})? The client's tracking code will stop working.${filesNote}`)) return;
            try {
                check(await sb.from('projects').delete().eq('id', project.id));
                await removeS3(deliveryKeys(files));
                closeDrawer();
                toast(`Deleted ${project.title}`);
                await removeUploaded(originalDelivery.flatMap(d => [d.src, d.thumb]));
                await loadAll();
            } catch (err) {
                fail(err, 'Could not delete');
            }
        });
    }

    // ================= ENQUIRIES (website chat) =================
    function renderLeads() {
        const list = $('#lead-list');
        const count = $('#leads-count');
        const fresh = (state.leads || []).filter(l => l.status === 'new').length;
        count.hidden = !fresh;
        count.textContent = fresh;
        $('#chat-usage').textContent = state.usageToday === null ? '' : `Chat messages today: ${state.usageToday}`;
        if (state.leads === null) {
            list.innerHTML = '<div class="empty">Not set up yet. Run <strong>supabase/update-3-chat-leads.sql</strong> in the Supabase SQL Editor (see ADMIN-SETUP.md).</div>';
            return;
        }
        if (!state.leads.length) {
            list.innerHTML = '<div class="empty">No enquiries yet.</div>';
            return;
        }
        const sites = [...new Set(state.leads.map(l => l.site || 'ascotvisuals'))];
        const shown = state.leads.filter(l => leadFilter === 'all' || (l.site || 'ascotvisuals') === leadFilter);
        const filters = sites.length > 1 ? `<div class="lead-filters">${['all', ...sites].map(f =>
            `<button type="button" class="btn btn-small${f === leadFilter ? ' btn-primary' : ''}" data-lead-filter="${esc(f)}">${f === 'all' ? 'All' : esc(SITE_NAMES[f] || f)}</button>`).join('')}</div>` : '';
        list.innerHTML = filters + shown.map(l => {
            const what = [l.service, l.location, l.timing].filter(Boolean).map(esc).join(' · ');
            return `<div class="list-row${l.status === 'closed' ? ' faded' : ''}">
                <div class="list-main">
                    <h3>${esc(l.name)} <span class="status-pill status-${esc(l.status)}">${esc(LEAD_STATUS[l.status] || l.status)}</span> <span class="site-pill site-${esc(l.site || 'ascotvisuals')}">${esc(leadSource(l))}</span></h3>
                    <p><a href="mailto:${esc(l.email)}">${esc(l.email)}</a>${l.phone ? ` · <a href="tel:${esc(l.phone)}">${esc(l.phone)}</a>` : ''} · ${esc(prettyDate(l.created_at))}</p>
                    ${what ? `<p>${what}</p>` : ''}
                    ${['form', 'email', 'booking'].includes(l.channel) && l.details ? `<p class="convo-opener">${esc(l.details.length > 120 ? l.details.slice(0, 120) + '…' : l.details)}</p>` : ''}
                </div>
                <div class="list-actions">
                    ${l.status === 'new' ? `<button class="btn btn-small" type="button" data-lead-replied="${esc(l.id)}">✓ Replied</button>` : ''}
                    <button class="btn btn-small" type="button" data-view-lead="${esc(l.id)}">View</button>
                </div>
            </div>`;
        }).join('');
        document.dispatchEvent(new CustomEvent('admin:leads-rendered'));
    }

    function transcriptHtml(messages, visitorName, botName = 'Chat') {
        return (Array.isArray(messages) ? messages : []).map(m =>
            `<div class="chat-line ${m.role === 'user' ? 'them' : ''}"><span>${m.role === 'user' ? esc(visitorName || 'Visitor') : esc(botName)}</span>${esc(m.content)}</div>`
        ).join('');
    }

    function renderConvos() {
        const list = $('#convo-list');
        if (state.convos === null) {
            list.innerHTML = '<div class="empty">Not set up yet. Run <strong>supabase/update-4-chat-conversations.sql</strong> in the Supabase SQL Editor.</div>';
            return;
        }
        if (!state.convos.length) {
            list.innerHTML = '<div class="empty">No chats yet.</div>';
            return;
        }
        list.innerHTML = state.convos.map(c => {
            const first = (c.transcript || []).find(m => m.role === 'user');
            const opener = first ? first.content : '';
            const when = new Date(c.updated_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
            return `<div class="list-row">
                <div class="list-main">
                    <h3 class="convo-opener">${esc(opener.length > 90 ? opener.slice(0, 90) + '…' : opener)}</h3>
                    <p>${esc(when)} · ${c.message_count} message${c.message_count === 1 ? '' : 's'}${c.has_lead ? ' · <span class="status-pill status-new">Enquiry</span>' : ''}</p>
                </div>
                <div class="list-actions">
                    <button class="btn btn-small" type="button" data-view-convo="${esc(c.id)}">View</button>
                </div>
            </div>`;
        }).join('');
    }

    function openConvoViewer(convo) {
        openDrawer('Chat', `
            <p class="muted">${esc(new Date(convo.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))}${convo.has_lead ? ' · became an enquiry' : ''}</p>
            <div class="chat-transcript tall">${transcriptHtml(convo.transcript)}</div>
            <div class="drawer-foot">
                <button type="button" class="btn btn-danger" data-drawer-delete>Delete</button>
                <span class="spacer"></span>
                <button type="button" class="btn" data-drawer-cancel>Close</button>
            </div>
        `, async () => {});
        $('#drawer-form [data-drawer-delete]').addEventListener('click', async () => {
            if (!confirm('Delete this chat?')) return;
            try {
                check(await sb.from('chat_conversations').delete().eq('id', convo.id));
                closeDrawer();
                toast('Deleted');
                await loadAll();
            } catch (err) {
                fail(err, 'Could not delete');
            }
        });
    }

    async function setLeadStatus(id, status) {
        try {
            check(await sb.from('chat_leads').update({ status }).eq('id', id));
            await loadAll();
        } catch (err) {
            fail(err, 'Could not update');
        }
    }

    function openLeadViewer(lead) {
        const byEmail = lead.channel === 'email';
        const transcript = transcriptHtml(lead.transcript, lead.name, byEmail ? 'Automatic reply' : 'Chat');
        const already = state.clients.some(c => c.email && c.email.toLowerCase() === lead.email.toLowerCase());
        openDrawer('Enquiry', `
            <div class="lead-facts">
                <div><span>From</span>${esc(leadSource(lead))}</div>
                <div><span>Name</span>${esc(lead.name)}</div>
                <div><span>Email</span><a href="mailto:${esc(lead.email)}">${esc(lead.email)}</a></div>
                ${lead.phone ? `<div><span>Phone</span><a href="tel:${esc(lead.phone)}">${esc(lead.phone)}</a></div>` : ''}
                ${lead.service ? `<div><span>Job</span>${esc(lead.service)}</div>` : ''}
                ${lead.location ? `<div><span>Where</span>${esc(lead.location)}</div>` : ''}
                ${lead.timing ? `<div><span>When</span>${esc(lead.timing)}</div>` : ''}
                <div><span>Received</span>${esc(new Date(lead.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))}</div>
            </div>
            ${lead.details ? `<p>${esc(lead.details)}</p>` : ''}
            <label>Status
                <select name="status">${Object.entries(LEAD_STATUS).map(([v, t]) => `<option value="${v}"${v === lead.status ? ' selected' : ''}>${t}</option>`).join('')}</select>
            </label>
            ${already ? '<p class="muted">Already in your clients.</p>' : '<button type="button" class="btn" data-lead-to-client>+ Add to clients</button>'}
            <div class="reply-slot" data-reply-slot></div>
            ${transcript ? `<p class="section-label">${byEmail ? 'The emails' : 'The chat'}</p><div class="chat-transcript">${transcript}</div>` : ''}
            ${drawerFoot('Save', true)}
        `, async form => {
            check(await sb.from('chat_leads').update({ status: new FormData(form).get('status') }).eq('id', lead.id));
            toast('Saved');
            await loadAll();
        });
        const form = $('#drawer-form');
        // AI reply drafts (admin/replies.js) fill this in.
        document.dispatchEvent(new CustomEvent('admin:lead-opened', { detail: { lead, slot: form.querySelector('[data-reply-slot]') } }));
        const toClient = form.querySelector('[data-lead-to-client]');
        if (toClient) toClient.addEventListener('click', async () => {
            toClient.disabled = true;
            try {
                const notes = [`From the ${leadSource(lead)}.`, lead.service && `Job: ${lead.service}`, lead.location && `Where: ${lead.location}`, lead.timing && `When: ${lead.timing}`, lead.details]
                    .filter(Boolean).join('\n');
                check(await sb.from('clients').insert({ name: lead.name, email: lead.email, phone: lead.phone || null, notes }));
                toast(`Added ${lead.name} to clients`);
                toClient.replaceWith(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Added to your clients.' }));
                await loadAll();
            } catch (err) {
                toClient.disabled = false;
                fail(err, 'Could not add client');
            }
        });
        form.querySelector('[data-drawer-delete]').addEventListener('click', async () => {
            if (!confirm(`Delete the enquiry from ${lead.name}?`)) return;
            try {
                check(await sb.from('chat_leads').delete().eq('id', lead.id));
                closeDrawer();
                toast('Deleted');
                await loadAll();
            } catch (err) {
                fail(err, 'Could not delete');
            }
        });
    }

    // ---------- Auth ----------
    async function route(session) {
        if (recovering) return showView('reset');
        if (!session) {
            loadedFor = null;
            return showView('login');
        }
        if (loadedFor === session.user.id) return;
        const { data: ok, error } = await sb.rpc('is_admin');
        if (error || !ok) {
            $('#denied-email').textContent = session.user.email;
            return showView('denied');
        }
        loadedFor = session.user.id;
        showView('app');
        if (window.AdminAutomations && !automationsReady) {
            automationsReady = true;
            window.AdminAutomations.init({ sb, toast, fail, esc, projects: () => state.projects });
        }
        loadAll();
    }

    function wireEvents() {
        $('#login-form').addEventListener('submit', async e => {
            e.preventDefault();
            const msg = $('#login-msg');
            msg.classList.remove('error');
            msg.textContent = 'Logging in…';
            const { error } = await sb.auth.signInWithPassword({ email: $('#login-email').value.trim(), password: $('#login-password').value });
            if (error) {
                msg.textContent = error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message;
                msg.classList.add('error');
            } else {
                msg.textContent = '';
            }
        });
        $('#forgot-btn').addEventListener('click', async () => {
            const email = $('#login-email').value.trim();
            const msg = $('#login-msg');
            if (!email) {
                msg.textContent = 'Type your email above first, then click "Forgot password?" again.';
                return;
            }
            const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: window.location.href.split('#')[0] });
            msg.classList.toggle('error', Boolean(error));
            msg.textContent = error ? error.message : 'Check your email for a link to choose a new password.';
        });
        $('#reset-form').addEventListener('submit', async e => {
            e.preventDefault();
            const msg = $('#reset-msg');
            const { error } = await sb.auth.updateUser({ password: $('#reset-password').value });
            if (error) {
                msg.textContent = error.message;
                msg.classList.add('error');
                return;
            }
            recovering = false;
            history.replaceState(null, '', window.location.pathname);
            toast('Password saved');
            const { data } = await sb.auth.getSession();
            route(data.session);
        });
        document.querySelectorAll('[data-action=logout]').forEach(btn => btn.addEventListener('click', () => sb.auth.signOut()));

        // Tabs
        document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => selectTab(tab.dataset.tab)));

        // Gallery
        $('#add-item-btn').addEventListener('click', () => openItemEditor(null));
        $('#small-copies-btn').addEventListener('click', makeSmallCopies);
        $('#storage-test').addEventListener('click', testStorage);
        $('#bulk-input').addEventListener('change', e => bulkUpload(e.target.files));
        const dz = $('#dropzone');
        ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
        ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
        dz.addEventListener('drop', e => bulkUpload(e.dataTransfer.files));
        $('#gallery-list').addEventListener('click', e => {
            const move = e.target.closest('[data-move]');
            if (move) return moveItem(Number(move.dataset.move), Number(move.dataset.dir));
            const edit = e.target.closest('[data-edit-item]');
            if (edit) openItemEditor(state.gallery.find(it => it.id === edit.dataset.editItem));
        });

        // Clients
        $('#add-client-btn').addEventListener('click', () => openClientEditor(null));
        $('#client-list').addEventListener('click', e => {
            const edit = e.target.closest('[data-edit-client]');
            if (edit) return openClientEditor(state.clients.find(c => c.id === edit.dataset.editClient));
            const np = e.target.closest('[data-new-project-for]');
            if (np) openProjectEditor(null, np.dataset.newProjectFor);
        });

        // Projects
        $('#add-project-btn').addEventListener('click', () => openProjectEditor(null));
        $('#project-list').addEventListener('click', async e => {
            const edit = e.target.closest('[data-edit-project]');
            if (edit) return openProjectEditor(state.projects.find(p => p.id === edit.dataset.editProject));
            const adv = e.target.closest('[data-advance]');
            if (adv) return advanceProject(adv.dataset.advance);
            const copy = e.target.closest('[data-copy-link]');
            if (copy) {
                const link = portalLink(copy.dataset.copyLink);
                try {
                    await navigator.clipboard.writeText(link);
                    toast('Link copied. Send it to your client.');
                } catch (err) {
                    prompt('Copy this link for your client:', link);
                }
            }
        });

        // Enquiries
        $('#lead-list').addEventListener('click', e => {
            const filter = e.target.closest('[data-lead-filter]');
            if (filter) { leadFilter = filter.dataset.leadFilter; return renderLeads(); }
            const view = e.target.closest('[data-view-lead]');
            if (view) return openLeadViewer(state.leads.find(l => l.id === view.dataset.viewLead));
            const done = e.target.closest('[data-lead-replied]');
            if (done) setLeadStatus(done.dataset.leadReplied, 'replied');
        });

        $('#convo-list').addEventListener('click', e => {
            const view = e.target.closest('[data-view-convo]');
            if (view) openConvoViewer(state.convos.find(c => c.id === view.dataset.viewConvo));
        });

        // Drawer
        $('#drawer-close').addEventListener('click', askCloseDrawer);
        $('#drawer-backdrop').addEventListener('click', askCloseDrawer);
        window.addEventListener('beforeunload', e => { if (drawerWarning && drawerWarning()) e.preventDefault(); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawerSubmit) askCloseDrawer(); });
        $('#drawer-form').addEventListener('click', e => { if (e.target.closest('[data-drawer-cancel]')) askCloseDrawer(); });
        $('#drawer-form').addEventListener('submit', e => {
            e.preventDefault();
            if (drawerSubmit) runSave(e.target, () => drawerSubmit(e.target));
        });
    }

    function selectTab(name) {
        document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
        const active = document.querySelector('.tab.active');
        if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        document.querySelectorAll('.tab-panel').forEach(p => { p.hidden = p.id !== `tab-${name}`; });
        try { localStorage.setItem('admin-tab', name); } catch (e) { /* ignore */ }
    }

    // ---------- Start ----------
    function start() {
        if (!window.siteDb || !window.siteDb.enabled()) return showView('setup');
        if (!window.supabase) {
            showView('setup');
            $('#setup-view p').textContent = "The dashboard's login library didn't load. Check your internet connection and refresh.";
            return;
        }
        sb = window.supabase.createClient(window.SITE_CONFIG.supabaseUrl, window.SITE_CONFIG.supabaseAnonKey);
        s3.init(sb);
        wireEvents();
        // Shared with add-on scripts such as admin/replies.js.
        document.dispatchEvent(new CustomEvent('admin:ready', { detail: {
            sb, state, esc, toast, fail, check, openDrawer, closeDrawer, reload: () => loadAll(),
            makeCode, portalLink, standardSteps, headlineFor,
            openProject: id => openProjectEditor(state.projects.find(p => p.id === id)),
            newShoot: day => openProjectEditor(null, null, day),
            openLead: lead => openLeadViewer(state.leads.find(l => l.id === lead.id) || lead)
        } }));
        try {
            const saved = localStorage.getItem('admin-tab');
            if (['gallery', 'projects', 'calendar', 'clients', 'leads', 'automations'].includes(saved)) selectTab(saved);
        } catch (e) { /* ignore */ }
        sb.auth.onAuthStateChange((event, session) => {
            if (event === 'PASSWORD_RECOVERY') {
                recovering = true;
                return showView('reset');
            }
            if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') return;
            // Run outside the auth callback, as Supabase recommends.
            setTimeout(() => route(session), 0);
        });
    }

    start();
})();
