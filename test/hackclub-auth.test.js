const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const test = require('node:test');
const {
  createSessionCookie,
  createSignedState,
  verifyIdToken,
  verifySessionCookie,
  verifySignedState,
} = require('../lib/hackclub-auth');
const authLogin = require('../api/auth/login');
const authCallback = require('../api/auth/callback');
const authSession = require('../api/auth/session');
const protectedHome = require('../api/home');

test('the signed-in dashboard invites users to the SVG YSWS Slack channel', () => {
  const dashboard = fs.readFileSync(require.resolve('../home.html'), 'utf8');

  assert.match(dashboard, /https:\/\/hackclub\.enterprise\.slack\.com\/archives\/C0CL2GAQVU5/);
  assert.match(dashboard, /Join the Slack channel/);
});

test('signed OAuth state is accepted only for its matching state value', () => {
  const secret = 'test-secret';
  const authState = createSignedState(secret, 'home');
  const projectState = createSignedState(secret, 'projects');

  assert.equal(
    verifySignedState(authState.cookie, authState.state, secret).nonce,
    authState.nonce
  );
  assert.equal(verifySignedState(authState.cookie, authState.state, secret).next, 'home');
  assert.equal(verifySignedState(projectState.cookie, projectState.state, secret).next, 'projects');
  assert.equal(verifySignedState(authState.cookie, 'wrong-state', secret), null);
  assert.equal(verifySignedState(authState.cookie, authState.state, 'wrong-secret'), null);
});

