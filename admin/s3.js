// Dylan Alcoy dashboard: file storage in the S3 bucket. The s3-files function (Siipy/aap repo)
// checks the login and hands back a short-lived link; the browser then sends the file straight
// to S3, so big originals and videos never pass through Supabase. No AWS keys are in this file.
(function () {
    'use strict';

    let sb = null;
    let info = { configured: false };

    async function call(body, timeout) {
        const { data } = await sb.auth.getSession();
        const c = window.SITE_CONFIG;
        const res = await fetch(`${c.supabaseUrl.replace(/\/$/, '')}/functions/v1/s3-files`, {
            method: 'POST',
            headers: {
                apikey: c.supabaseAnonKey,
                Authorization: `Bearer ${data.session ? data.session.access_token : ''}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(body),
            signal: timeout ? AbortSignal.timeout(timeout) : undefined
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) {
            const err = new Error(out.error || `File storage answered with an error (${res.status})`);
            err.status = res.status;
            throw err;
        }
        return out;
    }

    // fetch() can't report upload progress, so this uses XMLHttpRequest.
    function put(url, blob, type, onProgress) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('PUT', url);
            xhr.setRequestHeader('Content-Type', type);
            xhr.setRequestHeader('Cache-Control', 'max-age=31536000');
            xhr.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) return resolve();
                const err = new Error(`S3 refused the file (${xhr.status}). Check the S3 keys, bucket name and region.`);
                err.status = xhr.status;
                reject(err);
            };
            xhr.onerror = () => reject(new Error("The file didn't reach S3. Check your internet, and that the bucket allows this website (CORS)."));
            xhr.send(blob);
        });
    }

    // A dropped connection or a busy server is worth another go; a refusal isn't.
    async function withRetry(fn) {
        for (let attempt = 1; ; attempt++) {
            try {
                return await fn();
            } catch (err) {
                if (attempt === 3 || (err.status >= 400 && err.status < 500)) throw err;
                await new Promise(resolve => setTimeout(resolve, attempt * 2000));
            }
        }
    }

    // folder is 'gallery' (public) or 'clients' (private, with a project id).
    async function upload(blob, { name, type, folder, project, onProgress }) {
        const link = await withRetry(() => call({ action: 'upload', folder, project, name, size: blob.size }));
        await withRetry(() => put(link.uploadUrl, blob, type || 'application/octet-stream', onProgress));
        return { key: link.key, url: link.publicUrl };
    }

    async function remove(keys) {
        if (!keys.length) return;
        const { failed } = await call({ action: 'remove', keys });
        if (failed.length) throw new Error(`${failed.length} file${failed.length === 1 ? '' : 's'} could not be deleted from S3`);
    }

    // Uploads a tiny file to each folder and checks who can open it.
    async function test() {
        const blob = new Blob(['Connection test. Safe to delete.'], { type: 'text/plain' });
        const opens = url => fetch(url, { cache: 'no-store' }).then(r => r.ok, () => false);
        const keys = [];
        let problem = null;
        try {
            const pub = await upload(blob, { name: 'connection-test.txt', type: blob.type, folder: 'gallery' });
            keys.push(pub.key);
            if (!await opens(pub.url)) throw new Error("Uploading works, but visitors can't see files in the gallery folder. Check the bucket policy.");
            const priv = await upload(blob, { name: 'connection-test.txt', type: blob.type, folder: 'clients', project: 'connection-test' });
            keys.push(priv.key);
            if (await opens(info.publicBase + priv.key)) throw new Error("Don't deliver to clients yet: anyone can open files in the clients folder. The bucket policy should only make gallery/ public.");
            const { urls } = await call({ action: 'view', keys: [priv.key] });
            if (!await opens(urls[priv.key])) throw new Error("Private client links don't open. Check the key's permissions.");
        } catch (err) {
            problem = err;
        }
        await remove(keys).catch(err => { problem = problem || err; });
        if (problem) throw problem;
    }

    window.AdminS3 = {
        init(client) { sb = client; },
        // Asks once per visit; keeps asking on each reload of the data while S3 isn't connected.
        async refresh() {
            if (info.configured) return;
            try {
                info = await call({ action: 'status' }, 6000);
            } catch (err) {
                // 404: the function isn't deployed yet, which is the same as not set up.
                info = { configured: false, error: err.status === 404 ? null : err };
            }
        },
        get info() { return info; },
        get on() { return info.configured; },
        owns: url => Boolean(info.configured && url && url.startsWith(`${info.publicBase}gallery/`)),
        keyOf: url => url.slice(info.publicBase.length),
        viewUrls: async keys => (keys.length ? (await call({ action: 'view', keys })).urls : {}),
        upload,
        remove,
        test
    };
})();
