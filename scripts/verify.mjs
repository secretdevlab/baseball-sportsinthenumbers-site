import fs from "node:fs";
import path from "node:path";
import { htmlText } from "./text.mjs";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");
const dataDir = path.join(root, "data");
const config = JSON.parse(fs.readFileSync(path.join(root, "site.config.json"), "utf8"));
const REQUIRED_DISCLAIMER = "Not betting advice. Not affiliated with MLB or its teams.";
const REQUIRED_NARRATION =
  "Narration is AI-generated and the sound effects and stat graphics are computer-generated.";
const EMPTY_VIDEOS =
  "No videos yet. Public uploads will be listed here, each with the locked figures from that video.";
const METRIC_ABBRS = ["wOBA", "wRC+", "OPS+", "xwOBA", "FIP", "xERA", "WAR"];

config.channelUrl = (config.channelUrl || "").trim();
config.subscribeUrl = (config.subscribeUrl || "").trim();
config.gaMeasurementId = (config.gaMeasurementId || "").trim();
const channelOn = Boolean(config.channelUrl && config.subscribeUrl);
const analyticsOn =
  Boolean(config.gaMeasurementId) &&
  config.gaMeasurementId !== "G-XXXXXXXXXX" &&
  /^G-[A-Z0-9]+$/.test(config.gaMeasurementId);

