// Sign in to Google Health (F1, F2; Decision 73 §1). The installed-app flow:
// the system browser opens Google's consent, Google sends the browser back to
// 127.0.0.1, PKCE protects the code. Two clients:
//   shared — the owner's project, from the build (KRNL0_HEALTH_CLIENT_ID /
//            _SECRET; a Desktop client's secret is not secret, Google says so)
//   own    — the user's project, from Google's downloaded client JSON.

import { createHash, randomBytes } from 'crypto';
import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import { HEALTH_SCOPES, REQUIRED_SCOPE, scopeKeysOf } from './googleHealth';
import type { HealthScopeKey } from '../../shared/health/types';

declare const __KRNL0_HEALTH_CLIENT__: { id: string; secret: string } | undefined;

export const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export interface HealthClient {
  id: string;
  secret: string;
  /** Desktop ("installed"): any loopback port. Web: only the registered loopback redirect. */
  kind: 'installed' | 'web';
  /** Web clients: the registered loopback redirect (port and path). */
  redirect?: { port: number; path: string };
}

/** The shared client (environment first, then the build). Null when this build has none. */
export function sharedClient(): HealthClient | null {
  const envId = process.env['KRNL0_HEALTH_CLIENT_ID'];
  if (envId) return { id: envId, secret: process.env['KRNL0_HEALTH_CLIENT_SECRET'] ?? '', kind: 'installed' };
  const built = typeof __KRNL0_HEALTH_CLIENT__ !== 'undefined' ? __KRNL0_HEALTH_CLIENT__ : undefined;
  return built && built.id ? { id: built.id, secret: built.secret, kind: 'installed' } : null;
}

/** The loopback port a web client should register (F2 guide). */
export const WEB_REDIRECT = 'http://127.0.0.1:47823/callback';

/**
 * F2 — read Google's downloaded client JSON (`client_secret_….json`).
 * Throws a plain-language error for anything KRNL0 cannot use.
 */
export function parseClientJson(text: string): HealthClient {
  let j: unknown;
  try { j = JSON.parse(text); } catch { throw new Error('That file is not JSON. Download the client again from Google Cloud › Credentials (the download button next to your OAuth client).'); }
  const root = j && typeof j === 'object' ? (j as Record<string, unknown>) : {};
  const kind = root['installed'] ? 'installed' : root['web'] ? 'web' : null;
  if (!kind) throw new Error('This is not an OAuth client file. In Google Cloud › Credentials, create an "OAuth client ID" of type Desktop app and download it.');
  const c = root[kind] as Record<string, unknown>;
  const id = typeof c['client_id'] === 'string' ? c['client_id'] : '';
  const secret = typeof c['client_secret'] === 'string' ? c['client_secret'] : '';
  if (!/\.apps\.googleusercontent\.com$/.test(id)) throw new Error('The file has no Google client ID.');
  if (kind === 'installed') return { id, secret, kind };
  const uris = Array.isArray(c['redirect_uris']) ? (c['redirect_uris'] as unknown[]).filter((u): u is string => typeof u === 'string') : [];
  for (const u of uris) {
    try {
      const url = new URL(u);
      if (url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost') && url.port) {
        return { id, secret, kind, redirect: { port: Number(url.port), path: url.pathname || '/' } };
      }
    } catch { /* skip */ }
  }
  throw new Error(`This is a "Web application" client without a loopback address. Easiest: make a "Desktop app" client instead. Or add ${WEB_REDIRECT} to its Authorized redirect URIs and download it again.`);
}

export interface SignedIn {
  refreshToken: string;
  accessToken?: string;
  expiresAt?: number;
  email?: string;
  scopes: HealthScopeKey[];
}

const b64url = (buf: Buffer) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const SCOPE_STRING = ['openid', 'email', ...Object.values(HEALTH_SCOPES)].join(' ');

