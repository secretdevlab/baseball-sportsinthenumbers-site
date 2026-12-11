# Baseball In The Numbers

Static site for Chase Cattaneo's faceless MLB YouTube channel, Baseball In The Numbers, served at [baseball.sportsinthenumbers.com](https://baseball.sportsinthenumbers.com).

Matchup previews, recaps, and longer breakdowns. Every figure on a video page is copied from that video's locked stats file: the label, the value, what it means, and the source link. The site does not recompute, round, or add numbers.

The build follows the [Hoops In the Numbers site](https://github.com/secretdevlab/nba-sportsinthenumbers-site): `npm run build` reads `data/` and writes `dist/`, and GitHub Actions publishes that folder.

## Placeholders

No YouTube channel URL is known yet. Do not invent one.

| What | Where | Until then |
| --- | --- | --- |
| YouTube channel URL and subscribe URL | `channelUrl` and `subscribeUrl` in [`site.config.json`](site.config.json) | Subscribe and YouTube links are omitted. `subscribeUrl` must be the channel URL plus `?sub_confirmation=1`. |
| Google Analytics 4 measurement ID | `gaMeasurementId` in [`site.config.json`](site.config.json) | No analytics snippet is written. |

`channelUrl` and `subscribeUrl` are empty strings on purpose. The `_channelUrl` and `_gaMeasurementId` notes in that file are the placeholders. Set both channel fields together, then rebuild.

## Brand

| File | Use |
| --- | --- |
| `data/brand/logo.png` | Channel logo. Header mark, favicon, apple-touch icon, about page, and the default Open Graph image are cropped or resized from it. |
| `data/brand/banner.jpg` | YouTube banner, 2560×1440. Home hero. |
| `data/brand/palette.json` | Red `#F81020` and charcoal `#10141A`, sampled from the logo, plus the type. |

Display type is self-hosted [Barlow Condensed](https://github.com/jpt/barlow) italic. Body type is Barlow. Both are under the SIL Open Font License. The build copies `OFL.txt` into `dist/assets/fonts/`.

The channel tagline is **MLB ADVANCED STATS · wOBA · wRC+ · OPS+ · xwOBA · FIP · xERA · WAR**.

## Pages

- `/` home: banner, wordmark, tagline, newest-first video grid with Preview / Recap / Long filters, and a definition list for the seven stats
- `/videos/<key>/` one page per public video: nocookie YouTube embed, summary, locked stat cards, as-of notices, sources, and preview/recap links when the stats file has `relatedPreview` or `relatedRecaps`
- `/videos/` archive of the same public videos
- `/about/` what the channel does, how stats are locked, disclaimers, and a link back to [Sports In The Numbers](https://sportsinthenumbers.com/)
- `/404.html`

The stat definitions on the home page are definitions only. They are not results, and they are not player claims.

Every page footer says “Not betting advice. Not affiliated with MLB or its teams.” and that narration is AI-generated. The about page also says the channel does not use MLB or team logos or player photos.

While `videos.json` is empty, the home and archive pages show an empty state instead of cards. Filters appear once a video is listed.

## Develop

```bash
npm ci
npm run build   # writes dist/
npm run verify  # checks pages, stats, links, CNAME, and the empty channel URL
npm run check   # build + verify
```

Node 20 or newer. `dist/` is not committed. GitHub Actions runs the same build.

To preview locally, serve `dist/` at the site root (paths are absolute):

```bash
npx --yes serve dist
```

## Add a video

New public videos are data, not code. Only videos that are public on YouTube belong here. Do not invent stats, quotes, player lines, or sources.

1. Add one object to `data/videos.json` (`key`, `videoId`, `url`, `title`, `publishedAt` in Pacific time, `type` of `preview`, `recap`, or `long`, `game`, `playersFeatured`, `summary`, `statsFile`, `thumbnail`).
2. Add `data/<key>.json` with the locked stats. Use only values from that video. Previews need `preGameNotice`. Recaps need `resultsNotice`. The long-video shape needs `statsAsOf`, `definitions`, and `chapters`. Keep `photoCredits` (an array, empty if the video has no photos), the disclaimer, and `narrationDisclosure` exactly as the build requires them.
3. Add `data/<key>_thumbnail.jpg` at 1280×720.
4. When a recap follows a preview of the same game, set `relatedPreview` on the recap and add the recap key to `relatedRecaps` on the preview.
5. `npm run check`, then commit `data/` and push to `main`.

`key` is the URL slug. `game.firstPitchPT` is the first-pitch time, when the video has one. `game.finalScore` is the final score on a recap. The build fails if a stats file, thumbnail, source URL, or related key is missing, or if a displayed figure does not match the JSON.

The disclaimer string is `Not betting advice. Not affiliated with MLB or its teams.` The narration string is `Narration is AI-generated and the sound effects and stat graphics are computer-generated.`

Do not add private or unlisted videos.

## Deploy

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) builds on every push to `main` and on `workflow_dispatch`. It uses `actions/configure-pages`, `actions/upload-pages-artifact` (the `dist/` folder), and `actions/deploy-pages`.

`dist/CNAME` is exactly:

```
baseball.sportsinthenumbers.com
```

The same hostname is in the repo-root `CNAME` file. `dist/robots.txt` and `dist/sitemap.xml` are generated by the build.

### GitHub settings the repo owner needs

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.** The workflow cannot publish until this is selected. Deploying from the `main` branch root will not serve the site, because the HTML is built into `dist/` and is not committed.
2. After the first successful deploy, set the **custom domain** to `baseball.sportsinthenumbers.com`. The CNAME file in the uploaded site matches that host.
3. At the DNS host, add a **CNAME** record for `baseball.sportsinthenumbers.com` pointing at `secretdevlab.github.io`.
4. After the certificate is issued, turn on **Enforce HTTPS**.
5. When the YouTube channel exists, set `channelUrl` and `subscribeUrl` in `site.config.json`. Leave them empty until then.
6. The hub at [sportsinthenumbers.com](https://sportsinthenumbers.com/) does not list this channel yet. Adding it is a change in that site's repo.

Until the custom domain is attached, GitHub serves the project site at `https://secretdevlab.github.io/baseball-sportsinthenumbers-site/`. This build uses root-absolute paths, so it is meant to be served from the domain root, not from a project subpath.
