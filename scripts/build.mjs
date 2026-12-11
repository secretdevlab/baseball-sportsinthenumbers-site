import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { escapeHtml, htmlText } from "./text.mjs";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(root, "data");
const dist = path.join(root, "dist");
const config = JSON.parse(fs.readFileSync(path.join(root, "site.config.json"), "utf8"));

const PT = "America/Los_Angeles";
const REQUIRED_DISCLAIMER = "Not betting advice. Not affiliated with MLB or its teams.";
const REQUIRED_NARRATION =
  "Narration is AI-generated and the sound effects and stat graphics are computer-generated.";
const EMPTY_VIDEOS =
  "No videos yet. Public uploads will be listed here, each with the locked figures from that video.";
const FILTER_EMPTY = "No videos of this type yet.";
const TYPE_LABEL = { preview: "Preview", recap: "Recap", long: "Long" };
const LOGO_SIZE = { width: 1774, height: 887 };
const BANNER_SIZE = { width: 2560, height: 1440 };
const MARK_CROP = { left: 640, top: 92, width: 490, height: 262 };
const MARK_BG = { r: 16, g: 20, b: 26, alpha: 1 };
const FONT_FACES = [
  ["@fontsource/barlow-condensed", "barlow-condensed", "800", "italic"],
  ["@fontsource/barlow-condensed", "barlow-condensed", "700", "italic"],
  ["@fontsource/barlow-condensed", "barlow-condensed", "600", "italic"],
  ["@fontsource/barlow", "barlow", "400", "normal"],
  ["@fontsource/barlow", "barlow", "600", "normal"],
];
const GAME_FIELDS = ["away", "awayAbbr", "home", "homeAbbr", "date", "firstPitchPT", "finalScore", "event", "venue"];

function fail(message) {
  throw new Error(message);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeFile(rel, contents) {
  const file = path.join(dist, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

function assertHttp(url, label) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    fail(`Bad URL in ${label}: ${url}`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    fail(`Unsupported URL in ${label}: ${url}`);
  }
  return url;
}

function analyticsOn() {
  const id = config.gaMeasurementId || "";
  if (!id || id === "G-XXXXXXXXXX") return false;
  if (!/^G-[A-Z0-9]+$/.test(id)) fail(`Bad GA measurement ID ${id}`);
  return true;
}

function hasChannel() {
  return Boolean(config.channelUrl && config.subscribeUrl);
}

function formatPublished(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) fail(`Bad publishedAt ${iso}`);
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: PT,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: PT,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
  return `${day}, ${time} PT`;
}

function formatGameDate(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) fail(`Bad game date ${ymd}`);
  const [year, month, day] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(utc);
}

function ymdInPT(iso) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: PT,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function emphasize(value, stat) {
  const escaped = escapeHtml(value);
  let html = escaped.replace(/\bL(?=\s+\d)/g, '<span class="loss">L</span>');
  html = html.replace(/\bL(\d+)\b/g, '<span class="loss">L$1</span>');
  const injury = stat.category === "injuries" || /injur/i.test(stat.label || "");
  if (injury) {
    html = html.replace(/\bout\b/gi, (word) => `<span class="loss">${word}</span>`);
  }
  const visible = html.replace(/<[^>]+>/g, "");
  if (visible !== escaped) fail(`Loss highlighting changed a stat value: ${value}`);
  return html;
}

function sizeClass(value) {
  if (value.length <= 22) return "short";
  if (value.length <= 72) return "medium";
  return "long";
}

function externalLink(href, text) {
  assertHttp(href, text);
  return `<a href="${escapeHtml(href)}" rel="noopener noreferrer" target="_blank">${escapeHtml(text)}<span class="sr-only"> (opens in a new tab)</span></a>`;
}

function linkifyText(raw) {
  const re = /https?:\/\/[^\s<]+/g;
  let out = "";
  let last = 0;
  for (const match of raw.matchAll(re)) {
    out += escapeHtml(raw.slice(last, match.index));
    out += externalLink(match[0], match[0]);
    last = match.index + match[0].length;
  }
  out += escapeHtml(raw.slice(last));
  return out;
}

function subscribeLink(className, label, accessibleSuffix = "") {
  if (!hasChannel()) return "";
  const cls = className ? ` class="${className}"` : "";
  const suffix = accessibleSuffix ? ` ${accessibleSuffix}` : "";
  return `<a${cls} href="${escapeHtml(config.subscribeUrl)}" data-gtag-event="subscribe_click" rel="noopener noreferrer" target="_blank">${escapeHtml(label)}<span class="sr-only">${escapeHtml(suffix)} (opens in a new tab)</span></a>`;
}

function channelLink(label) {
  if (!config.channelUrl) return "";
  return `<a href="${escapeHtml(config.channelUrl)}" rel="noopener noreferrer" target="_blank">${escapeHtml(label)}<span class="sr-only"> (opens in a new tab)</span></a>`;
}

function hubLink(label = config.hubLabel) {
  return `<a href="${escapeHtml(config.hubUrl)}">${escapeHtml(label)}</a>`;
}

function gaSnippet() {
  if (!analyticsOn()) return "";
  const id = config.gaMeasurementId;
  return `<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', '${id}');
</script>`;
}

