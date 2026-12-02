const assert = require('node:assert/strict');
const test = require('node:test');
const { createSessionCookie } = require('../lib/hackclub-auth');
const hackatimeProjects = require('../api/hackatime/projects');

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
  };
  process.env.HACKCLUB_CLIENT_ID = 'hackatime-test-client';
  process.env.HACKCLUB_CLIENT_SECRET = 'hackatime-test-secret';
  process.env.HACKCLUB_REDIRECT_URI = 'https://example.test/api/auth/callback';
  context.after(() => {
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
}

test('Hackatime lookup requires an eligible app session and valid username', async (context) => {
  configureAuth(context);
  const originalFetch = global.fetch;
  global.fetch = async () => {
    throw new Error('Fetch should not run for invalid requests');
  };
  context.after(() => {
    global.fetch = originalFetch;
  });

  const unauthorized = createResponse();
  await hackatimeProjects(
    { method: 'GET', headers: { cookie: '' }, query: { username: 'example' } },
    unauthorized
  );
  assert.equal(unauthorized.statusCode, 401);

  const session = createSessionCookie(process.env.HACKCLUB_CLIENT_SECRET);
  const invalidUsername = createResponse();
  await hackatimeProjects(
    { method: 'GET', headers: { cookie: `hca_session=${session}` }, query: { username: '../user' } },
    invalidUsername
  );
  assert.equal(invalidUsername.statusCode, 400);
});

test('Hackatime lookup returns sanitized public project totals', async (context) => {
  configureAuth(context);
  const originalFetch = global.fetch;
  let requestedUrl = '';
  global.fetch = async (url) => {
    requestedUrl = url;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        projects: [
          { name: 'svg-game', total_seconds: 7200, private_metadata: 'ignored' },
        ],
      }),
    };
  };
  context.after(() => {
    global.fetch = originalFetch;
  });

  const session = createSessionCookie(process.env.HACKCLUB_CLIENT_SECRET);
  const response = createResponse();
  await hackatimeProjects(
    { method: 'GET', headers: { cookie: `hca_session=${session}` }, query: { username: 'example' } },
    response
  );

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, {
    projects: [{ name: 'svg-game', total_seconds: 7200 }],
  });
  assert.equal(
    requestedUrl,
    'https://hackatime.hackclub.com/api/v1/users/example/projects/details'
  );
  assert.equal(response.headers['Cache-Control'], 'no-store');
});
