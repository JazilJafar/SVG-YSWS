const {
  getAuthConfig,
  readCookie,
  verifySessionCookie,
} = require('../../lib/hackclub-auth');
const {
  HACKATIME_ORIGIN,
  clearHackatimeStateCookie,
  encryptHackatimeToken,
  getHackatimeConfig,
  hackatimeTokenCookie,
  verifyHackatimeState,
} = require('../../lib/hackatime-oauth');

function homeUrl(result, draftId = '') {
  const query = new URLSearchParams({ hackatime: result });
  if (draftId) query.set('draft', draftId);
  return `/home.html?${query.toString()}`;
}

module.exports = async function hackatimeCallback(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).send('Method not allowed');
  }

  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Set-Cookie', clearHackatimeStateCookie());

  let draftId = '';
  try {
    const { clientSecret: hackClubSecret } = getAuthConfig();
    if (!verifySessionCookie(readCookie(request, 'hca_session'), hackClubSecret)) {
      return response.redirect(302, '/?auth=required');
    }

    const config = getHackatimeConfig();
    const state = typeof request.query.state === 'string' ? request.query.state : '';
    const oauthState = verifyHackatimeState(
      readCookie(request, 'hackatime_oauth_state'),
      state,
      config.clientSecret
    );
    if (!oauthState) {
      return response.redirect(302, homeUrl('state'));
    }
    draftId = oauthState.draftId || '';
    if (typeof request.query.error === 'string') {
      return response.redirect(302, homeUrl('denied', draftId));
    }
    if (typeof request.query.code !== 'string' || !request.query.code) {
      return response.redirect(302, homeUrl('error', draftId));
    }

    const tokenResponse = await fetch(`${HACKATIME_ORIGIN}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        code: request.query.code,
        grant_type: 'authorization_code',
      }).toString(),
    });
    if (!tokenResponse.ok) {
      console.error('Hackatime token exchange failed with status:', tokenResponse.status);
      return response.redirect(302, homeUrl('error', draftId));
    }

    const tokenSet = await tokenResponse.json();
    const token = encryptHackatimeToken(tokenSet, config.clientSecret);
    response.setHeader('Set-Cookie', [
      clearHackatimeStateCookie(),
      hackatimeTokenCookie(token.value, token.maxAge),
    ]);
    return response.redirect(302, homeUrl('linked', draftId));
  } catch (error) {
    console.error('Hackatime OAuth callback failed:', error);
    return response.redirect(302, homeUrl('error', draftId));
  }
};