/** Opens Google's consent and waits (5 minutes at most) for the browser to come back. */
export async function signIn(
  client: HealthClient,
  openBrowser: (url: string) => Promise<unknown>,
  pages: { ok: string; failed: string },
  fetchFn: typeof fetch = fetch,
): Promise<SignedIn> {
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash('sha256').update(verifier).digest());
  const state = b64url(randomBytes(16));
  const path = client.redirect?.path ?? '/callback';
  let server: Server | null = null;
  try {
    const { code, redirect } = await new Promise<{ code: string; redirect: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Google sign-in took too long. Try again.')), 5 * 60_000);
      server = createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        if (url.pathname !== path) { res.writeHead(404).end(); return; }
        const ok = url.searchParams.get('state') === state && url.searchParams.get('code');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(ok ? pages.ok : pages.failed);
        clearTimeout(timer);
        if (!ok) { reject(new Error(url.searchParams.get('error') === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google sign-in did not finish.')); return; }
        const port = (server!.address() as AddressInfo).port;
        resolve({ code: url.searchParams.get('code')!, redirect: `http://127.0.0.1:${port}${path}` });
      });
      server.on('error', (err) => {
        clearTimeout(timer);
        reject(client.redirect ? new Error(`Port ${client.redirect.port} is busy, so Google cannot send you back. Close what uses it, or use a Desktop app client.`) : err);
      });
      server.listen(client.redirect?.port ?? 0, '127.0.0.1', () => {
        const port = (server!.address() as AddressInfo).port;
        const q = new URLSearchParams({
          client_id: client.id, redirect_uri: `http://127.0.0.1:${port}${path}`, response_type: 'code', scope: SCOPE_STRING,
          code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true',
        });
        openBrowser(`${AUTH_URL}?${q.toString()}`).catch((err) => { clearTimeout(timer); reject(err); });
      });
    });
    const res = await fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: client.id, client_secret: client.secret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier }).toString(),
    });
    const j = await res.json() as { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; scope?: string; error_description?: string };
    if (!res.ok || !j.refresh_token) throw new Error(j.error_description ?? 'Google did not give KRNL0 access.');
    const scopes = scopeKeysOf(j.scope ?? '');
    if (!scopes.includes(REQUIRED_SCOPE)) throw new Error('KRNL0 needs the heart-rate box ("health metrics and measurements"). Connect again and leave it ticked.');
    let email: string | undefined;
    try {
      const payload = JSON.parse(Buffer.from((j.id_token ?? '').split('.')[1] ?? '', 'base64').toString('utf8')) as { email?: string };
      if (payload.email) email = payload.email;
    } catch { /* no email */ }
    return {
      refreshToken: j.refresh_token, scopes,
      ...(email ? { email } : {}),
      ...(j.access_token ? { accessToken: j.access_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 } : {}),
    };
  } finally {
    (server as Server | null)?.close();
  }
}

export class SignInExpired extends Error {}

/** Access tokens from a refresh token (F1). */
export class TokenSource {
  constructor(private readonly client: HealthClient, private refreshToken: string, private access?: { token: string; expiresAt: number }, private readonly fetchFn: typeof fetch = fetch) {}

  async token(force = false): Promise<string> {
    if (!force && this.access && this.access.expiresAt > Date.now() + 60_000) return this.access.token;
    const res = await this.fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.client.id, client_secret: this.client.secret, refresh_token: this.refreshToken, grant_type: 'refresh_token' }).toString(),
    });
    const j = await res.json() as { access_token?: string; expires_in?: number; error?: string };
    if (!res.ok || !j.access_token) {
      if (j.error === 'invalid_grant') throw new SignInExpired('Google sign-in expired: run `krnl health connect` again. (A Google project left in "Testing" ends sign-ins after 7 days; set it to "In production".)');
      throw new Error(`Google answered ${res.status}`);
    }
    this.access = { token: j.access_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
    return j.access_token;
  }
}

/** Revoke a token at Google (disconnect). Failures are ignored: the local copy is deleted anyway. */
export async function revoke(token: string, fetchFn: typeof fetch = fetch): Promise<void> {
  try {
    await fetchFn('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }).toString() });
  } catch { /* offline */ }
}
