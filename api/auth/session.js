const {
  getAuthConfig,
  readCookie,
  verifySessionCookie,
} = require('../../lib/hackclub-auth');

module.exports = function session(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'method_not_allowed' });
  }

  response.setHeader('Cache-Control', 'no-store');
  try {
    const { clientSecret } = getAuthConfig();
    const sessionCookie = readCookie(request, 'hca_session');
    if (!verifySessionCookie(sessionCookie, clientSecret)) {
      return response.status(401).json({ eligible: false });
    }

    return response.status(200).json({ eligible: true });
  } catch (error) {
    console.error('Unable to verify Hack Club Auth session:', error);
    return response.status(503).json({ error: 'auth_unavailable' });
  }
};
