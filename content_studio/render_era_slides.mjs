// 年代ごとのカルーセルスライド（1080x1350）を、イラスト付きで一括生成する汎用エンジン。
// データファイル（data/<topic>.mjs）が range/name/bullets/media の型と meta を満たしていれば、
// 対象を変えて使い回せる。
// 使い方: node content_studio/render_era_slides.mjs [topic]
//   topic省略時は "vans_authentic_eras"（= data/vans_authentic_eras.mjs）を使う。

import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { heelPatch, sideTag, sole, insole, shoeSole, storefront, skateboard } from "./lib/illustrations.mjs";

const TOPIC = process.argv[2] || "vans_authentic_eras";
const topicModule = await import(`./data/${TOPIC}.mjs`);
const { summary, meta } = topicModule;
// 全トピック共通の最終ページ（フォロー誘導）の設定
const { brand: brandConfig } = await import("./data/_brand.mjs");

// ローカル環境(npm installでnode_modulesにplaywrightが入る)と、このサンドボックス環境
// (グローバルパスにしかplaywrightが無い)の両方で動くようにフォールバックしている。
const require = createRequire(import.meta.url);
const SANDBOX_PLAYWRIGHT = "/opt/node22/lib/node_modules/playwright";
let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  ({ chromium } = require(SANDBOX_PLAYWRIGHT));
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, "output");
const ASSETS_DIR = path.join(__dirname, "assets");

const WIDTH = 1080;
const HEIGHT = 1350;
const BRAND = meta.brand;
const SERIES = meta.series;
const BG = meta.bg || "#F4F3EF";

const ILLUSTRATORS = { heelPatch, sideTag, sole, insole, shoeSole, storefront, skateboard };

// 未配置の photo を取り除いた eras（取り除いた項目は SVG イラストで仮表示される）
const stripMissing = (era) => ({
  ...era,
  media: era.media.map((m) => (m.photo && !photoExists(m.photo) ? { ...m, photo: undefined } : m)),
});
const eras = topicModule.eras.map(stripMissing);
// extras（任意）: 年代ページと同じ見た目の「特集ページ」（例: 507XXの脇ハギ解説）。
// 年代ページの後・早見ガイドの前に入り、早見ガイドの表には含めない。
const extras = (topicModule.extras || []).map(stripMissing);

const photoDataUriCache = new Map();
function photoDataUri(relPath) {
  if (!photoDataUriCache.has(relPath)) {
    const buf = fs.readFileSync(path.join(ASSETS_DIR, relPath));
    const ext = path.extname(relPath).slice(1).toLowerCase();
    const mime = ext === "png" ? "image/png" : "image/jpeg";
    photoDataUriCache.set(relPath, `data:${mime};base64,${buf.toString("base64")}`);
  }
  return photoDataUriCache.get(relPath);
}

// メインタイトル用の極太コンデンストフォント（Bebas Neue）をbase64埋め込みで使う。
// 日本語部分はグリフが無いためIPAGothicにフォールバックする。
const BEBAS_BASE64 = fs.readFileSync(path.join(ASSETS_DIR, "fonts/BebasNeue-Regular.ttf")).toString("base64");

// photo に書いたファイルがまだ無い場合（Gemini画像の到着待ちなど）は、警告だけ出して
// SVGイラストで仮表示する。下書き段階からデータに最終的な photo パスを書いておけるようにするため。
function photoExists(relPath) {
  const ok = !!relPath && fs.existsSync(path.join(ASSETS_DIR, relPath));
  if (relPath && !ok) console.warn(`  (未配置の画像: ${relPath} → 仮表示)`);
  return ok;
}

function mediaVisual(item) {
  if (item.photo) {
    return `<img src="${photoDataUri(item.photo)}" alt="${item.caption}">`;
  }
  return ILLUSTRATORS[item.type](item.props);
}

// meta.photoFit === "cover" のとき、写真はグレーの余白なしで枠いっぱいに描く（はみ出す部分は切れる）。
// SVGイラストは従来どおり余白ありのまま。未指定のトピック（VANS等）は従来の見た目のまま。
function fillClass(item) {
  return item.photo && meta.photoFit === "cover" ? " photo-fill" : "";
}

function mediaCardHtml(item) {
  return `
    <div class="media-card">
      <div class="media-art${fillClass(item)}">${mediaVisual(item)}</div>
      <div class="media-caption">${item.caption}</div>
    </div>
  `;
}

// 「」で囲まれた用語を太字にする（見分けポイントの用語を目立たせる）
function emphasizeQuoted(text) {
  return text.replace(/「([^」]+)」/g, "<strong>「$1」</strong>");
}

// 本文用の「長体（横幅を絞ったコンデンスト）」効果。タイトル（Bebas Neue使用箇所）には使わない。
function tai(innerHtml) {
  return `<div class="tai-wrap"><div class="tai-scale">${innerHtml}</div></div>`;
}

