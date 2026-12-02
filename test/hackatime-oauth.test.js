const assert = require('node:assert/strict');
const test = require('node:test');
const { createSessionCookie } = require('../lib/hackclub-auth');
const connectHackatime = require('../api/hackatime/connect');
const hackatimeCallback = require('../api/hackatime/callback');
const {
  decryptHackatimeToken,
  encryptHackatimeToken,
  verifyHackatimeState,
} = require('../lib/hackatime-oauth');

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    redirect(statusCode, location) {
      this.statusCode = statusCode;
      this.location = location;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
  };
}

function configureAuth(context) {
  const originalEnv = {
    HACKCLUB_CLIENT_ID: process.env.HACKCLUB_CLIENT_ID,
    HACKCLUB_CLIENT_SECRET: process.env.HACKCLUB_CLIENT_SECRET,
    HACKCLUB_REDIRECT_URI: process.env.HACKCLUB_REDIRECT_URI,
    HACKATIME_CLIENT_ID: process.env.HACKATIME_CLIENT_ID,
    HACKATIME_CLIENT_SECRET: process.env.HACKATIME_CLIENT_SECRET,
    HACKATIME_REDIRECT_URI: process.env.HACKATIME_REDIRECT_URI,
  };
  process.env.HACKCLUB_CLIENT_ID = 'hackatime-test-client';
  process.env.HACKCLUB_CLIENT_SECRET = 'hackatime-test-secret';
  process.env.HACKCLUB_REDIRECT_URI = 'https://example.test/api/auth/callback';
  process.env.HACKATIME_CLIENT_ID = 'hackatime-oauth-client';
  process.env.HACKATIME_CLIENT_SECRET = 'hackatime-oauth-secret';
  process.env.HACKATIME_REDIRECT_URI = 'https://example.test/api/hackatime/callback';
  context.after(() => {
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
}

test('Hackatime access tokens are encrypted and expire', () => {
  const secret = 'test-hackatime-secret';
  const now = 1_000_000;
  const token = encryptHackatimeToken(
    { access_token: 'sensitive-token', expires_in: 60 },
    secret,
    now
  );

  assert.equal(decryptHackatimeToken(token.value, secret, now + 59_000), 'sensitive-token');
  assert.equal(decryptHackatimeToken(token.value, secret, now + 60_000), null);
  assert.doesNotMatch(token.value, /sensitive-token/);
  assert.equal(decryptHackatimeToken(`${token.value}tampered`, secret, now), null);
});

test('Hackatime OAuth links with read-only scope and returns to the saved draft', async (context) => {
  configureAuth(context);
  const originalFetch = global.fetch;
  let tokenRequest;
  global.fetch = async (url, options) => {
    assert.equal(url, 'https://hackatime.hackclub.com/oauth/token');
    tokenRequest = options;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        access_token: 'linked-access-token',
        token_type: 'Bearer',
        expires_in: 3600,
      }),
    };
  };
  context.after(() => {
    global.fetch = originalFetch;
  });

  const session = createSessionCookie(process.env.HACKCLUB_CLIENT_SECRET);
  const connectResponse = createResponse();
  connectHackatime(
    {
      method: 'GET',
      headers: { cookie: `hca_session=${session}` },
      query: { draft: 'draft-42' },
    },
    connectResponse
  );

  assert.equal(connectResponse.statusCode, 302);
  const authorizeUrl = new URL(connectResponse.location);
  assert.equal(authorizeUrl.origin, 'https://hackatime.hackclub.com');
  assert.equal(authorizeUrl.pathname, '/oauth/authorize');
  assert.equal(authorizeUrl.searchParams.get('scope'), 'read');
  assert.equal(
    authorizeUrl.searchParams.get('redirect_uri'),
    process.env.HACKATIME_REDIRECT_URI
  );

  const stateCookie = connectResponse.headers['Set-Cookie'].split(';')[0];
  const callbackResponse = createResponse();
  await hackatimeCallback(
    {
      method: 'GET',
      headers: { cookie: `hca_session=${session}; ${stateCookie}` },
      query: {
        state: authorizeUrl.searchParams.get('state'),
        code: 'authorization-code',
      },
    },
    callbackResponse
  );

  assert.equal(callbackResponse.statusCode, 302);
  assert.match(callbackResponse.location, /hackatime=linked/);
  assert.match(callbackResponse.location, /draft=draft-42/);
  assert.equal(tokenRequest.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.equal(new URLSearchParams(tokenRequest.body).get('code'), 'authorization-code');
  assert.ok(Array.isArray(callbackResponse.headers['Set-Cookie']));

  const encryptedToken = callbackResponse.headers['Set-Cookie']
    .find((cookie) => cookie.startsWith('hackatime_access='))
    .split(';')[0]
    .slice('hackatime_access='.length);
  assert.equal(
    decryptHackatimeToken(encryptedToken, process.env.HACKATIME_CLIENT_SECRET),
    'linked-access-token'
  );
  assert.equal(
    verifyHackatimeState(stateCookie.split('=')[1], 'wrong-state', 'hackatime-oauth-secret'),
    null
  );
});
