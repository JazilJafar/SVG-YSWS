const {
  AUTH_ORIGIN,
  createSignedState,
  getAuthConfig,
} = require('../../lib/hackclub-auth');

module.exports = function login(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).send('Method not allowed');
  }

  try {
    const { clientId, clientSecret, redirectUri } = getAuthConfig();
    const next = ['home', 'projects'].includes(request.query.next)
      ? request.query.next
      : 'individual';
    const { state, nonce, cookie } = createSignedState(clientSecret, next);
    const authorizeUrl = new URL(`${AUTH_ORIGIN}/oauth/authorize`);
    authorizeUrl.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid profile email verification_status',
      state,
      nonce,
    }).toString();

    response.setHeader(
      'Set-Cookie',
      `hc_oauth_state=${cookie}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/callback; Max-Age=600`
    );
    return response.redirect(302, authorizeUrl.toString());
  } catch (error) {
    console.error('Unable to start Hack Club Auth:', error);
    return response.status(503).send('Sign-in is not configured yet.');
  }
};
