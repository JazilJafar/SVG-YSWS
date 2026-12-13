# SVG YSWS

SVG YSWS is a Hack Club program where teens make websites, games, art and other projects with SVG. Hack Club is a nonprofit for teenagers who build projects, run school clubs and organize events.

[Open the website](https://svg-ysws.vercel.app/) · [About Hack Club](https://hackclub.com/)

## How to take part

The site describes eligibility as ages 13–18 with verification through Hack Club Auth. See the homepage FAQ for the current eligibility and AI-use information.

### Individuals

Choose **Get started**, then **Individual**, and sign in with Hack Club Auth. Eligible participants can open the project dashboard, create drafts, and save them in their browser. Linking Hackatime is optional. It can load the participant’s tracked projects, hours, languages, and repository URL when available.

### Clubs

Choose **Get started**, then **Clubs**. The club page links to [Hack Club Clubs](https://clubs.hackclub.com/) for submissions and to the SVG guide. The homepage explains that approved solo projects earn stamps and clubs earn Club Coins.

## Pages and examples

- [index.html](index.html) introduces SVG YSWS, explains the main steps, answers common questions, and links to the club and individual paths.
- [guide.html](guide.html) walks through an SVG portfolio in eight steps. Each step has editable code and a preview. The guide links to a finished [portfolio demo](https://jaziljafar.github.io/portfolio-in-svg/portfolio.svg) and its [source](https://github.com/JazilJafar/portfolio-in-svg).
- [games.svg](games.svg) contains a playable Pong game and links to [examples/pixel-dodge.svg](examples/pixel-dodge.svg).
- [gallery.html](gallery.html) is the public gallery page. It currently shows an empty state.
- [home.html](home.html) is the project dashboard. Vercel rewrites this path to [api/home.js](api/home.js), which checks the Hack Club Auth session before serving it.
- [api/](api/) contains the Hack Club Auth and Hackatime routes. [vercel.json](vercel.json) holds the Vercel routing configuration.

## Current limitations

- Project drafts are saved in the current browser. The dashboard’s Submit project button currently redirects to Hack Club Forms without sending the draft details, so a draft is not submitted for review or added to the gallery.
- The shop displays reward prices. The dashboard says stamp earning and redemption are not available yet.
- The gallery has no project feed connected yet.

## Local development

The pages use HTML, CSS, SVG and JavaScript, with no build step. To run the API routes and protected dashboard locally, install the [Vercel CLI](https://vercel.com/docs/cli/dev), link this directory to the Vercel project, and configure the environment variables below. Then run:

~~~sh
vercel dev
~~~

Static hosting can serve the public pages, but it cannot run the API routes used by sign-in, the dashboard, or Hackatime.

For local OAuth testing, register the local callback URL with the provider and set the matching redirect URI environment variable to that exact URL.

## OAuth configuration

Set credentials in the Vercel project environment. For local development, put them in an untracked `.env.local` file. Keep client secrets server-side and out of Git.

Hack Club Auth requires:

- `HACKCLUB_CLIENT_ID`
- `HACKCLUB_CLIENT_SECRET`
- `HACKCLUB_REDIRECT_URI`

For the production site, register `https://svg-ysws.vercel.app/api/auth/callback` as the redirect URI and use the same value for `HACKCLUB_REDIRECT_URI`.

Hackatime linking is optional. To enable it, configure:

- `HACKATIME_CLIENT_ID`
- `HACKATIME_CLIENT_SECRET`
- `HACKATIME_REDIRECT_URI`

Register `https://svg-ysws.vercel.app/api/hackatime/callback` with Hackatime and use that same value for `HACKATIME_REDIRECT_URI`. The app requests the `read` scope to load the signed-in participant’s projects.

## Tests

Run the Node.js test suite with:

~~~sh
node --test
~~~