function pictureThumb(video, { eager = false, sizes = "(min-width: 1024px) 340px, (min-width: 640px) 46vw, 100vw" } = {}) {
  const loading = eager ? "eager" : "lazy";
  return `<picture>
<source type="image/webp" srcset="/assets/thumbnails/${video.key}-640.webp 640w, /assets/thumbnails/${video.key}-1280.webp 1280w" sizes="${sizes}">
<img src="/media/thumbnails/${escapeHtml(video.thumbnail)}" alt="" width="1280" height="720" loading="${loading}" decoding="async">
</picture>`;
}

function card(video) {
  const game = video.game;
  const extra = game?.finalScore || game?.firstPitchPT || "";
  return `<article class="card" data-type="${video.type}">
<a class="card-link" href="/videos/${video.key}/">
<div class="card-media">
${pictureThumb(video)}
<span class="badge">${TYPE_LABEL[video.type]}</span>
</div>
<div class="card-body">
<h2 class="card-title">${escapeHtml(video.title)}</h2>
<p class="card-meta"><time datetime="${escapeHtml(video.publishedAt)}">${escapeHtml(formatPublished(video.publishedAt))}</time></p>
${game ? `<p class="card-match">${escapeHtml(game.awayAbbr)} @ ${escapeHtml(game.homeAbbr)}</p>` : ""}
${extra ? `<p class="card-extra">${escapeHtml(extra)}</p>` : ""}
${game?.event ? `<p class="card-meta">${escapeHtml(game.event)}</p>` : ""}
</div>
</a>
</article>`;
}

function filters() {
  return `<div class="filters" data-filters role="group" aria-label="Filter videos by type">
<button type="button" data-filter="all" aria-pressed="true">All</button>
<button type="button" data-filter="preview" aria-pressed="false">Previews</button>
<button type="button" data-filter="recap" aria-pressed="false">Recaps</button>
<button type="button" data-filter="long" aria-pressed="false">Long</button>
</div>`;
}

function videoGrid(videos) {
  const emptyText = videos.length ? FILTER_EMPTY : EMPTY_VIDEOS;
  const hidden = videos.length ? " hidden" : "";
  return `<div class="video-grid" data-video-grid>
${videos.map((video) => card(video)).join("\n")}
</div>
<p class="empty" data-empty${hidden}>${escapeHtml(emptyText)}</p>`;
}

function wordmark() {
  return `<h1 class="wordmark"><span class="wm-main">Baseball</span><span class="wm-mid"><span class="wm-rule" aria-hidden="true"></span> In The <span class="wm-rule" aria-hidden="true"></span></span><span class="wm-accent">Numbers</span></h1>`;
}

function footer(credits) {
  const creditBlock =
    credits && credits.length
      ? `<h2>Photo credits</h2><ul class="credits">${credits.map((line) => `<li>${linkifyText(line)}</li>`).join("")}</ul>`
      : "";
  const channelBits = hasChannel()
    ? `<p>${subscribeLink("", "Subscribe on YouTube")} · ${channelLink("YouTube channel")}</p>`
    : "";
  return `<footer class="site-footer">
<div class="wrap">
<p class="footer-name">${escapeHtml(config.channelName)}</p>
<p class="disclaimer">${escapeHtml(REQUIRED_DISCLAIMER)}</p>
<p>${escapeHtml(REQUIRED_NARRATION)}</p>
${channelBits}
<p>Part of ${hubLink()}</p>
${creditBlock}
</div>
</footer>`;
}

function header(current) {
  const item = (href, id, label) => {
    const here = current === id ? ` aria-current="page"` : "";
    return `<a href="${href}"${here}>${label}</a>`;
  };
  const subscribe = subscribeLink("btn", "Subscribe", "on YouTube");
  return `<a class="skip" href="#content">Skip to content</a>
<header class="site-header">
<div class="wrap header-inner">
<a class="brand" href="/">
<img src="/assets/brand/mark-192.png" alt="" width="192" height="192">
<span class="brand-name"><span class="brand-line">Baseball</span><span class="brand-sub">In The Numbers</span></span>
</a>
<nav class="nav" aria-label="Primary">
${item("/", "home", "Home")}
${item("/videos/", "videos", "Videos")}
${item("/about/", "about", "About")}
<a href="${escapeHtml(config.hubUrl)}">All channels</a>
</nav>
${subscribe}
</div>
</header>`;
}

function layout({
  title,
  description,
  canonicalPath,
  image,
  imageAlt,
  imageWidth,
  imageHeight,
  ogType = "website",
  jsonLd = null,
  current = "",
  robots = "index, follow",
  extraHead = "",
  body,
  credits = null,
}) {
  const canonical = canonicalPath ? `${config.siteUrl}${canonicalPath}` : "";
  const imageUrl = new URL(image, `${config.siteUrl}/`).href;
  const ld = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replaceAll("<", "\\u003c")}</script>`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="robots" content="${escapeHtml(robots)}">
${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : ""}
<meta property="og:site_name" content="${escapeHtml(config.channelName)}">
<meta property="og:type" content="${escapeHtml(ogType)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
${canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}">` : ""}
<meta property="og:image" content="${escapeHtml(imageUrl)}">
<meta property="og:image:width" content="${imageWidth}">
<meta property="og:image:height" content="${imageHeight}">
<meta property="og:image:alt" content="${escapeHtml(imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${escapeHtml(imageUrl)}">
<meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}">
<meta name="theme-color" content="#10141A">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/barlow-condensed-latin-800-italic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/barlow-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css">
${extraHead}
${gaSnippet()}
${ld}
</head>
<body>
${header(current)}
<main id="content">
${body}
</main>
${footer(credits)}
<script src="/assets/site.js" defer></script>
</body>
</html>
`;
}

function statCard(stat) {
  const sources = stat.sources
    .map((source) => `<li>${externalLink(source.url, source.name)}</li>`)
    .join("");
  return `<article class="stat-card">