function sharedStyle() {
  return `
  /* 日本語の本文を単語の途中（「チェー／ン」等）で折り返さない（Chromiumの文節単位改行） */
  li { word-break: auto-phrase; }
  /* photoFit: "cover" 用：枠いっぱいに写真を描く（枠の外寸は余白ありのときと同じ） */
  .media-art.photo-fill { padding: 0; height: 166px; }
  .idx-thumb.photo-fill { padding: 0; overflow: hidden; }
  .media-art.photo-fill img, .idx-thumb.photo-fill img {
    width: 100%; height: 100%; max-width: none; max-height: none;
    object-fit: cover; border-radius: 0;
  }
  @font-face {
    font-family: "Bebas Neue";
    src: url(data:font/ttf;base64,${BEBAS_BASE64}) format("truetype");
    font-weight: 400;
    font-style: normal;
  }
  html, body {
    margin: 0; padding: 0;
    width: ${WIDTH}px; height: ${HEIGHT}px;
    background: ${BG};
    font-family: "IPAGothic", "IPAゴシック", sans-serif;
  }
  .slide {
    position: relative;
    width: ${WIDTH}px; height: ${HEIGHT}px;
    overflow: hidden;
    box-sizing: border-box;
    padding: 60px 66px 44px;
    display: flex;
    flex-direction: column;
    background: ${BG};
  }
  .topbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .topbar .brand {
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 20px;
    letter-spacing: 3px;
    color: #4a4a47;
  }
  .topbar .page {
    font-size: 16px;
    color: #8a8a84;
    border: 2px solid #8a8a84;
    border-radius: 999px;
    padding: 3px 14px;
  }
  .tai-wrap { overflow: hidden; }
  .tai-scale {
    display: block;
    width: 125%;
    transform: scaleX(0.8);
    transform-origin: left top;
  }
  .display-title {
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-weight: 700;
    letter-spacing: 4px;
  }
  .swipe-hint {
    position: absolute;
    left: 66px;
    bottom: 22px;
    display: flex;
    align-items: center;
    gap: 10px;
    background: #262019;
    color: #f0f0ee;
    border-radius: 999px;
    padding: 11px 28px;
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 24px;
    letter-spacing: 3px;
    box-shadow: 0 8px 18px rgba(0,0,0,0.25);
  }
  .swipe-hint-sub {
    position: absolute;
    left: 66px;
    bottom: 20px;
    display: flex;
    align-items: center;
    gap: 8px;
    background: #262019;
    color: #f0f0ee;
    border-radius: 999px;
    padding: 9px 24px;
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 21px;
    letter-spacing: 2px;
    box-shadow: 0 8px 18px rgba(0,0,0,0.25);
  }
  .flourish {
    position: absolute;
    right: 30px;
    bottom: 24px;
    font-family: Georgia, "Times New Roman", serif;
    font-style: italic;
    font-size: 17px;
    color: #8a8a84;
    letter-spacing: 0.5px;
  }
  `;
}

