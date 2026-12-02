const {
  getAuthConfig,
  readCookie,
  verifySessionCookie,
} = require('../../lib/hackclub-auth');
const {
  HACKATIME_ORIGIN,
  HACKATIME_TOKEN_COOKIE,
  clearHackatimeTokenCookie,
  decryptHackatimeToken,
  getHackatimeConfig,
} = require('../../lib/hackatime-oauth');

module.exports = async function hackatimeProjects(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'method_not_allowed' });
  }

  response.setHeader('Cache-Control', 'no-store');
  let hackClubSecret;
  try {
    ({ clientSecret: hackClubSecret } = getAuthConfig());
  } catch (error) {
    console.error('Hack Club Auth is unavailable for Hackatime lookup:', error);
    return response.status(503).json({ error: 'auth_unavailable' });
  }

  if (!verifySessionCookie(readCookie(request, 'hca_session'), hackClubSecret)) {
    return response.status(401).json({ error: 'auth_required' });
  }

  let config;
  try {
    config = getHackatimeConfig();
  } catch (error) {
    if (error.code === 'HACKATIME_NOT_CONFIGURED') {
      return response.status(503).json({ error: 'hackatime_not_configured' });
    }
    console.error('Hackatime OAuth is unavailable:', error);
    return response.status(503).json({ error: 'hackatime_unavailable' });
  }

  const accessToken = decryptHackatimeToken(
    readCookie(request, HACKATIME_TOKEN_COOKIE),
    config.clientSecret
  );
  if (!accessToken) {
    return response.status(401).json({ error: 'hackatime_link_required' });
  }

  try {
    const upstream = await fetch(
      `${HACKATIME_ORIGIN}/api/v1/authenticated/projects?include_archived=false`,
      {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    if (upstream.status === 401 || upstream.status === 403) {
      response.setHeader('Set-Cookie', clearHackatimeTokenCookie());
      return response.status(401).json({ error: 'hackatime_reconnect_required' });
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
        project.total_seconds < 0 ||
        (project.languages !== undefined &&
          (!Array.isArray(project.languages) ||
            project.languages.some((language) => typeof language !== 'string')))
      ) {
        throw new Error('Hackatime returned invalid project details.');
      }
      return {
        name: project.name,
        total_seconds: project.total_seconds,
        languages: project.languages || [],
        archived: project.archived === true,
        most_recent_heartbeat: typeof project.most_recent_heartbeat === 'string'
          ? project.most_recent_heartbeat
          : null,
        repo_url: typeof project.repo_url === 'string' ? project.repo_url : null,
      };
    });

    return response.status(200).json({ projects });
  } catch (error) {
    console.error('Unable to retrieve Hackatime project details:', error);
    return response.status(502).json({ error: 'Could not retrieve Hackatime projects.' });
  }
};