<h3 class="stat-tab">${escapeHtml(stat.label)}</h3>
${stat.category ? `<p class="cat">${escapeHtml(stat.category)}</p>` : ""}
<div class="stat-body">
<p class="stat-value ${sizeClass(stat.value)}">${emphasize(stat.value, stat)}</p>
<p class="meaning"><span class="kicker">What it means</span>${escapeHtml(stat.meaning)}</p>
${stat.asOf ? `<p class="asof"><span class="kicker">As of</span>${escapeHtml(stat.asOf)}</p>` : ""}
<div class="sources"><span class="kicker">Sources</span><ul>${sources}</ul></div>
</div>
</article>`;
}

function relatedBlock(video, byKey) {
  const links = [];
  if (video.stats.relatedPreview) {
    const preview = byKey.get(video.stats.relatedPreview);
    links.push(`<a href="/videos/${preview.key}/">Before the game: ${escapeHtml(preview.title)}</a>`);
  }
  for (const key of video.stats.relatedRecaps || []) {
    const recap = byKey.get(key);
    links.push(`<a href="/videos/${recap.key}/">After the game: ${escapeHtml(recap.title)}</a>`);
  }
  if (!links.length) return "";
  return `<section><h2>Related</h2><div class="related-links">${links.join("")}</div></section>`;
}

function playersBlock(video) {
  if (!video.playersFeatured?.length) return "";
  return `<p class="players"><span class="kicker">Players featured</span>${video.playersFeatured.map((name) => escapeHtml(name)).join(", ")}</p>`;
}

function gamePanel(video) {
  const game = video.game;
  if (!game) return playersBlock(video);
  const bits = [formatGameDate(game.date)];
  if (game.event) bits.push(game.event);
  if (game.venue) bits.push(game.venue);
  const banner = game.finalScore || game.firstPitchPT || "";
  return `<section class="game-panel" aria-label="Game">
<p class="matchup"><span>${escapeHtml(game.awayAbbr)}</span> <span class="vs">VS</span> <span>${escapeHtml(game.homeAbbr)}</span></p>
<p class="teams">${escapeHtml(game.away)} at ${escapeHtml(game.home)}</p>
<p class="game-sub">${bits.map((bit) => escapeHtml(bit)).join(" · ")}</p>
${playersBlock(video)}
${banner ? `<p class="time-banner">${escapeHtml(banner)}</p>` : ""}
</section>`;
}

function noticeBlock(stats) {
  const paragraphs = [];
  if (stats.preGameNotice) paragraphs.push(escapeHtml(stats.preGameNotice));
  if (stats.resultsNotice) paragraphs.push(escapeHtml(stats.resultsNotice));
  if (stats.statsAsOf) paragraphs.push(escapeHtml(stats.statsAsOf));
  const asOf = stats.asOf
    ? Object.entries(stats.asOf)
        .map(([key, value]) => `<li><span class="kicker">${escapeHtml(key)}</span>${escapeHtml(value)}</li>`)
        .join("")
    : "";
  if (!paragraphs.length && !asOf) return "";
  return `<div class="notice" role="note">
${paragraphs.map((line) => `<p>${line}</p>`).join("")}
${asOf ? `<ul class="asof-list">${asOf}</ul>` : ""}
</div>`;
}

function stampToSeconds(stamp) {
  if (!/^\d+:\d{2}(?::\d{2})?$/.test(stamp)) fail(`Bad chapter time ${stamp}`);
  const parts = stamp.split(":").map(Number);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function videoPage(video, byKey) {
  const stats = video.stats;
  const thumb = `${config.siteUrl}/media/thumbnails/${video.thumbnail}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: video.title,
    description: video.summary,
    thumbnailUrl: [thumb],
    uploadDate: video.publishedAt,
    embedUrl: `https://www.youtube-nocookie.com/embed/${video.videoId}`,
    contentUrl: video.url,
    url: `${config.siteUrl}/videos/${video.key}/`,
    publisher: {
      "@type": "Organization",
      name: config.channelName,
      url: `${config.siteUrl}/`,
      logo: {
        "@type": "ImageObject",
        url: `${config.siteUrl}/assets/brand/og.jpg`,
      },
    },
  };
  const chapters = stats.chapters
    ? `<section><h2>Chapters</h2><ol class="chapters">${stats.chapters
        .map((chapter) => {
          const seconds = stampToSeconds(chapter.time);
          const href = `${video.url}${video.url.includes("?") ? "&" : "?"}t=${seconds}s`;
          return `<li><a href="${escapeHtml(href)}" data-start="${seconds}"><span class="ch-time">${escapeHtml(chapter.time)}</span><span>${escapeHtml(chapter.title)}</span></a></li>`;
        })
        .join("")}</ol></section>`
    : "";
  const definitions = stats.definitions
    ? `<section><h2>Definitions</h2><dl class="defs">${Object.entries(stats.definitions)
        .map(([term, text]) => `<div><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(text)}</dd></div>`)
        .join("")}</dl></section>`
    : "";
  const previewCheck = stats.previewCheck
    ? `<section><h2>Preview check</h2><p>${escapeHtml(stats.previewCheck)}</p></section>`
    : "";
  const body = `<div class="wrap">
<nav class="crumbs" aria-label="Breadcrumb">
<a href="/">Home</a><span aria-hidden="true">/</span><a href="/videos/">Videos</a><span aria-hidden="true">/</span><span aria-current="page">${escapeHtml(video.title)}</span>
</nav>
<p class="badge badge-inline">${TYPE_LABEL[video.type]}</p>
<h1 class="video-title">${escapeHtml(video.title)}</h1>
${gamePanel(video)}
${relatedBlock(video, byKey)}
<figure class="keyart">${pictureThumb(video, { eager: true, sizes: "(min-width: 1140px) 1088px, calc(100vw - 2rem)" })}</figure>
<div class="embed">
<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}" title="${escapeHtml(`YouTube video: ${video.title}`)}" data-youtube="${escapeHtml(video.videoId)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
</div>
<p class="watch">${externalLink(video.url, "Watch on YouTube")}</p>
<section><h2>Summary</h2><p class="summary">${escapeHtml(video.summary)}</p></section>
${noticeBlock(stats)}
<section><h2>Locked stats</h2><div class="stat-grid">${stats.stats.map((stat) => statCard(stat)).join("")}</div></section>
${previewCheck}
${definitions}
${chapters}
</div>`;
  return layout({
    title: `${video.title} | ${config.channelName}`,
    description: video.summary,
    canonicalPath: `/videos/${video.key}/`,
    image: `/media/thumbnails/${video.thumbnail}`,
    imageAlt: video.title,
    imageWidth: "1280",
    imageHeight: "720",
    ogType: "video.other",
    jsonLd,
    current: "videos",
    body,
    credits: stats.photoCredits,
  });
}

