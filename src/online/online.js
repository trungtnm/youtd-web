// Online account state: the signed-in (or guest) player and their server profile.
// Runs are played on the server (src/net/play.js), which records their results; the
// profile kept in this browser is only a copy of the server's, shown while offline.

import { Emitter } from '../shared/emitter.js';
import { sanitize } from '../meta/profile.js';
import { api, ApiError, fromBase64 } from './api.js';
import { CATALOG_ID } from '../catalog/index.js';

const CACHE_KEY = 'youtd-reforged-online';  // last known { user, profile }, shown while offline
// Uploads queued by builds that ran the game in the browser. They are sent once more
// while the server still accepts their tickets (7 days after the switch), then dropped.
const OLD_OUTBOX_KEY = 'youtd-reforged-outbox';

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export class Online extends Emitter {
  constructor() {
    super();
    this.status = 'checking'; // checking | online | offline
    this.user = null;
    this.profile = null;      // sanitized server profile
    this.pending = [];
    this.outdated = false;    // the server runs a newer game build than this tab
    const cache = read(CACHE_KEY, null);
    if (cache?.user && cache.profile) { this.user = cache.user; this.profile = sanitize(cache.profile); }
    window.addEventListener('online', () => this.init());
    // Sign-ins finished in another window: the Google popup, or an emailed link opened in a
    // new tab. Both are same-origin pages that post { type: 'signin', result }.
    try {
      this.authChannel = new BroadcastChannel('youtd-auth');
      this.authChannel.onmessage = (e) => this.signedInElsewhere(e.data);
    } catch { /* no BroadcastChannel: the redirect flow still signs in */ }
  }

  async signedInElsewhere(msg) {
    if (msg?.type !== 'signin' || typeof msg.result !== 'string') return;
    if (msg.result !== 'error') await this.init();
    this.emit('signin', msg.result);
  }

  // True when the account can be used right now.
  get ready() { return this.status === 'online' && !!this.user; }
  // True when runs can start: a tab left open across a deploy shows an older catalog
  // than the server plays and has to reload first.
  get canStartRuns() { return this.ready && !this.outdated; }
  // A signed-in account that has not chosen its display name yet.
  get needsName() { return this.ready && !this.user.guest && !this.user.named; }

  async init() {
    this.status = 'checking';
    this.emit('change');
    try {
      let me = await api('/me');
      if (!me.user) me = await api('/auth/guest', { method: 'POST' });
      this.setMe(me);
      this.status = 'online';
      await this.refreshProfile();
    } catch {
      this.status = 'offline';
    }
    this.emit('change');
    if (this.status === 'online') this.flushOldOutbox();
  }

  async flushOldOutbox() {
    const box = read(OLD_OUTBOX_KEY, []);
    if (!Array.isArray(box) || !box.length) return;
    const keep = [];
    for (const e of box) {
      if (!e || typeof e.body !== 'string') continue;
      try {
        await api('/runs/submit', { method: 'POST', raw: fromBase64(e.body), contentType: 'application/gzip', timeout: 30_000 });
      } catch (err) {
        // Network trouble and server errors keep the entry for the next visit.
        if (!(err instanceof ApiError) || err.status === 0 || err.status === 429 || err.status >= 500) keep.push(e);
      }
    }
    if (keep.length) write(OLD_OUTBOX_KEY, keep); else try { localStorage.removeItem(OLD_OUTBOX_KEY); } catch { /* storage unavailable */ }
    this.refreshProfile().catch(() => {});
  }

  setMe(me) {
    this.user = me.user;
    this.outdated = typeof me.catalog === 'string' && me.catalog !== CATALOG_ID;
  }

  async refreshProfile() {
    const data = await api('/profile');
    this.profile = sanitize(data.profile);
    this.pending = Array.isArray(data.pending) ? data.pending : [];
    write(CACHE_KEY, { user: this.user, profile: this.profile });
    this.emit('profile', this.profile);
    return this.profile;
  }

  // ---------------------------------------------------------------- account

  // Opens Google sign-in in a popup centred on the game; the game keeps running. Falls back
  // to a full-page redirect when the browser blocks popups. Returns true for the popup.
  signInGoogle() {
    const w = 480, h = 640;
    const left = Math.round(Math.max(0, window.screenX + (window.outerWidth - w) / 2));
    const top = Math.round(Math.max(0, window.screenY + (window.outerHeight - h) / 2));
    const popup = window.open('/api/auth/google?popup=1', 'youtd-google', `popup,width=${w},height=${h},left=${left},top=${top}`);
    if (!popup) { window.location.href = '/api/auth/google'; return false; }
    popup.focus();
    return true;
  }

  async emailLink(email) { return api('/auth/email', { method: 'POST', body: { email } }); }

  async signOut() {
    await api('/auth/logout', { method: 'POST' });
    try { localStorage.removeItem(CACHE_KEY); } catch { /* storage unavailable */ }
    this.user = null; this.profile = null;
    await this.init();
  }

  async updateProfile(changes) {
    const data = await api('/profile', { method: 'PUT', body: changes });
    if (data.user) this.user = data.user;
    this.profile = sanitize(data.profile);
    write(CACHE_KEY, { user: this.user, profile: this.profile });
    this.emit('profile', this.profile);
    this.emit('change');
    return this.profile;
  }

  sessions() { return api('/sessions'); }
  revokeSession(id) { return api(`/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  exportAccount() { return api('/account/export'); }

  async deleteAccount() {
    await api('/account', { method: 'DELETE', body: { confirm: 'DELETE' } });
    try { localStorage.removeItem(CACHE_KEY); localStorage.removeItem(OLD_OUTBOX_KEY); } catch { /* storage unavailable */ }
    this.user = null; this.profile = null;
    await this.init();
  }

  // Server settings the page shows: { contact }.
  config() { return api('/config'); }

  leaderboard(key) { return api(`/leaderboard?key=${encodeURIComponent(key)}`); }
  weekly() { return api('/leaderboard/weekly'); }
}
