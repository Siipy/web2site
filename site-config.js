// Connection details for the admin dashboard's database (Supabase).
// Paste these from Supabase > Project Settings > API Keys (see ADMIN-SETUP.md).
// The publishable ("anon public") key is meant to be public: the database's security rules
// decide what visitors can see, so it is safe to have in this file.
// While these are empty, the site keeps using the built-in gallery list and tracking.json.
window.SITE_CONFIG = {
    supabaseUrl: '',      // e.g. 'https://abcdefghijklm.supabase.co'
    supabaseAnonKey: ''   // the publishable key (starts sb_publishable_) or the legacy "anon public" key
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
        return res.json();
    }
};
