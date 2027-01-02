// Automatic emails for the Dylan Alcoy dashboard:
//   1. unpaid invoice reminders at 3, 7 and 14 days
//   2. a Google review request a few days after a project is finished and paid
//   3. a weather + airspace alert to Dylan 48 hours before a shoot
// Runs every morning from a Supabase scheduled job (see supabase/update-6-automations.sql),
// and from the "Automations" tab in /admin (preview, run now, send a test email).
//
// Paste this whole file into Supabase > Edge Functions > Deploy a new function > Via Editor,
// name it  admin-automations , deploy, then turn OFF "Verify JWT" in its settings.
// (Redeploying from the editor turns Verify JWT back on, so check it again after every redeploy.)
//
// Secrets (Supabase > Edge Functions > Secrets), shared with the enquiry-reply function:
//   RESEND_API_KEY  required to send email (resend.com, free tier)
//   EMAIL_FROM      required, e.g.  Dylan Alcoy <hello@dylanalcoy.com>  (domain verified in Resend)

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const EMAIL_FROM = Deno.env.get('EMAIL_FROM') ?? '';
const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
const TIME_ZONE = 'Europe/London';
const INVOICE_STAGES = [3, 7, 14];       // days after the payment link was added
const REVIEW_MAX_AGE_DAYS = 60;          // never ask old clients when the switch is first turned on
const WORK_HOURS = [7, 19];              // hours of the shoot day the weather check looks at

// Server key. Prefer the new-style secret key; the legacy service_role key stops working
// once legacy API keys are turned off.
function serverKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    const key = keys.default ?? Object.values(keys)[0];
    if (typeof key === 'string' && key) return key;
  } catch { /* fall back below */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}
const SERVICE_KEY = serverKey();

const ALLOWED_ORIGINS = [
  'https://dylanalcoy.com',
  'https://www.dylanalcoy.com',
  'https://siipy.github.io',
];

