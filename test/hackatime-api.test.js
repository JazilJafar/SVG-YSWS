const assert = require('node:assert/strict');
const test = require('node:test');
const { createSessionCookie } = require('../lib/hackclub-auth');
const {
  encryptHackatimeToken,
} = require('../lib/hackatime-oauth');
const hackatimeProjects = require('../api/hackatime/projects');
const hackatimeStatus = require('../api/hackatime/status');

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

test('Hackatime status distinguishes linked and unlinked eligible sessions', (context) => {
  configureAuth(context);
  const session = createSessionCookie(process.env.HACKCLUB_CLIENT_SECRET);
  const response = createResponse();

  hackatimeStatus({ method: 'GET', headers: { cookie: `hca_session=${session}` } }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { configured: true, linked: false });
  assert.equal(response.headers['Cache-Control'], 'no-store');
});

test('Hackatime projects require a link and return authenticated project details', async (context) => {
  configureAuth(context);
  const originalFetch = global.fetch;
  const requested = {};
  global.fetch = async (url, options) => {
    requested.url = url;
    requested.authorization = options.headers.Authorization;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        projects: [
          {
            name: 'svg-game',
            total_seconds: 7200,
            languages: ['SVG', 'JavaScript'],
            archived: false,
            most_recent_heartbeat: '2026-12-01T10:00:00Z',
            repo_url: 'https://github.com/example/svg-game',
            private_metadata: 'ignored',
          },
        ],
      }),
    };
  };
  context.after(() => {
    global.fetch = originalFetch;
  });

  const session = createSessionCookie(process.env.HACKCLUB_CLIENT_SECRET);
  const unlinked = createResponse();
  await hackatimeProjects(
    { method: 'GET', headers: { cookie: `hca_session=${session}` } },
    unlinked
  );
  assert.equal(unlinked.statusCode, 401);

  const token = encryptHackatimeToken(
    { access_token: 'private-access-token', expires_in: 3600 },
    process.env.HACKATIME_CLIENT_SECRET
  );
  const linked = createResponse();
  await hackatimeProjects(
    {
      method: 'GET',
      headers: {
        cookie: `hca_session=${session}; hackatime_access=${token.value}`,
      },
    },
    linked
  );

  assert.equal(linked.statusCode, 200);
  assert.deepEqual(linked.body, {
    projects: [{
      name: 'svg-game',
      total_seconds: 7200,
      languages: ['SVG', 'JavaScript'],
      archived: false,
      most_recent_heartbeat: '2026-12-01T10:00:00Z',
      repo_url: 'https://github.com/example/svg-game',
    }],
  });
  assert.equal(
    requested.url,
    'https://hackatime.hackclub.com/api/v1/authenticated/projects?include_archived=false'
  );
  assert.equal(requested.authorization, 'Bearer private-access-token');
});
