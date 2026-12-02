const {
  getAuthConfig,
  readCookie,
  verifySessionCookie,
} = require('../../lib/hackclub-auth');
const {
  HACKATIME_TOKEN_COOKIE,
  decryptHackatimeToken,
  getHackatimeConfig,
} = require('../../lib/hackatime-oauth');

module.exports = function hackatimeStatus(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'method_not_allowed' });
  }

  response.setHeader('Cache-Control', 'no-store');
  try {
    const { clientSecret: hackClubSecret } = getAuthConfig();
    if (!verifySessionCookie(readCookie(request, 'hca_session'), hackClubSecret)) {
      return response.status(401).json({ error: 'auth_required' });
    }

    let config;
    try {
      config = getHackatimeConfig();
    } catch (error) {
      if (error.code === 'HACKATIME_NOT_CONFIGURED') {
        return response.status(200).json({ configured: false, linked: false });
      }
      throw error;
    }

    const accessToken = decryptHackatimeToken(
      readCookie(request, HACKATIME_TOKEN_COOKIE),
      config.clientSecret
    );
    return response.status(200).json({ configured: true, linked: Boolean(accessToken) });
  } catch (error) {
    console.error('Unable to check Hackatime connection:', error);
    return response.status(503).json({ error: 'hackatime_unavailable' });
  }
};
