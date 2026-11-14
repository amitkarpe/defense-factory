// Sign-in to the console (M3 slice 1). The console server asks the bridge, and keeps the session in a cookie that
// this page cannot read. The page only sends what the person typed, or what the browser's passkey signed.
import type { Door } from './door.ts';

export interface SignedIn {
  name: string;
  role: string;
}

export const b64u = (bytes: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
export const fromB64u = (text: string): ArrayBuffer => {
  const plain = text.replaceAll('-', '+').replaceAll('_', '/');
  const bin = atob(plain + '='.repeat((4 - (plain.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
};

/** A passkey belongs to "localhost": a page opened as 127.0.0.1 cannot use one. */
export const passkeyHere = (): boolean =>
  location.hostname === 'localhost' && typeof PublicKeyCredential !== 'undefined';
export const PASSKEY_HOST = 'Passkeys need this page opened as http://localhost:… (not 127.0.0.1).';

export const signInPassword = (door: Door, email: string, password: string) =>
  door.post<SignedIn>('/v1/session/password', { email, password });

export async function signInPasskey(door: Door, name: string): Promise<SignedIn> {
  if (!passkeyHere()) throw new Error(PASSKEY_HOST);
  const c = await door.post<{ challenge: string; rpId: string; credentialIds: string[] }>(
    '/v1/session/challenge',
    { name },
  );
  const credential = (await navigator.credentials.get({
    publicKey: {
      challenge: fromB64u(c.challenge),
      rpId: c.rpId,
      userVerification: 'required',
      timeout: 60_000,
      allowCredentials: c.credentialIds.map((id) => ({ type: 'public-key' as const, id: fromB64u(id) })),
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error('No passkey was chosen.');
  const r = credential.response as AuthenticatorAssertionResponse;
  return door.post<SignedIn>('/v1/session/verify', {
    name,
    challenge: c.challenge,
    credentialId: credential.id,
    clientDataJSON: b64u(r.clientDataJSON),
    authenticatorData: b64u(r.authenticatorData),
    signature: b64u(r.signature),
  });
}

/** A new passkey for `name`, with the one-time code that `node bridge/enrol.ts` printed (the old page's way). */
export async function registerPasskey(door: Door, name: string, code: string): Promise<void> {
  if (!passkeyHere()) throw new Error(PASSKEY_HOST);
  const c = await door.post<{ challenge: string; rpId: string; rpName: string; user: string; name: string }>(
    '/v1/session/enrol-challenge',
    { name, code },
  );
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: fromB64u(c.challenge),
      rp: { id: c.rpId, name: c.rpName },
      timeout: 60_000,
      user: { id: fromB64u(c.user), name: c.name, displayName: c.name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error('No passkey was made.');
  const r = credential.response as AuthenticatorAttestationResponse;
  const key = r.getPublicKey();
  if (!key) throw new Error('This browser cannot give the public key of the passkey.');
  await door.post('/v1/session/register', {
    name,
    code,
    challenge: c.challenge,
    credentialId: credential.id,
    publicKey: b64u(key),
    clientDataJSON: b64u(r.clientDataJSON),
  });
}

export const signOut = (door: Door) => door.post<{ out: true }>('/v1/session/out', {});