function uniqueCredits(videos) {
  const seen = new Set();
  const lines = [];
  for (const video of videos) {
    for (const line of video.stats.photoCredits) {
      if (seen.has(line)) continue;
      seen.add(line);
      lines.push(line);
    }
  }
  return lines;
}

function loadMetrics() {
  const metrics = readJson(path.join(dataDir, "metrics.json"));
  if (!Array.isArray(metrics) || metrics.length === 0) fail("metrics.json is empty");
  const seen = new Set();
  for (const metric of metrics) {
    for (const field of ["abbr", "name", "summary"]) {
      if (typeof metric[field] !== "string" || metric[field].trim().length === 0) {
        fail(`Metric missing ${field}`);
      }
    }
    if (seen.has(metric.abbr)) fail(`Duplicate metric ${metric.abbr}`);
    seen.add(metric.abbr);
  }
  return metrics;
}

function loadVideos() {
  const index = readJson(path.join(dataDir, "videos.json"));
  if (!Array.isArray(index)) fail("videos.json must be an array");
  const videos = index.map((entry) => {
    if (!/^[a-z0-9-]+$/.test(entry.key)) fail(`Bad key ${entry.key}`);
    if (!/^[\w-]{6,}$/.test(entry.videoId)) fail(`Bad video id ${entry.videoId}`);
    if (!TYPE_LABEL[entry.type]) fail(`Bad type ${entry.type}`);
    assertHttp(entry.url, entry.key);
    const statsPath = path.join(dataDir, entry.statsFile);
    const thumbPath = path.join(dataDir, entry.thumbnail);
    if (!fs.existsSync(statsPath)) fail(`Missing ${entry.statsFile}`);
    if (!fs.existsSync(thumbPath)) fail(`Missing ${entry.thumbnail}`);
    const stats = readJson(statsPath);
    if (stats.key !== entry.key) fail(`${entry.key} stats key mismatch`);
    if (stats.videoId !== entry.videoId) fail(`${entry.key} videoId mismatch`);
    if (stats.type !== entry.type) fail(`${entry.key} type mismatch`);
    if (stats.title !== entry.title) fail(`${entry.key} title mismatch`);
    if (stats.disclaimer !== REQUIRED_DISCLAIMER) fail(`${entry.key} disclaimer mismatch`);
    if (stats.narrationDisclosure !== REQUIRED_NARRATION) fail(`${entry.key} narration mismatch`);
    if (!Array.isArray(stats.photoCredits)) fail(`${entry.key} missing photo credits`);
    if (!Array.isArray(stats.stats) || stats.stats.length === 0) fail(`${entry.key} missing stats`);
    for (const stat of stats.stats) {
      for (const field of ["label", "value", "meaning"]) {
        if (typeof stat[field] !== "string" || stat[field].length === 0) {
          fail(`${entry.key} stat missing ${field}`);
        }
      }
      if (!Array.isArray(stat.sources) || stat.sources.length === 0) {
        fail(`${entry.key} stat ${stat.label} missing sources`);
      }
      for (const source of stat.sources) {
        if (!source.name || !source.url) fail(`${entry.key} source missing name or url`);
        assertHttp(source.url, stat.label);
      }
    }
    if (entry.type === "preview" && !stats.preGameNotice) fail(`${entry.key} missing preGameNotice`);
    if (entry.type === "recap" && !stats.resultsNotice) fail(`${entry.key} missing resultsNotice`);
    if (entry.type === "long") {
      if (!stats.statsAsOf || !stats.definitions || !Array.isArray(stats.chapters)) {
        fail(`${entry.key} missing long-video fields`);
      }
    }
    const same = (field) => (entry.game?.[field] ?? null) === (stats.game?.[field] ?? null);
    for (const field of GAME_FIELDS) {
      if (!same(field)) fail(`${entry.key} game.${field} does not match the stats file`);
    }
    return { ...entry, stats };
  });
  const byKey = new Map(videos.map((video) => [video.key, video]));
  for (const video of videos) {
    if (video.stats.relatedPreview && !byKey.has(video.stats.relatedPreview)) {
      fail(`${video.key} relatedPreview missing`);
    }
    for (const key of video.stats.relatedRecaps || []) {
      if (!byKey.has(key)) fail(`${video.key} relatedRecap missing ${key}`);
    }
  }
  videos.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
  return videos;
}

