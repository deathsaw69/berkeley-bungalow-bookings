// Signs in to Google with the publishing key, for link.mjs and owner.mjs.
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const key = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
const scope = ['cloud-platform', 'firebase.database', 'userinfo.email'].map(s => 'https://www.googleapis.com/auth/' + s).join(' ');
const part = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
const claim = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: key.client_email, scope, aud: key.token_uri, iat: now, exp: now + 600 })}`;
const assertion = `${claim}.${createSign('RSA-SHA256').update(claim).sign(key.private_key, 'base64url')}`;
const login = await fetch(key.token_uri, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
const { access_token, error_description } = await login.json();
export const problem = access_token ? '' : `Google did not accept the key: ${error_description || login.status}. Generate a new one and save it as the secret again.`;

export const ask = async (url, method = 'GET', body) => {
  const r = await fetch(url, { method, body: body && JSON.stringify(body), headers: { authorization: `Bearer ${access_token}`, 'content-type': 'application/json' } });
  const said = await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, body: said, why: said?.error?.message || said?.error || r.status };
};
// The logs of a public repository are public, so these never name an account.
export const say = (kind, text) => console.log(`::${kind}::${String(text).replace(/\s+/g, ' ')}`);