// ---------------- helpers ----------------
function cors(origin: string | null): Record<string, string> {
  const ok = origin && (ALLOWED_ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  return {
    'Access-Control-Allow-Origin': ok ? origin! : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info, x-run-key',
    Vary: 'Origin',
  };
}
function json(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

async function db(path: string, init: RequestInit = {}, prefer = 'return=representation') {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, 'Content-Type': 'application/json', Prefer: prefer };
  if (SERVICE_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`Database ${res.status}: ${text.slice(0, 300)}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}

function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
function londonDate(offsetDays = 0): string {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}
function prettyDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}
function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}
function firstName(name: string | null | undefined): string {
  const first = String(name ?? '').trim().split(/[\s,\-–]+/)[0];
  return first || 'there';
}
// The Client Portal lives on the ascotvisuals site. Old dylanalcoy.com/track.html links forward there.
const PORTAL_URL = 'https://ascotphotography.uk/portal/';
function portalLink(code: string): string {
  return `${PORTAL_URL}?code=${encodeURIComponent(code)}`;
}
function isEmail(v: unknown): v is string {
  return typeof v === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim());
}

// A plain, friendly email: paragraphs plus an optional button.
function emailHtml(paragraphs: string[], button?: { url: string; label: string }, footer?: string): string {
  const ps = paragraphs.map((p) => `<p style="margin:0 0 16px">${p}</p>`).join('');
  const btn = button
    ? `<p style="margin:8px 0 24px"><a href="${esc(button.url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">${esc(button.label)}</a></p>`
    : '';
  const foot = footer ? `<p style="margin:24px 0 0;color:#888;font-size:13px">${footer}</p>` : '';
  return `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#222;max-width:560px">${ps}${btn}${foot}</div>`;
}
function htmlToText(html: string): string {
  return html.replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, (_m, url: string, label: string) => (label === url ? url : `${label}: ${url}`)).replace(/<\/p>/g, '\n\n').replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
}

async function sendEmail(to: string, subject: string, html: string, replyTo?: string | null) {
  if (!RESEND_API_KEY) throw new Error('RESEND_API_KEY secret is missing');
  if (!EMAIL_FROM) throw new Error('EMAIL_FROM secret is missing');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: EMAIL_FROM, to: [to], subject, html, text: htmlToText(html),
      ...(isEmail(replyTo) ? { reply_to: replyTo.trim() } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

// ---------------- types ----------------
type Settings = {
  invoice_reminders_on: boolean; review_requests_on: boolean; weather_alerts_on: boolean;
  google_review_url: string | null; review_delay_days: number; alert_email: string | null;
  wind_limit_mph: number; gust_limit_mph: number; rain_chance_limit: number; weather_only_bad: boolean;
};
type Project = {
  id: string; code: string; title: string; paid: boolean; payment_url: string | null; payment_amount: string | null;
  payment_requested_at: string | null; paid_at: string | null; delivered_at: string | null;
  job_date: string | null; job_location: string | null; auto_emails: boolean;
  clients: { name: string | null; email: string | null } | null;
};
type Planned = {
  kind: 'invoice_reminder' | 'review_request' | 'weather_alert';
  project: Project; ref: string; to: string | null; subject: string; html: string; replyTo?: string | null;
  skip?: string; // reason this one can't be sent
  info?: string; // extra detail kept in the log
};
type Result = { kind: string; project: string; code: string; ref: string; to: string | null; subject: string; status: string; detail?: string };

// ---------------- 1. invoice reminders ----------------
function planInvoices(projects: Project[], s: Settings, reminded: Set<string>): Planned[] {
  const out: Planned[] = [];
  for (const p of projects) {
    if (p.paid || !p.payment_url || !p.payment_requested_at || !p.auto_emails) continue;
    const days = daysSince(p.payment_requested_at);
    const stage = [...INVOICE_STAGES].reverse().find((d) => days >= d);
    if (!stage) continue;
    const name = firstName(p.clients?.name);
    const amount = p.payment_amount ? ` of ${esc(p.payment_amount)}` : '';
    const lines: Record<number, { subject: string; intro: string }> = {
      3: { subject: `Payment reminder: ${p.title}`, intro: `Just a friendly reminder that the payment${amount} for <strong>${esc(p.title)}</strong> is still open.` },
      7: { subject: `Quick follow-up on payment: ${p.title}`, intro: `I'm following up on the payment${amount} for <strong>${esc(p.title)}</strong>, which I don't think has come through yet.` },
      14: { subject: `Final reminder: payment for ${p.title}`, intro: `This is my last automatic reminder about the payment${amount} for <strong>${esc(p.title)}</strong>.` },
    };
    // Someone who hasn't had a reminder yet (say these were only just switched on) gets the friendly one first.
    const l = lines[reminded.has(p.id) ? stage : INVOICE_STAGES[0]];
    out.push({
      kind: 'invoice_reminder', project: p, ref: `${stage}d:${p.payment_requested_at.slice(0, 10)}`,
      to: p.clients?.email ?? null, subject: l.subject, replyTo: s.alert_email,
      html: emailHtml(
        [`Hi ${esc(name)},`, l.intro, 'You can pay securely by card using the button below. If you\'ve already paid, thank you, and please ignore this email. If anything is wrong with the invoice, just reply and let me know.'],
        { url: p.payment_url, label: `Pay${p.payment_amount ? ` ${p.payment_amount}` : ' now'}` },
        `You can also follow your project at <a href="${esc(portalLink(p.code))}">${esc(portalLink(p.code))}</a>.<br>Thanks,<br>Dylan`,
      ),
      skip: isEmail(p.clients?.email) ? undefined : 'the client has no email address',
    });
  }
  return out;
}

// ---------------- 2. review requests ----------------
function planReviews(projects: Project[], s: Settings): Planned[] {
  const out: Planned[] = [];
  for (const p of projects) {
    if (!p.delivered_at || !p.auto_emails) continue;
    if (p.payment_url && !p.paid) continue;                         // wait until paid
    const ready = [p.delivered_at, p.paid && p.paid_at ? p.paid_at : null].filter(Boolean).sort().pop()!;
    const days = daysSince(ready);
    if (days < (s.review_delay_days ?? 3) || days > REVIEW_MAX_AGE_DAYS) continue;
    const name = firstName(p.clients?.name);
    out.push({
      kind: 'review_request', project: p, ref: 'once', to: p.clients?.email ?? null, replyTo: s.alert_email,
      subject: `Thank you, ${name === 'there' ? 'and a small favour' : `${name}, and a small favour`}`,
      html: emailHtml(
        [`Hi ${esc(name)},`, `Thanks again for choosing me for <strong>${esc(p.title)}</strong>. I hope you're enjoying the photos.`,
          'If you were happy with how it went, a short Google review would really help me. It only takes a minute, and it\'s how most new clients find me.'],
        s.google_review_url ? { url: s.google_review_url, label: 'Leave a review' } : undefined,
        'Thanks so much,<br>Dylan',
      ),
      skip: !s.google_review_url ? 'no Google review link set yet' : (isEmail(p.clients?.email) ? undefined : 'the client has no email address'),
    });
  }
  return out;
}

// ---------------- 3. weather + airspace ----------------
// Everything here is free for business use and needs no account or key:
//   postcodes.io   finds the place
//   MET Norway     wind, rain and sky, the same forecast clients see in their portal
//   DWD            gusts and the chance of rain, which MET Norway doesn't forecast for the UK. DWD is the
//                  German weather service. It covers stations all over the UK, and brightsky.dev serves it
const MPH_PER_MS = 2.23694;
const MPH_PER_KMH = 0.621371;
const HAZARDS = ['thunder', 'fog', 'snow', 'sleet'];   // looked for in the forecasts' own words, e.g. "lightsnowshowers_day"
const NOT_TOWNS = /^(kent|wales|scotland)$/i;          // also the names of tiny places somewhere else entirely
const mph = Math.ceil;                                 // rounded up, so a speed over your limit never reads as equal to it

async function getJson(from: string, url: string) {
  let r: Response;
  try {
    r = await fetch(url, {
      headers: { 'User-Agent': 'ascotvisuals-alerts/1.0 https://ascotphotography.uk' },   // MET Norway blocks programs that don't say whose they are
      signal: AbortSignal.timeout(15_000),                                                  // a stuck service mustn't hold up the other emails
    });
  } catch {
    throw new Error(`${from} didn't answer`);
  }
  if (r.status === 404) return null;                   // no such postcode, or no weather station nearby
  if (!r.ok) throw new Error(`${from} answered ${r.status}`);
  return await r.json();
}

type NamedPlace = { name_1: string; name_2: string | null; county_unitary: string | null; district_borough: string | null; latitude: number; longitude: number };
async function geocode(place: string): Promise<{ lat: number; lon: number; label: string } | null> {
  const text = place.trim();
  const ask = async (path: string) => (await getJson('postcodes.io', `https://api.postcodes.io/${path}`))?.result;

  // Coordinates, the way Google Maps copies them.
  const point = /^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/.exec(text);
  if (point) return { lat: Number(point[1]), lon: Number(point[2]), label: text };

  // A postcode anywhere in the address, or just the first half of one at the end.
  const whole = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i.exec(text);
  const half = whole?.[1] ?? /\b([A-Z]{1,2}\d[A-Z\d]?)$/i.exec(text)?.[1];
  const spot = (whole && await ask(`postcodes/${whole[1]}${whole[2]}`)) || (half && await ask(`outcodes/${half}`));
  if (spot?.latitude) return { lat: spot.latitude, lon: spot.longitude, label: spot.postcode ?? spot.outcode };

  // The last part of the address that's a town or village. If a few share the name, the one nearest Ascot.
  const plain = (name: string | null) => (name ?? '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  const fromAscot = (p: NamedPlace) => Math.hypot(p.latitude - 51.41, (p.longitude + 0.68) * 0.62);
  for (const part of text.split(/[,\n]/).map((t) => t.trim()).reverse()) {
    if (!plain(part) || NOT_TOWNS.test(part)) continue;
    const found: NamedPlace[] = (await ask(`places?limit=100&q=${encodeURIComponent(part)}`)) ?? [];
    const same = found.filter((p) => plain(p.name_1) === plain(part) || plain(p.name_2) === plain(part));
    const town = same.sort((a, b) => fromAscot(a) - fromAscot(b))[0];
    if (town) {
      const name = plain(town.name_1) === plain(part) ? town.name_1 : town.name_2;
      return { lat: town.latitude, lon: town.longitude, label: [name, town.county_unitary ?? town.district_borough].filter(Boolean).join(', ') };
    }
  }
  return null;
}

async function metNorway(lat: number, lon: number, date: string) {
  const data = await getJson('MET Norway', `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`);
  const f = { wind: -1, windHour: '', rainMm: 0, hazards: {} as Record<string, string> };
  for (const entry of data?.properties?.timeseries ?? []) {
    const time = new Date(entry.time);
    const clock = time.toLocaleTimeString('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' });
    const hour = Number(clock.slice(0, 2));
    if (time.toLocaleDateString('en-CA', { timeZone: TIME_ZONE }) !== date || hour < WORK_HOURS[0] || hour > WORK_HOURS[1]) continue;
    const wind = entry.data.instant.details.wind_speed * MPH_PER_MS;
    if (wind > f.wind) { f.wind = wind; f.windHour = clock; }
    const next = entry.data.next_1_hours ?? entry.data.next_6_hours;
    if (!next || hour === WORK_HOURS[1]) continue;     // rain after the last hour doesn't matter
    f.rainMm += next.details?.precipitation_amount ?? 0;
    for (const h of HAZARDS) if (next.summary.symbol_code.includes(h)) f.hazards[h] ??= clock;
  }
  return f.wind < 0 ? null : f;
}

async function germanService(lat: number, lon: number, date: string) {
  const oClock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
  // Each entry covers the time before it, so the first one wanted is an hour into the day.
  const data = await getJson('DWD', `https://api.brightsky.dev/weather?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}` +
    `&date=${date}T${oClock(WORK_HOURS[0] + 1)}&last_date=${date}T${oClock(WORK_HOURS[1])}&tz=${encodeURIComponent(TIME_ZONE)}`);
  if (!data?.weather?.length) return null;
  const f = {
    wind: 0, windHour: '', rainMm: 0, hazards: {} as Record<string, string>, station: '',
    gust: null as number | null, gustHour: '', rainChance: null as number | null, rainHours: '',
  };
  for (const w of data.weather) {
    const clock = w.timestamp.slice(11, 16);
    const wind = (w.wind_speed ?? 0) * MPH_PER_KMH;
    if (wind > f.wind) { f.wind = wind; f.windHour = clock; }
    const gust = w.wind_gust_speed === null ? -1 : w.wind_gust_speed * MPH_PER_KMH;
    if (gust > (f.gust ?? -1)) { f.gust = gust; f.gustHour = clock; }
    f.rainMm += w.precipitation ?? 0;
    for (const h of HAZARDS) if (w.condition?.includes(h)) f.hazards[h] ??= clock;
    // UK stations give the chance of rain for six hours at a time. Some have it hour by hour too.
    const sixHours = w.precipitation_probability_6h !== null;
    const chance = sixHours ? w.precipitation_probability_6h : w.precipitation_probability;
    if (chance !== null && chance > (f.rainChance ?? -1)) {
      f.rainChance = chance;
      f.rainHours = `between ${oClock(Number(clock.slice(0, 2)) - (sixHours ? 6 : 1))} and ${clock}`;
    }
  }
  const { station_name, distance } = data.sources[0];
  const name = station_name.toLowerCase().replace(/(^|[^a-z'])[a-z]/g, (c: string) => c.toUpperCase());
  const miles = Math.round(distance / 1609);
  f.station = `${name} (${miles > 1 ? `${miles} miles` : 'about a mile'} away)`;
  return f;
}

type Forecast = {
  wind: number; windHour: string; rainMm: number; hazards: Record<string, string>;
  gust: number | null; gustHour: string; rainChance: number | null; rainHours: string; source: string;
};
// If one service is down the other fills in, except that only DWD has gusts and the chance of rain.
async function forecast(lat: number, lon: number, date: string): Promise<Forecast> {
  const failed: string[] = [];
  const orNull = <T>(answer: Promise<T>) => answer.catch((e: Error) => { failed.push(e.message); return null; });
  const [met, dwd] = await Promise.all([orNull(metNorway(lat, lon, date)), orNull(germanService(lat, lon, date))]);
  const main = met ?? dwd;
  if (!main) throw new Error(failed.join(', ') || 'nothing for that day yet');
  if (failed.length) console.warn(failed.join(', '));
  const f: Forecast = {
    wind: main.wind, windHour: main.windHour, rainMm: main.rainMm, hazards: main.hazards,
    gust: dwd?.gust ?? null, gustHour: dwd?.gustHour ?? '', rainChance: dwd?.rainChance ?? null, rainHours: dwd?.rainHours ?? '',
    source: [
      met && 'Wind and rain: MET Norway.',
      dwd && `${met ? 'Gusts and chance of rain' : 'Forecast'}: DWD, the German weather service, for ${dwd.station}.`,
    ].filter(Boolean).join(' '),
  };
  // The two can disagree, but a gust is never less than the wind.
  if (f.gust !== null && f.gust < f.wind) { f.gust = f.wind; f.gustHour = f.windHour; }
  return f;
}

// The Met Office names each forecast page after its geohash, a short code for a spot on the map.
function metOfficeLink(lat: number, lon: number): string {
  const lats = [-90, 90], lons = [-180, 180];
  let code = '', bits = 0;
  for (let i = 0; i < 45; i++) {
    const [range, value] = i % 2 ? [lats, lat] : [lons, lon];
    const middle = (range[0] + range[1]) / 2;
    const upper = value >= middle;
    range[upper ? 0 : 1] = middle;
    bits = bits * 2 + (upper ? 1 : 0);
    if (i % 5 === 4) { code += '0123456789bcdefghjkmnpqrstuvwxyz'[bits]; bits = 0; }
  }
  return `https://weather.metoffice.gov.uk/forecast/${code}`;
}

async function planWeather(projects: Project[], s: Settings): Promise<Planned[]> {
  const out: Planned[] = [];
  const soon = [londonDate(1), londonDate(2)];   // 48 hours ahead; tomorrow too, in case a run was missed
  for (const p of projects) {
    if (!p.job_date || !soon.includes(p.job_date)) continue;
    const base = { kind: 'weather_alert' as const, project: p, ref: p.job_date, to: s.alert_email, replyTo: null };
    if (!p.job_location?.trim()) {
      out.push({ ...base, subject: `Weather check: ${p.title}`, html: '', skip: 'no shoot location (postcode) on the project' });
      continue;
    }
    let place, f;
    try {
      place = await geocode(p.job_location);
      f = place ? await forecast(place.lat, place.lon, p.job_date) : null;
    } catch (e) {
      out.push({ ...base, subject: `Weather check: ${p.title}`, html: '', skip: `forecast failed: ${(e as Error).message}` });
      continue;
    }
    if (!place || !f) {
      out.push({ ...base, subject: `Weather check: ${p.title}`, html: '', skip: `couldn't find "${p.job_location}" on the map. Use a postcode, or coordinates from Google Maps` });
      continue;
    }
    const problems: string[] = [];
    if (f.wind > s.wind_limit_mph) problems.push(`wind up to <strong>${mph(f.wind)} mph</strong> around ${f.windHour} (your limit ${s.wind_limit_mph})`);
    if (f.gust !== null && f.gust > s.gust_limit_mph) problems.push(`gusts up to <strong>${mph(f.gust)} mph</strong> around ${f.gustHour} (your limit ${s.gust_limit_mph})`);
    if (f.rainChance !== null && f.rainChance >= s.rain_chance_limit) problems.push(`<strong>${f.rainChance}% chance of rain</strong> ${f.rainHours} (your limit ${s.rain_chance_limit}%)`);
    if (f.rainChance === null && f.rainMm >= 1) problems.push(`<strong>${f.rainMm.toFixed(1)} mm of rain</strong>`);
    for (const [hazard, clock] of Object.entries(f.hazards)) problems.push(`<strong>${hazard}</strong> around ${clock}`);
    const bad = problems.length > 0;
    const noGusts = f.gust === null;
    const lat = place.lat.toFixed(5), lon = place.lon.toFixed(5);
    const when = prettyDate(p.job_date);
    const gusts = f.gust === null ? 'no gust forecast this time' : `gusts ${mph(f.gust)} mph`;
    const rain = f.rainChance === null ? `${f.rainMm.toFixed(1)} mm of rain` : `${f.rainChance}% max chance of rain (${f.rainMm.toFixed(1)} mm)`;
    const summary = `Wind up to ${mph(f.wind)} mph, ${gusts}, ${rain}, ${WORK_HOURS[0]}:00 to ${WORK_HOURS[1]}:00.`;
    const verdict = [
      bad ? `Watch out for:<br>• ${problems.join('<br>• ')}` : '',
      noGusts ? `There's no gust forecast this time${bad ? '' : ', but the rest is inside your limits'}. Check the gusts on the Met Office page below before you fly.` : '',
    ].filter(Boolean);
    out.push({
      ...base,
      subject: bad ? `⚠ Weather warning for ${p.title} on ${when}` : `${noGusts ? 'Check the gusts' : 'Forecast OK'} for ${p.title} on ${when}`,
      html: emailHtml(
        [
          `<strong>${esc(p.title)}</strong> (${esc(p.code)}) on <strong>${esc(when)}</strong> at ${esc(place.label)}.`,
          ...(verdict.length ? verdict : ['Everything is inside your limits.']),
          esc(summary),
          `<strong>Airspace:</strong> check the location on <a href="https://dronesafetymap.com/">Drone Safety Map</a> or the Drone Assist app. ` +
            `Coordinates to paste: <strong>${lat}, ${lon}</strong> · <a href="https://www.google.com/maps/search/?api=1&query=${lat},${lon}">Open in Google Maps</a>`,
          `<a href="${metOfficeLink(place.lat, place.lon)}">See the Met Office's hour-by-hour forecast</a>`,
        ],
        undefined,
        `${esc(f.source)}<br>Sent automatically by your dashboard. Turn it off in Automations.`,
      ),
      info: summary,
      skip: !isEmail(s.alert_email) ? 'no alert email set in Automations'
        : (!bad && !noGusts && s.weather_only_bad ? `forecast OK, not emailed: ${summary}` : undefined),
    });
  }
  return out;
}

// ---------------- run ----------------
async function run(opts: { dryRun: boolean; only?: string[] }): Promise<{ results: Result[]; settings: Settings }> {
  const [settings] = await db('automation_settings?id=eq.1&select=*');
  if (!settings) throw new Error('Settings missing. Run supabase/update-6-automations.sql');
  const s = settings as Settings;
  const want = (k: string, on: boolean) => (opts.only ? opts.only.includes(k) : on);

  const projects: Project[] = await db(
    'projects?select=id,code,title,paid,payment_url,payment_amount,payment_requested_at,paid_at,delivered_at,job_date,job_location,auto_emails,clients(name,email)',
  );

  // What has already gone out, so nothing is sent twice.
  const logged: { kind: string; project_id: string; ref: string; status: string; detail: string | null }[] =
    await db('automation_log?status=in.(sent,skipped)&project_id=not.is.null&select=kind,project_id,ref,status,detail');
  const sent = logged.filter((r) => r.status === 'sent');
  const done = new Set(sent.map((r) => `${r.kind}|${r.project_id}|${r.ref}`));
  const noted = new Set(logged.filter((r) => r.status === 'skipped').map((r) => `${r.kind}|${r.project_id}|${r.ref}|${r.detail}`));
  const reminded = new Set(sent.filter((r) => r.kind === 'invoice_reminder').map((r) => r.project_id));

  const planned: Planned[] = [];
  if (want('invoice_reminder', s.invoice_reminders_on)) planned.push(...planInvoices(projects, s, reminded));
  if (want('review_request', s.review_requests_on)) planned.push(...planReviews(projects, s));
  if (want('weather_alert', s.weather_alerts_on)) planned.push(...await planWeather(projects, s));

  const results: Result[] = [];
  for (const item of planned) {
    const key = `${item.kind}|${item.project.id}|${item.ref}`;
    const base = { kind: item.kind, project: item.project.title, code: item.project.code, ref: item.ref, to: item.to, subject: item.subject };
    if (done.has(key)) continue;
    if (item.skip) {
      results.push({ ...base, status: 'skipped', detail: item.skip });
      // Note it in the log once, so the dashboard shows why someone wasn't emailed.
      if (!opts.dryRun && !noted.has(`${key}|${item.skip}`)) {
        await db('automation_log', {
          method: 'POST',
          body: JSON.stringify({ kind: item.kind, project_id: item.project.id, ref: item.ref, to_email: item.to, subject: item.subject, status: 'skipped', detail: item.skip }),
        }, 'return=minimal');
      }
      continue;
    }
    if (opts.dryRun) {
      results.push({ ...base, status: 'would send', detail: item.info });
      continue;
    }
    // Claim the slot first; the unique index stops a double send if two runs overlap.
    let logId: string;
    try {
      const [row] = await db('automation_log', {
        method: 'POST',
        body: JSON.stringify({ kind: item.kind, project_id: item.project.id, ref: item.ref, to_email: item.to, subject: item.subject, status: 'sent', detail: item.info ?? null }),
      });
      logId = row.id;
    } catch (e) {
      if ((e as { status?: number }).status === 409) continue;
      throw e;
    }
    try {
      await sendEmail(item.to!, item.subject, item.html, item.replyTo);
      results.push({ ...base, status: 'sent', detail: item.info });
    } catch (e) {
      const detail = (e as Error).message;
      await db(`automation_log?id=eq.${logId}`, { method: 'PATCH', body: JSON.stringify({ status: 'failed', detail }) }, 'return=minimal');
      results.push({ ...base, status: 'failed', detail });
    }
  }
  return { results, settings: s };
}

// ---------------- who is calling ----------------
async function isCron(req: Request): Promise<boolean> {
  const key = req.headers.get('x-run-key');
  if (!key) return false;
  const [row] = await db('automation_private?id=eq.1&select=run_key');
  return Boolean(row?.run_key) && row.run_key === key;
}
async function adminEmail(req: Request): Promise<string | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token || !token.startsWith('eyJ')) return null;           // publishable/anon keys aren't logins
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const email = String((await r.json())?.email ?? '').toLowerCase();
  if (!email) return null;
  const rows = await db(`admins?select=email&email=ilike.${encodeURIComponent(email)}`);
  return rows?.some((r: { email: string }) => r.email.toLowerCase() === email) ? email : null;
}

Deno.serve(async (req) => {
  const headers = cors(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405, headers);
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: 'Server key missing' }, 500, headers);

  let body: { action?: string; dryRun?: boolean; only?: string[] } = {};
  try { body = await req.json(); } catch { /* empty body is fine */ }

  try {
    if (await isCron(req)) {
      const { results } = await run({ dryRun: false });
      console.log(JSON.stringify({ ran: 'cron', results }));
      return json({ results }, 200, headers);
    }

    const admin = await adminEmail(req);
    if (!admin) return json({ error: 'Not allowed' }, 401, headers);

    if (body.action === 'test') {
      const [s] = await db('automation_settings?id=eq.1&select=alert_email');
      const to = isEmail(s?.alert_email) ? s.alert_email : admin;
      await sendEmail(to, 'Test email from your dashboard', emailHtml(
        ['This is a test from the Automations tab.', 'If you can read this, Resend and your sending address are set up correctly, and clients will receive reminders from this address.'],
      ));
      await db('automation_log', { method: 'POST', body: JSON.stringify({ kind: 'test', to_email: to, subject: 'Test email', status: 'sent', ref: new Date().toISOString() }) }, 'return=minimal');
      return json({ ok: true, to }, 200, headers);
    }

    const allowed = ['invoice_reminder', 'review_request', 'weather_alert'];
    const only = Array.isArray(body.only) ? body.only.filter((k) => allowed.includes(k)) : undefined;
    const { results } = await run({ dryRun: body.action !== 'run', only });
    return json({ results, dryRun: body.action !== 'run' }, 200, headers);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500, headers);
  }
});
