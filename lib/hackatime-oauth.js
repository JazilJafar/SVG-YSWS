const crypto = require('node:crypto');

const HACKATIME_ORIGIN = 'https://hackatime.hackclub.com';
const HACKATIME_STATE_COOKIE = 'hackatime_oauth_state';
const HACKATIME_TOKEN_COOKIE = 'hackatime_access';
const STATE_TTL_SECONDS = 600;
const MAX_TOKEN_TTL_SECONDS = 12 * 60 * 60;

function getHackatimeConfig() {
  const { HACKATIME_CLIENT_ID, HACKATIME_CLIENT_SECRET, HACKATIME_REDIRECT_URI } =
    process.env;

  if (!HACKATIME_CLIENT_ID || !HACKATIME_CLIENT_SECRET || !HACKATIME_REDIRECT_URI) {
    const error = new Error('Hackatime OAuth environment variables are not configured');
    error.code = 'HACKATIME_NOT_CONFIGURED';
    throw error;
  }

  return {
    clientId: HACKATIME_CLIENT_ID,
    clientSecret: HACKATIME_CLIENT_SECRET,
    redirectUri: HACKATIME_REDIRECT_URI,
  };
}

function createHackatimeState(secret, draftId, now = Date.now()) {
  const state = crypto.randomBytes(32).toString('base64url');
  const payload = {
    state,
    exp: Math.floor(now / 1000) + STATE_TTL_SECONDS,
  };
  if (draftId) payload.draftId = draftId;

  const value = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(value).digest('base64url');
  return { state, cookie: `${value}.${signature}` };
}

function verifyHackatimeState(cookie, expectedState, secret, now = Date.now()) {
  if (!cookie || !expectedState) return null;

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
      payload.state !== expectedState ||
      !Number.isFinite(payload.exp) ||
      payload.exp <= Math.floor(now / 1000) ||
      (payload.draftId !== undefined &&
        (typeof payload.draftId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(payload.draftId)))
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function tokenEncryptionKey(secret) {
  return crypto.createHash('sha256').update(`svg-ysws-hackatime:${secret}`).digest();
}

function encryptHackatimeToken(tokenSet, secret, now = Date.now()) {
  if (!tokenSet || typeof tokenSet.access_token !== 'string' || !tokenSet.access_token) {
    throw new Error('Hackatime did not return an access token');
  }

  let expiresIn = MAX_TOKEN_TTL_SECONDS;
  if (tokenSet.expires_in !== undefined) {
    expiresIn = Math.floor(Number(tokenSet.expires_in));
    if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new Error('Hackatime returned an invalid token expiry');
    }
    expiresIn = Math.min(expiresIn, MAX_TOKEN_TTL_SECONDS);
  }

  const payload = Buffer.from(JSON.stringify({
    accessToken: tokenSet.access_token,
    expiresAt: now + expiresIn * 1000,
  }));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', tokenEncryptionKey(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    value: [
      iv.toString('base64url'),
      tag.toString('base64url'),
      ciphertext.toString('base64url'),
    ].join('.'),
    maxAge: expiresIn,
  };
}

function decryptHackatimeToken(cookie, secret, now = Date.now()) {
  if (!cookie) return null;
  const [encodedIv, encodedTag, encodedCiphertext, ...extra] = cookie.split('.');
  if (!encodedIv || !encodedTag || !encodedCiphertext || extra.length) return null;

  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      tokenEncryptionKey(secret),
      Buffer.from(encodedIv, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
    const payload = JSON.parse(Buffer.concat([
      decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
      decipher.final(),
    ]).toString('utf8'));
    if (
      typeof payload.accessToken !== 'string' ||
      !payload.accessToken ||
      !Number.isFinite(payload.expiresAt) ||
      payload.expiresAt <= now
    ) {
      return null;
    }
    return payload.accessToken;
  } catch {
    return null;
  }
}

function hackatimeStateCookie(value, maxAge = STATE_TTL_SECONDS) {
  return `${HACKATIME_STATE_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/api/hackatime/callback; Max-Age=${maxAge}`;
}

function hackatimeTokenCookie(value, maxAge) {
  return `${HACKATIME_TOKEN_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/api/hackatime; Max-Age=${maxAge}`;
}

function clearHackatimeStateCookie() {
  return hackatimeStateCookie('', 0);
}

function clearHackatimeTokenCookie() {
  return hackatimeTokenCookie('', 0);
}

module.exports = {
  HACKATIME_ORIGIN,
  HACKATIME_STATE_COOKIE,
  HACKATIME_TOKEN_COOKIE,
  clearHackatimeStateCookie,
  clearHackatimeTokenCookie,
  createHackatimeState,
  decryptHackatimeToken,
  encryptHackatimeToken,
  getHackatimeConfig,
  hackatimeStateCookie,
  hackatimeTokenCookie,
  verifyHackatimeState,
};