const errors = [];
function check(condition, message) {
  if (!condition) errors.push(message);
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = walk(dist);
const htmlFiles = files.filter((file) => file.endsWith(".html"));
const rel = (file) => path.relative(dist, file).split(path.sep).join("/");

function resolveLocal(urlPath) {
  const clean = urlPath.split("#")[0].split("?")[0];
  if (!clean.startsWith("/")) return null;
  const relative = clean.slice(1);
  const direct = path.join(dist, relative);
  if (relative.endsWith("/")) return path.join(dist, relative, "index.html");
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  return path.join(dist, relative, "index.html");
}

const index = JSON.parse(fs.readFileSync(path.join(dataDir, "videos.json"), "utf8"));
const metrics = JSON.parse(fs.readFileSync(path.join(dataDir, "metrics.json"), "utf8"));
check(Array.isArray(index), "videos.json must be an array");
check(Array.isArray(metrics) && metrics.length > 0, "metrics.json empty");

const pages = new Map();
for (const file of htmlFiles) {
  const html = fs.readFileSync(file, "utf8");
  pages.set(rel(file), html);
  const name = rel(file);
  check(html.includes(REQUIRED_DISCLAIMER), `${name} missing disclaimer`);
  check(html.includes(REQUIRED_NARRATION), `${name} missing narration disclosure`);
  check(html.includes(config.hubUrl), `${name} missing hub link`);
  check(html.includes('href="/assets/site.css"'), `${name} missing stylesheet`);
  check(!/googletagmanager\.com\/gtm\.js/.test(html), `${name} has a GTM container`);
  check(!/google-analytics\.com\/analytics\.js/.test(html), `${name} has legacy analytics`);
  check(!/facebook\.net|doubleclick\.net|hotjar|plausible|segment\.com/.test(html), `${name} has extra tracking`);
  check(!html.includes("youtube.com/embed/"), `${name} uses the cookie YouTube embed`);
  check(!html.includes("G-Y4FYRWYMNC"), `${name} copied the NBA analytics id`);
  check(!/nba\.sportsinthenumbers\.com|hoopsinthenumbers/.test(html), `${name} links a sibling channel by mistake`);
  if (analyticsOn) {
    const id = config.gaMeasurementId;
    const gtagCount = html.split(`googletagmanager.com/gtag/js?id=${id}`).length - 1;
    check(gtagCount === 1, `${name} should include Analytics once`);
    check(html.includes(`gtag('js', new Date());`), `${name} missing gtag js call`);
    check(html.includes(`gtag('config', '${id}')`), `${name} missing gtag config`);
  } else {
    check(!/googletagmanager|gtag\(/.test(html), `${name} includes analytics while gaMeasurementId is empty`);
  }
  const isVideoPage = name.startsWith("videos/") && name !== "videos/index.html";
  if (!channelOn && !isVideoPage) {
    check(!/youtube\.com|youtu\.be/.test(html), `${name} includes a YouTube URL while channelUrl is empty`);
  }
  for (const event of html.matchAll(/data-gtag-event="([^"]+)"/g)) {
    check(event[1] === "subscribe_click", `${name} unexpected event ${event[1]}`);
  }
}

check(pages.has("404.html"), "missing 404");
check(pages.get("404.html")?.includes('content="noindex"'), "404 should be noindex");
check(pages.has("index.html"), "missing home");
check(pages.has("about/index.html"), "missing about");
check(pages.has("videos/index.html"), "missing video archive");

const about = pages.get("about/index.html") || "";
check(about.includes("Chase Cattaneo"), "about missing the channel owner");
check(htmlText(about).includes("No MLB or team logos. No player photos."), "about missing logo and photo rule");
if (analyticsOn) {
  check(about.includes("This site uses Google Analytics for anonymous traffic stats."), "about privacy note");
} else {
  check(!about.includes("Google Analytics"), "about mentions analytics while the measurement ID is empty");
  check(
    about.includes("The YouTube channel link will be added here when the channel URL is known."),
    "about should say the channel URL is not set",
  );
}
if (channelOn) {
  check(about.includes(config.channelUrl), "about missing channel URL");
  check((pages.get("index.html") || "").includes('data-gtag-event="subscribe_click"'), "home subscribe event");
} else {
  check(config.channelUrl === "", "channelUrl should stay empty until a real URL is known");
  check(config.subscribeUrl === "", "subscribeUrl should stay empty until a real URL is known");
  check(!(pages.get("index.html") || "").includes("data-gtag-event"), "home has a subscribe event with no channel");
}

const css = fs.readFileSync(path.join(dist, "assets", "site.css"), "utf8");
check(css.toLowerCase().includes("#f81020"), "css missing brand red");
check(css.toLowerCase().includes("#10141a"), "css missing charcoal");
check(css.toLowerCase().includes("#c9ced6"), "css missing muted text color");
check(css.includes("--loss"), "css missing loss color");
check(css.includes("Barlow Condensed"), "css missing Barlow Condensed");
check(css.includes("font-style: italic"), "css missing italic display type");
check(!css.toLowerCase().includes("#fd7108"), "css uses the NBA orange");
check(fs.existsSync(path.join(dist, "assets", "fonts", "OFL.txt")), "font license missing");
check(fs.existsSync(path.join(dist, "assets", "fonts", "barlow-condensed-latin-800-italic.woff2")), "display font missing");

const cname = fs.readFileSync(path.join(dist, "CNAME"), "utf8");
check(cname === "baseball.sportsinthenumbers.com\n", `CNAME bytes ${JSON.stringify(cname)}`);
const rootCname = fs.readFileSync(path.join(root, "CNAME"), "utf8");
check(rootCname.trim() === "baseball.sportsinthenumbers.com", "repo CNAME host");

const robots = fs.readFileSync(path.join(dist, "robots.txt"), "utf8");
check(robots.includes(`Sitemap: ${config.siteUrl}/sitemap.xml`), "robots sitemap");
check(robots.includes("Allow: /"), "robots allow");

const sitemap = fs.readFileSync(path.join(dist, "sitemap.xml"), "utf8");
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
check(!locs.some((loc) => loc.includes("404")), "sitemap lists 404");
check(locs.includes(`${config.siteUrl}/`), "sitemap missing home");
check(locs.includes(`${config.siteUrl}/videos/`), "sitemap missing videos");
check(locs.includes(`${config.siteUrl}/about/`), "sitemap missing about");

const home = pages.get("index.html") || "";
const homeText = htmlText(home);
const archive = pages.get("videos/index.html") || "";
check(home.includes(config.tagline), "home tagline");
check(home.includes('id="videos"'), "home videos section");
check(home.includes('id="numbers"'), "home numbers section");
for (const abbr of METRIC_ABBRS) {
  check(metrics.some((metric) => metric.abbr === abbr), `metrics.json missing ${abbr}`);
  check(homeText.includes(abbr), `home missing ${abbr}`);
}
for (const metric of metrics) {
  check(homeText.includes(metric.name), `home missing metric name ${metric.abbr}`);
  check(homeText.includes(metric.summary), `home missing metric summary ${metric.abbr}`);
}
if (index.length === 0) {
  check(homeText.includes(EMPTY_VIDEOS), "home empty state");
  check(htmlText(archive).includes(EMPTY_VIDEOS), "archive empty state");
}

for (const video of index) {
  const stats = JSON.parse(fs.readFileSync(path.join(dataDir, video.statsFile), "utf8"));
  const pageRel = `videos/${video.key}/index.html`;
  const html = pages.get(pageRel);
  check(html, `missing page ${pageRel}`);
  if (!html) continue;
  const text = htmlText(html);
  const snippets = [
    video.title,
    video.summary,
    stats.preGameNotice,
    stats.resultsNotice,
    stats.statsAsOf,
    stats.previewCheck,
    ...stats.photoCredits,
    ...stats.stats.flatMap((stat) => [stat.label, stat.value, stat.meaning, stat.asOf, ...stat.sources.map((source) => source.name)]),
    ...Object.entries(stats.definitions || {}).flatMap(([term, meaning]) => [term, meaning]),
    ...(stats.chapters || []).flatMap((chapter) => [chapter.time, chapter.title]),
    ...(video.playersFeatured || []),
  ].filter(Boolean);
  for (const snippet of snippets) {
    check(text.includes(snippet), `${video.key} missing text: ${snippet.slice(0, 80)}`);
  }
  for (const stat of stats.stats) {
    for (const source of stat.sources) {
      check(
        html.includes(`href="${source.url}"`) || html.includes(`href="${source.url.replaceAll("&", "&amp;")}"`),
        `${video.key} missing source link ${source.url}`,
      );
    }
  }
  check(html.includes(`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}`), `${video.key} embed`);
  check(html.includes(`rel="canonical" href="${config.siteUrl}/videos/${video.key}/"`), `${video.key} canonical`);
  const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  check(ld, `${video.key} json-ld`);
  if (ld) {
    const data = JSON.parse(ld[1]);
    check(data["@type"] === "VideoObject", `${video.key} json-ld type`);
    check(data.name === video.title, `${video.key} json-ld name`);
    check(data.description === video.summary, `${video.key} json-ld description`);
    check(data.embedUrl === `https://www.youtube-nocookie.com/embed/${video.videoId}`, `${video.key} json-ld embed`);
    check(data.uploadDate === video.publishedAt, `${video.key} json-ld date`);
  }
  check(locs.includes(`${config.siteUrl}/videos/${video.key}/`), `${video.key} missing from sitemap`);
  check(home.includes(`/videos/${video.key}/`), `home missing ${video.key}`);
  check(archive.includes(`/videos/${video.key}/`), `archive missing ${video.key}`);
  check(fs.existsSync(path.join(dist, "media", "thumbnails", video.thumbnail)), `${video.key} original thumbnail`);
  check(fs.existsSync(path.join(dist, "assets", "thumbnails", `${video.key}-1280.webp`)), `${video.key} webp`);
  check(fs.existsSync(path.join(dist, "assets", "thumbnails", `${video.key}-640.webp`)), `${video.key} small webp`);
}

check(fs.existsSync(path.join(dist, "media", "brand", "logo.png")), "original logo");
check(fs.existsSync(path.join(dist, "media", "brand", "banner.jpg")), "original banner");
check(fs.existsSync(path.join(dist, "favicon.ico")), "favicon");
check(fs.existsSync(path.join(dist, "favicon-32.png")), "favicon png");
check(fs.existsSync(path.join(dist, "apple-touch-icon.png")), "apple touch icon");
check(fs.existsSync(path.join(dist, "assets", "brand", "og.jpg")), "og image");
check(fs.existsSync(path.join(dist, "assets", "brand", "mark-512.png")), "header mark");
check(fs.existsSync(path.join(dist, ".nojekyll")), "nojekyll");

const homeLd = home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
check(homeLd, "home json-ld");
if (homeLd) {
  const data = JSON.parse(homeLd[1]);
  check(data["@type"] === "WebSite", "home json-ld type");
  check(data.name === config.channelName, "home json-ld name");
  check(data.isPartOf?.url === config.hubUrl, "home json-ld hub");
}

for (const [name, html] of pages) {
  const attrs = [...html.matchAll(/\b(?:href|src)="([^"]+)"/g), ...html.matchAll(/\bsrcset="([^"]+)"/g)];
  for (const match of attrs) {
    const raw = match[1];
    const parts =
      raw.includes(",") && match[0].startsWith("srcset")
        ? raw.split(",").map((part) => part.trim().split(/\s+/)[0])
        : [raw];
    for (const value of parts) {
      if (!value.startsWith("/")) continue;
      const target = resolveLocal(value);
      check(target && fs.existsSync(target), `${name} broken link ${value}`);
    }
  }
  const imageSrcset = [...html.matchAll(/\bimagesrcset="([^"]+)"/g)];
  for (const match of imageSrcset) {
    for (const part of match[1].split(",")) {
      const value = part.trim().split(/\s+/)[0];
      if (!value.startsWith("/")) continue;
      const target = resolveLocal(value);
      check(target && fs.existsSync(target), `${name} broken preload ${value}`);
    }
  }
}

for (const loc of locs) {
  const local = loc.replace(config.siteUrl, "");
  const target = resolveLocal(local);
  check(target && fs.existsSync(target), `sitemap target missing ${loc}`);
}

if (errors.length) {
  console.error(`\n${errors.length} check(s) failed:`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`Verified ${htmlFiles.length} pages, ${index.length} videos, ${metrics.length} metrics, ${locs.length} sitemap URLs.`);