function prepareConfig() {
  if (config.siteUrl !== "https://baseball.sportsinthenumbers.com") fail("Unexpected site URL");
  if (config.hubUrl !== "https://sportsinthenumbers.com/") fail("Unexpected hub URL");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(config.updated)) fail("Bad updated date");
  config.channelUrl = (config.channelUrl || "").trim();
  config.subscribeUrl = (config.subscribeUrl || "").trim();
  config.gaMeasurementId = (config.gaMeasurementId || "").trim();
  if (Boolean(config.channelUrl) !== Boolean(config.subscribeUrl)) {
    fail("Set channelUrl and subscribeUrl together, or leave both empty.");
  }
  if (config.channelUrl) {
    assertHttp(config.channelUrl, "channelUrl");
    assertHttp(config.subscribeUrl, "subscribeUrl");
    if (!config.subscribeUrl.includes("sub_confirmation=1")) {
      fail("subscribeUrl must include sub_confirmation=1");
    }
  }
  analyticsOn();
}

function selfTest() {
  const published = formatPublished("2026-12-09T16:14:37-08:00");
  if (published !== "Dec 9, 2026, 4:14 PM PT") fail(`Date format ${published}`);
  const gameDate = formatGameDate("2026-12-10");
  if (gameDate !== "Thu, Dec 10, 2026") fail(`Game date format ${gameDate}`);
  const form = emphasize("L 1-0 vs AA, W 2-1 at BB", { category: "form", label: "Form" });
  if (!form.includes('<span class="loss">L</span> 1-0')) fail("Loss marker missing");
  if (form.includes("loss\">W")) fail("Win was marked as a loss");
  const record = emphasize("AA 10-5 (L2)", { category: "records", label: "Records" });
  if (!record.includes('<span class="loss">L2</span>')) fail("Streak marker missing");
  const injury = emphasize("AA: arm out. BB: none listed", { category: "injuries", label: "Injuries" });
  if (!injury.includes('<span class="loss">out</span>')) fail("OUT marker missing");
}

function pngsToIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = Buffer.alloc(16 * images.length);
  let offset = 6 + entries.length;
  const blobs = [];
  images.forEach((image, index) => {
    const base = index * 16;
    const size = image.size >= 256 ? 0 : image.size;
    entries.writeUInt8(size, base);
    entries.writeUInt8(size, base + 1);
    entries.writeUInt16LE(1, base + 4);
    entries.writeUInt16LE(32, base + 6);
    entries.writeUInt32LE(image.png.length, base + 8);
    entries.writeUInt32LE(offset, base + 12);
    offset += image.png.length;
    blobs.push(image.png);
  });
  return Buffer.concat([header, entries, ...blobs]);
}

function buildFonts() {
  const cssParts = [];
  for (const [pkg, slug, weight, style] of FONT_FACES) {
    const fontPkg = path.join(root, "node_modules", ...pkg.split("/"));
    const sheetName = style === "italic" ? `${weight}-italic.css` : `${weight}.css`;
    const sheet = fs.readFileSync(path.join(fontPkg, sheetName), "utf8");
    const pattern = new RegExp(
      `\\/\\* (${slug}-(?:latin-ext|latin)-\\d+-(?:normal|italic)) \\*\\/\\s*@font-face\\s*\\{[^}]+\\}`,
      "g",
    );
    const matches = [...sheet.matchAll(pattern)];
    if (matches.length < 2) fail(`Font faces missing in ${pkg}/${sheetName}`);
    for (const match of matches) {
      const name = match[1];
      let block = match[0].replace(/^\/\*[^*]+\*\/\s*/, "");
      if (!/unicode-range:/.test(block)) fail(`${name} missing unicode-range`);
      const file = `${name}.woff2`;
      const src = path.join(fontPkg, "files", file);
      if (!fs.existsSync(src)) fail(`Missing font file ${file}`);
      fs.copyFileSync(src, path.join(dist, "assets", "fonts", file));
      block = block.replace(/src:[^;]+;/, `src: url(/assets/fonts/${file}) format('woff2');`);
      cssParts.push(block.trim());
    }
  }
  const css = cssParts.join("\n\n");
  if (!css.includes("U+0100-02BA")) fail("Latin-ext range missing");
  const siteCss = fs.readFileSync(path.join(root, "src", "site.css"), "utf8");
  writeFile("assets/site.css", `${css}\n\n${siteCss}`);
  fs.copyFileSync(path.join(root, "src", "site.js"), path.join(dist, "assets", "site.js"));
  const licenseA = fs.readFileSync(path.join(root, "node_modules", "@fontsource", "barlow", "LICENSE"));
  const licenseB = fs.readFileSync(path.join(root, "node_modules", "@fontsource", "barlow-condensed", "LICENSE"));
  fs.writeFileSync(path.join(dist, "assets", "fonts", "OFL.txt"), Buffer.concat([licenseA, Buffer.from("\n\n"), licenseB]));
}