function coverHtml(total) {
  // 表紙イラストが未配置なら、単色のプレースホルダーで仮表示する
  const heroUri = photoExists(meta.heroImage)
    ? photoDataUri(meta.heroImage)
    : "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="100%" height="100%" fill="#ddd9cf"/><text x="50%" y="50%" text-anchor="middle" font-size="48" fill="#8a8a84" font-family="sans-serif">COVER (pending)</text></svg>');
  const overviewBulletsHtml = meta.overviewBullets.map((b) => `<li>${emphasizeQuoted(b)}</li>`).join("");
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<style>
  ${sharedStyle()}
  .header { text-align: center; margin-top: 6px; }
  .brand-badge {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    background: #262019;
    color: #f0f0ee;
    border-radius: 999px;
    padding: 7px 26px;
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 17px;
    letter-spacing: 4px;
    margin-bottom: 18px;
  }
  .title {
    font-size: 84px;
    letter-spacing: 5px;
    color: #1a1a1a;
    margin: 0;
    line-height: 1;
  }
  .subtitle {
    font-size: 29px;
    font-weight: 700;
    color: #262019;
    margin-top: 20px;
    letter-spacing: 1px;
  }
  .hero-frame {
    margin: 24px auto 20px;
    width: 100%;
    max-width: 900px;
    aspect-ratio: 1263 / 848;
    border-radius: 18px;
    overflow: hidden;
    box-shadow: 0 18px 34px rgba(0,0,0,0.18);
    background: #fffdf6;
  }
  .hero-frame img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
  .overview {
    background: #fffdf6;
    border: 1.5px solid #262019;
    border-radius: 16px;
    padding: 24px 30px;
    margin: 0 6px;
  }
  .overview-heading {
    font-size: 21px;
    font-weight: 700;
    color: #262019;
    margin-bottom: 14px;
  }
  .overview ul strong { font-weight: 700; }
  .overview ul {
    margin: 0;
    padding-left: 26px;
    font-size: 24px;
    line-height: 1.7;
    color: #262019;
  }
</style>
</head>
<body>
  <div class="slide">
    <div class="topbar">
      <div class="brand">${BRAND} ・ ${SERIES}</div>
      <div class="page">1 / ${total}</div>
    </div>
    <div class="header">
      <div class="brand-badge">${meta.badge}</div>
      <h1 class="title display-title">${SERIES}</h1>
      <div class="subtitle">${tai(meta.subtitle)}</div>
    </div>
    <div class="hero-frame"><img src="${heroUri}" alt="${meta.heroAlt || SERIES}"></div>
    <div class="overview">
      <div class="overview-heading">${meta.overviewHeading}</div>
      ${tai(`<ul>${overviewBulletsHtml}</ul>`)}
    </div>
    <div class="swipe-hint">SWIPE FOR DETAILS <span class="arrow">→</span></div>
    <div class="flourish">${SERIES}</div>
  </div>
</body>
</html>`;
}

function eraSectionHtml(era) {
  const mediaHtml = era.media.map(mediaCardHtml).join("");
  const bulletsHtml = era.bullets.map((b) => `<li>${emphasizeQuoted(b)}</li>`).join("");
  const triviaHtml = era.trivia ? `<div class="trivia">${era.trivia}</div>` : "";
  return `
    <div class="era-section">
      <div class="era-heading">
        <h2 class="era-name display-title">${era.name}</h2>
        <div class="era-divider">
          <span class="era-divider-line"></span>
          <span class="era-badge">${era.range}</span>
          <span class="era-divider-line"></span>
        </div>
      </div>
      <div class="media-row">${mediaHtml}</div>
      <div class="points">
        <div class="points-heading">
          <span class="points-label">CHECK POINT</span>
          <span class="points-line"></span>
        </div>
        ${tai(`<ul>${bulletsHtml}</ul>`)}
        ${triviaHtml}
      </div>
      <div class="era-flourish">${SERIES}</div>
    </div>
  `;
}

// 1ページに1〜2年代分をまとめて表示する（1年代だけだと余白がスカスカになるため）
function spreadHtml(erasGroup, index, total) {
  const sectionsHtml = erasGroup
    .map((era, i) => eraSectionHtml(era) + (i < erasGroup.length - 1 ? '<hr class="divider">' : ""))
    .join("");

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<style>
  ${sharedStyle()}
  .content {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .era-section {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 10px 10px 56px;
  }
  .divider {
    width: 100%;
    border: none;
    border-top: 2.5px dashed #c8c8c2;
    margin: 6px 0;
  }
  .era-heading { text-align: center; width: 100%; margin-bottom: 26px; }
  .era-name {
    font-size: 50px;
    color: #262019;
    margin: 0;
  }
  .era-divider {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 18px;
    margin-top: 18px;
  }
  .era-divider-line {
    flex: 1;
    max-width: 230px;
    height: 2px;
    background: #3a332a;
    opacity: 0.35;
  }
  .era-badge {
    display: inline-block;
    background: #262019;
    color: #f0f0ee;
    font-size: 21px;
    font-weight: 700;
    padding: 6px 22px;
    border-radius: 8px;
    letter-spacing: 0.5px;
    white-space: nowrap;
  }
  /* 写真を大きく見せるため、横1列×4枚 → 2列×2段のグリッドにしている（全トピック共通） */
  .media-row {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 18px 22px;
    width: 100%;
    max-width: 920px;
    margin-bottom: 26px;
  }
  .media-card {
    text-align: center;
  }
  .media-art {
    background: #b3afa4;
    border: 1.5px solid #1a1a1a;
    border-radius: 12px;
    padding: 8px;
    height: 268px;
    box-sizing: content-box;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .media-art svg { max-width: 92%; max-height: 92%; display: block; }
  .media-art img { max-width: 92%; max-height: 92%; display: block; object-fit: contain; border-radius: 4px; }
  .media-art.photo-fill { height: 284px; }
  .media-caption {
    margin-top: 8px;
    font-size: 17px;
    color: #4a4a47;
    letter-spacing: 0.3px;
  }
  .points {
    background: #fffdf6;
    border: 1.5px solid #262019;
    border-radius: 16px;
    padding: 22px 30px;
    margin: 0 6px;
    max-width: 920px;
    width: 100%;
    box-sizing: border-box;
  }
  .points-heading {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 14px;
  }
  .points-label {
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 21px;
    letter-spacing: 3px;
    color: #262019;
    white-space: nowrap;
  }
  .points-line {
    flex: 1;
    height: 2px;
    background: #262019;
    opacity: 0.25;
  }
  .points ul {
    margin: 0;
    padding-left: 26px;
    font-size: 23px;
    line-height: 1.6;
    color: #262019;
  }
  .points ul strong { font-weight: 700; }
  .points .trivia {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1.5px dashed #c8c8c2;
    font-size: 17px;
    color: #6b6b66;
  }
  .era-flourish {
    position: absolute;
    right: 26px;
    bottom: 6px;
    font-family: Georgia, "Times New Roman", serif;
    font-style: italic;
    font-size: 17px;
    color: #8a8a84;
    letter-spacing: 0.5px;
  }
</style>
</head>
<body>
  <div class="slide">
    <div class="topbar">
      <div class="brand">${BRAND} ・ ${SERIES}</div>
      <div class="page">${index} / ${total}</div>
    </div>
    <div class="content">${sectionsHtml}</div>
    <div class="swipe-hint-sub">SWIPE →</div>
  </div>
</body>
</html>`;
}

