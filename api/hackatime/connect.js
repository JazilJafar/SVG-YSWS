const {
  getAuthConfig,
  readCookie,
  verifySessionCookie,
} = require('../../lib/hackclub-auth');
const {
  HACKATIME_ORIGIN,
  createHackatimeState,
  getHackatimeConfig,
  hackatimeStateCookie,
} = require('../../lib/hackatime-oauth');

module.exports = function connectHackatime(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'method_not_allowed' });
  }

  response.setHeader('Cache-Control', 'no-store');
  try {
    const { clientSecret: hackClubSecret } = getAuthConfig();
    if (!verifySessionCookie(readCookie(request, 'hca_session'), hackClubSecret)) {
      return response.redirect(302, '/api/auth/login?next=home');
    }

    let config;
    try {
      config = getHackatimeConfig();
    } catch (error) {
      if (error.code === 'HACKATIME_NOT_CONFIGURED') {
        return response.redirect(302, '/home.html?hackatime=setup');
      }
      throw error;
    }

    const draftId = typeof request.query?.draft === 'string' &&
      /^[A-Za-z0-9_-]{1,100}$/.test(request.query.draft)
      ? request.query.draft
      : '';
    const { state, cookie } = createHackatimeState(config.clientSecret, draftId);
    const authorizeUrl = new URL(`${HACKATIME_ORIGIN}/oauth/authorize`);
    authorizeUrl.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'read',
      state,
    }).toString();

    response.setHeader('Set-Cookie', hackatimeStateCookie(cookie));
    return response.redirect(302, authorizeUrl.toString());
  } catch (error) {
    console.error('Unable to start Hackatime OAuth:', error);
    return response.status(503).json({ error: 'hackatime_unavailable' });
  }
};
