const crypto = require('node:crypto');

const AUTH_ORIGIN = 'https://auth.hackclub.com';

function getAuthConfig() {
  const { HACKCLUB_CLIENT_ID, HACKCLUB_CLIENT_SECRET, HACKCLUB_REDIRECT_URI } =
    process.env;

  if (!HACKCLUB_CLIENT_ID || !HACKCLUB_CLIENT_SECRET || !HACKCLUB_REDIRECT_URI) {
    throw new Error('Hack Club Auth environment variables are not configured');
  }

  return {
    clientId: HACKCLUB_CLIENT_ID,
    clientSecret: HACKCLUB_CLIENT_SECRET,
    redirectUri: HACKCLUB_REDIRECT_URI,
  };
}

function createSignedState(secret, next = 'individual') {
  if (next !== 'individual' && next !== 'home' && next !== 'projects') {
    throw new Error('Unsupported Hack Club Auth destination');
  }

  const state = crypto.randomBytes(32).toString('base64url');
  const nonce = crypto.randomBytes(32).toString('base64url');
  const value = Buffer.from(JSON.stringify({ state, nonce, next })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(value).digest('base64url');
  return { state, nonce, cookie: `${value}.${signature}` };
}

function verifySignedState(cookie, expectedState, secret) {
  if (!cookie || !expectedState) return null;

  const [value, signature, ...extra] = cookie.split('.');
  if (!value || !signature || extra.length) return null;

  const expectedSignature = crypto.createHmac('sha256', secret).update(value).digest();
  let actualSignature;
  try {
    actualSignature = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }

  if (
    actualSignature.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (
      payload.state !== expectedState ||
      typeof payload.nonce !== 'string' ||
      (
        payload.next !== undefined &&
        payload.next !== 'individual' &&
        payload.next !== 'home' &&
        payload.next !== 'projects'
      )
    ) {
      return null;
    }
    if (!payload.next) payload.next = 'individual';
    return payload;
  } catch {
    return null;
  }
}

function createSessionCookie(secret, now = Date.now(), name = '') {
  const payload = {
    eligible: true,
    exp: Math.floor(now / 1000) + 12 * 60 * 60,
  };
  if (typeof name === 'string' && name.trim()) payload.name = name.trim().slice(0, 80);
  const value = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(value).digest('base64url');
  return `${value}.${signature}`;
}

function verifySessionCookie(cookie, secret, now = Date.now()) {
  if (!cookie) return null;

  const [value, signature, ...extra] = cookie.split('.');
  if (!value || !signature || extra.length) return null;

  const expectedSignature = crypto.createHmac('sha256', secret).update(value).digest();
  const actualSignature = Buffer.from(signature, 'base64url');
  if (
    actualSignature.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (
      payload.eligible !== true ||
      !Number.isFinite(payload.exp) ||
      payload.exp <= Math.floor(now / 1000) ||
      (payload.name !== undefined &&
        (typeof payload.name !== 'string' || payload.name.length > 80))
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function readCookie(request, name) {
  const cookies = request.headers.cookie || '';
  const entry = cookies.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}

async function verifyIdToken(token, { clientId, nonce }) {
  const segments = token.split('.');
  if (segments.length !== 3) throw new Error('Invalid ID token format');

  const [encodedHeader, encodedPayload, encodedSignature] = segments;
  const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
  const claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    throw new Error('Unsupported ID token signature');
  }

  const discoveryResponse = await fetch(`${AUTH_ORIGIN}/.well-known/openid-configuration`);
  if (!discoveryResponse.ok) throw new Error('Could not load Hack Club Auth configuration');
  const discovery = await discoveryResponse.json();
  if (typeof discovery.jwks_uri !== 'string') throw new Error('Missing JWKS endpoint');

  const keysResponse = await fetch(discovery.jwks_uri);
  if (!keysResponse.ok) throw new Error('Could not load Hack Club Auth signing keys');
  const { keys } = await keysResponse.json();
  const jwk = keys.find((key) => key.kid === header.kid && key.kty === 'RSA');
  if (!jwk) throw new Error('No matching Hack Club Auth signing key');

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const isValid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${encodedHeader}.${encodedPayload}`),
    publicKey,
    Buffer.from(encodedSignature, 'base64url')
  );
  const audienceMatches = Array.isArray(claims.aud)
    ? claims.aud.includes(clientId)
    : claims.aud === clientId;
  const authorizedPartyMatches =
    !Array.isArray(claims.aud) ||
    claims.aud.length <= 1 ||
    claims.azp === clientId;
  const now = Math.floor(Date.now() / 1000);
  const notBeforeIsValid =
    claims.nbf === undefined ||
    (Number.isFinite(claims.nbf) && claims.nbf <= now);

  if (
    !isValid ||
    claims.iss !== AUTH_ORIGIN ||
    !audienceMatches ||
    !authorizedPartyMatches ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= now ||
    !notBeforeIsValid ||
    claims.nonce !== nonce
  ) {
    throw new Error('Hack Club Auth ID token validation failed');
  }

  return claims;
}

module.exports = {
  AUTH_ORIGIN,
  createSessionCookie,
  createSignedState,
  getAuthConfig,
  readCookie,
  verifyIdToken,
  verifySessionCookie,
  verifySignedState,
};