test('login signs the requested project-section destination', (context) => {
  const originalEnv = {
    HACKCLUB_CLIENT_ID: process.env.HACKCLUB_CLIENT_ID,
    HACKCLUB_CLIENT_SECRET: process.env.HACKCLUB_CLIENT_SECRET,
    HACKCLUB_REDIRECT_URI: process.env.HACKCLUB_REDIRECT_URI,
  };
  process.env.HACKCLUB_CLIENT_ID = 'login-client';
  process.env.HACKCLUB_CLIENT_SECRET = 'login-secret';
  process.env.HACKCLUB_REDIRECT_URI = 'https://example.test/api/auth/callback';
  context.after(() => {
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const response = {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    redirect(status, location) {
      this.statusCode = status;
      this.location = location;
      return this;
    },
  };
  authLogin({ method: 'GET', query: { next: 'projects' } }, response);

  const authorizationUrl = new URL(response.location);
  const cookie = response.headers['Set-Cookie'].split(';')[0]
    .slice('hc_oauth_state='.length);
  const state = verifySignedState(
    cookie,
    authorizationUrl.searchParams.get('state'),
    process.env.HACKCLUB_CLIENT_SECRET
  );
  assert.equal(response.statusCode, 302);
  assert.equal(state.next, 'projects');
});

test('eligible sessions are signed and expire after twelve hours', () => {
  const secret = 'session-secret';
  const startedAt = 1_000_000;
  const cookie = createSessionCookie(secret, startedAt);

  assert.equal(verifySessionCookie(cookie, secret, startedAt + 43_199_000).eligible, true);
  assert.equal(verifySessionCookie(cookie, secret, startedAt + 43_200_000), null);
  assert.equal(verifySessionCookie(cookie, 'wrong-secret', startedAt + 1_000), null);
});

test('session endpoint only accepts a valid eligibility cookie', (context) => {
  const originalEnv = {
    HACKCLUB_CLIENT_ID: process.env.HACKCLUB_CLIENT_ID,
    HACKCLUB_CLIENT_SECRET: process.env.HACKCLUB_CLIENT_SECRET,
    HACKCLUB_REDIRECT_URI: process.env.HACKCLUB_REDIRECT_URI,
  };
  process.env.HACKCLUB_CLIENT_ID = 'session-client';
  process.env.HACKCLUB_CLIENT_SECRET = 'session-secret';
  process.env.HACKCLUB_REDIRECT_URI = 'https://example.test/api/auth/callback';
  context.after(() => {
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const invoke = (cookie = '') => {
    const response = {
      setHeader() {},
      status(statusCode) {
        this.statusCode = statusCode;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    authSession({ method: 'GET', headers: { cookie } }, response);
    return response;
  };

  assert.equal(invoke().statusCode, 401);
  const session = createSessionCookie(process.env.HACKCLUB_CLIENT_SECRET);
  const validResponse = invoke(`hca_session=${session}`);
  assert.equal(validResponse.statusCode, 200);
  assert.deepEqual(validResponse.body, { eligible: true });
});

test('the dashboard route serves static content only with a valid eligibility session', (context) => {
  const originalEnv = {
    HACKCLUB_CLIENT_ID: process.env.HACKCLUB_CLIENT_ID,
    HACKCLUB_CLIENT_SECRET: process.env.HACKCLUB_CLIENT_SECRET,
    HACKCLUB_REDIRECT_URI: process.env.HACKCLUB_REDIRECT_URI,
  };
  process.env.HACKCLUB_CLIENT_ID = 'dashboard-client';
  process.env.HACKCLUB_CLIENT_SECRET = 'dashboard-secret';
  process.env.HACKCLUB_REDIRECT_URI = 'https://example.test/api/auth/callback';
  context.after(() => {
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const invoke = (cookie = '') => {
    const response = {
      headers: {},
      setHeader(name, value) {
        this.headers[name] = value;
      },
      redirect(status, location) {
        this.statusCode = status;
        this.location = location;
        return this;
      },
      status(statusCode) {
        this.statusCode = statusCode;
        return this;
      },
      send(body) {
        this.body = body;
        return this;
      },
    };
    protectedHome({ method: 'GET', headers: { cookie } }, response);
    return response;
  };

  const blockedResponse = invoke();
  assert.equal(blockedResponse.statusCode, 302);
  assert.equal(blockedResponse.location, '/?auth=required');
  assert.equal(blockedResponse.body, undefined);

  const session = createSessionCookie(process.env.HACKCLUB_CLIENT_SECRET);
  const allowedResponse = invoke(`hca_session=${session}`);
  assert.equal(allowedResponse.statusCode, 200);
  assert.match(allowedResponse.body, /make something in <span class="svg-word">SVG<\/span>/);
  assert.doesNotMatch(allowedResponse.body, /Club dashboard|Your club's SVG space|Small SVG YSWS logo/);
  assert.match(allowedResponse.body, /src="\.\/reward\.png"/);
  assert.match(allowedResponse.body, /src="\.\/smolhaj\.jpg"/);
  assert.match(allowedResponse.body, /src="\.\/hosting\.jpg"/);
  assert.match(allowedResponse.body, /src="\.\/stickers\.webp"/);
  assert.equal(allowedResponse.headers['Cache-Control'], 'no-store');
});

test('ID token signature, audience, expiry, and nonce are validated', async (context) => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = publicKey.export({ format: 'jwk' });
  jwk.kid = 'test-key';
  const originalFetch = global.fetch;
  global.fetch = async (url) => ({
    ok: true,
    json: async () => url.endsWith('.well-known/openid-configuration')
      ? { jwks_uri: 'https://auth.hackclub.com/test-keys' }
      : { keys: [jwk] },
  });
  context.after(() => {
    global.fetch = originalFetch;
  });

  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: jwk.kid })).toString('base64url');
  const claims = {
    iss: 'https://auth.hackclub.com',
    aud: 'test-client',
    exp: Math.floor(Date.now() / 1000) + 60,
    nonce: 'test-nonce',
    ysws_eligible: true,
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const input = `${header}.${payload}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url');
  const token = `${input}.${signature}`;

  assert.deepEqual(
    await verifyIdToken(token, { clientId: 'test-client', nonce: 'test-nonce' }),
    claims
  );
  await assert.rejects(
    verifyIdToken(token, { clientId: 'other-client', nonce: 'test-nonce' }),
    /validation failed/
  );
  await assert.rejects(
    verifyIdToken(token, { clientId: 'test-client', nonce: 'wrong-nonce' }),
    /validation failed/
  );
});

test('callback routes eligible users to the requested page and others to a neutral message', async (context) => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = publicKey.export({ format: 'jwk' });
  jwk.kid = 'callback-test-key';

  const originalFetch = global.fetch;
  const originalEnv = {
    HACKCLUB_CLIENT_ID: process.env.HACKCLUB_CLIENT_ID,
    HACKCLUB_CLIENT_SECRET: process.env.HACKCLUB_CLIENT_SECRET,
    HACKCLUB_REDIRECT_URI: process.env.HACKCLUB_REDIRECT_URI,
  };
  process.env.HACKCLUB_CLIENT_ID = 'callback-client';
  process.env.HACKCLUB_CLIENT_SECRET = 'callback-secret';
  process.env.HACKCLUB_REDIRECT_URI = 'https://example.test/api/auth/callback';

  let eligible = true;
  let tokenRequest;
  global.fetch = async (url, options) => {
    if (url.endsWith('/oauth/token')) {
      tokenRequest = options;
      const state = currentState;
      const claims = {
        iss: 'https://auth.hackclub.com',
        aud: 'callback-client',
        exp: Math.floor(Date.now() / 1000) + 60,
        nonce: state.nonce,
        ysws_eligible: eligible,
      };
      const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: jwk.kid }))
        .toString('base64url');
      const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
      const input = `${header}.${payload}`;
      const signature = crypto.sign('RSA-SHA256', Buffer.from(input), privateKey)
        .toString('base64url');
      return { ok: true, json: async () => ({ id_token: `${input}.${signature}` }) };
    }

    return {
      ok: true,
      json: async () => url.endsWith('.well-known/openid-configuration')
        ? { jwks_uri: 'https://auth.hackclub.com/test-keys' }
        : { keys: [jwk] },
    };
  };
  context.after(() => {
    global.fetch = originalFetch;
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  let currentState;
  const invokeCallback = async (next = 'individual', stateMatches = true, providerError) => {
    currentState = createSignedState(process.env.HACKCLUB_CLIENT_SECRET, next);
    const response = {
      headers: {},
      setHeader(name, value) {
        this.headers[name] = value;
      },
      redirect(status, location) {
        this.statusCode = status;
        this.location = location;
        return this;
      },
      status(status) {
        this.statusCode = status;
        return this;
      },
      send(body) {
        this.body = body;
        return this;
      },
    };
    const query = {
      state: stateMatches ? currentState.state : 'wrong-state',
      code: 'test-code',
    };
    if (providerError) {
      delete query.code;
      query.error = providerError;
    }
    await authCallback({
      method: 'GET',
      query,
      headers: { cookie: `hc_oauth_state=${currentState.cookie}` },
    }, response);
    return response;
  };

  assert.equal((await invokeCallback('home', false)).location, '/?auth=state');
  assert.equal((await invokeCallback('home', true, 'invalid_scope')).location, '/?auth=provider');
  assert.equal((await invokeCallback()).location, '/?view=individual');
  assert.equal(tokenRequest.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(tokenRequest.body)), {
    client_id: 'callback-client',
    client_secret: 'callback-secret',
    redirect_uri: 'https://example.test/api/auth/callback',
    code: 'test-code',
    grant_type: 'authorization_code',
  });
  const homeResponse = await invokeCallback('home');
  assert.equal(homeResponse.location, '/home.html');
  assert.ok(homeResponse.headers['Set-Cookie'].some((cookie) => cookie.startsWith('hca_session=')));
  assert.equal((await invokeCallback('projects')).location, '/home.html?view=projects');
  eligible = false;
  assert.equal((await invokeCallback()).location, '/?auth=ineligible');
});
