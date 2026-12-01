// Connection details for the admin dashboard's database (Supabase).
// Paste these from Supabase > Project Settings > API Keys (see ADMIN-SETUP.md).
// The publishable ("anon public") key is meant to be public: the database's security rules
// decide what visitors can see, so it is safe to have in this file.
// While these are empty, the site keeps using the built-in gallery list and tracking.json.
window.SITE_CONFIG = {
    supabaseUrl: 'https://heeucijwwrmswehrhhyi.supabase.co',
    supabaseAnonKey: 'sb_publishable_gZzhCQRqSJFPXVeTNf9WBA_c4Sjsh9Q'
};

window.siteDb = {
    enabled() {
        const c = window.SITE_CONFIG || {};
        return Boolean(c.supabaseUrl && c.supabaseAnonKey);
    },
    async request(path, options = {}) {
        const c = window.SITE_CONFIG;
        const res = await fetch(`${c.supabaseUrl.replace(/\/$/, '')}/rest/v1/${path}`, {
            ...options,
            headers: {
                apikey: c.supabaseAnonKey,
                'Content-Type': 'application/json',
                ...(options.headers || {})
            }
        });
        if (!res.ok) throw new Error(`Database request failed (${res.status})`);
        const text = await res.text();
        return text ? JSON.parse(text) : null;
    }
};