async function buildImages(videos) {
  const logo = path.join(dataDir, "brand", "logo.png");
  const banner = path.join(dataDir, "brand", "banner.jpg");
  const logoMeta = await sharp(logo).metadata();
  const bannerMeta = await sharp(banner).metadata();
  if (logoMeta.width !== LOGO_SIZE.width || logoMeta.height !== LOGO_SIZE.height) {
    fail(`Logo is not ${LOGO_SIZE.width}x${LOGO_SIZE.height}`);
  }
  if (bannerMeta.width !== BANNER_SIZE.width || bannerMeta.height !== BANNER_SIZE.height) {
    fail(`Banner is not ${BANNER_SIZE.width}x${BANNER_SIZE.height}`);
  }

  fs.mkdirSync(path.join(dist, "media", "brand"), { recursive: true });
  fs.mkdirSync(path.join(dist, "assets", "brand"), { recursive: true });
  fs.copyFileSync(logo, path.join(dist, "media", "brand", "logo.png"));
  fs.copyFileSync(banner, path.join(dist, "media", "brand", "banner.jpg"));

  await sharp(banner).webp({ quality: 80 }).toFile(path.join(dist, "assets", "brand", "banner-2560.webp"));
  await sharp(banner)
    .resize({ width: 1280 })
    .webp({ quality: 80 })
    .toFile(path.join(dist, "assets", "brand", "banner-1280.webp"));

  await sharp(logo).resize({ width: 1200 }).webp({ quality: 82 }).toFile(path.join(dist, "assets", "brand", "logo-1200.webp"));
  await sharp(logo)
    .resize({ width: 1200 })
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(path.join(dist, "assets", "brand", "logo-1200.jpg"));

  const mark = await sharp(logo)
    .extract(MARK_CROP)
    .resize({ width: 512, height: 512, fit: "contain", background: MARK_BG })
    .png()
    .toBuffer();
  const markMeta = await sharp(mark).metadata();
  if (markMeta.width !== 512 || markMeta.height !== 512) fail("Mark is not 512x512");
  fs.writeFileSync(path.join(dist, "assets", "brand", "mark-512.png"), mark);
  await sharp(mark).resize(192, 192).png().toFile(path.join(dist, "assets", "brand", "mark-192.png"));

  const icoImages = [];
  for (const size of [16, 32, 48, 180, 192, 512]) {
    const png = await sharp(mark).resize(size, size).png().toBuffer();
    const filename =
      size === 180
        ? "apple-touch-icon.png"
        : size === 192
          ? "icon-192.png"
          : size === 512
            ? "icon-512.png"
            : `favicon-${size}.png`;
    fs.writeFileSync(path.join(dist, filename), png);
    if (size <= 48) icoImages.push({ size, png });
  }
  fs.writeFileSync(path.join(dist, "favicon.ico"), pngsToIco(icoImages));

  await sharp(logo)
    .resize({ width: 1200, height: 630, fit: "cover", position: "centre" })
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(path.join(dist, "assets", "brand", "og.jpg"));
  const ogMeta = await sharp(path.join(dist, "assets", "brand", "og.jpg")).metadata();
  if (ogMeta.width !== 1200 || ogMeta.height !== 630) fail("OG image is not 1200x630");

  fs.mkdirSync(path.join(dist, "media", "thumbnails"), { recursive: true });
  fs.mkdirSync(path.join(dist, "assets", "thumbnails"), { recursive: true });
  for (const video of videos) {
    const source = path.join(dataDir, video.thumbnail);
    const meta = await sharp(source).metadata();
    if (meta.width !== 1280 || meta.height !== 720) fail(`${video.thumbnail} is not 1280x720`);
    fs.copyFileSync(source, path.join(dist, "media", "thumbnails", video.thumbnail));
    await sharp(source).webp({ quality: 78 }).toFile(path.join(dist, "assets", "thumbnails", `${video.key}-1280.webp`));
    await sharp(source)
      .resize({ width: 640 })
      .webp({ quality: 76 })
      .toFile(path.join(dist, "assets", "thumbnails", `${video.key}-640.webp`));
  }
}