// カルーセル最後の「まとめ」ページ：6年代の早見表（左＝年代情報／右＝4項目のディテール写真）＋ CTA。
function summaryHtml(erasList, summaryData, index, total) {
  const rows = erasList
    .map((era, i) => {
      const thumbsHtml = era.media
        .map((item) => `<div class="idx-thumb${fillClass(item)}">${mediaVisual(item)}</div>`)
        .join("");
      return `
      <div class="idx-row">
        <div class="idx-left">
          <div class="idx-num">${i + 1}</div>
          <div class="idx-text">
            <div class="idx-badge">${era.range}</div>
            <div class="idx-name">${era.name}</div>
          </div>
        </div>
        <div class="idx-thumbs">${thumbsHtml}</div>
      </div>`;
    })
    .join("");

  // summary.columns（任意）があれば、早見表の写真列の上にディテール名の見出しを出す。
  // 例: columns: ["紙パッチ", "ボタン裏刻印", ...]（各年代の media と同じ並び順で書く）
  const columns = summaryData.columns || [];
  // 年代が3つ以下だと行が少なくページ下半分が空くため、年代名を写真の上に置く
  // 「ゆったり」レイアウトに切り替え、写真を大きく（横幅いっぱい）表示する。
  const roomy = erasList.length <= 3;
  const headHtml = columns.length
    ? `<div class="idx-head"><div class="idx-head-spacer"></div><div class="idx-head-cols">${columns
        .map((c) => `<div class="idx-head-col">${c}</div>`)
        .join("")}</div></div>`
    : "";

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<style>
  ${sharedStyle()}
  .idx-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    padding: 0 22px;
    margin: 0 4px 8px;
  }
  .idx-head-spacer { width: 280px; flex: none; }
  .idx-head-cols { display: flex; gap: 10px; flex: none; }
  .idx-head-col {
    width: 108px;
    flex: none;
    text-align: center;
    font-size: 14px;
    font-weight: 700;
    color: #262019;
    line-height: 1.25;
    border-bottom: 2px solid #262019;
    padding-bottom: 5px;
  }
  .summary-header { text-align: center; margin: 6px 0 24px; }
  .summary-eyebrow {
    display: inline-block;
    border: 2px solid #262019;
    border-radius: 999px;
    padding: 5px 22px;
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 17px;
    letter-spacing: 4px;
    color: #262019;
    margin-bottom: 16px;
  }
  .summary-heading {
    font-size: 46px;
    color: #1a1a1a;
    margin: 0;
  }
  .index {
    display: flex;
    flex-direction: column;
    gap: 9px;
    margin: 0 4px;
  }
  .idx-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    background: #fffdf6;
    border-radius: 14px;
    padding: 10px 22px;
    box-shadow: 0 10px 22px rgba(0,0,0,0.10);
  }
  .idx-left {
    display: flex;
    align-items: center;
    gap: 14px;
    flex: none;
    width: 280px;
  }
  .idx-num {
    width: 28px;
    height: 28px;
    flex: none;
    border-radius: 7px;
    background: #b23b30;
    color: #fff6ee;
    font-size: 14px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .idx-badge {
    display: inline-block;
    background: #262019;
    color: #f0f0ee;
    font-size: 13px;
    font-weight: 700;
    padding: 2px 11px;
    border-radius: 6px;
    white-space: nowrap;
    margin-bottom: 5px;
  }
  .idx-name {
    font-size: 18px;
    font-weight: 700;
    color: #262019;
    line-height: 1.25;
  }
  .idx-thumbs {
    display: flex;
    gap: 10px;
    flex: none;
  }
  .idx-thumb {
    width: 108px;
    height: 108px;
    flex: none;
    border-radius: 10px;
    background: #b3afa4;
    padding: 6px;
    box-sizing: border-box;
    border: 1.5px solid #1a1a1a;
  }
  .idx-thumb svg { width: 100%; height: 100%; display: block; }
  .idx-thumb img { width: 100%; height: 100%; display: block; object-fit: contain; border-radius: 3px; }
  /* ゆったりレイアウト（年代3つ以下）: 年代名を上に1行で、写真4枚を横幅いっぱいに */
  .roomy .summary-header { margin: 18px 0 34px; }
  .roomy .summary-heading { font-size: 52px; }
  .roomy .idx-head { justify-content: center; margin-bottom: 12px; }
  .roomy .idx-head-spacer { display: none; }
  .roomy .idx-head-cols, .roomy .idx-thumbs { gap: 12px; }
  .roomy .idx-head-col { width: 212px; font-size: 18px; padding-bottom: 7px; }
  .roomy .index { gap: 16px; }
  .roomy .idx-row { flex-direction: column; align-items: stretch; padding: 18px 22px 22px; gap: 14px; }
  .roomy .idx-left { width: auto; }
  .roomy .idx-text { display: flex; align-items: center; gap: 14px; }
  .roomy .idx-badge { margin-bottom: 0; font-size: 16px; padding: 3px 13px; }
  .roomy .idx-name { font-size: 24px; }
  .roomy .idx-num { width: 32px; height: 32px; font-size: 16px; }
  .roomy .idx-thumbs { justify-content: center; }
  .roomy .idx-thumb { width: 212px; height: 172px; }
  .roomy .cta { margin-top: 34px; }
  .cta {
    margin-top: 26px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: center;
  }
  .cta-chips {
    display: flex;
    gap: 14px;
    justify-content: center;
    flex-wrap: wrap;
  }
  .cta-chip {
    display: inline-flex;
    align-items: center;
    background: #262019;
    color: #f0f0ee;
    border-radius: 12px;
    padding: 18px 34px;
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 26px;
    letter-spacing: 2px;
    white-space: nowrap;
  }
  .save-icon {
    width: 24px;
    height: 24px;
    vertical-align: -6px;
  }
  .cta-note {
    margin: 6px 0 0;
    font-size: 16px;
    color: #6b6b66;
    text-align: center;
  }
</style>
</head>
<body>
  <div class="slide${roomy ? " roomy" : ""}">
    <div class="topbar">
      <div class="brand">${BRAND} ・ ${SERIES}</div>
      <div class="page">${index} / ${total}</div>
    </div>
    <div class="summary-header">
      <div class="summary-eyebrow">SUMMARY</div>
      <h1 class="summary-heading display-title">${summaryData.heading}</h1>
    </div>
    ${headHtml}
    <div class="index">${rows}</div>
    <div class="cta">
      <div class="cta-chips">
        <div class="cta-chip">[&nbsp;<svg class="save-icon" viewBox="0 0 24 24" fill="none" stroke="#f0f0ee" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>&nbsp;DON'T FORGET TO SAVE&nbsp;]</div>
      </div>
    </div>
    <div class="swipe-hint-sub">SWIPE →</div>
    <div class="flourish">${SERIES}</div>
  </div>
</body>
</html>`;
}

// 全トピック共通の最終ページ：フォロー・保存・シェアへの誘導（設定は data/_brand.mjs）。
// ─── TAG ARCHIVE レイアウト（meta.layout === "tagArchive"）────────────────────────
// Five Brotherで作った「タグだけを年代順に追う」フォーマット。1ページ＝1章（タグ2〜6枚）。
// 各タグの下に黒い年代バッジ（media.year）と2行キャプション（media.desc、<br>で改行）を出す。
// 枚数で並べ方が変わる: 1〜2枚=縦1列 / 3〜4枚=2列（3枚なら下の1枚は中央） / 5〜6枚=3列。
// タグ写真は明るいベージュの枠に「乗算」で置き、写真の白い余白を背景になじませる（浮いて見えないように）。
const TAG_FRAME_BG = "#E9E5DC";
function tagLayout(n) {
  if (n <= 2) return { cols: 1, artH: 236, cardW: 640 };
  if (n <= 4) return { cols: 2, artH: 250, cardW: 449 };
  return { cols: 3, artH: 250, cardW: 292 };
}
function tagArtHtml(item) {
  return item.photo
    ? `<img src="${photoDataUri(item.photo)}" alt="${item.caption}">`
    : ILLUSTRATORS[item.type](item.props);
}
function tagStyle() {
  return `
  .era-heading { text-align: center; width: 100%; margin-bottom: 26px; }
  .era-name {
    font-size: 50px;
    color: #262019;
    margin: 0;
  }
  .era-divider {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 18px;
    margin-top: 18px;
  }
  .era-divider-line {
    flex: 1;
    max-width: 230px;
    height: 2px;
    background: #3a332a;
    opacity: 0.35;
  }
  .era-badge {
    display: inline-block;
    background: #262019;
    color: #f0f0ee;
    font-size: 21px;
    font-weight: 700;
    padding: 6px 22px;
    border-radius: 8px;
    letter-spacing: 0.5px;
    white-space: nowrap;
  }
  .points {
    background: #fffdf6;
    border: 1.5px solid #262019;
    border-radius: 16px;
    padding: 22px 30px;
    margin: 0 6px;
    max-width: 920px;
    width: 100%;
    box-sizing: border-box;
  }
  .points-heading {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 14px;
  }
  .points-label {
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 21px;
    letter-spacing: 3px;
    color: #262019;
    white-space: nowrap;
  }
  .points-line {
    flex: 1;
    height: 2px;
    background: #262019;
    opacity: 0.25;
  }
  .points ul {
    margin: 0;
    padding-left: 26px;
    font-size: 23px;
    line-height: 1.6;
    color: #262019;
  }
  .points ul strong { font-weight: 700; }
  .tag-content { flex: 1; display: flex; flex-direction: column; align-items: center; padding-bottom: 70px; }
  .tag-content .era-heading { margin: 26px 0 22px; }
  .tag-grid { flex: 1; display: flex; flex-wrap: wrap; gap: 22px; width: 100%; max-width: 920px;
    align-content: center; justify-content: center; }
  .tag-card { display: flex; flex-direction: column; }
  .tag-art { background: ${TAG_FRAME_BG}; border: 1.5px solid #1a1a1a; border-radius: 12px;
    box-shadow: inset 0 0 40px rgba(120,105,80,.18);
    display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .tag-art img { max-width: calc(100% - 40px); max-height: calc(100% - 30px); display: block;
    mix-blend-mode: multiply; filter: brightness(1.07) contrast(1.06); }
  .tag-art svg { max-width: 80%; max-height: 80%; }
  .tag-cap { margin-top: 12px; text-align: center; }
  .tag-year { display: inline-block; font-size: 23px; font-weight: 800; color: #f0f0ee; background: #262019;
    border-radius: 8px; padding: 4px 18px; letter-spacing: .5px; }
  .tag-desc { margin-top: 8px; font-size: 18px; line-height: 1.5; color: #4a4a47; }
  .tag-desc strong { color: #262019; font-weight: 700; }
  .tag-content .points { margin: 22px 0 0; }
  `;
}
function tagChapterHtml(era, index, total) {
  const L = tagLayout(era.media.length);
  const cards = era.media.map((m) => `
    <div class="tag-card" style="width:${L.cardW}px">
      <div class="tag-art" style="height:${L.artH}px">${tagArtHtml(m)}</div>
      <div class="tag-cap">
        <span class="tag-year">${m.year || m.caption}</span>
        ${m.desc ? `<div class="tag-desc">${emphasizeQuoted(m.desc)}</div>` : ""}
      </div>
    </div>`).join("");
  const bulletsHtml = era.bullets.map((b) => `<li>${emphasizeQuoted(b)}</li>`).join("");
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<style>
  ${sharedStyle()}
  ${tagStyle()}
</style>
</head>
<body>
  <div class="slide">
    <div class="topbar">
      <div class="brand">${BRAND} ・ ${SERIES}</div>
      <div class="page">${index} / ${total}</div>
    </div>
    <div class="tag-content">
      <div class="era-heading">
        <h2 class="era-name display-title">${era.name}</h2>
        <div class="era-divider">
          <span class="era-divider-line"></span>
          <span class="era-badge">${era.range}</span>
          <span class="era-divider-line"></span>
        </div>
      </div>
      <div class="tag-grid">${cards}</div>
      <div class="points">
        <div class="points-heading">
          <span class="points-label">CHECK POINT</span>
          <span class="points-line"></span>
        </div>
        ${tai(`<ul>${bulletsHtml}</ul>`)}
      </div>
    </div>
    <div class="swipe-hint-sub">SWIPE →</div>
    <div class="flourish">${SERIES}</div>
  </div>
</body>
</html>`;
}
// まとめ（タグ早見ガイド）: 章ごとに1行、左に章名＋年代幅、右にその章のタグを年代バッジ付きで並べる。
// 行（章）が3行以下だと見出しと表の間が空きすぎるので、タグ画像を少し大きくし、下の余白も減らす（BIG MACで追加）。
function tagSummaryHtml(erasList, summaryData, index, total) {
  const few = erasList.length <= 3;
  // 章が5つ以上・1章のタグが4枚以上（ラルフローレン）でもはみ出さないよう縮める。4章・3枚以下の既存トピックは従来どおり。
  const many = erasList.length > 4;
  const maxTags = Math.max(...erasList.map((e) => e.media.length));
  const tagW = Math.min(200, Math.floor((644 - 12 * (maxTags - 1)) / maxTags));
  const artH = few ? 195 : many ? 92 : 150;
  const rows = erasList.map((era) => `
    <div class="ts-row">
      <div class="ts-left">
        <div class="ts-range">${era.range}</div>
        <div class="ts-name">${era.summaryName || era.name}</div>
      </div>
      <div class="ts-tags">${era.media.map((m) => `
        <div class="ts-tag">
          <div class="ts-art">${tagArtHtml(m)}</div>
          <div class="ts-year">${m.year || m.caption}</div>
        </div>`).join("")}</div>
    </div>`).join("");
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<style>
  ${sharedStyle()}
  .ts-head { text-align: center; margin: 26px 0 22px; }
  .ts-head h2 { margin: 0; font-size: 46px; color: #1a1a1a; letter-spacing: 4px; }
  .ts-list { flex: 1; display: flex; flex-direction: column; justify-content: center; ${few ? "gap: 22px; padding-bottom: 130px;" : many ? "gap: 10px; padding-bottom: 130px;" : "gap: 18px; padding-bottom: 120px;"} }
  .ts-row { display: flex; align-items: center; gap: 18px; background: #fffdf6; border: 1.5px solid #262019;
    border-radius: 14px; padding: ${many ? "9px 18px" : "14px 18px"}; }
  .ts-left { width: 250px; flex: none; }
  .ts-range { display: inline-block; background: #262019; color: #f0f0ee; font-size: 15px; font-weight: 700;
    padding: 3px 10px; border-radius: 6px; white-space: nowrap; }
  .ts-name { margin-top: 8px; font-size: 23px; font-weight: 800; color: #262019; line-height: 1.3; }
  .ts-tags { flex: 1; display: flex; gap: 12px; }
  .ts-tag { width: ${tagW}px; text-align: center; }
  .ts-art { height: ${artH}px; background: ${TAG_FRAME_BG}; border: 1.5px solid #1a1a1a; border-radius: 10px;
    box-shadow: inset 0 0 24px rgba(120,105,80,.18);
    display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .ts-art img { max-width: calc(100% - 20px); max-height: calc(100% - 16px); mix-blend-mode: multiply;
    filter: brightness(1.07) contrast(1.06); }
  .ts-art svg { max-width: 80%; max-height: 80%; }
  .ts-year { margin-top: 6px; font-size: 17px; font-weight: 800; color: #262019; }
  .ts-closing { position: absolute; left: 66px; right: 66px; bottom: 92px; text-align: center; font-size: 21px; color: #4a4a47; }
</style>
</head>
<body>
  <div class="slide">
    <div class="topbar">
      <div class="brand">${BRAND} ・ ${SERIES}</div>
      <div class="page">${index} / ${total}</div>
    </div>
    <div class="ts-head"><h2 class="display-title">${summaryData.heading}</h2></div>
    <div class="ts-list">${rows}</div>
    <div class="ts-closing">${summaryData.closing}</div>
    <div class="swipe-hint-sub">SWIPE →</div>
    <div class="flourish">${SERIES}</div>
  </div>
</body>
</html>`;
}

const ACTION_ICONS = {
  save: `<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>`,
  follow: `<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a7 7 0 0 1 14 0v1"/><path d="M19 8v6M16 11h6"/>`,
  share: `<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>`,
};

function followHtml(index, total) {
  const avatarHtml = brandConfig.avatar
    ? `<img src="${photoDataUri(brandConfig.avatar)}" alt="">`
    : `<div class="mono">VFN</div>`;
  const actionsHtml = brandConfig.actions
    .map(
      (a) => `
      <div class="act">
        <div class="act-icon"><svg viewBox="0 0 24 24" fill="none" stroke="#262019" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ACTION_ICONS[a.icon]}</svg></div>
        <div class="act-label">${a.label}</div>
        <div class="act-text">${a.text}</div>
      </div>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<style>
  ${sharedStyle()}
  .follow {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    margin-top: -10px;
  }
  .eyebrow {
    display: inline-block;
    border: 2px solid #262019;
    border-radius: 999px;
    padding: 5px 22px;
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 17px;
    letter-spacing: 4px;
    color: #262019;
    margin-bottom: 30px;
  }
  .avatar {
    width: 196px;
    height: 196px;
    border-radius: 50%;
    border: 3px solid #262019;
    padding: 7px;
    box-sizing: border-box;
    margin-bottom: 26px;
    box-shadow: 0 12px 26px rgba(0,0,0,0.14);
    background: #fffdf6;
  }
  .avatar img, .avatar .mono {
    width: 100%; height: 100%; border-radius: 50%; display: block; object-fit: cover;
  }
  .avatar .mono {
    background: #262019;
    color: #f0f0ee;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 64px;
    letter-spacing: 6px;
    padding-left: 6px;
    box-sizing: border-box;
  }
  .brand-name {
    font-size: 76px;
    color: #1a1a1a;
    margin: 0;
    line-height: 1;
  }
  .handle {
    /* Bebas Neueは大文字しか無く、小文字のアカウント名が大文字化されてしまうため通常フォントにする */
    margin-top: 14px;
    font-size: 30px;
    font-weight: 700;
    letter-spacing: 1px;
    color: #b23b30;
  }
  .tagline {
    margin-top: 26px;
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 44px;
    letter-spacing: 5px;
    color: #262019;
    display: flex;
    align-items: center;
    gap: 22px;
  }
  .tagline::before, .tagline::after {
    content: "";
    width: 60px;
    height: 2px;
    background: #262019;
  }
  .desc {
    margin-top: 10px;
    font-family: Georgia, "Times New Roman", serif;
    font-style: italic;
    font-size: 23px;
    line-height: 1.6;
    color: #4a4a47;
  }
  .acts {
    display: flex;
    gap: 18px;
    margin-top: 40px;
  }
  .act {
    width: 260px;
    background: #fffdf6;
    border-radius: 14px;
    padding: 24px 16px 22px;
    box-sizing: border-box;
    box-shadow: 0 10px 22px rgba(0,0,0,0.10);
  }
  .act-icon {
    width: 58px;
    height: 58px;
    margin: 0 auto 12px;
    border-radius: 50%;
    background: #b3afa4;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .act-icon svg { width: 28px; height: 28px; }
  .act-label {
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 26px;
    letter-spacing: 3px;
    color: #262019;
  }
  .act-text {
    margin-top: 6px;
    font-family: Georgia, "Times New Roman", serif;
    font-style: italic;
    font-size: 18px;
    line-height: 1.5;
    color: #4a4a47;
  }
  .follow-cta {
    margin-top: 40px;
    display: inline-flex;
    align-items: center;
    gap: 16px;
    background: #262019;
    color: #f0f0ee;
    border-radius: 12px;
    padding: 18px 48px;
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 34px;
    letter-spacing: 4px;
    box-shadow: 0 10px 22px rgba(0,0,0,0.22);
  }
  .follow-cta .arrow {
    font-family: "Bebas Neue", "IPAGothic", sans-serif;
    font-size: 30px;
  }
</style>
</head>
<body>
  <div class="slide">
    <div class="topbar">
      <div class="brand">${BRAND} ・ ${SERIES}</div>
      <div class="page">${index} / ${total}</div>
    </div>
    <div class="follow">
      <div class="eyebrow">${brandConfig.eyebrow || "THANKS FOR READING"}</div>
      <div class="avatar">${avatarHtml}</div>
      <h1 class="brand-name display-title">${BRAND}</h1>
      <div class="handle">${brandConfig.handle}</div>
      <div class="tagline">${brandConfig.tagline}</div>
      <div class="desc">${brandConfig.description}</div>
      <div class="acts">${actionsHtml}</div>
      <div class="follow-cta">${brandConfig.cta}<span class="arrow">→</span></div>
    </div>
    <div class="flourish">${BRAND}</div>
  </div>
</body>
</html>`;
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// サンドボックス環境ではブラウザ本体が固定パスに置かれているのでそこを指定する。
// ローカル環境では `npx playwright install chromium` で入れた既定の場所を使うので指定しない。
const SANDBOX_CHROMIUM = "/opt/pw-browsers/chromium";
const launchOptions = fs.existsSync(SANDBOX_CHROMIUM) ? { executablePath: SANDBOX_CHROMIUM } : {};
const browser = await chromium.launch(launchOptions);
const page = await browser.newPage({
  viewport: { width: WIDTH, height: HEIGHT },
  deviceScaleFactor: 2,
});

// 既存の出力ファイルを一掃してから作り直す（ページ構成が変わり枚数・番号がズレるため）
const PREFIX = meta.outputPrefix;
for (const f of fs.readdirSync(OUT_DIR)) {
  if (f.startsWith(`${PREFIX}_`)) fs.unlinkSync(path.join(OUT_DIR, f));
}

const SPREAD_SIZE = 1; // 1ページあたりの年代数
const spreads = chunk(eras, SPREAD_SIZE);
const pageSpreads = [...spreads, ...extras.map((x) => [x])]; // 年代ページ → 特集ページ
const total = pageSpreads.length + 3; // 表紙 + 年代スプレッド/特集 + まとめ + フォロー誘導（固定）

await page.setContent(coverHtml(total), { waitUntil: "load" });
const coverPath = path.join(OUT_DIR, `${PREFIX}_01_cover.png`);
await page.screenshot({ path: coverPath, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
console.log(`Saved: ${coverPath}`);

for (let i = 0; i < pageSpreads.length; i++) {
  const html = meta.layout === "tagArchive" ? tagChapterHtml(pageSpreads[i][0], i + 2, total) : spreadHtml(pageSpreads[i], i + 2, total);
  await page.setContent(html, { waitUntil: "load" });
  const outPath = path.join(OUT_DIR, `${PREFIX}_${String(i + 2).padStart(2, "0")}.png`);
  await page.screenshot({ path: outPath, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
  console.log(`Saved: ${outPath}`);
}

const summaryIndex = pageSpreads.length + 2;
const summaryPageHtml = meta.layout === "tagArchive" ? tagSummaryHtml(eras, summary, summaryIndex, total) : summaryHtml(eras, summary, summaryIndex, total);
await page.setContent(summaryPageHtml, { waitUntil: "load" });
const summaryPath = path.join(OUT_DIR, `${PREFIX}_${String(summaryIndex).padStart(2, "0")}_summary.png`);
await page.screenshot({ path: summaryPath, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
console.log(`Saved: ${summaryPath}`);

const followIndex = summaryIndex + 1;
await page.setContent(followHtml(followIndex, total), { waitUntil: "load" });
const followPath = path.join(OUT_DIR, `${PREFIX}_${String(followIndex).padStart(2, "0")}_follow.png`);
await page.screenshot({ path: followPath, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
console.log(`Saved: ${followPath}`);

await browser.close();
