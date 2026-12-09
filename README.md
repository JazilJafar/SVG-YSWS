# SVG YSWS

Grind SVG. Build Games. Get a Handheld.

A small retro-gaming site and beginner guide for building playable games with SVG and JavaScript.

## Files

- `index.svg`: the home page. Home, Mission (three tabs), Learn, Rewards and Join.
- `shop.svg`: a separate reward shop page with the one-hour sticker and handheld tiers.
- `games.svg`: the Games page. Playable Pong, plus links to Pixel Dodge and ideas for more games.
- `SVG-GAME-GUIDE.svg`: the beginner guide, in six tabs, one per part.
- `examples/pixel-dodge.svg`: a finished, playable example game.
- `home.html`: the project dashboard with Hack Club Auth and required Hackatime project selection for submissions.
- `guide-assets/`: small diagrams used by the guide.
- `art/`: hand-drawn SVG illustrations and UI art used across the pages.
- `logo.png`, `favicon.png`: the logo and icon.
- `old/`: previous versions, kept as backup. Safe to delete.

## How to open and test

1. Keep the whole folder together. The pages link to each other with relative paths.
2. Double-click `index.svg` to open the site in your browser.
3. Click the top navigation buttons. Games opens `games.svg`.
4. Click Shop in the home-page header to open `shop.svg`.
5. On the Games page, move the mouse over the green Pong box to play.
6. Open `SVG-GAME-GUIDE.svg` and switch between the six tabs.

Works in Chrome, Firefox and Edge.

## Hack Club sign-in

The Hack Club sign-in flow requires the server-side API functions on Vercel; GitHub Pages serves only static files. The sign-in links use the production Vercel host `https://svg-ysws.vercel.app`, so the flow works when started from either the Vercel deployment or the GitHub Pages copy. Configure these environment variables in Vercel:

- `HACKCLUB_CLIENT_ID`: the Client ID from your Hack Club Auth app.
- `HACKCLUB_CLIENT_SECRET`: the Client Secret from your Hack Club Auth app. Keep it server-side; never put it in browser code.
- `HACKCLUB_REDIRECT_URI`: the exact callback URL registered with the app, ending in `/api/auth/callback`.

Set `HACKCLUB_REDIRECT_URI` to `https://svg-ysws.vercel.app/api/auth/callback` and register that exact URL as the app's redirect URI. Sign-in requests the `verification_status` scope. Eligible users signing in from the path chooser or Clubs page return to the project dashboard at `/home.html`. Other outcomes are blocked from the dashboard and return to the path chooser with a neutral message. Vercel rewrites `/home.html` to a server-side handler that requires a valid signed, 12-hour eligibility session before serving the dashboard.

The public project gallery is available at `/gallery.html` without signing in. The Clubs path shows a guide button and a link to `https://clubs.hackclub.com/` for submissions. The dashboard stores multiple project drafts in browser local storage. Submitting a draft is a demo redirect to Hack Club Forms; the entered project details are not sent there, so submitted projects are not yet published to the gallery. Screenshots must be reselected when reopening a draft.

Individual dashboard users must link Hackatime with OAuth and select one of their active projects before submitting. The project form can add the selected project's tracked hours, languages, and repository URL when Hackatime provides them. The selected details are saved with the draft in browser local storage. The app requests only the `read` scope; it does not search by username or require public Hackatime stats.

To enable Hackatime linking:

1. Create an OAuth application in Hackatime and register `https://svg-ysws.vercel.app/api/hackatime/callback` as its exact redirect URI.
2. Add these environment variables to the Vercel project. Keep the client secret server-side.
   - `HACKATIME_CLIENT_ID`
   - `HACKATIME_CLIENT_SECRET`
   - `HACKATIME_REDIRECT_URI=https://svg-ysws.vercel.app/api/hackatime/callback`
3. Redeploy the Vercel project. The dashboard shows the link prompt once the OAuth configuration is available.

The shop currently displays a zero stamp balance; stamp earning and redemption are not configured.

## Notes

- Each page is one SVG file with embedded CSS and JavaScript. There are no external libraries.
- Placeholder links (the submission form and the official rules) are not real yet.
- On phones the pages scale down to fit, so text is small. A separate mobile layout would be a next step.
- Reward quantities, shipping and eligibility are not defined here. Check the official program rules.
- The files are checked for XML errors only. Test the games and links in a browser yourself.