function pageContains(html, snippets, label, { allowVideoUrls = false } = {}) {
  const text = htmlText(html);
  for (const snippet of snippets) {
    if (!text.includes(snippet)) fail(`${label} is missing: ${snippet}`);
  }
  if (analyticsOn()) {
    const id = config.gaMeasurementId;
    if (!html.includes(`gtag/js?id=${id}`)) fail(`${label} missing Analytics`);
    if (!html.includes(`gtag('config', '${id}')`)) fail(`${label} missing gtag config`);
  } else if (/googletagmanager|gtag\(/.test(html)) {
    fail(`${label} includes analytics while gaMeasurementId is empty`);
  }
  if (!allowVideoUrls && !hasChannel() && /youtube\.com|youtu\.be/.test(html)) {
    fail(`${label} includes a YouTube URL while channelUrl is empty`);
  }
}

function metricCards(metrics) {
  return metrics
    .map(
      (metric) => `<article class="metric">
<h3 class="stat-tab">${escapeHtml(metric.abbr)}</h3>
<div class="metric-body">
<p class="metric-name">${escapeHtml(metric.name)}</p>
<p class="metric-summary">${escapeHtml(metric.summary)}</p>
</div>
</article>`,
    )
    .join("");
}

function homeActions() {
  const subscribe = subscribeLink("btn", "Subscribe on YouTube");
  return `<p class="actions">${subscribe}<a class="btn${subscribe ? " btn-ghost" : ""}" href="#videos">Videos</a><a class="btn btn-ghost" href="#numbers">The numbers</a></p>`;
}

async function main() {
  selfTest();
  prepareConfig();
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });
  fs.mkdirSync(path.join(dist, "assets", "fonts"), { recursive: true });

  const videos = loadVideos();
  const metrics = loadMetrics();
  buildFonts();
  await buildImages(videos);
  const byKey = new Map(videos.map((video) => [video.key, video]));
  const credits = uniqueCredits(videos);
  const newest = videos.length ? ymdInPT(videos[0].publishedAt) : config.updated;
  const defaultImage = "/assets/brand/og.jpg";
  const homeDescription =
    "Baseball In The Numbers is a faceless MLB stats channel. Matchup breakdowns built around wOBA, wRC+, OPS+, xwOBA, FIP, xERA, and WAR. Every figure on a video page is locked to that video's sources.";

  const homeBody = `<section class="hero">
<div class="hero-banner">
<picture>
<source type="image/webp" srcset="/assets/brand/banner-1280.webp 1280w, /assets/brand/banner-2560.webp 2560w" sizes="100vw">
<img src="/media/brand/banner.jpg" alt="" width="2560" height="1440" fetchpriority="high" decoding="async">
</picture>
</div>
<div class="wrap hero-id">
${wordmark()}
<p class="tagline">${escapeHtml(config.tagline)}</p>
<p class="lede">Matchup previews, recaps, and longer MLB breakdowns. Every figure on a video page is the locked value from that video, with its source.</p>
${homeActions()}
</div>
</section>
<div class="wrap">
<section id="videos" aria-labelledby="videos-heading">
<div class="section-head">
<h2 id="videos-heading">Latest videos</h2>
${videos.length ? filters() : ""}
</div>
${videoGrid(videos)}
</section>
<section id="numbers" aria-labelledby="numbers-heading">
<div class="section-head">
<h2 id="numbers-heading">The numbers</h2>
</div>
<p class="section-note">These are the stats the channel breaks down. Definitions only. A number appears on this site only when a video's locked file includes it.</p>
<div class="metric-grid">${metricCards(metrics)}</div>
</section>
</div>`;

  const home = layout({
    title: `${config.channelName} | MLB advanced stats`,
    description: homeDescription,
    canonicalPath: "/",
    image: defaultImage,
    imageAlt: config.channelName,
    imageWidth: "1200",
    imageHeight: "630",
    extraHead: `<link rel="preload" as="image" href="/assets/brand/banner-1280.webp" imagesrcset="/assets/brand/banner-1280.webp 1280w, /assets/brand/banner-2560.webp 2560w" imagesizes="100vw" type="image/webp">`,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: config.channelName,
      url: `${config.siteUrl}/`,
      description: config.tagline,
      publisher: {
        "@type": "Organization",
        name: config.channelName,
        url: `${config.siteUrl}/`,
      },
      isPartOf: {
        "@type": "WebSite",
        name: config.hubLabel,
        url: config.hubUrl,
      },
    },
    current: "home",
    body: homeBody,
    credits,
  });
  pageContains(
    home,
    [
      config.tagline,
      REQUIRED_DISCLAIMER,
      REQUIRED_NARRATION,
      videos.length ? FILTER_EMPTY : EMPTY_VIDEOS,
      ...videos.map((video) => video.title),
      ...metrics.flatMap((metric) => [metric.abbr, metric.name, metric.summary]),
    ],
    "home",
  );
  writeFile("index.html", home);

  const archiveBody = `<div class="wrap page-intro">
<h1 class="page-title">Videos</h1>
${
  videos.length
    ? `<p class="lede">Every public video on this site, newest first.</p>
