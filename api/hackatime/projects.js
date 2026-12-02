const {
  getAuthConfig,
  readCookie,
  verifySessionCookie,
} = require('../../lib/hackclub-auth');

const HACKATIME_ORIGIN = 'https://hackatime.hackclub.com';

module.exports = async function hackatimeProjects(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'method_not_allowed' });
  }

  response.setHeader('Cache-Control', 'no-store');
  let clientSecret;
  try {
    ({ clientSecret } = getAuthConfig());
  } catch (error) {
    console.error('Hack Club Auth is unavailable for Hackatime lookup:', error);
    return response.status(503).json({ error: 'auth_unavailable' });
  }

  const sessionCookie = readCookie(request, 'hca_session');
  if (!verifySessionCookie(sessionCookie, clientSecret)) {
    return response.status(401).json({ error: 'auth_required' });
  }

  const username = typeof request.query?.username === 'string'
    ? request.query.username.trim()
    : '';
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(username)) {
    return response.status(400).json({ error: 'invalid_username' });
  }

  try {
    const upstream = await fetch(
      `${HACKATIME_ORIGIN}/api/v1/users/${encodeURIComponent(username)}/projects/details`
    );
    if (upstream.status === 403) {
      return response.status(403).json({
        error: 'Hackatime public stats are disabled for this account.',
      });
    }
    if (upstream.status === 404) {
      return response.status(404).json({ error: 'Hackatime user was not found.' });
    }
    if (!upstream.ok) {
      console.error('Hackatime project lookup failed with status:', upstream.status);
      return response.status(502).json({ error: 'Hackatime lookup failed.' });
    }

    const result = await upstream.json();
    if (!result || !Array.isArray(result.projects)) {
      throw new Error('Hackatime returned an invalid project list.');
    }
    const projects = result.projects.map((project) => {
      if (
        !project ||
        typeof project.name !== 'string' ||
        !Number.isFinite(project.total_seconds) ||
        project.total_seconds < 0
      ) {
        throw new Error('Hackatime returned invalid project details.');
      }
      return { name: project.name, total_seconds: project.total_seconds };
    });

    return response.status(200).json({ projects });
  } catch (error) {
    console.error('Unable to retrieve Hackatime project details:', error);
    return response.status(502).json({ error: 'Could not retrieve Hackatime projects.' });
  }
};
