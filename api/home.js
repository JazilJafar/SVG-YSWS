const fs = require('node:fs');
const path = require('node:path');
const {
  getAuthConfig,
  readCookie,
  verifySessionCookie,
} = require('../lib/hackclub-auth');

module.exports = function protectedHome(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).send('Method not allowed');
  }

  response.setHeader('Cache-Control', 'no-store');
  try {
    const { clientSecret } = getAuthConfig();
    const sessionCookie = readCookie(request, 'hca_session');
    if (!verifySessionCookie(sessionCookie, clientSecret)) {
      return response.redirect(302, '/?auth=required');
    }

    const dashboard = fs.readFileSync(path.join(process.cwd(), 'home.html'), 'utf8');
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    return response.status(200).send(dashboard);
  } catch (error) {
    console.error('Unable to serve the project dashboard:', error);
    return response.status(503).send('The project dashboard is temporarily unavailable.');
  }
};