<div class="section-head">
<h2 class="sr-only">Filter</h2>
${filters()}
</div>
${videoGrid(videos)}`
    : `<p class="empty">${escapeHtml(EMPTY_VIDEOS)}</p>`
}
</div>`;
  const archive = layout({
    title: `Videos | ${config.channelName}`,
    description: "Public previews, recaps, and long videos from Baseball In The Numbers, newest first.",
    canonicalPath: "/videos/",
    image: defaultImage,
    imageAlt: config.channelName,
    imageWidth: "1200",
    imageHeight: "630",
    current: "videos",
    body: archiveBody,
    credits,
  });
  pageContains(archive, videos.length ? videos.map((video) => video.title) : [EMPTY_VIDEOS], "archive");
  writeFile("videos/index.html", archive);

  const channelParagraph = hasChannel()
    ? `<p>Watch on ${channelLink("YouTube")}. ${subscribeLink("", "Subscribe on YouTube")}</p>`
    : `<p>The YouTube channel link will be added here when the channel URL is known. It is blank in the site config until then.</p>`;
  const privacy = analyticsOn()
    ? `<h2>Privacy</h2><p>This site uses Google Analytics for anonymous traffic stats.</p>`
    : "";
  const aboutBody = `<div class="wrap page-intro prose">
<picture>
<source type="image/webp" srcset="/assets/brand/logo-1200.webp">
<img class="about-logo" src="/assets/brand/logo-1200.jpg" alt="${escapeHtml(config.channelName)}" width="1200" height="600">
</picture>
<p class="tagline">${escapeHtml(config.tagline)}</p>
<h1 class="page-title">About</h1>
<p>Baseball In The Numbers is Chase Cattaneo's faceless YouTube channel of MLB stat breakdowns. The videos are matchup previews, recaps, and longer looks at the numbers behind a game.</p>
<p>This site lists those public videos and the locked figures published with them. Each figure is copied from that video's stats file: the label, the value, what it means, and the source it came from.</p>
<h2>How stats are sourced and locked</h2>
<p>Nothing on a video page is recomputed. Values are not rounded, re-ranked, or combined, and this site does not add numbers from anywhere else.</p>
<p>Previews are a snapshot. Each preview page shows its pre-game notice. Lineups and reports may have changed since that lock. When a stat has its own as-of time, that time is shown on the card.</p>
<p>Recaps use the figures locked with that video. Each recap page shows when those stats were locked.</p>
<p>A long video page includes the definitions, the chapter list, and the date the stats run through, as they were stored with that video.</p>
<p>Every stat links to the source named in its file. For these metrics, that source is usually <a href="https://www.fangraphs.com/" rel="noopener noreferrer">FanGraphs</a>, <a href="https://baseballsavant.mlb.com/" rel="noopener noreferrer">Baseball Savant</a>, or <a href="https://www.baseball-reference.com/" rel="noopener noreferrer">Baseball-Reference</a>. The link on the card is the one stored with that video.</p>
<p>The home page defines wOBA, wRC+, OPS+, xwOBA, FIP, xERA, and WAR. Those cards are definitions, not results. <a href="/#numbers">See the numbers</a>.</p>
<h2>Disclaimers</h2>
<p>${escapeHtml(REQUIRED_DISCLAIMER)}</p>
<p>${escapeHtml(REQUIRED_NARRATION)}</p>
<p>No MLB or team logos. No player photos. The channel is independent. It is not affiliated with, endorsed by, or connected to MLB, any team, or any player.</p>
<h2>Watch</h2>
${channelParagraph}
<h2>The network</h2>
<p>Baseball In The Numbers is part of ${hubLink()}.</p>
${privacy}
</div>`;
  const about = layout({
    title: `About | ${config.channelName}`,
    description:
      "What Baseball In The Numbers publishes, how the locked stats and sources are shown, and the site disclaimers.",
    canonicalPath: "/about/",
    image: defaultImage,
    imageAlt: config.channelName,
    imageWidth: "1200",
    imageHeight: "630",
    current: "about",
    body: aboutBody,
  });
  const aboutSnippets = [
    "Chase Cattaneo",
    REQUIRED_DISCLAIMER,
    REQUIRED_NARRATION,
    "The YouTube channel link will be added here when the channel URL is known.",
    config.hubLabel,
  ];
  if (hasChannel()) {
    aboutSnippets.splice(3, 1);
  }
  if (analyticsOn()) aboutSnippets.push("This site uses Google Analytics for anonymous traffic stats.");
  pageContains(about, aboutSnippets, "about");
  writeFile("about/index.html", about);

  for (const video of videos) {
    const html = videoPage(video, byKey);
    const snippets = [
      video.title,
      video.summary,
      video.stats.preGameNotice,
      video.stats.resultsNotice,
      video.stats.statsAsOf,
      video.stats.previewCheck,
      REQUIRED_DISCLAIMER,
      REQUIRED_NARRATION,
      ...video.stats.photoCredits,
      ...video.stats.stats.flatMap((stat) => [
        stat.label,
        stat.value,
        stat.meaning,
        stat.asOf,
        ...stat.sources.map((source) => source.name),
      ]),
      ...Object.entries(video.stats.definitions || {}).flatMap(([term, text]) => [term, text]),
      ...(video.stats.chapters || []).flatMap((chapter) => [chapter.time, chapter.title]),
    ].filter(Boolean);
    pageContains(html, snippets, video.key, { allowVideoUrls: true });
    if (!html.includes("https://www.youtube-nocookie.com/embed/")) fail(`${video.key} embed host`);
    if (html.includes("youtube.com/embed/")) fail(`${video.key} uses the cookie embed host`);
    writeFile(`videos/${video.key}/index.html`, html);
  }

  const missing = layout({
    title: `Page not found | ${config.channelName}`,
    description: "That page is not on the Baseball In The Numbers site.",
    canonicalPath: "",
    image: defaultImage,
    imageAlt: config.channelName,
    imageWidth: "1200",
    imageHeight: "630",
    robots: "noindex",
    body: `<div class="wrap page-intro prose">
<h1 class="page-title">Page not found</h1>
<p>That page is not on this site.</p>
<p><a href="/">Home</a> · <a href="/videos/">Videos</a> · <a href="/about/">About</a></p>
</div>`,
  });
  pageContains(missing, ["Page not found", REQUIRED_DISCLAIMER, REQUIRED_NARRATION], "404");
  writeFile("404.html", missing);

  const urls = [
    { loc: `${config.siteUrl}/`, lastmod: newest },
    { loc: `${config.siteUrl}/videos/`, lastmod: newest },
    { loc: `${config.siteUrl}/about/`, lastmod: newest },
    ...videos.map((video) => ({
      loc: `${config.siteUrl}/videos/${video.key}/`,
      lastmod: ymdInPT(video.publishedAt),
    })),
  ];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${escapeHtml(url.loc)}</loc><lastmod>${url.lastmod}</lastmod></url>`).join("\n")}
</urlset>
`;
  writeFile("sitemap.xml", sitemap);
  writeFile("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
  writeFile("CNAME", "baseball.sportsinthenumbers.com\n");
  writeFile(".nojekyll", "");
  writeFile(
    "site.webmanifest",
    `${JSON.stringify(
      {
        name: config.channelName,
        short_name: "Baseball",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
        theme_color: "#10141A",
        background_color: "#10141A",
        display: "standalone",
      },
      null,
      2,
    )}\n`,
  );

  console.log(`Built ${videos.length} videos and ${metrics.length} metric definitions into ${dist}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
