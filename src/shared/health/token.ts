// Google's token refresh (Decision 76), pure: a fetch is handed in. The
// desktop's sign-in (main/health/oauth.ts) and the server's syncer (Decision
// 77 phase C, through engine/health.mjs) both use it.

export const TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** The client a refresh token belongs to (only what a refresh needs). */
export interface TokenClient { id: string; secret: string }

export class SignInExpired extends Error {}

/** Access tokens from a refresh token (F1). */
export class TokenSource {
  constructor(private readonly client: TokenClient, private refreshToken: string, private access?: { token: string; expiresAt: number }, private readonly fetchFn: typeof fetch = fetch) {}

  async token(force = false): Promise<string> {
    if (!force && this.access && this.access.expiresAt > Date.now() + 60_000) return this.access.token;
    const res = await this.fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.client.id, client_secret: this.client.secret, refresh_token: this.refreshToken, grant_type: 'refresh_token' }).toString(),
    });
    const j = await res.json() as { access_token?: string; expires_in?: number; error?: string };
    if (!res.ok || !j.access_token) {
      if (j.error === 'invalid_grant') throw new SignInExpired('Google sign-in expired: run `krnl health connect` again. (An older Google project left in "Testing" ends sign-ins after 7 days; `krnl health setup` makes a Personal one that does not.)');
      throw new Error(`Google answered ${res.status}`);
    }
    this.access = { token: j.access_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
    return j.access_token;
  }
}

