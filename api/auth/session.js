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
    const activeSession = verifySessionCookie(sessionCookie, clientSecret);
    if (!activeSession) {
      return response.status(401).json({ eligible: false });
    }

    const body = { eligible: true };
    if (activeSession.name) body.name = activeSession.name;
    return response.status(200).json(body);
  } catch (error) {
    console.error('Unable to verify Hack Club Auth session:', error);
    return response.status(503).json({ error: 'auth_unavailable' });
  }
};
