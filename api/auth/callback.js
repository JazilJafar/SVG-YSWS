const {
  AUTH_ORIGIN,
  createSessionCookie,
  getAuthConfig,
  readCookie,
  verifyIdToken,
  verifySignedState,
} = require('../../lib/hackclub-auth');

module.exports = async function callback(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).send('Method not allowed');
  }

  const clearStateCookie =
    'hc_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/callback; Max-Age=0';
  const clearSessionCookie =
    'hca_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Set-Cookie', [clearStateCookie, clearSessionCookie]);

  try {
    const { clientId, clientSecret, redirectUri } = getAuthConfig();
    const state = typeof request.query.state === 'string' ? request.query.state : '';
    const authState = verifySignedState(
      readCookie(request, 'hc_oauth_state'),
      state,
      clientSecret
    );
    if (!authState) {
      console.warn('[auth] callback state validation failed');
      return response.redirect(302, '/?auth=state');
    }
    if (typeof request.query.error === 'string') {
      console.warn('[auth] provider returned OAuth error:', request.query.error);
      return response.redirect(302, '/?auth=provider');
    }
    if (!request.query.code) {
      console.error('[auth] callback did not include an authorization code');
      return response.redirect(302, '/?auth=error');
    }

    const tokenResponse = await fetch(`${AUTH_ORIGIN}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code: request.query.code,
        grant_type: 'authorization_code',
      }).toString(),
    });
    console.log('[auth] token response status:', tokenResponse.status);
    if (!tokenResponse.ok) {
      const errText = await tokenResponse.text();
      console.error('[auth] token exchange failed:', errText);
      throw new Error(`Hack Club Auth token exchange failed (${tokenResponse.status})`);
    }

    const tokenSet = await tokenResponse.json();
    console.log('[auth] token set keys:', Object.keys(tokenSet));
    if (typeof tokenSet.id_token !== 'string') {
      throw new Error('Hack Club Auth did not return an ID token');
    }
    const claims = await verifyIdToken(tokenSet.id_token, { clientId, nonce: authState.nonce });

    // Check eligibility - Hack Club may return different claim names
    const isEligible = claims.ysws_eligible === true || claims.eligible === true || claims['https://hackclub.com/ysws_eligible'] === true;
    if (isEligible) {
      const displayName = ['name', 'nickname', 'preferred_username', 'given_name']
        .map((claim) => claims[claim])
        .find((value) => typeof value === 'string' && value.trim()) || '';
      const sessionCookie = [
        `hca_session=${createSessionCookie(clientSecret, Date.now(), displayName)}`,
        'HttpOnly',
        'Secure',
        'SameSite=Lax',
        'Path=/',
        'Max-Age=43200',
      ].join('; ');
      response.setHeader('Set-Cookie', [clearStateCookie, sessionCookie]);
      const destination = authState.next === 'projects'
        ? '/home.html?view=projects'
        : authState.next === 'home'
          ? '/home.html'
          : '/?view=individual';
      return response.redirect(302, destination);
    }
    return response.redirect(302, '/?auth=ineligible');
  } catch (error) {
    console.error('Hack Club Auth callback failed:', error);
    return response.redirect(302, '/?auth=error');
  }
};
