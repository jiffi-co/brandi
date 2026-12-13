#!/usr/bin/env node
/**
 * The brandi command line. Everything the brand-system skill does that can be
 * deterministic happens here, so the skill spends its turns on judgement rather
 * than on arithmetic it would get subtly wrong.
 *
 *   brandi init [--name "Acme"] [--dir brand]
 *   brandi status
 *   brandi scan [--root .]            find logos, tokens, sites, copy already on disk
 *   brandi set <path> <value>         edit one field of the brand file
 *   brandi evidence --claim ... --provenance supplied|extracted|published|decided|assumed|open
 *   brandi decision --decision ... --rationale ...
 *   brandi question --question ... --why ...
 *   brandi system                     resolve and audit the design system
 *   brandi tokens [--out brand/tokens] [--prefix acme] [--strict-dimensions]
 *   brandi sheets [--out <dir>]       write the specification artboards
 *   brandi canvas --dir <dir> --title "Acme brand" [--live <canvas.json>] [--all] [--system <url> [--system-version <id>]] [--json]   the files and calls for a Design canvas (with --live, only what changed)
 *   brandi validate --dir <dir>       check artboards before they are published
 *   brandi book [--pdf] [--print] [--publish]  the brand book: a 16:9 deck, or the A4 print book with --print;
 *                                     --publish writes it as a page to publish, its images beside it
 *   brandi logo <plan|refine|trace|wordmark|lockup|import|audit|board|pick|master|colour|status>
 *   brandi images <dir> [--check]      measure supplied photography before planning
 *   brandi illustration [add <files...> --set "Christmas" | remove <files...>]
 *                                     the finished illustration library the book and handover carry
 *   brandi mockup grid <photo>         read a surface's corners off a real photograph
 *   brandi mockup build                composite the brand onto the recorded surfaces
 *   brandi assets [--out <dir>]        derive the asset pack from the master SVG
 *   brandi media <status|models|use|plan|list|add|set|trial|cost|run|import|board|pick|approve>
 *                                     photography, scenes, motion, sound and logo sparks
 *                                     through Higgsfield, when it is installed
 *   brandi handoff [--out <dir>]       assemble the package a client is given
 *   brandi guardian [--out <dir>]     emit the enforcement skill
 *   brandi fonts                      check the typefaces actually load from Google Fonts
 *   brandi check <paths...> [--limit N]  hold work against the brand
 *   brandi complete <phase>           mark a phase done and advance
 *   brandi product tokens [--input <file>] [--out product]
 *                                     the product layer: every role a working screen needs,
 *                                     in both themes, solved for contrast and audited
 *   brandi product measure --url <site> [--follow n]  the brand's live shapes, for where the guidelines are silent
 *   brandi product fonts [--subset latin]  the brand's faces as files, from Google Fonts where it hosts them
 *   brandi product audit [--tokens product/tokens.json]
 *                                     measure every declared pair in both themes
 *   brandi product globals [--tokens product/tokens.json] [--out product/globals.css]
 *                                     the starter's globals.css for Next.js, Tailwind 4 and shadcn
 *   brandi product theme [--tokens product/tokens.json] [--out product/shadcn-theme.json]
 *                                     the system as a shadcn registry:theme item, for any shadcn project
 *   brandi product starter [--out product/starter] [--kit] [--alias @scope/name] [--system-css]
 *                                     the product kit as a Next.js starter, dressed in the tokens
 *   brandi product bundle [--starter product/starter]
 *                                     the canvas bundle from the starter's own components, and
 *                                     every component's card and preview from its definition
 *   brandi product boards             foundation and component boards from the tokens and definitions
 *   brandi product ds --title <name>  the Design System artifact, assembled for publishing
 *   brandi product gates [--round N]  the machine gates for a round, every tool version recorded
 *   brandi product round --round N    the round held against the bar, with the judged gates
 *   brandi product specs              check platform specs and report their coverage
 *   brandi product standards          the monthly standards check, and its report
 *   brandi product drift              canvas against system against code
 *   brandi product sync --from <dir>  pull a shipped product back into the system
 *
 * Every command prints a short human summary, and `--json` prints the machine
 * form instead, so the skill can read a result without parsing prose.
 */

import { readFile, writeFile, mkdir, mkdtemp, readdir, rm, stat, copyFile, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  emptyBrand, loadBrand, saveBrand, validateBrand, checkFieldPath, completePhase, status as brandStatus, migrateBrand,
  systemInputFromBrand, addDecision, addEvidence, addOpenQuestion, slugify, PHASES, PROVENANCE,
} from './brandfile.mjs';
import { buildSystem, assertPublishable } from './system.mjs';
import { buildProductTokens, auditProductTokens, auditSummary, toProductCss, shapeKitDefaults, textureMove, neutralsInWords } from './producttokens.mjs';
import { measurePages, summarise as summariseShapes } from './productmeasure.mjs';
import { fetchFonts } from './productfonts.mjs';
import { toStarterGlobals, toShadcnTheme } from './productglobals.mjs';
import { systemIdentity, writeStarter, buildBundle } from './productstarter.mjs';
import { CHARACTER_STATES } from './productbrand.mjs';
import { runGates, judgeRound, roundMarkdown, publishedSection, serveStarter, starterRoutes, WIDTHS, MACHINE_GATES } from './productgates.mjs';
import { loadSpecs, checkSpec, coverage, compareMarkers, standardsReport, fetchMarker, writeStale, loadSources, PLATFORMS, specPlatforms } from './productspecs.mjs';
import { loadDefinitions } from './productdocs.mjs';
import { driftCheck, driftReport } from './productdrift.mjs';
import { compareProduct, syncReport, applyTokens, provenance } from './productsync.mjs';
import { writeBoards as writeProductBoards } from './productboards.mjs';
import { assembleDesignSystem } from './productds.mjs';
import { toDtcg, toCss, toTailwind, toTypeScript } from './tokens.mjs';
import { specificationSheets, CONTENTS_MARKER } from './artboards.mjs';
import { artboard as artboardOf } from './canvas.mjs';
import { canvasManifest, validateCanvas, validateArtboard, findOverlaps, FRAMES, forDesignCanvas, designIndex, checkSystemRecord, localStylesheets } from './canvas.mjs';
import { extractColors } from './color.mjs';
import { renderBrandBook, renderBrandDeck, pdfChromeArgs, splitInlineImages, asPageFragment } from './brandbook.mjs';
import { toPreviewHtml, screenshot, findChrome, runChrome, declaredFrame } from './preview.mjs';
import { emitGuardianSkill, checkFiles, checkPromises, linkForCodex, GENERATED_MARKER } from './guardian.mjs';
import { buildAssetPack } from './assets.mjs';
import { regionsOf, resolveColourway, renderColourway } from './logocolour.mjs';
import { buildHandoff } from './handoff.mjs';
import { catalogueImages, summarise } from './images.mjs';
import { gridPage, mockupBody, validateCorners } from './mockup.mjs';
import { imageSize } from './imagesize.mjs';
import {
  probeHiggsfield, statusText as mediaStatusText, dealSlots, parseKinds, loadPlan, savePlan, emptyPlan, mergePlan,
  slotState, promptIsStale, spentOf, setSlotField, newSlot, estimate, runSlots, importJob, findResult, approveResults,
  renderFrames, writeBoards, planPath, cleanError, findFfmpeg, DEFAULT_BUDGET, USAGE as MEDIA_USAGE, runningNow, takeRunLock,
  loadCatalogue, saveCatalogue, fetchCatalogue, catalogueIsStale, newSince, candidatesFor, chooseModel, pinModel,
  fitParams, NEEDS, KINDS as MEDIA_KINDS, trialModels, trialSlot,
} from './media.mjs';

// fileURLToPath, not url.pathname: pathname percent-encodes spaces, so a
// checkout under "My Projects" silently resolves to a path that does not exist.
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Argument handling
// ---------------------------------------------------------------------------

/**
 * Flags that never take a value. Without this list, `check --json path/x.css`
 * reads the path as the value of --json, drops it, and silently checks the
 * whole project instead: the wrong answer, delivered confidently.
 */
const BOOLEAN_FLAGS = new Set(['json', 'force', 'pdf', 'help', 'strict-dimensions', 'check', 'clear', 'system-css']);
// Flags that may be given more than once, each time adding a value: `--url a --url b` is both pages. Any other flag
// given twice keeps its last value, and one given once stays a plain value.
const REPEATABLE_FLAGS = new Set(['url', 'route']);

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  // Where each positional sat in the raw argv. A subcommand that parses its own
  // arguments needs the untouched tail, and reconstructing it from `positional`
  // is impossible because every flag has already been taken out.
  const positionalAt = [];
  const set = (k, v) => { flags[k] = REPEATABLE_FLAGS.has(k) && flags[k] !== undefined ? [].concat(flags[k], v) : v; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split('=');
      if (inline !== undefined) set(k, inline);
      else if (BOOLEAN_FLAGS.has(k)) flags[k] = true;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) set(k, argv[++i]);
      else set(k, true);
    } else {
      positional.push(a);
      positionalAt.push(i);
    }
  }
  return { flags, positional, positionalAt };
}

const out = { json: false };
function emit(human, machine) {
  if (out.json) console.log(JSON.stringify(machine ?? {}, null, 2));
  else console.log(human);
}
function fail(message, machine) {
  if (out.json) console.log(JSON.stringify({ ok: false, error: message, ...machine }, null, 2));
  else console.error(message);
  process.exitCode = 1;
}

/**
 * A numeric flag that is silently wrong is worse than one that is loudly
 * missing: `--limit abc` used to become NaN, and `slice(0, NaN)` prints an
 * empty report that looks like a clean bill of health.
 */
function intFlag(flags, name, fallback, { min = 1, max = 100000 } = {}) {
  if (flags[name] === undefined) return fallback;
  // A bare `--limit` parses as `true`, and `Number(true)` is 1: a silent report
  // of one finding is not what anyone typing that meant.
  const raw = flags[name] === true ? '' : String(flags[name]);
  const n = Number(raw);
  if (raw === '' || !Number.isInteger(n) || n < min || n > max) {
    throw new Error(`--${name} takes a whole number between ${min} and ${max}, not "${raw}".`);
  }
  return n;
}

/** "1 file", "2 files". A tool about craft should not print "1 files". */
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const brandPath = (flags) => path.resolve(flags.dir ?? 'brand', 'brand.json');

async function needBrand(flags) {
  const file = brandPath(flags);
  if (!existsSync(file)) {
    throw new Error(`No brand file at ${file}. Run: brandi init --name "Your brand"`);
  }
  return { file, brand: await loadBrand(file) };
}

// ---------------------------------------------------------------------------
// init
// ---------------------------------------------------------------------------

async function cmdInit(flags) {
  const file = brandPath(flags);
  if (existsSync(file) && !flags.force) {
    return fail(`${file} already exists. Pass --force to start over, which discards every decision in it.`);
  }
  const name = typeof flags.name === 'string' ? flags.name : null;
  const brand = emptyBrand({ name });
  await saveBrand(file, brand);
  await mkdir(path.join(path.dirname(file), 'assets', 'logos'), { recursive: true });
  await mkdir(path.join(path.dirname(file), 'canvas'), { recursive: true });
  // brand.json points its $schema at a sibling, so ship the sibling. A dangling
  // $schema is worse than none: the editor says nothing and nobody notices.
  const schemaSource = path.join(HERE, '..', 'schemas', 'brand.schema.json');
  if (existsSync(schemaSource)) {
    await copyFile(schemaSource, path.join(path.dirname(file), 'brand.schema.json'));
  }
  emit(
    `Created ${path.relative(process.cwd(), file)}${name ? ` for ${name}` : ''}.\n` +
      `Phase: recon. Next: brandi scan`,
    { ok: true, file, phase: brand.brandi.phase },
  );
}

// ---------------------------------------------------------------------------
// status
// ---------------------------------------------------------------------------

async function cmdStatus(flags) {
  const { brand } = await needBrand(flags);
  const s = brandStatus(brand);
  // A file with no brandi block has no phase, and the first phase is where it
  // is. Printing "vundefined" and "the undefined phase" told the reader nothing
  // about the one thing wrong with the file.
  const phase = s.phase ?? PHASES[0].id;
  const check = validateBrand(brand, { phase });
  const lines = [`${s.name}  ${s.version ? `v${s.version}` : '(no version)'}`, ''];
  for (const p of s.phases) {
    const mark = p.done ? '[x]' : (p.current || (!s.phase && p.id === phase)) ? '[>]' : '[ ]';
    lines.push(`${mark} ${p.name.padEnd(12)} ${p.outcome}`);
  }
  lines.push('');
  lines.push(`evidence ${s.counts.evidence} | decisions ${s.counts.decisions} | open questions ${s.counts.openQuestions}`);
  if (check.errors.length) {
    lines.push('', `Blocking the ${phase} phase:`);
    for (const e of check.errors) lines.push(`  ${e.field}: ${e.message}`);
  }
  if (!brand.brandi?.version) {
    lines.push('', 'This is not a complete brand file. Run `brandi init --force` to start it properly (which discards what is here), or add the missing sections by hand.');
  }
  if (check.warnings.length) {
    lines.push('', 'Worth fixing:');
    for (const w of check.warnings.slice(0, 8)) lines.push(`  ${w.field}: ${w.message}`);
  }
  // The JSON mirrors the text: a file with no phase is at the first one.
  emit(lines.join('\n'), {
    ok: true,
    ...s,
    phase,
    phases: s.phases.map((p) => ({ ...p, current: p.current || (!s.phase && p.id === phase) })),
    check,
  });
}

// ---------------------------------------------------------------------------
// scan
// ---------------------------------------------------------------------------

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'vendor', 'coverage', '.venv', '__pycache__', 'brand']);

async function walk(root, { maxDepth = 4, depth = 0 } = {}) {
  const results = [];
  let entries = [];
  try { entries = await readdir(root, { withFileTypes: true }); } catch { return results; }
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.well-known') continue;
    const full = path.join(root, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name) || depth >= maxDepth) continue;
      results.push(...await walk(full, { maxDepth, depth: depth + 1 }));
    } else {
      results.push(full);
    }
  }
  return results;
}

/**
 * Find what already exists before asking anyone anything. The single biggest
 * cause of a bad brand process is asking a client for material they have
 * already given you.
 */
async function cmdScan(flags) {
  const root = path.resolve(flags.root ?? '.');
  const files = await walk(root, { maxDepth: intFlag(flags, 'depth', 4, { min: 1, max: 32 }) });
  const rel = (f) => path.relative(root, f);

  const logos = files.filter((f) => /logo|wordmark|brandmark|lockup|favicon/i.test(path.basename(f)) && /\.(svg|png|jpe?g|webp|ai|eps|pdf)$/i.test(f));
  const vectors = logos.filter((f) => /\.svg$/i.test(f));
  const tokenFiles = files.filter((f) => /(tokens?|theme|variables|design-system|palette)\.(css|json|scss|ts|js|mjs)$/i.test(path.basename(f)));
  const tailwind = files.filter((f) => /^tailwind\.config\.(js|ts|mjs|cjs)$/i.test(path.basename(f)));
  // Colour lives wherever the project puts it, which in most real codebases is
  // not a stylesheet: inline styles in markup, className strings in components,
  // theme objects in TypeScript. Reading only .css found nothing at all in a
  // real repository whose twenty-one HTML files were full of hex.
  // Markup and components, not arbitrary source. A theme.ts is already caught by
  // the token-file pattern; a random module is noise, and scanning it turns
  // string constants and regex literals into "brand colours".
  const STYLE_BEARING = /\.(css|scss|sass|less|html?|jsx|tsx|vue|svelte|astro)$/i;
  const styles = files
    .filter((f) => STYLE_BEARING.test(f) && !tokenFiles.includes(f) && !/\.(test|spec)\./i.test(f))
    // Shallower files are more likely to be the real design surface than
    // something buried eight directories down.
    .sort((a, b) => a.split(path.sep).length - b.split(path.sep).length)
    .slice(0, 120);
  const fonts = files.filter((f) => /\.(woff2?|otf|ttf)$/i.test(f));
  const screenshots = files.filter((f) => /screenshot|screen|mockup|ui-/i.test(path.basename(f)) && /\.(png|jpe?g|webp)$/i.test(f));
  const copy = files.filter((f) => /\.(md|mdx|txt)$/i.test(f) && !/node_modules/.test(f)).slice(0, 60);
  const pkg = files.find((f) => path.basename(f) === 'package.json' && path.dirname(f) === root);

  let projectName = null;
  let homepage = null;
  if (pkg) {
    try {
      const parsed = JSON.parse(await readFile(pkg, 'utf8'));
      projectName = parsed.name ?? null;
      homepage = parsed.homepage ?? null;
    } catch { /* a broken package.json is not our problem here */ }
  }

  // Colours already in use. Existing usage beats a fresh invention: if a brand
  // has been using a colour for years, that recognition is an asset.
  //
  // A vector logo is the STRONGEST evidence there is, and reading only
  // stylesheets missed it entirely: someone who hands over a logo and a sentence
  // was being told nothing was found, when the thing they handed over contains
  // the palette. Logo colours are weighted far above incidental ones so the
  // ranking reflects what a colour actually means, not how often it was typed.
  const SOURCE_WEIGHT = { logo: 1000, guidelines: 500, token: 20, style: 1 };
  const hexScore = new Map();
  const hexWhere = new Map();
  const note = (hex, kind, file) => {
    hexScore.set(hex, (hexScore.get(hex) ?? 0) + SOURCE_WEIGHT[kind]);
    const seen = hexWhere.get(hex) ?? { kinds: new Set(), files: new Set() };
    seen.kinds.add(kind);
    if (seen.files.size < 3) seen.files.add(rel(file));
    hexWhere.set(hex, seen);
  };

  const fontFamilies = new Map();
  const noteFont = (name, kind) => {
    if (!name) return;
    // An unresolved interpolation is not a typeface. `font-family: ${body}` in a
    // template literal was being reported as a font called "${body".
    if (/[${}`<>()]/.test(name)) return;
    if (!/^[A-Za-z][A-Za-z0-9 .'-]*$/.test(name)) return;
    if (/^(var|inherit|initial|unset|system-ui|-apple-system|sans-serif|serif|monospace|cursive|fantasy|ui-)/i.test(name)) return;
    const prior = fontFamilies.get(name);
    if (!prior || SOURCE_WEIGHT[kind] > SOURCE_WEIGHT[prior]) fontFamilies.set(name, kind);
  };

  const readColours = async (file, kind) => {
    try {
      const text = await readFile(file, 'utf8');
      for (const c of extractColors(text)) note(c.hex.toUpperCase(), kind, file);
      // SVG carries type as an attribute, CSS as a declaration. Both matter.
      for (const m of text.matchAll(/font-family\s*[:=]\s*["']?([^;}"'\n>]+)/gi)) {
        noteFont(m[1].split(',')[0].replace(/['"]/g, '').trim(), kind);
      }
    } catch { /* unreadable file, skip */ }
  };

  // A brand that arrives as guidelines arrives as a PDF. Its text names the colours (HEX with or
  // without the hash, sometimes only as "HEX E31837") and its embedded fonts name the typefaces, so
  // both are read when Poppler is installed, and the summary says what is missing when it is not.
  const guidelinePdfs = files.filter((f) => /\.pdf$/i.test(f) && !logos.includes(f)).slice(0, 4);
  const pantone = new Set();
  let pdfReader = null;
  if (guidelinePdfs.length) {
    const probe = spawnSync('pdftotext', ['-v'], { encoding: 'utf8' });
    pdfReader = probe.error ? null : 'pdftotext';
  }
  for (const f of pdfReader ? guidelinePdfs : []) {
    const text = spawnSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout ?? '';
    for (const c of extractColors(text)) note(c.hex.toUpperCase(), 'guidelines', f);
    for (const m of text.matchAll(/\bHEX\s*[:#]?\s*#?([0-9A-Fa-f]{6})\b/g)) note(`#${m[1].toUpperCase()}`, 'guidelines', f);
    // A code, not the word after it: "an exact PMS match" names no ink.
    for (const m of text.matchAll(/\b(?:PANTONE|PMS)\s+(\d{2,4}(?:\s?[CUM])?|(?:Black|Warm Red|Reflex Blue|Process (?:Blue|Black|Cyan|Magenta|Yellow)|(?:Cool|Warm) Gray \d{1,2})(?:\s?[CUM])?)\b/gi)) {
      pantone.add(m[1].replace(/\s+/g, ' ').trim());
    }
    const embedded = spawnSync('pdffonts', [f], { encoding: 'utf8' }).stdout ?? '';
    for (const line of embedded.split('\n').slice(2)) {
      const name = line.trim().split(/\s+/)[0];
      if (!name) continue;
      // Embedded subsets carry a six-letter prefix; the family is what precedes the style.
      const family = name.replace(/^[A-Z]{6}\+/, '').split(/[-,]/)[0].replace(/(MT|PS|Std|Pro)$/, '')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
      // A layout tool embeds whatever the designer's machine drew a glyph with; an emoji face is not a brand face.
      if (/emoji|symbol|dingbat|wingding|zapf/i.test(family)) continue;
      noteFont(family, 'guidelines');
    }
  }

  for (const f of vectors.slice(0, 20)) await readColours(f, 'logo');
  for (const f of tokenFiles.slice(0, 40)) await readColours(f, 'token');
  for (const f of styles) await readColours(f, 'style');

  const NEUTRALISH = /^#(0{6}|F{6}|([0-9A-F])\2{5})$/;
  const colours = [...hexScore.entries()]
    .filter(([hex]) => !NEUTRALISH.test(hex))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([hex, score]) => {
      const where = hexWhere.get(hex);
      const kinds = [...where.kinds];
      return {
        hex,
        // `count` is kept for anything already reading it, but `from` is what
        // matters: a colour in the logo is a decision, one in a stylesheet may
        // be an accident.
        count: score,
        from: kinds.includes('logo') ? 'logo' : kinds.includes('guidelines') ? 'guidelines' : kinds.includes('token') ? 'tokens' : 'stylesheets',
        files: [...where.files],
      };
    });

  const found = {
    root,
    projectName,
    homepage,
    logos: logos.map(rel),
    vectorLogos: vectors.map(rel),
    tokenFiles: tokenFiles.map(rel),
    tailwindConfig: tailwind.map(rel),
    fonts: fonts.map(rel),
    screenshots: screenshots.map(rel),
    documents: copy.map(rel),
    coloursInUse: colours,
    guidelines: guidelinePdfs.map(rel),
    guidelinesRead: Boolean(pdfReader),
    pantone: [...pantone],
    fontFamiliesInUse: [...fontFamilies.keys()],
    typefacesFromLogo: [...fontFamilies.entries()].filter(([, k]) => k === 'logo').map(([n]) => n),
  };

  const summary = [
    `Scanned ${plural(files.length, 'file')} under ${rel(root) || '.'}`,
    '',
    `logos            ${logos.length}${vectors.length ? ` (${vectors.length} vector)` : ' (none vector)'}`,
    `token files      ${tokenFiles.length}${tailwind.length ? ` + tailwind config` : ''}`,
    `web fonts        ${fonts.length}`,
    `screenshots      ${screenshots.length}`,
    `documents        ${copy.length}`,
    guidelinePdfs.length ? `guidelines PDFs  ${guidelinePdfs.length}${pdfReader ? ' (read)' : ' (not read: install Poppler for pdftotext and pdffonts, then run this again)'}` : '',
    `colours in use   ${colours.length ? colours.slice(0, 6).map((c) => `${c.hex} (${c.from})`).join('  ') : 'none found'}`,
    `typefaces in use ${[...fontFamilies.keys()].slice(0, 6).join(', ') || 'none found'}`,
    pantone.size ? `Pantone          ${[...pantone].slice(0, 8).join(', ')}` : '',
  ].filter((l) => l !== '');
  const fromGuidelines = colours.filter((c) => c.from === 'guidelines');
  if (fromGuidelines.length) {
    summary.push('', `${fromGuidelines.length} colour${fromGuidelines.length === 1 ? '' : 's'} came out of the brand's own guidelines. They are supplied, not candidates: record each with its page before proposing anything.`);
  }
  const fromLogo = colours.filter((c) => c.from === 'logo');
  if (fromLogo.length) {
    summary.push('');
    summary.push(
      `${fromLogo.length} colour${fromLogo.length === 1 ? '' : 's'} came out of the logo itself: ` +
        `${fromLogo.map((c) => c.hex).join(', ')}. That is the strongest evidence there is, so treat ` +
        `these as supplied rather than as candidates, and say so before proposing anything else.`,
    );
  }
  if (!logos.length && !tokenFiles.length && !colours.length && !guidelinePdfs.length) {
    summary.push('', 'Nothing to build on here. This is a from-nothing brand, which is fine: it just means every decision is a decision rather than an inheritance.');
  }
  emit(summary.join('\n'), { ok: true, ...found });
}

// ---------------------------------------------------------------------------
// set
// ---------------------------------------------------------------------------

/**
 * Fields that are genuinely numeric. Everything else stays a string.
 *
 * Guessing by shape turned a tagline of "2024" into the number 2024 and a brand
 * named "007" into 7. A brand file is mostly prose, so the safe default is
 * prose, and a caller who really wants a number can pass JSON.
 */
const NUMERIC_FIELDS = new Set([
  'identity.spaceBase',
  'identity.colour.neutralChroma',
  'identity.colour.accentCount',
  'identity.type.basePx',
  'identity.type.baseMaxPx',
  'identity.type.measureChars',
  'identity.iconography.grid',
  'identity.iconography.strokePx',
  'identity.logo.minSize.printMm',
  'identity.logo.minSize.screenPx',
]);

function coerce(value, field) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^[[{]/.test(value)) {
    try { return JSON.parse(value); } catch { /* treat as a string */ }
  }
  if (NUMERIC_FIELDS.has(field) && /^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

const getPath = (obj, dotted) => dotted.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);

async function cmdSet(flags, positional) {
  const [dotted, ...rest] = positional;
  if (!dotted || !rest.length) return fail('usage: brandi set <path> <value>');
  if (!/^[A-Za-z_$][\w$]*(\.[\w$-]+)*$/.test(dotted)) {
    return fail(`"${dotted}" is not a field path. Use dotted segments, e.g. identity.colour.primary`);
  }
  const { file, brand } = await needBrand(flags);
  // Against the plugin's own schema, not the copy `init` left beside the brand
  // file: that one is whatever version was current when the brand was started.
  const schema = JSON.parse(await readFile(path.join(HERE, '..', 'schemas', 'brand.schema.json'), 'utf8'));
  const raw = rest.join(' ');
  let shape = checkFieldPath(schema, dotted, coerce(raw, dotted));
  // true, false and null are read as JSON, but a text field refuses them as
  // the wrong shape, which would leave no way to write the word itself. When
  // the field takes text, the word is the text.
  if (!shape.ok && /^(true|false|null)$/.test(raw)) {
    const asText = checkFieldPath(schema, dotted, raw);
    if (asText.ok) shape = asText;
  }
  if (!shape.ok) return fail(shape.error, { field: dotted, suggestion: shape.suggestion ?? null });
  // The value as the schema shaped it: "22" offered to a number field is 22.
  const value = shape.value;
  const keys = dotted.split('.');

  // Walk by INDEX, not by indexOf: a repeated segment (voice.examples.0.examples)
  // made indexOf find the first occurrence and pick the wrong container type,
  // which silently discarded the write.
  // An index past the end of a list would pad it with nulls, and a list with
  // holes in it is a file every later command has to guess about. The index
  // equal to the length appends; anything beyond is refused.
  const tooFar = (list, k) => Array.isArray(list) && /^\d+$/.test(k) && Number(k) > list.length;
  let node = brand;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    const nextIsIndex = /^\d+$/.test(keys[i + 1]);
    if (node[k] == null || typeof node[k] !== 'object') node[k] = nextIsIndex ? [] : {};
    if (tooFar(node[k], keys[i + 1])) {
      return fail(`${keys.slice(0, i + 1).join('.')} has ${node[k].length} entries, so index ${keys[i + 1]} would leave a gap. Use ${node[k].length} to append.`, { field: dotted });
    }
    node = node[k];
  }
  node[keys.at(-1)] = value;
  if (dotted === 'meta.name' && !brand.meta.slug) brand.meta.slug = slugify(String(value));
  // A banned face recorded in identity.type is caught where the decision is
  // made, not three commands later. The same one-line warning the forge gives.
  const warnings = [];
  if (/^identity\.type\.(display|body|mono)$/.test(dotted) && typeof value === 'string') {
    const { bannedFaceWarning } = await import('./logo.mjs');
    const w = bannedFaceWarning(value);
    if (w) { warnings.push(w); console.error(w); }
  }
  await saveBrand(file, brand);

  // Read it back off disk. A source of truth that confirms a write it discarded
  // is worse than one that refuses the write.
  const saved = await loadBrand(file);
  const written = getPath(saved, dotted);
  if (JSON.stringify(written) !== JSON.stringify(value)) {
    return fail(
      `${dotted} did not survive being written: expected ${JSON.stringify(value)}, ` +
        `the file now holds ${JSON.stringify(written)}. Nothing was reported as set.`,
    );
  }
  emit(`${dotted} = ${JSON.stringify(value)}`, { ok: true, field: dotted, value, warnings });
}

// ---------------------------------------------------------------------------
// evidence, decisions, open questions
// ---------------------------------------------------------------------------

const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const listOf = (v) => (typeof v === 'string' ? v.split('|').map((x) => x.trim()).filter(Boolean) : []);

/**
 * Record where a statement came from. This is the command that makes the
 * provenance model usable rather than aspirational: without it the skill has
 * nowhere to put what it learns, and the brand book has nothing to cite.
 */
async function cmdEvidence(flags, positional) {
  const { file, brand } = await needBrand(flags);
  const claim = str(flags.claim) ?? str(positional.join(' '));
  const provenance = str(flags.provenance) ?? str(flags.from);
  if (!claim || !provenance) {
    return fail(
      'usage: brandi evidence --claim "..." --provenance <tier> [--source "..."] [--field strategy.purpose]\n' +
        `tiers: ${Object.entries(PROVENANCE).map(([k, v]) => `${k} (${v.note})`).join('\n       ')}`,
    );
  }
  let entry;
  try {
    entry = addEvidence(brand, {
      claim,
      provenance,
      source: str(flags.source),
      field: str(flags.field),
      confidence: str(flags.confidence),
    });
  } catch (e) {
    return fail(e.message);
  }
  await saveBrand(file, brand);
  emit(`${entry.id}  ${PROVENANCE[entry.provenance].label} (${entry.confidence})  ${entry.claim}`, { ok: true, entry });
}

async function cmdDecision(flags, positional) {
  const { file, brand } = await needBrand(flags);
  const decision = str(flags.decision) ?? str(positional.join(' '));
  const rationale = str(flags.rationale) ?? str(flags.because);
  if (!decision || !rationale) {
    return fail('usage: brandi decision --decision "..." --rationale "..." [--alternatives "a|b"] [--owner "..."]\nA decision without its reason is not a decision: a year from now nobody can tell what was deliberate.');
  }
  const entry = addDecision(brand, {
    decision,
    rationale,
    alternatives: listOf(flags.alternatives),
    owner: str(flags.owner),
  });
  await saveBrand(file, brand);
  emit(`${entry.id}  ${entry.date}  ${entry.decision}`, { ok: true, entry });
}

async function cmdQuestion(flags, positional) {
  const { file, brand } = await needBrand(flags);
  const question = str(flags.question) ?? str(positional.join(' '));
  const whyItMatters = str(flags.why) ?? str(flags.matters);
  if (!question || !whyItMatters) {
    return fail('usage: brandi question --question "..." --why "..." [--assumed "..."] [--who "..."] [--changes "..."]\nAn open question is how you avoid inventing an answer. Say what you assumed meanwhile.');
  }
  const entry = addOpenQuestion(brand, {
    question,
    whyItMatters,
    assumedMeanwhile: str(flags.assumed),
    whoCanAnswer: str(flags.who),
    changesIf: str(flags.changes),
  });
  await saveBrand(file, brand);
  emit(`${entry.id}  open  ${entry.question}${entry.assumedMeanwhile ? `\n     assuming meanwhile: ${entry.assumedMeanwhile}` : ''}`, { ok: true, entry });
}

// ---------------------------------------------------------------------------
// system
// ---------------------------------------------------------------------------

/**
 * Resolve the system for a command that is about to produce a deliverable.
 *
 * A failing audit stops here rather than being reported and then ignored. The
 * whole premise is that nothing untrue reaches a deliverable, and an audit that
 * gates nothing downstream is prose, not a gate. `--force` still exists, because
 * sometimes you need the artefact anyway, but it has to be asked for and it is
 * recorded in what the command prints.
 */
async function resolveSystem(flags, { gate = true } = {}) {
  const { file, brand } = await needBrand(flags);
  const check = validateBrand(brand, { phase: 'identity' });
  if (!check.ok) {
    const e = new Error(`The brand file is not ready to build a system:\n${check.errors.map((x) => `  ${x.field}: ${x.message}`).join('\n')}`);
    e.findings = check;
    throw e;
  }
  const system = buildSystem(systemInputFromBrand(brand));
  if (gate) {
    const gateResult = assertPublishable(system, { force: Boolean(flags.force) });
    if (!gateResult.ok) {
      const e = new Error(gateResult.message);
      e.findings = system.audit;
      throw e;
    }
    if (gateResult.forced) console.error(gateResult.message);
    return { file, brand, system, forced: gateResult.forced };
  }
  return { file, brand, system, forced: false };
}

async function cmdSystem(flags) {
  const { file, brand, system } = await resolveSystem(flags, { gate: false });
  const dir = path.dirname(file);
  await writeFile(path.join(dir, 'system.json'), JSON.stringify(system, null, 2) + '\n');

  const lines = [
    `${brand.meta.name ?? 'Brand'} design system resolved.`,
    '',
    `primary       ${system.palettes.brand.seed}`,
    `accents       ${Object.keys(system.palettes).filter((k) => k.startsWith('accent')).map((k) => system.palettes[k].seed).join(' ') || 'none'}`,
    `neutrals      ${system.palettes.neutral.seed} (tinted with the brand hue)`,
    `type          ${system.type.fonts.display ?? '?'} / ${system.type.fonts.body ?? '?'}${system.type.fonts.mono ? ` / ${system.type.fonts.mono}` : ''}`,
    `scale         ${system.type.scale.ratioName ?? system.type.scale.ratio} from ${system.type.scale.basePx}px, ${system.type.scale.steps.length} steps`,
    `shape         ${system.meta.shape} (${system.radius.find((r) => r.name === 'md').px}px base)`,
    `motion        ${system.meta.motion}`,
    `space         ${system.meta.spaceBase}px base, ${system.space.length} steps`,
    '',
    system.audit.ok ? 'Audit passed.' : `Audit FAILED with ${plural(system.audit.errors, 'error')}.`,
  ];
  for (const f of system.audit.findings) {
    lines.push(`  ${f.level.padEnd(5)} ${f.area.padEnd(20)} ${f.message}`);
    if (f.fix) lines.push(`        ${' '.repeat(20)} ${f.fix}`);
  }
  emit(lines.join('\n'), { ok: system.audit.ok, audit: system.audit, systemFile: path.join(dir, 'system.json') });
  if (!system.audit.ok) process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// tokens
// ---------------------------------------------------------------------------

async function cmdTokens(flags) {
  const { file, brand, system } = await resolveSystem(flags);
  const dir = path.resolve(flags.out ?? path.join(path.dirname(file), 'tokens'));
  await mkdir(dir, { recursive: true });
  const written = [];
  const write = async (name, content) => {
    await writeFile(path.join(dir, name), content);
    written.push(path.relative(process.cwd(), path.join(dir, name)));
  };
  // The DTCG dimension type permits px and rem only, so em letter spacing is a
  // documented divergence. --strict-dimensions converts it, at the cost of
  // being exact only at each step's minimum size.
  const letterSpacingUnit = flags['strict-dimensions'] ? 'rem' : 'em';
  await write('tokens.json', JSON.stringify(toDtcg(system, { letterSpacingUnit }), null, 2) + '\n');
  await write('tokens.style-dictionary.json', JSON.stringify(toDtcg(system, { dimensionStyle: 'string', letterSpacingUnit }), null, 2) + '\n');
  await write('tokens.css', toCss(system, { prefix: typeof flags.prefix === 'string' ? flags.prefix : '' }));
  await write('tailwind.css', toTailwind(system));
  await write('tokens.ts', toTypeScript(system));
  emit(`Wrote ${written.length} token files:\n${written.map((w) => `  ${w}`).join('\n')}`, { ok: true, files: written });
}

// ---------------------------------------------------------------------------
// sheets
// ---------------------------------------------------------------------------

async function cmdSheets(flags) {
  const { file, brand, system } = await resolveSystem(flags);
  const dir = path.resolve(flags.out ?? path.join(path.dirname(file), 'canvas'));
  await mkdir(dir, { recursive: true });
  // The mastered mark, when there is one, so the logo sheet specifies the real
  // artwork rather than the name typeset in the display face.
  const logoAssets = await loadLogoAssets(brand, path.dirname(file));
  const masterPath = (brand.identity?.logo?.files ?? []).map((f) => (typeof f === 'string' ? f : f?.path)).find((f) => f && logoAssets[f]?.kind === 'svg');
  const all = specificationSheets(system, {
    markSvg: masterPath ? logoAssets[masterPath].markup : null,
    brandName: brand.meta.name ?? 'Brand',
    version: brand.meta.version ?? null,
    // So the component sheet can label a button the way the brand says to,
    // rather than "Get started" like every other generated sheet.
    voice: brand.voice ?? null,
    // And so the production and verbal sheets have something to say. Passing
    // the whole brand rather than another six named fields: these sheets are
    // renderings OF the brand file, not of a subset somebody remembered.
    brand,
  });

  // Main is the entry artboard, and on a canvas that carries real design work it
  // belongs to the designer, not to the generator. So: regenerate the contents
  // page when the file on disk is a previous copy of it, keep an authored one,
  // and let `--force` overwrite either. Testing only for the file's existence
  // would freeze the generated contents at whatever the system said the first
  // time, which is the drift this whole tool exists to prevent.
  const mainPath = path.join(dir, 'Main.dc.html');
  const keptMain = !flags.force && existsSync(mainPath)
    && !(await readFile(mainPath, 'utf8')).includes(CONTENTS_MARKER);
  const contentsSize = all.find((s) => s.file === 'Main.dc.html');
  const sheets = all.filter((s) => !(s.file === 'Main.dc.html' && keptMain));
  for (const s of sheets) await writeFile(path.join(dir, s.file), s.source);

  const existing = (await readdir(dir)).filter((f) => f.endsWith('.dc.html'));
  const known = new Map(sheets.map((s) => [s.file, s]));

  // Keep whatever the previous manifest knew. Regenerating it from scratch
  // discarded every hand-placed position and, worse, gave every artboard Claude
  // authored a 1440x900 desktop frame: a 1600px-tall home page silently lost
  // its bottom 700px, which is the one canvas failure that cannot be recovered
  // without a re-seed.
  const manifestPath = path.join(dir, 'canvas.json');
  let previous = null;
  if (existsSync(manifestPath)) {
    try { previous = JSON.parse(await readFile(manifestPath, 'utf8')); } catch { previous = null; }
  }
  const prior = new Map((previous?.artboards ?? []).map((a) => [a.file, a]));

  // Positions are only kept when the whole previous manifest was positioned and
  // the file set has not changed. Keeping some positions while auto-placing the
  // rest puts a preserved artboard exactly where a fresh one is about to land:
  // sizes are what matter (a frame too small clips, and that is unrecoverable),
  // positions are cosmetic and auto-layout handles them correctly.
  const sameFileSet = prior.size === existing.length && existing.every((f) => prior.has(f));
  const allPositioned = [...prior.values()].every((a) => Number.isFinite(a.x) && Number.isFinite(a.y));
  // A position is only valid for the size it was computed against. When a
  // generated sheet grows, or someone corrects an authored artboard's frame in
  // canvas.json, the old coordinates put it straight through its neighbour.
  const sameSizes = existing.every((f) => {
    const was = prior.get(f);
    const generated = known.get(f);
    if (!was) return false;
    if (generated) return was.w === generated.w && was.h === generated.h;
    return true;
  });
  const keepPositions = sameFileSet && allPositioned && sameSizes && prior.size > 0;

  // What the brand ALREADY SAYS an authored artboard is: `applications[].frame`
  // for a page somebody recorded, and the composite's own dimensions for a
  // mockup, which `mockupBody` wrote into the artboard.
  //
  // Without this, `sheets` gave a 390x844 phone and a 794x1123 flyer the
  // 1440x900 desktop frame and said "because nothing said otherwise" in a
  // project whose brand file said otherwise on the line above. The deck then
  // letterboxed all three.
  const recorded = new Map();
  // Two shapes, because `applications[]` items are free-form and both get
  // written: "1440x1600" by a person, [1440, 1600] by anything generating JSON.
  // Reading only the string meant `set applications '[{"frame":[1440,1600]}]'`
  // was accepted and then reported as "nothing said otherwise", which is the
  // one thing this must never say about a frame the brand file did record.
  // Both forms take the same 10 to 99999 range.
  const frameOf = (v) => {
    if (Array.isArray(v)) {
      const [w, h] = v.map(Number);
      const sane = (n) => Number.isInteger(n) && n >= 10 && n <= 99999;
      return v.length === 2 && sane(w) && sane(h) ? { w, h } : null;
    }
    const m = /^\s*(\d{2,5})\s*[x\u00d7]\s*(\d{2,5})\s*$/.exec(String(v ?? ''));
    return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
  };
  for (const f of existing) {
    if (known.has(f)) continue; // a generated sheet is sized by its generator
    const app = (brand.applications ?? []).find((a) => a && a.file === f);
    const fromApp = frameOf(app?.frame);
    if (fromApp) { recorded.set(f, { ...fromApp, why: `applications[].frame records ${fromApp.w}x${fromApp.h}` }); continue; }
    if (!/^Mockup/.test(f)) continue;
    const drawn = /<div style="position:relative;width:(\d+)px;height:(\d+)px/
      .exec(await readFile(path.join(dir, f), 'utf8'));
    if (drawn) recorded.set(f, { w: Number(drawn[1]), h: Number(drawn[2]), why: 'the composite is that size' });
  }

  const entries = existing.map((f) => {
    const generated = known.get(f);
    const was = prior.get(f);
    const says = recorded.get(f);
    // A size that is only in canvas.json because an earlier run defaulted it is
    // not a decision anybody made, so the brand file wins over it. A size
    // somebody actually chose is left alone.
    const wasDefaulted = was && was.w === FRAMES.desktop.w && was.h === FRAMES.desktop.h;
    const position = keepPositions && was ? { x: was.x, y: was.y } : {};
    if (generated) {
      // A generated sheet's size is always the freshly computed one. Main is the
      // exception on page: the contents sheet is the entry to the design page,
      // not another reference sheet filed behind it.
      const page = f === 'Main.dc.html' ? 'work' : 'spec';
      return { file: f, w: generated.w, h: generated.h, page, ...position };
    }
    // An authored Main replacing the generated contents page is a different
    // artboard at the same path, so the recorded size belongs to the file that
    // is gone. Inheriting it put a 1440x1600 home page in a 1200x1286 frame and
    // clipped 300px in silence, which is the one canvas failure that cannot be
    // recovered without a re-seed. Fall through to the default and say so.
    const staleGeneratedSize = f === 'Main.dc.html' && keptMain && was
      && was.w === contentsSize.w && was.h === contentsSize.h;
    if (was && !staleGeneratedSize && !(wasDefaulted && says) && Number.isFinite(was.w) && Number.isFinite(was.h)) {
      return { ...was, file: f, page: was.page ?? 'work', ...position };
    }
    // The brand file, or the composite itself, before the default.
    if (says) return { file: f, w: says.w, h: says.h, page: 'work', ...(was ? {} : position) };
    // New, authored, and nothing anywhere says how big it is. Default, and say
    // so rather than letting a too-small frame clip in silence.
    return { file: f, w: FRAMES.desktop.w, h: FRAMES.desktop.h, page: 'work', unsized: true };
  });

  const unsized = entries.filter((e) => e.unsized).map((e) => e.file);
  for (const e of entries) delete e.unsized;
  // Of those, the ones the brand file DOES record a frame for, in a form
  // nothing can read: "A3 portrait" is a real answer to a person and is not a
  // frame. They still default, because half-reading one would be worse, but
  // telling somebody nothing was said about a line they wrote sends them
  // looking in the wrong file. This is the same lookup the layout used above,
  // so the two cannot report different entries when a file is named twice.
  const frameInBrand = (f) => {
    const v = (brand.applications ?? []).find((a) => a && a.file === f)?.frame;
    return v == null || v === '' ? null : v;
  };
  const unreadable = unsized.filter((f) => frameInBrand(f) !== null);
  const guessed = unsized.filter((f) => frameInBrand(f) === null);
  // Which authored artboards took their frame from the brand file rather than
  // from the default, so the person can see it happened and correct it.
  const sized = entries
    .filter((e) => recorded.has(e.file) && recorded.get(e.file).w === e.w && recorded.get(e.file).h === e.h)
    .map((e) => `${e.file} ${e.w}x${e.h}, because ${recorded.get(e.file).why}`);

  // The specification page reads in the order the contents sheet lists ("In
  // this set"), not in the order readdir happened to return the files.
  const listed = new Map(all.map((s, i) => [s.file, i]));
  entries.sort((a, b) => {
    if (a.page !== b.page) return a.page === 'work' ? -1 : 1;
    if (a.page !== 'spec') return 0;
    return (listed.get(a.file) ?? 99) - (listed.get(b.file) ?? 99);
  });

  // Specification sheets go on their own page so they do not crowd the design.
  const pages = [{ id: 'work', name: 'Design' }, { id: 'spec', name: 'Specification' }];
  const hasWork = entries.some((e) => e.page === 'work');
  // Land on the design, not the specification. A previous `focused` launch is
  // kept when its artboard still exists, because that was a deliberate choice;
  // a page launch is recomputed, because the page set has just changed.
  const launch = previous?.launch?.view === 'focused' && existing.includes(previous.launch.file)
    ? previous.launch
    : { view: 'canvas', page: hasWork ? 'work' : 'spec' };
  // Five across on the specification page: nine tall sheets two across make a
  // strip that is unreadable at fit zoom. The design page keeps two.
  const columns = { work: 2, spec: 5 };
  const manifest = canvasManifest(entries, {
    columns,
    pages: hasWork ? pages : [{ id: 'spec', name: 'Specification' }],
    launch,
  });
  // If preserved positions no longer fit, throw them away and lay out fresh
  // rather than making the user delete a file to recover.
  let finalManifest = manifest;
  if (findOverlaps(manifest).length) {
    finalManifest = canvasManifest(
      entries.map(({ x, y, ...rest }) => rest),
      { columns, pages: hasWork ? pages : [{ id: 'spec', name: 'Specification' }], launch },
    );
  }
  const clashes = findOverlaps(finalManifest);
  if (clashes.length) {
    return fail(
      `The layout would overlap even after a fresh pass: ${clashes.map((c) => `${c.a} and ${c.b}`).join(', ')}.\n` +
        `That is a bug in the layout code, not in your files.`,
      { clashes },
    );
  }
  await writeFile(manifestPath, JSON.stringify(finalManifest, null, 2) + '\n');

  emit(
    `Wrote ${sheets.length} specification artboards to ${path.relative(process.cwd(), dir)}\n` +
      sheets.map((s) => `  ${s.file.padEnd(24)} ${s.w}x${s.h}`).join('\n') +
      (keptMain ? `\n  Main.dc.html             kept as it is. Pass --force to replace it with the generated contents page.` : '') +
      `\n  canvas.json              ${plural(finalManifest.artboards.length, 'artboard')}` +
      (sized.length ? `\n\nSized from the brand file:\n${sized.map((l) => `  ${l}`).join('\n')}` : '') +
      (guessed.length
        ? `\n\nSized as ${FRAMES.desktop.w}x${FRAMES.desktop.h} because nothing said otherwise: ${guessed.join(', ')}.\n` +
          `A frame smaller than its content clips, and clipping is not recoverable without a re-seed,\n` +
          `so record it as applications[].frame, or set the real size in canvas.json, before publishing.`
        : '') +
      (unreadable.length
        ? `\n\nSized as ${FRAMES.desktop.w}x${FRAMES.desktop.h} because the frame the brand file records is not one a layout can read:\n` +
          unreadable.map((f) => `  ${f}, where applications[].frame says ${JSON.stringify(frameInBrand(f))}`).join('\n') +
          `\nWrite it as "1440x1600" or [1440, 1600], or set the real size in canvas.json.`
        : ''),
    { ok: true, dir, files: sheets.map((s) => s.file), manifest: finalManifest, unsized, sized, unreadable },
  );
}

// ---------------------------------------------------------------------------
// validate
// ---------------------------------------------------------------------------

/**
 * The brand file that belongs to a canvas directory, if there is one.
 *
 * NOT brandPath(flags): here `--dir` names the canvas, not the brand
 * directory, so asking brandPath for it looked for brand/canvas/brand.json,
 * found nothing, and reported a clean deliverable that was not clean.
 * Returns null when the file is absent or is not JSON; a caller that needs to
 * report the latter reads it again itself.
 */
async function brandBesideCanvas(dir, flags) {
  const bf = [
    flags.brand && path.resolve(flags.brand),
    path.join(path.dirname(dir), 'brand.json'),
    path.resolve('brand', 'brand.json'),
  ].filter(Boolean).find((p) => existsSync(p));
  if (!bf) return null;
  try {
    return { file: bf, brand: migrateBrand(JSON.parse(await readFile(bf, 'utf8'))) };
  } catch (e) {
    // Only an unreadable brand file is this pass's business. A bare `catch {}`
    // here once swallowed a ReferenceError and printed "Clean." over eight
    // real errors, which is the worst thing a checker can do.
    if (!(e instanceof SyntaxError)) throw e;
    return null;
  }
}

/** The faces a brand records, so a validator can tell its own face from a stray one. */
const recordedFonts = (brand) => ['display', 'body', 'mono'].map((k) => brand?.identity?.type?.[k]).filter(Boolean);

async function cmdValidate(flags, positional) {
  const dir = path.resolve(flags.dir ?? positional[0] ?? 'brand/canvas');
  if (!existsSync(dir)) return fail(`No such directory: ${dir}`);
  const files = (await readdir(dir)).filter((f) => f.endsWith('.dc.html'));
  if (!files.length) return fail(`No .dc.html artboards in ${dir}`);
  const artboards = [];
  for (const f of files) artboards.push({ file: f, source: await readFile(path.join(dir, f), 'utf8') });
  let manifest = null;
  const manifestPath = path.join(dir, 'canvas.json');
  if (existsSync(manifestPath)) {
    try { manifest = JSON.parse(await readFile(manifestPath, 'utf8')); } catch (e) {
      return fail(`canvas.json is not valid JSON: ${e.message}`);
    }
  }
  const near = await brandBesideCanvas(dir, flags);
  // The stylesheets the boards load from the folder (an installed system's tokens.css and bundle.css), so a class
  // nothing defines is named. One the folder does not hold is left out, and the boards that load it go unchecked.
  const stylesheets = {};
  for (const href of new Set(artboards.flatMap((a) => localStylesheets(a.source)))) {
    const file = path.resolve(dir, href);
    if (file.startsWith(dir + path.sep) && existsSync(file)) stylesheets[href] = await readFile(file, 'utf8');
  }
  const result = validateCanvas({ artboards, manifest, brandFonts: recordedFonts(near?.brand), stylesheets });

  // The artboards can all be correct and the deliverable still contradict the
  // brief: four logo variants documented and one drawn, a photographic
  // signature and no photograph. Those are the contradictions a client finds
  // first, so they belong in the same pass.
  let promises = { ok: true, findings: [] };
  // A product canvas carries screens, not the brand's applications: the brand's promises (a flyer, a
  // shopfront, a van) are held against the brand canvas only.
  const productCanvas = artboards.some((a) => /(?:href|src)="(?:\.\.\/)*ds\//.test(a.source));
  if (near && !productCanvas) {
    promises = await checkPromises({ brand: near.brand, root: path.dirname(path.dirname(near.file)), canvasDir: dir });
  }
  const lines = [`Checked ${plural(files.length, 'artboard')} in ${path.relative(process.cwd(), dir)}`];
  // Two kinds of error, and they used to share a heading that was wrong for
  // one of them: a missing support line will not render, a banned typeface
  // renders perfectly and reads as machine-made.
  const structural = result.errors.filter((e) => !e.rule);
  const slop = result.errors.filter((e) => e.rule);
  if (structural.length) {
    lines.push('', `${plural(structural.length, 'error')} (these will not render correctly):`);
    for (const e of structural) {
      lines.push(`  ${e.file}: ${e.message}`);
      if (e.fix) lines.push(`      ${e.fix}`);
    }
  }
  if (slop.length) {
    lines.push('', `${plural(slop.length, 'anti-slop error')} (these will render, and read as machine-made):`);
    for (const e of slop) {
      lines.push(`  ${e.file}: ${e.message}`);
      if (e.fix) lines.push(`      ${e.fix}`);
    }
  }
  if (result.warnings.length) {
    lines.push('', `${result.warnings.length} warning${result.warnings.length === 1 ? '' : 's'} (these will render, and look generic):`);
    for (const w of result.warnings) {
      lines.push(`  ${w.file}: ${w.message}`);
      if (w.fix) lines.push(`      ${w.fix}`);
    }
  }
  // Kept separate from the artboard findings, and worded differently, because
  // these are not rendering faults: every one of them is the brand file and the
  // deliverable saying different things.
  if (promises.findings.length) {
    const errs = promises.findings.filter((f) => f.level === 'error');
    const warns = promises.findings.filter((f) => f.level !== 'error');
    lines.push('', `The brief and the deliverable disagree in ${plural(promises.findings.length, 'place')}:`);
    for (const f of [...errs, ...warns]) {
      lines.push(`  ${f.level === 'error' ? 'ERROR' : 'warn '}  ${f.message}`);
      if (f.fix) lines.push(`         ${f.fix}`);
    }
    if (errs.length) lines.push('', 'A client reads the book and then looks at the work. This is where they find the gap first.');
  }

  const clean = result.ok && !result.warnings.length && !promises.findings.length;
  if (clean) lines.push('', 'Clean.');
  emit(lines.join('\n'), { ...result, ok: result.ok && promises.ok, dir, promises: promises.findings });
  if (!result.ok || !promises.ok) process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// canvas
// ---------------------------------------------------------------------------

/**
 * Write the files a Design canvas is published from.
 *
 * The canvas is an Artifact type now, not a helper extracted into a temporary
 * directory, so there is nothing to seed. A canvas is a folder: `project/`
 * holding the index, every artboard and the images they name by relative path.
 * This writes that folder and says exactly what to hand the Artifact tool.
 */
const CANVAS_FILE_BYTES = 15 * 1024 * 1024;
const CANVAS_CALL_BYTES = 12 * 1024 * 1024;

async function cmdCanvas(flags) {
  const dir = path.resolve(flags.dir ?? 'brand/canvas');
  const title = typeof flags.title === 'string' ? flags.title : null;
  if (!title) return fail('A canvas needs a --title. Name it as the client would, not "Design Canvas".');
  if (!existsSync(dir)) return fail(`No such directory: ${dir}`);

  const files = (await readdir(dir)).filter((f) => f.endsWith('.dc.html'));
  if (!files.length) return fail(`No .dc.html artboards in ${dir}`);

  // Never seed something that will not render. This is the whole reason the
  // validator exists.
  const artboards = [];
  for (const f of files) artboards.push({ file: f, source: await readFile(path.join(dir, f), 'utf8') });
  let manifest = null;
  if (existsSync(path.join(dir, 'canvas.json'))) {
    manifest = JSON.parse(await readFile(path.join(dir, 'canvas.json'), 'utf8'));
  }
  // The live index, read from the canvas right before this run. Everything in
  // it that this folder does not write (boards a person added, their notes,
  // keys the editor set, installed systems) has to survive the publish.
  let live = null;
  if (flags.live !== undefined) {
    if (typeof flags.live !== 'string') return fail('--live needs the path of the canvas.json read from the canvas.');
    try { live = JSON.parse(await readFile(path.resolve(flags.live), 'utf8')); } catch (e) {
      return fail(`--live ${flags.live} is not a readable canvas.json: ${e.message}`);
    }
    if (!live || typeof live !== 'object' || Array.isArray(live) || (live.boards !== undefined && typeof live.boards !== 'object')) {
      return fail(`--live ${flags.live} is not a canvas index: expected an object with boards keyed by file.`);
    }
  }
  const near = await brandBesideCanvas(dir, flags);
  const liveSystems = (live?.designSystems ?? []).map((d) => d.namespace).filter(Boolean);
  const check = validateCanvas({ artboards, manifest, brandFonts: recordedFonts(near?.brand), systems: liveSystems });
  if (!check.ok && !flags.force) {
    return fail(
      `Refusing to seed a canvas with ${plural(check.errors.length, 'error')}:\n` +
        check.errors.map((e) => `  ${e.file}: ${e.message}`).join('\n') +
        '\nFix them, or pass --force to seed anyway.',
      { errors: check.errors },
    );
  }

  // No manifest yet (a territories round is often a freshly written folder):
  // each artboard's own $preview gives its frame, and a desktop frame covers
  // one that declares nothing.
  if (!manifest) {
    const entries = files.map((f) => {
      const declared = declaredFrame(artboards.find((a) => a.file === f).source);
      return { file: f, ...(declared ?? { w: FRAMES.desktop.w, h: FRAMES.desktop.h }) };
    });
    const main = entries.findIndex((e) => e.file === 'Main.dc.html');
    if (main > 0) entries.unshift(...entries.splice(main, 1));
    manifest = canvasManifest(entries, { launch: { view: 'canvas' } });
  }

  const images = (await readdir(dir)).filter((f) => /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(f));
  // The canvas refuses a path with a space or a leading dot, and says so only
  // at publish time, after the orchestrator has built every call around it.
  const badNames = [...files, ...images].filter((f) => !/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(f));
  if (badNames.length) {
    return fail(`The canvas cannot take these file names (letters, digits, _ . - only, no spaces): ${badNames.join(', ')}`);
  }
  // An image an artboard names that is not in the folder renders as a broken
  // image, and the canvas says nothing about it.
  // A file of an installed system's copy is not an image beside the boards:
  // the install copies it under ds/<namespace>/ on the canvas.
  const systems = new Set([...(manifest.designSystems ?? []).map((d) => d.namespace), ...liveSystems]);
  const installedFile = (r) => { const m = /^(?:\.\.\/)*ds\/([^/]+)\//.exec(r); return Boolean(m && systems.has(m[1])); };
  const localRefs = (source) => [...source.matchAll(/(?:src\s*=\s*"|url\(\s*['"]?)([^"')\s]+)/g)]
    .map((m) => m[1].replace(/^\.\//, ''))
    // %23 is a # as a data URI writes it: url(%23g) inside an inline SVG names its own gradient, not a file.
    .filter((r) => !/^(https?:|data:|\/_blob\/|#|%23|support\.js$)/i.test(r) && !r.includes('{{') && !installedFile(r));
  const missing = [...new Set(artboards.flatMap((a) => localRefs(a.source).filter((r) => !images.includes(r)).map((r) => `${a.file} names ${r}`)))];
  if (missing.length && !flags.force) {
    return fail(`Images the artboards name that are not in ${path.relative(process.cwd(), dir) || '.'}:\n  ${missing.join('\n  ')}\nPut each file beside the artboards, or fix the name.`);
  }
  // One publish call carries 16MB and one file 15MB. A generated scene saved at
  // full size is 19MB on its own, and the refusal would only come at publish.
  const bytes = new Map();
  for (const f of images) bytes.set(f, (await stat(path.join(dir, f))).size);
  const tooBig = images.filter((f) => bytes.get(f) > CANVAS_FILE_BYTES);
  if (tooBig.length) {
    return fail(
      `Too large for the canvas (15MB a file): ${tooBig.map((f) => `${f} ${(bytes.get(f) / 1048576).toFixed(1)}MB`).join(', ')}.\n`
      + 'An artboard never shows an image wider than its frame, so write a copy at 2560px on the long side over the original '
      + '(on macOS: sips -Z 2560 <file>) and run this again.',
    );
  }

  // A product canvas (product.json beside its folder) stages under product/.publish, beside the Design System's
  // staging, not under the brand's.
  const productDir = existsSync(path.join(path.dirname(dir), 'product.json')) ? path.dirname(dir) : null;
  const root = path.resolve(flags.out ?? path.join(productDir ?? (near ? path.dirname(near.file) : 'brand'), '.publish', slugify(title)));
  const project = path.join(root, 'project');
  const indexPath = path.join(project, 'canvas.json');

  // --system fills the one design system record with the published system's address and version, and the files an
  // install needs, so the first publish carries the install. `brandi product boards` records only the title and the
  // namespace, since nothing is published when it runs, and a canvas staged from that record alone held boards that
  // load ds/<namespace>/ files the canvas did not have.
  if (flags.system !== undefined) {
    if (typeof flags.system !== 'string') return fail('--system needs the published Design System\'s address, cut after its id.');
    const records = manifest.designSystems ?? [];
    if (records.length !== 1) return fail(`--system fills the canvas's one design system record, and canvas.json records ${records.length}. \`brandi product boards\` records the system; with more than one, fill each record by hand (06-canvas.md, Publishing).`);
    const rec = records[0];
    const ds = path.join(dir, 'ds', rec.namespace);
    // The fonts the system ships: the faces its tokens name that are beside the boards, as `brandi product ds` takes them.
    // And the texture move's file, which tokens.css and bundle.css name.
    let faces = [];
    let texture = null;
    try {
      const installed = JSON.parse(await readFile(path.join(ds, 'tokens.json'), 'utf8'));
      faces = installed.type?.fonts ?? [];
      texture = textureMove(installed)?.file ?? null;
    } catch { /* no installed tokens, no faces */ }
    const fonts = [...new Set(faces.map((f) => path.basename(String(f.file ?? ''))))].filter((f) => f && existsSync(path.join(ds, 'fonts', f))).map((f) => `fonts/${f}`);
    const textures = texture && existsSync(path.join(ds, texture)) ? [texture] : [];
    const filled = {
      ...rec,
      artifact: flags.system,
      version: typeof flags['system-version'] === 'string' ? flags['system-version'] : rec.version ?? null,
      files: rec.files?.length ? rec.files : ['tokens.json', 'tokens.css', 'components/bundle.css', 'components/bundle.js', ...fonts, ...textures],
    };
    try { checkSystemRecord(filled); } catch (e) { return fail(e.message); }
    manifest = { ...manifest, designSystems: [filled] };
  }

  // What the last run from this folder published: its index keeps the canvas's
  // creation record, and an artboard that has since gone must be removed from
  // the canvas explicitly, because a publish keeps every file it is not sent.
  let lastIndex = null;
  let previous = [];
  // What each file held at the last publish from this folder, so a republish sends only what changed.
  const sha = (buf) => createHash('sha256').update(buf).digest('hex');
  const before = new Map();
  try {
    lastIndex = JSON.parse(await readFile(indexPath, 'utf8'));
    // Files only: the staged ds/ folder is the system's install, and read as a board that went it was sent as null.
    for (const f of (await readdir(project)).filter((f) => f !== 'canvas.json')) {
      if (!(await stat(path.join(project, f))).isFile()) continue;
      previous.push(f);
      before.set(f, sha(await readFile(path.join(project, f))));
    }
  } catch { /* a first publish from this folder */ }
  // Boards that load a system from ds/<namespace>/ need it installed on the canvas: by this publish, or already, as the
  // live index records. The last local staging does not count, since staged is not published.
  const loaded = [...new Set(artboards.flatMap((a) => [...a.source.matchAll(/(?:href|src)=["'](?:\.\/)?(?:\.\.\/)*ds\/([^/"']+)\//g)].map((m) => m[1])))];
  const installs = (ns) => (manifest.designSystems ?? []).some((d) => d.namespace === ns && d.artifact && d.files?.length)
    || (live?.designSystems ?? []).some((d) => d.namespace === ns && d.artifact);
  const bare = loaded.filter((ns) => !installs(ns));
  if (bare.length && !flags.force) {
    return fail(
      `These boards load the design system from ${bare.map((ns) => `ds/${ns}/`).join(' and ')}, and this publish installs no system there, so on the canvas they would load files it does not have.\n`
      + 'Publish the Design System first (`brandi product ds`), then run this again with --system <its url> --system-version <its version id>.\n'
      + 'A canvas that already has the system installed: read its project/canvas.json and pass it as --live <file>.',
    );
  }
  await rm(project, { recursive: true, force: true });
  await mkdir(project, { recursive: true });

  const removed = previous.filter((f) => !files.includes(f) && !images.includes(f));
  let index;
  try {
    index = designIndex({ manifest, title, base: live ?? lastIndex, previous: live ? lastIndex : null, removed: removed.filter((f) => f.endsWith('.dc.html')), sources: new Map(artboards.map((a) => [a.file, a.source])) });
  } catch (e) {
    return fail(e.message);
  }
  await writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`);
  for (const a of artboards) {
    const source = forDesignCanvas(a.source);
    await writeFile(path.join(project, a.file), source);
    bytes.set(a.file, Buffer.byteLength(source));
  }
  for (const f of images) await copyFile(path.join(dir, f), path.join(project, f));
  // A republish to a live canvas sends the index and what changed since the last publish from this folder. The rest
  // is on the canvas already, and resending it all was 166 files for an 18-file change. --all sends everything.
  const unchanged = [];
  if (live && lastIndex && !flags.all) {
    for (const f of [...files, ...images]) if (before.get(f) === sha(await readFile(path.join(project, f)))) unchanged.push(f);
  }
  // Boards on the canvas that this folder never wrote: a person's work, kept.
  const theirs = Object.keys(index.boards).filter((f) => !files.includes(f));
  const clashes = findOverlaps({ artboards: Object.entries(index.boards).map(([file, b]) => ({ file, ...b })) })
    .filter((c) => theirs.includes(c.a) !== theirs.includes(c.b));

  // The calls, in the order the canvas asks for: the index and the entry
  // artboard with its images first, so the canvas opens on something, then
  // every other artboard beside the images it names, packed under the limit.
  const imagesOf = (source) => images.filter((f) => source.includes(`"${f}"`) || source.includes(`'${f}'`) || source.includes(`(${f})`));
  const entry = index.order[0];
  const groups = index.order.filter((f) => files.includes(f)).map((f) => [f, ...imagesOf(artboards.find((a) => a.file === f).source)]);
  const sent = new Set(unchanged);
  const calls = [];
  let current = null;
  const add = (group, { fresh = false } = {}) => {
    for (const f of group.filter((x) => !sent.has(x))) {
      const size = bytes.get(f) ?? 0;
      if (!current || fresh || (current.files.length && current.bytes + size > CANVAS_CALL_BYTES)) {
        current = { files: [], bytes: 0 };
        calls.push(current);
        fresh = false;
      }
      current.files.push(f);
      current.bytes += size;
      sent.add(f);
    }
  };
  for (const g of groups) add(g, { fresh: g[0] === entry });
  add(images.filter((f) => !sent.has(f)));
  // Everything unchanged still leaves a first call to carry the index.
  if (!calls.length) calls.push({ files: [], bytes: 0 });
  const abs = (f) => path.join(project, f);
  const rel = (p) => path.relative(process.cwd(), p) || '.';
  // The install rides in the first call, with the index that records it: the
  // server copies each file from the published system, so nothing is uploaded.
  const install = {};
  for (const rec of manifest.designSystems ?? []) {
    for (const f of rec.files ?? []) {
      // The Design System type never stores tokens.css: its page writes it in the browser, so there is no file to
      // copy. The canvas folder's own copy goes instead, which also carries the @font-face rules the boards need.
      if (f === 'tokens.css') {
        const own = path.join(dir, 'ds', rec.namespace, 'tokens.css');
        if (!existsSync(own)) return fail(`The install lists tokens.css, which the Design System does not store, and ${rel(own)} is not there to send instead. Run \`brandi product bundle\`, which installs the system beside the boards.`);
        await mkdir(path.join(project, 'ds', rec.namespace), { recursive: true });
        await copyFile(own, path.join(project, 'ds', rec.namespace, 'tokens.css'));
        install[`project/ds/${rec.namespace}/tokens.css`] = { from: `project/ds/${rec.namespace}/tokens.css`, contentType: 'text/css' };
        continue;
      }
      install[`project/ds/${rec.namespace}/${f}`] = { artifact: rec.artifact, path: `project/${f}` };
    }
  }
  const publishCalls = calls.map((c, i) => {
    const map = Object.fromEntries(c.files.map((f) => [`project/${f}`, `project/${f}`]));
    if (i === calls.length - 1) for (const f of removed) map[`project/${f}`] = null;
    if (i === 0) return { root, file_path: indexPath, files: { ...map, ...install } };
    delete map[`project/${c.files[0]}`];
    return { root, file_path: abs(c.files[0]), files: map };
  });

  emit(
    [
      `Wrote the "${title}" canvas to ${rel(root)}`,
      `  ${plural(files.length, 'artboard')}, ${plural(images.length, 'image')}, ${plural(publishCalls.length, 'publish call')}`,
      removed.length ? `  ${plural(removed.length, 'file')} gone since the last run, sent as null so the canvas drops them: ${removed.join(', ')}` : '',
      unchanged.length ? `  ${plural(unchanged.length, 'file')} unchanged since the last publish from this folder, not sent (--all sends them)` : '',
      check.warnings.length ? `  ${check.warnings.length} craft warnings, see: brandi validate --dir ${rel(dir)}` : '',
      Object.keys(install).length ? `  installs ${plural(Object.keys(install).length, 'file')} of ${(manifest.designSystems ?? []).filter((d) => d.files?.length).map((d) => d.namespace).join(', ')} in the first call, copied server side${Object.values(install).some((v) => v.from) ? ' except tokens.css, sent from the canvas folder because the Design System does not store it' : ''}` : '',
      (manifest.designSystems ?? []).some((d) => d.files?.length && !d.version) ? '  no version id in the install record, so the drift check cannot hold the canvas to the system: pass --system-version <id>' : '',
      live ? `  merged into the live index: ${plural(theirs.length, 'board')} and ${plural(Object.keys(live.notes ?? {}).length, 'note')} already on the canvas kept` : '',
      !live && lastIndex ? '  merged into the last local publish, not the live index: a change made on the canvas since then is overwritten. Read project/canvas.json from the canvas first and pass it as --live <file>.' : '',
      ...clashes.map((c) => `  warning: ${c.a} overlaps ${c.b}, which is already on the canvas. Move one in canvas.json.`),
      '',
      'Publish it with the Artifact tool, from the Design type:',
      `  0. A new canvas: publish with the Design type's type_url, title "${title}",`,
      '     auto_open "after_first_write" and nothing else. Keep the url it returns.',
      ...publishCalls.map((c, i) => `  ${i + 1}. url: that url, root: "${c.root}", file_path: "${c.file_path}", files: ${JSON.stringify(c.files)}`),
      live ? 'Republishing: skip step 0. These calls already leave out what has not changed.' : 'Republishing to a canvas that exists: read its project/canvas.json first and run this again with --live <file>,',
      live ? '' : 'which merges into it and sends only what changed.',
    ].filter(Boolean).join('\n'),
    {
      ok: true, title: index.title, root, calls: publishCalls,
      artboards: files, images, removed, unchanged, warnings: check.warnings,
      kept: theirs, overlaps: clashes, merged: live ? 'live' : lastIndex ? 'last-publish' : null,
    },
  );
}

// ---------------------------------------------------------------------------
// book
// ---------------------------------------------------------------------------

/**
 * Inline the logo files the brand file names, so the book can actually show them.
 *
 * A path is tried against `brand/` first and then against the project root,
 * because in the case this whole tool exists for (someone hands over a logo and
 * a sentence) the logo is at `assets/logo.svg` in the project, not tucked inside
 * `brand/`. Resolution stops at the project root: a path in a data file must
 * never be able to read something outside the project it belongs to.
 */
/**
 * Is this path really inside the project, after the filesystem has had its say?
 *
 * `path.resolve` plus `startsWith` is a string comparison, and a symlink is not
 * a string. A link inside the project pointing anywhere on the disk passed that
 * test, and `loadLogoAssets` then read the target and inlined it into the brand
 * book, which is a document that gets handed to a client. Confirmed by putting
 * a marker in a file outside the project and finding it in the rendered book.
 *
 * The same class of bug was found independently in the logo forge on the same
 * day. If a guard is lexical, assume it is wrong.
 */
async function reallyInside(candidate, root) {
  try {
    const real = await realpath(candidate);
    const realRoot = await realpath(root);
    return real === realRoot || real.startsWith(realRoot + path.sep);
  } catch {
    return false;
  }
}

/**
 * The generated media a person approved, with each preview inlined so the deck
 * can show it. The preview, not the file: a 4K PNG is five megabytes and its
 * preview is a hundred kilobytes that look the same on a page. Held to the same
 * rule as the logo files: nothing is read from outside the project.
 */
async function loadApprovedMedia(brand, brandDir) {
  const projectRoot = path.resolve(brandDir, '..');
  const MAX = 4 * 1024 * 1024;
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml' };
  const out = [];
  const recorded = Array.isArray(brand.identity?.media) ? brand.identity.media : [];
  for (const m of recorded) {
    if (!m || typeof m !== 'object' || m.kind === 'ideation') continue;
    let src = null;
    for (const rel of [m.preview, m.file].filter((f) => typeof f === 'string' && !path.isAbsolute(f))) {
      const full = path.resolve(projectRoot, rel);
      const mime = MIME[path.extname(full).slice(1).toLowerCase()];
      if (!mime || !existsSync(full) || !await reallyInside(full, projectRoot)) continue;
      const s = await stat(full);
      if (!s.isFile() || s.size > MAX) continue;
      src = `data:${mime};base64,${(await readFile(full)).toString('base64')}`;
      break;
    }
    out.push({ ...m, src });
  }
  return out;
}

async function loadLogoAssets(brand, brandDir) {
  const assets = {};
  const MAX = 512 * 1024;
  const projectRoot = path.resolve(brandDir, '..');
  // The favicon is a logo file too: the deck has a page for it.
  const named = [...(brand.identity?.logo?.files ?? []), brand.identity?.logo?.favicon].filter(Boolean);
  for (const entry of named) {
    const rel = typeof entry === 'string' ? entry : entry?.path;
    if (!rel || path.isAbsolute(rel)) continue;
    const candidates = [path.resolve(brandDir, rel), path.resolve(projectRoot, rel)];
    let full = null;
    for (const c of candidates) {
      if (existsSync(c) && await reallyInside(c, projectRoot)) { full = c; break; }
    }
    if (!full) continue;
    try {
      const stats = await stat(full);
      if (!stats.isFile() || stats.size > MAX) continue;
      if (/\.svg$/i.test(full)) {
        const svg = await readFile(full, 'utf8');
        // Strip anything scriptable before it goes into a document someone opens.
        const safe = svg
          .replace(/<\?xml[\s\S]*?\?>/g, '')
          .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
          .replace(/<script[\s\S]*?<\/script>/gi, '')
          .replace(/\son\w+\s*=\s*"[^"]*"/gi, '')
          .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '');
        assets[rel] = { kind: 'svg', markup: safe.trim() };
      } else if (/\.(png|jpe?g|webp|gif|avif)$/i.test(full)) {
        const buf = await readFile(full);
        const ext = path.extname(full).slice(1).toLowerCase();
        const mime = ext === 'jpg' ? 'jpeg' : ext;
        assets[rel] = {
          kind: 'raster',
          markup: `<img src="data:image/${mime};base64,${buf.toString('base64')}" alt="${brand.meta?.name ?? 'Logo'}" style="max-width:100%;height:auto">`,
        };
      }
    } catch { /* an unreadable logo is reported by its absence, not by a crash */ }
  }
  return assets;
}

/**
 * The approved colourways, turned into artwork for one master.
 *
 * A colourway is a mapping from the inks the mark was drawn in to roles in the
 * palette, so it can only be applied to a drawing that still carries those
 * inks. A master that does not is skipped with the reason said out loud, rather
 * than being given a rendition that is half the colourway and half whatever it
 * was drawn in.
 */
function resolveApprovedColourways(brand, system, masterSvg, notes) {
  const declared = (brand.identity?.logo?.colourways ?? []).filter((c) => c && c.approvedBy);
  if (!declared.length) return [];
  const { regions } = regionsOf(masterSvg);
  const out = [];
  for (const c of declared) {
    const check = resolveColourway(c, { system, regions });
    if (!check.ok) {
      notes.push(`The ${c.name ?? c.id} colourway was not derived for this master: ${check.errors[0]}`);
      continue;
    }
    out.push({
      id: c.id,
      name: c.name ?? c.id,
      // The rendition the brand file itself points at, so it can be derived
      // again rather than left at the colour it was approved in.
      file: typeof c.file === 'string' ? c.file : null,
      svg: renderColourway(masterSvg, c, { system, regions }),
      why: `${c.name ?? c.id}, approved by ${c.approvedBy}. ${c.regions.map((r) => `${r.region ?? r.ink} in ${r.role}`).join(', ')}${c.ground ? `, drawn for ${c.ground}` : ''}. Derived from the mapping, so it follows the palette: never hand-edit it.`,
    });
  }
  return out;
}

/**
 * Redraw the rendition `brand.json` names for each approved colourway.
 *
 * A colourway is a mapping to palette roles and the artwork is derived from it,
 * so the file the record points at has to be derived again every time this
 * command runs. Without this it keeps the colour the palette held on the day it
 * was approved: the guardian then reports the recorded mark as off-palette and
 * the remedy it prints is this command, which is the one place the design's own
 * promise used to leak.
 *
 * Only a file already on disk is rewritten. This refreshes the rendition the
 * brand file points at; it does not decide where one should live, and it does
 * not put artwork somewhere nobody asked for it.
 */
async function refreshRecordedColourways(colourways, brandDir, done) {
  const projectRoot = path.resolve(brandDir, '..');
  const written = [];
  for (const c of colourways) {
    if (!c.file || path.isAbsolute(c.file) || done.has(c.file)) continue;
    // This writes over a file the brand file names, so it writes over exactly
    // the one shape `logo colour approve` writes and nothing else. A hand-edited
    // brand.json pointing a colourway's `file` at the master would otherwise
    // have this command paint the master in the colourway and lose the drawing.
    if (path.basename(c.file) !== `colourway-${c.id}.svg`) continue;
    // The same two spellings the guardian and `loadLogoAssets` both accept: a
    // brand file records paths relative to the project or to itself.
    const full = [path.resolve(projectRoot, c.file), path.resolve(brandDir, c.file)].find((p2) => existsSync(p2));
    if (!full || !/\.svg$/i.test(full) || !await reallyInside(full, projectRoot)) continue;
    await writeFile(full, `${c.svg}\n`);
    done.add(c.file);
    written.push(path.relative(process.cwd(), full));
  }
  return written;
}

/**
 * Produce the asset pack from the brand's own master SVG.
 *
 * The one thing this refuses to do is invent a mark. If there is no SVG on
 * disk, the answer is the typeset wordmark on the Logo sheet plus the brief for
 * whoever draws the real one, and saying so is more use than a generated shape
 * nobody chose.
 */
async function cmdAssets(flags) {
  const { file, brand, system } = await resolveSystem(flags);
  const brandDir = path.dirname(file);
  const assets = await loadLogoAssets(brand, brandDir);
  const svgEntries = Object.entries(assets).filter(([, a]) => a.kind === 'svg');

  if (!svgEntries.length) {
    const declared = (brand.identity?.logo?.files ?? []).length;
    return fail(
      declared
        ? `${plural(declared, 'logo file')} declared and no readable SVG among them.\nRasters cannot be derived from rasters, and a vector is what every one of these outputs needs.\nPut the master SVG on disk and record its path in identity.logo.files.`
        : 'No master SVG recorded, so there is nothing to derive a pack from.\nThat is a real answer, not a failure: the Logo sheet carries a typeset wordmark and a brief for whoever draws the mark. Come back here when it exists.',
    );
  }

  // A brand has more than one master. Stacked and mark-only are separate
  // artwork rather than crops of the primary, so each gets its own derived set
  // in its own directory. `role` on the file entry decides; the filename is
  // only consulted when nobody recorded one.
  const declared = (brand.identity?.logo?.files ?? []).map((e) => (typeof e === 'string' ? { path: e } : e));
  const roleOf = (entry) => {
    if (entry.role) return String(entry.role).toLowerCase();
    const n = path.basename(entry.path ?? '').toLowerCase();
    if (/favicon|simplified/.test(n)) return 'favicon';
    if (/stacked/.test(n)) return 'stacked';
    if (/mono|black|white|reverse/.test(n)) return 'derived';
    if (/mark[-_.]|[-_.]mark/.test(n)) return 'mark';
    return 'primary';
  };

  // A master is artwork somebody drew. `mono-black`, `mono-white` and reversed
  // are colourways this command produces from a master, so a file recorded
  // under one of those roles is an output of this pipeline arriving back at its
  // own input. Building a pack from each would derive five colourways of a
  // colourway. The logo forge upstream writes exactly these roles.
  const DERIVED_ROLES = new Set(['derived', 'mono-black', 'mono-white', 'mono', 'reversed', 'white', 'black', 'on-brand', 'brand']);

  const vectors = declared.filter((e) => e.path && assets[e.path]?.kind === 'svg');
  const byRole = new Map(vectors.map((e) => [roleOf(e), e]));
  // A file nobody declared a role for still deserves a pack.
  if (!byRole.size) byRole.set('primary', { path: svgEntries[0][0] });

  const faviconEntry = byRole.get('favicon');
  const faviconSvg = faviconEntry ? assets[faviconEntry.path].markup : null;
  const masters = [...byRole.entries()].filter(([role]) => role !== 'favicon' && !DERIVED_ROLES.has(role));
  if (!masters.length) {
    return fail(
      'Every recorded logo file is a colourway rather than a master.\n'
      + `Found: ${[...byRole.keys()].join(', ')}. This command derives the colourways, so it needs the drawing they came from.\n`
      + 'Record the master with role "primary" in identity.logo.files.',
    );
  }

  const baseOut = path.resolve(flags.out ?? path.join(brandDir, 'assets'));
  const rel = (f) => path.relative(process.cwd(), f);
  const packs = [];
  const colourwayNotes = [];
  // A colourway record names one file, so it is a rendition of one master. The
  // first master that can carry the mapping owns it, which in the one case the
  // forge produces is the master it was approved against.
  const refreshed = [];
  const refreshedPaths = new Set();
  for (const [role, entry] of masters) {
    const outDir = masters.length > 1 ? path.join(baseOut, role) : baseOut;
    const masterSvg = assets[entry.path].markup;
    const colourways = resolveApprovedColourways(brand, system, masterSvg, colourwayNotes);
    const result = await buildAssetPack({
      masterSvg,
      outDir,
      system,
      brandName: brand.meta?.name ?? 'Brand',
      // Only the primary gets the simplified favicon: a stacked lockup has no
      // business being the browser tab icon.
      faviconSvg: role === 'primary' ? faviconSvg : null,
      colourways,
    });
    packs.push({ role, master: entry.path, outDir, ...result });
    refreshed.push(...await refreshRecordedColourways(colourways, brandDir, refreshedPaths));
  }

  const total = packs.reduce((n, p2) => n + p2.written.length, 0);
  const lines = [`Built ${plural(total, 'file')} from ${plural(packs.length, 'master')}.`];
  if (faviconSvg) lines.push(`The favicon uses ${faviconEntry.path}, which is the drawing that survives at 16px.`);
  if (refreshed.length) lines.push(`Redrew ${plural(refreshed.length, 'recorded colourway rendition')} from the mapping, so ${refreshed.length === 1 ? 'it follows' : 'they follow'} the palette: ${refreshed.join(', ')}.`);
  for (const note of [...new Set(colourwayNotes)]) lines.push(note);
  for (const p2 of packs) {
    lines.push('', `${p2.role}  <-  ${p2.master}  ->  ${rel(p2.outDir)}`);
    for (const w of p2.written) lines.push(`  ${w.kind.padEnd(5)} ${path.basename(w.file).padEnd(26)} ${w.why}`);
    for (const sk of p2.skipped) lines.push(`  NOT PRODUCED  ${sk.what}`, `      ${sk.why}`, `      ${sk.fix}`);
  }
  lines.push('', 'Record the favicon path in identity.logo.favicon so the book and the promises check can see it.');
  const ok = packs.every((p2) => p2.ok);
  emit(lines.join('\n'), { ok, refreshed, packs: packs.map((p2) => ({ ...p2, outDir: rel(p2.outDir), written: p2.written.map((w) => ({ ...w, file: rel(w.file) })) })) });
  if (!ok) process.exitCode = 1;
}

/**
 * Assemble the handover.
 *
 * Deliberately does not generate anything. Running the pieces itself would mean
 * a `handoff` that silently rebuilds a book somebody had hand-checked, and the
 * one thing a handover must be is the thing that was approved.
 */
/**
 * `brandi logo <subcommand>`, delegated to the forge.
 *
 * In-process rather than spawned: a second node start costs more than the whole
 * subcommand for most of these, and an exit code that has to survive a child
 * process is an exit code that eventually does not.
 *
 * The raw argv is forwarded rather than the parsed flags, because the forge has
 * its own argument shapes and re-serialising them here would be a second parser
 * to keep in step with the first.
 */
/**
 * The logo forge parses its own arguments, so it gets the raw argv tail.
 *
 * It used to be handed the PARSED positionals, which meant every flag had
 * already been stripped: `brandi logo plan --count 12 --name "X"` planned twelve
 * concepts for a business called "Brand" and said nothing. It looked correct
 * because the two commands anybody tries first, `logo` and `logo status`, take
 * no flags at all.
 */
async function cmdLogo(flags, _positional, rawTail = []) {
  const { main: logoMain } = await import('./logo.mjs');
  // `brandi --json logo status` puts the flag before the subcommand, so it is
  // consumed here and never reaches the tail. Both spellings should do the same
  // thing: one that works and one that quietly does something else is the same
  // species of bug as the one that put this comment here.
  const tail = flags.json && !rawTail.includes('--json') ? [...rawTail, '--json'] : rawTail;
  await logoMain(tail);
}

/**
 * Catalogue supplied images before anything is planned.
 *
 * Recon reads logos, tokens and copy. It never measured a photograph, so every
 * decision about how photography would be used was made from an assumption
 * about what client photography looks like. Client photography is handheld
 * candids at phone ratios and social exports at social resolutions, and that is
 * knowable in under a second rather than guessable.
 */
async function cmdImages(flags, rest) {
  // `rest` is the tail after the command word, so the directory is rest[0].
  const dir = path.resolve(flags.dir ?? rest[0] ?? '.');
  if (!existsSync(dir)) return fail(`No such directory: ${dir}`);

  const outPath = path.resolve(flags.out ?? path.join(path.dirname(brandPath(flags)), 'images.json'));
  let prior = {};
  if (existsSync(outPath)) {
    // A recorded review is preserved across re-runs: re-measuring must never
    // discard the half that took somebody looking at the picture.
    try { prior = JSON.parse(await readFile(outPath, 'utf8')).assets ?? {}; } catch { prior = {}; }
  }

  const doc = await catalogueImages(dir, { prior });
  if (!doc.counts.images) {
    return fail(`No images under ${path.relative(process.cwd(), dir) || '.'}. Point this at the folder the client supplied.`);
  }

  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(doc, null, 2)}\n`);

  const lines = [summarise(doc), '', `Written to ${path.relative(process.cwd(), outPath)}`];
  emit(lines.join('\n'), doc);

  // `--check` makes "nobody looked" a failure rather than a silent default.
  if (flags.check) {
    const unreviewed = doc.counts.photos - doc.counts.reviewed;
    if (unreviewed) process.exitCode = 1;
  }
}

/**
 * What goes on a mockup surface, from the one string the brand file records.
 *
 * Two forms, because both are natural to record and neither should need a
 * second field to say which it is: markup starting with `<` is used as it
 * stands, and anything else is a path to a file in the project. A file is
 * COPIED beside the artboard and referenced, never inlined: an `<img>` cannot
 * run what an SVG might carry, and the canvas seeds relative files anyway.
 *
 * An absent value is an error rather than an empty box. The deck captions a
 * mockup as the brand composited onto a photograph, and an empty box under that
 * sentence is the tool asserting something that is not on the page.
 */
async function resolveArtwork(value, { projectRoot, brandDir, prefix }) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) {
    return {
      error: 'no artwork recorded, so there is nothing to composite. Set the surface\'s `artwork` to '
        + 'inline markup (an <svg> or a <div> of type) or to the path of an .svg, .png, .jpg or .webp in this project.',
    };
  }
  // Inline markup is the author's own and is used as it stands, minus anything
  // scriptable: the artboard is a file somebody opens, and `loadLogoAssets`
  // strips the same things off a supplied SVG for the same reason.
  if (raw.startsWith('<')) {
    return {
      markup: raw
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/\son\w+\s*=\s*"[^"]*"/gi, '')
        .replace(/\son\w+\s*=\s*'[^']*'/gi, '')
        .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, ''),
    };
  }
  if (path.isAbsolute(raw)) return { error: `artwork "${raw}" is an absolute path. Record it relative to the project.` };
  if (!/\.(svg|png|jpe?g|webp)$/i.test(raw)) {
    return { error: `artwork "${raw}" is neither markup (it does not start with "<") nor a path to an .svg, .png, .jpg or .webp file.` };
  }
  const candidates = [path.resolve(brandDir, raw), path.resolve(projectRoot, raw)];
  let full = null;
  for (const c of candidates) {
    if (existsSync(c) && await reallyInside(c, projectRoot)) { full = c; break; }
  }
  if (!full) return { error: `artwork "${raw}" is not a file inside this project.` };
  const stats = await stat(full);
  if (!stats.isFile()) return { error: `artwork "${raw}" is not a file.` };
  if (stats.size > 2 * 1024 * 1024) return { error: `artwork "${raw}" is ${Math.round(stats.size / 1024)}KB, which is too large to carry on an artboard. Keep it under 2MB.` };
  // The copied name is reduced to characters that need no escaping, so the
  // file on disk and the `src` that points at it cannot disagree about a space
  // or a quote.
  const local = `${prefix}-${path.basename(full).replace(/[^A-Za-z0-9._-]+/g, '-')}`;
  return {
    copy: { from: full, to: local },
    markup: `<img src="${local}" alt="" style="display:block;width:100%;height:100%;object-fit:contain">`,
  };
}

const MOCKUP_USAGE = `brandi mockup — put the brand on a real photograph

  brandi mockup grid <photo> [--rotate 0|90|180|270] [--out <file>]
      Write a page showing the photograph under a percentage grid, so the four
      corners of the surface are READ off the picture rather than estimated.
      The page must sit beside the photograph, which is where --out defaults.

  brandi mockup build [--file <brand.json>] [--dir <canvas dir>]
      Composite every mockup recorded under identity.mockups onto its
      photograph and write one artboard each into the brand canvas.

Recorded per mockup, under identity.mockups:
  photo      path to the photograph, relative to the project. Not HEIC.
  rotate     applied BEFORE the corners are read, if the phone stored it
             one way round and meant another.
  caption    the line printed across the foot of the artboard.
  surfaces[] one per panel the artwork goes on:
     corners four x,y percentages, clockwise from the surface's top left
     artwork inline markup (an <svg>, or a <div> of type), or the path to an
             .svg, .png, .jpg or .webp in this project. Required: without it
             there is nothing to composite and the mockup is refused.
     aspect  height over width of the artwork box. The panel's proportions.
     blend   multiply (a wrap, paint, print) or normal (a sticker, backlit)
     opacity 0 to 1
     reviewed true only once somebody rendered it and looked

  brandi set identity.mockups.0.surfaces.0.artwork "$(cat brand/logo/master.svg)"
  brandi set identity.mockups.0.surfaces.0.artwork brand/logo/master.svg`;

/**
 * `brandi mockup grid <photo>` and `brandi mockup build`.
 *
 * Two steps on purpose, and the gap between them is a person. The grid renders
 * the photograph under percentage rules so the four corners of a surface can be
 * READ off it; the build maps artwork onto the corners that were recorded. The
 * first attempt at this skipped the middle step and put a wordmark on the grass
 * beside a trailer, which is why it is not one command.
 */
async function cmdMockup(flags, rest) {
  const sub = rest[0] ?? 'build';

  if (flags.help || sub === 'help') {
    emit(MOCKUP_USAGE, { ok: true, usage: MOCKUP_USAGE });
    return;
  }

  if (sub === 'grid') {
    const photo = rest[1] ?? flags.photo;
    if (!photo) return fail('usage: brandi mockup grid <photo> [--rotate 0|90|180|270]');
    const full = path.resolve(photo);
    if (!existsSync(full)) return fail(`No such photograph: ${photo}`);

    const size = await imageSize(full);
    if (size.error) return fail(`Cannot measure ${photo}: ${size.error}`);
    if (size.format === 'heic') {
      return fail(
        `${photo} is HEIC, which no browser decodes, so it cannot appear in a mockup at all.\n`
        + 'Convert it first:\n'
        + `  sips -s format jpeg -Z 2400 "${photo}" --out "${photo.replace(/\.[^.]+$/, '')}.jpg"`,
      );
    }

    const out = path.resolve(flags.out ?? `${full.replace(/\.[^.]+$/, '')}-grid.html`);
    // The grid references the photograph by basename, so the page has to sit
    // beside it. Anything else renders a broken image and shows a grid over
    // nothing, which looks like the photograph is the problem.
    if (path.dirname(out) !== path.dirname(full)) {
      return fail(`The grid must be written beside the photograph, so it can reference it.\nTry --out ${path.join(path.dirname(full), 'grid.html')}`);
    }
    const rotate = Number(flags.rotate ?? 0);
    await writeFile(out, gridPage({
      photo: path.basename(full), width: size.width, height: size.height, rotate,
    }));
    emit([
      `Wrote ${path.relative(process.cwd(), out)}`,
      '',
      'Open it, and read the FOUR CORNERS of the surface the artwork goes on, clockwise from its',
      'top left, as x,y percentages. Then record them under identity.mockups in brand.json,',
      'with the artwork that goes on them:',
      '',
      '  brandi set identity.mockups.0.surfaces.0.corners \'[[12,30],[62,34],[60,58],[14,54]]\'',
      '  brandi set identity.mockups.0.surfaces.0.artwork brand/logo/master.svg',
      '',
      'If the photograph is on its side, pass --rotate 90, 180 or 270 and read the corners again:',
      'they have to be read from the picture as it will be composited.',
    ].join('\n'), { ok: true, out: path.relative(process.cwd(), out), width: size.width, height: size.height, rotate });
    return;
  }

  if (sub !== 'build') return fail(`Unknown subcommand "${sub}". Use grid or build.`);

  // Here --dir names the canvas, never the brand folder, so the brand is --file or where it always is: read as
  // the brand folder, --dir sent the lookup to <canvas>/brand.json and the build failed.
  const { file, brand } = await resolveSystem({ ...flags, dir: flags.file ? path.dirname(path.resolve(flags.file)) : undefined });
  const mockups = brand.identity?.mockups ?? [];
  if (!mockups.length) {
    return fail(
      'No mockups recorded. A mockup is a photograph plus four corners somebody read off it.\n'
      + 'Run `brandi mockup grid <photo>`, read the corners, and record them under identity.mockups.',
    );
  }

  const canvasDir = path.resolve(flags.dir ?? path.join(path.dirname(file), 'canvas'));
  await mkdir(canvasDir, { recursive: true });
  const projectRoot = path.resolve(path.dirname(file), '..');
  const written = [];
  const problems = [];

  for (const m of mockups) {
    const name = (m.name ?? 'Mockup').replace(/[^A-Za-z0-9]/g, '');
    const src = path.resolve(projectRoot, m.photo);
    if (!existsSync(src)) { problems.push(`${m.name ?? m.photo}: the photograph is not on disk.`); continue; }
    const size = await imageSize(src);
    if (size.error) { problems.push(`${m.name ?? m.photo}: ${size.error}`); continue; }
    if (size.format === 'heic') { problems.push(`${m.name ?? m.photo}: HEIC, which no browser decodes. Convert it.`); continue; }

    // Every surface is checked before anything renders, because a bow tie or a
    // repeated corner draws something that looks deliberate, and because a
    // surface with nothing on it used to composite an empty box and still
    // report success, under a deck caption claiming the brand was on the
    // photograph. Corners and artwork are both preconditions, not options.
    let bad = false;
    const surfaces = [];
    const copies = [];
    const inSurfaces = m.surfaces ?? [];
    if (!inSurfaces.length) {
      problems.push(`${m.name ?? m.photo}: no surfaces recorded, so there is nothing to composite.`);
      continue;
    }
    for (const [i, s] of inSurfaces.entries()) {
      const where = `${m.name ?? m.photo} / ${s?.name ?? `surface ${i}`}`;
      // A hand-edited file can hold a hole in the list. Say so, rather than
      // die on "Cannot read properties of null".
      if (!s || typeof s !== 'object') { problems.push(`${where}: this surface is ${s === null ? 'null' : typeof s}, not a record with corners and artwork.`); bad = true; continue; }
      const check = validateCorners((s.corners ?? []).map((c) => [c[0], c[1]]));
      if (!check.ok) { problems.push(`${where}: ${check.reason}`); bad = true; continue; }
      const art = await resolveArtwork(s.artwork, {
        projectRoot, brandDir: path.dirname(file), prefix: `${name.toLowerCase()}-art-${i}`,
      });
      if (art.error) { problems.push(`${where}: ${art.error}`); bad = true; continue; }
      if (art.copy) copies.push(art.copy);
      surfaces.push({ ...s, artwork: art.markup });
    }
    if (bad) continue;

    // The photograph and any artwork FILE travel with the artboard: the canvas
    // has no network and a relative path out of the canvas directory does not
    // survive seeding. Copied only once the whole mockup is known to be good,
    // so a refused mockup leaves nothing behind.
    const localPhoto = `${name.toLowerCase()}-${path.basename(src)}`;
    await copyFile(src, path.join(canvasDir, localPhoto));
    for (const c of copies) await copyFile(c.from, path.join(canvasDir, c.to));

    const body = mockupBody({
      photo: localPhoto,
      width: size.width,
      height: size.height,
      rotate: m.rotate ?? 0,
      caption: m.caption ?? null,
      surfaces,
    });
    const unreviewed = (m.surfaces ?? []).filter((s) => !s.reviewed).length;
    const file2 = path.join(canvasDir, `Mockup${name}.dc.html`);
    await writeFile(file2, artboardOf({
      name: `Mockup${name}`,
      body,
      systemNote: unreviewed
        ? `Composited from recorded corners. ${plural(unreviewed, 'surface')} not yet checked by looking at the render.`
        : 'Composited from corners read off the photograph and checked in the render.',
    }));
    written.push({ file: file2, photo: m.photo, surfaces: (m.surfaces ?? []).length, unreviewed });
  }

  const rel = (f) => path.relative(process.cwd(), f);
  const lines = [`Composited ${plural(written.length, 'mockup')} into ${rel(canvasDir)}`];
  for (const w of written) {
    lines.push(`  ${path.basename(w.file).padEnd(28)} ${plural(w.surfaces, 'surface')} on ${w.photo}`);
    if (w.unreviewed) lines.push(`      ${plural(w.unreviewed, 'surface')} never checked in the render. Corners nobody looked at are corners somebody typed.`);
  }
  if (problems.length) {
    lines.push('', 'Not composited:');
    for (const p2 of problems) lines.push(`  ${p2}`);
  }
  emit(lines.join('\n'), { ok: problems.length === 0, written: written.map((w) => ({ ...w, file: rel(w.file) })), problems });
  if (problems.length) process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// media
// ---------------------------------------------------------------------------

/** The master a sting ends on: the primary if one is named, else the first undeclared vector. */
function primaryMasterSvg(brand, assets) {
  const entries = (brand.identity?.logo?.files ?? [])
    .map((e) => (typeof e === 'string' ? { path: e } : e))
    .filter((e) => e?.path && assets[e.path]?.kind === 'svg');
  const pick = entries.find((e) => String(e.role ?? '').toLowerCase() === 'primary') ?? entries.find((e) => !e.role) ?? null;
  return pick ? assets[pick.path].markup : null;
}

/** The newest concept round the forge planned, whose briefs the sparks follow. */
async function latestForgeRound(projectRoot) {
  const { loadState } = await import('./logo.mjs');
  const state = await loadState(projectRoot).catch(() => null);
  const round = (state?.rounds ?? [])
    // A refinement round's slots refine a mark that exists; sparks are for concepts.
    .filter((r) => (r.slots ?? []).some((s) => s?.architectureName && !s.refines))
    .sort((a, b) => b.round - a.round)[0];
  return round ? { round: round.round, slots: round.slots, brand: state.brand ?? {} } : null;
}

const jsonFlag = (flags, name) => {
  if (flags[name] === undefined) return undefined;
  try {
    return JSON.parse(String(flags[name]));
  } catch {
    throw new Error(`--${name} takes JSON, e.g. --${name} '{"aspect_ratio":"4:5"}'.`);
  }
};

function slotLine(s) {
  const st = slotState(s);
  const results = `${s.results.length}/${s.count ?? 1}`;
  const extra = [
    promptIsStale(s) ? 'prompt written against an older brief' : null,
    s.blocked ? `blocked: ${s.blocked}` : null,
  ].filter(Boolean);
  return `  ${s.id.padEnd(28)} ${s.kind.padEnd(12)} ${st.padEnd(13)} ${String(s.model).padEnd(26)} ${results}${extra.length ? `\n      ${extra.join('; ')}` : ''}`;
}

/**
 * `brandi media`: photography, scenes, motion, sound and logo sparks through
 * Higgsfield, when it is installed. Every subcommand except `status` works on
 * the plan file, and only the ones that make something need Higgsfield at all:
 * a plan can be dealt and its prompts written on a machine without it.
 */
async function cmdMedia(flags, rest) {
  const sub = rest[0] ?? 'list';
  if (flags.help || sub === 'help') {
    emit(MEDIA_USAGE, { ok: true, usage: MEDIA_USAGE });
    return;
  }
  if (sub === 'status') {
    const p = await probeHiggsfield();
    emit(mediaStatusText(p), { ok: true, ...p });
    return;
  }

  const { file, brand } = await needBrand(flags);
  const brandDir = path.dirname(file);
  const projectRoot = path.resolve(brandDir, '..');
  const rel = (f) => path.relative(process.cwd(), f);
  const args = rest.slice(1);
  const needPlan = async () => {
    const plan = await loadPlan(brandDir);
    if (!plan) throw new Error('No media plan yet. Run: brandi media plan');
    return plan;
  };
  const slotById = (plan, id) => {
    const slot = plan.slots.find((s) => s.id === id);
    if (!slot) throw new Error(`No slot called ${id}. Slots: ${plan.slots.map((s) => s.id).join(', ') || 'none'}`);
    return slot;
  };
  const ready = async () => {
    const probe = await probeHiggsfield();
    if (!probe.available) {
      const e = new Error(mediaStatusText(probe));
      e.findings = probe;
      throw e;
    }
    return probe;
  };

  // Anything that writes the plan waits for a run to finish, or the run's next
  // save would silently undo it. Reading is always fine.
  if (['plan', 'add', 'set', 'use', 'trial', 'pick', 'approve'].includes(sub)) {
    const held = await runningNow(brandDir);
    if (held) return fail(`A media run (${held.what}) is still going and holds the plan. Wait for it to finish, then run this again.`);
  }

  /**
   * The catalogue, refreshed when it is a day old or asked for. Without
   * Higgsfield the cached one is used however old, and without either the
   * fallbacks in media.mjs are, and the plan says which.
   */
  const catalogueNow = async ({ refresh = false } = {}) => {
    let catalogue = await loadCatalogue(brandDir);
    let fresh = [];
    let note = null;
    if (refresh || catalogueIsStale(catalogue)) {
      const probe = await probeHiggsfield();
      let fetched = null;
      let why = 'Higgsfield could not be asked what it has today';
      if (probe.available) {
        try {
          fetched = await fetchCatalogue({ bin: probe.bin });
        } catch (e) {
          why = `the catalogue could not be read (${cleanError(e)})`;
        }
      }
      if (fetched?.models?.length) {
        const previous = catalogue;
        catalogue = fetched;
        await saveCatalogue(brandDir, catalogue);
        fresh = newSince(previous, catalogue);
      } else if (catalogue) {
        note = `Models were chosen from the catalogue read on ${String(catalogue.fetched).slice(0, 10)}, not today's: ${why}.`;
      } else {
        note = `Models are the built-in fallbacks: ${why}. Run brandi media plan again once it can.`;
      }
    }
    return { catalogue, fresh, note };
  };

  if (sub === 'models') {
    const { catalogue, fresh, note } = await catalogueNow({ refresh: Boolean(flags.refresh) });
    if (!catalogue) return fail(note ?? 'No catalogue.');
    const plan = (await loadPlan(brandDir)) ?? emptyPlan();
    const only = typeof flags.need === 'string' ? flags.need : null;
    const needs = Object.keys(NEEDS).filter((n) => !only || n === only);
    const fallbackFor = (n) => MEDIA_KINDS[n === 'sting' ? 'motion' : n]?.model;
    const lines = [`${catalogue.models.length} models in the catalogue read ${catalogue.fetched.slice(0, 16).replace('T', ' ')} UTC.`];
    if (fresh.length) lines.push('', 'New since the last look, so look at these first:', ...fresh.map((m) => `  ${m.job_type.padEnd(30)} ${m.display_name} (${m.type})`));
    const machine = {};
    for (const n of needs) {
      const choice = chooseModel(n, { catalogue, pin: plan.models?.[n], fallback: fallbackFor(n) });
      const cands = candidatesFor(n, catalogue);
      machine[n] = { chosen: choice.model, source: choice.source, notes: choice.notes, candidates: cands.map((c) => c.job_type) };
      lines.push('', `${n}: ${choice.model} (${choice.source}${plan.models?.[n]?.why ? `: ${plan.models[n].why}` : ''})`);
      for (const c of cands.slice(0, 10)) lines.push(`    ${c.job_type === choice.model ? '*' : ' '} ${c.job_type.padEnd(30)} ${c.display_name}`);
      if (cands.length > 10) lines.push(`      and ${cands.length - 10} more (--need ${n} --json for all)`);
      for (const x of choice.notes) lines.push(`    ${x}`);
    }
    lines.push('', 'Across families the choice is a judgement. Try a contender on the same prompt with brandi media add, and pin the winner:', '  brandi media use <job> <model> --why "<what it did better>"');
    emit(lines.join('\n'), { ok: true, fetched: catalogue.fetched, fresh: fresh.map((m) => m.job_type), needs: machine, errors: catalogue.errors ?? [] });
    return;
  }

  if (sub === 'use') {
    const [need, model] = args;
    const plan = (await loadPlan(brandDir)) ?? emptyPlan();
    if (flags.clear) {
      if (!NEEDS[need]) return fail(`"${need}" is not a job. Jobs: ${Object.keys(NEEDS).join(', ')}.`);
      delete plan.models?.[need];
      await savePlan(brandDir, plan);
      emit(`${need} is no longer pinned; the live choice applies from the next brandi media plan.`, { ok: true, need, pinned: null });
      return;
    }
    const catalogue = await loadCatalogue(brandDir);
    const pin = pinModel(plan, need, model, { why: typeof flags.why === 'string' ? flags.why : null, catalogue, force: Boolean(flags.force) });
    await savePlan(brandDir, plan);
    emit(`${need} is pinned to ${pin.model}: ${pin.why}\nRun brandi media plan to re-deal with it. Slots that already have results keep them.`, { ok: true, need, pinned: pin });
    return;
  }

  if (sub === 'plan') {
    const kinds = parseKinds(flags.kinds);
    // The palette is only needed for the frames a sting is built on, and a plan
    // dealt before any colour is decided is still a plan.
    let system = null;
    try { ({ system } = await resolveSystem(flags, { gate: false })); } catch { system = null; }
    let frames = { master: false };
    if (kinds.includes('motion') || kinds.includes('object')) {
      const masterSvg = primaryMasterSvg(brand, await loadLogoAssets(brand, brandDir));
      frames = await renderFrames({ masterSvg, system, brandDir, projectRoot, chrome: findChrome() });
    }
    const forge = kinds.includes('ideation') ? await latestForgeRound(projectRoot) : null;
    const existing = await loadPlan(brandDir);
    const plan = existing ?? emptyPlan();
    const { catalogue, fresh, note: catalogueNote } = await catalogueNow({ refresh: Boolean(flags.refresh) });
    const { slots, notes } = dealSlots(brand, { kinds, frames, forge, catalogue, pins: plan.models ?? {} });
    // Dealing one kind again must not retire every other kind.
    const untouched = (existing?.slots ?? []).filter((s) => !kinds.includes(s.kind));
    const touched = { slots: (existing?.slots ?? []).filter((s) => kinds.includes(s.kind)) };
    plan.slots = [...untouched, ...mergePlan(touched, slots)];
    plan.notes = notes;
    if (flags.budget !== undefined) plan.budget = intFlag(flags, 'budget', DEFAULT_BUDGET, { min: 1, max: 1000000 });
    await savePlan(brandDir, plan);
    const needing = plan.slots.filter((s) => slotState(s) === 'needs-prompt');
    const lines = [
      `${plural(plan.slots.length, 'slot')} in ${rel(planPath(brandDir))}. Budget ${plan.budget} credits, about ${Math.round(spentOf(plan))} spent.`,
      '',
      ...plan.slots.map(slotLine),
    ];
    if (catalogueNote) lines.push('', catalogueNote);
    if (fresh.length) lines.push('', `New in the catalogue since the last look: ${fresh.map((m) => m.job_type).join(', ')}. See brandi media models.`);
    if (notes.length) lines.push('', 'Notes:', ...notes.map((n) => `  ${n}`));
    lines.push('', needing.length
      ? `Next: write the ${plural(needing.length, 'prompt')} from each slot's brief (brandi media set <id> prompt "..."), then brandi media cost, then brandi media run.`
      : 'Next: brandi media cost, then brandi media run.');
    emit(lines.join('\n'), { ok: true, plan: rel(planPath(brandDir)), budget: plan.budget, spent: spentOf(plan), slots: plan.slots.map((s) => ({ ...s, state: slotState(s) })), notes, frames, catalogue: catalogue?.fetched ?? null, fresh: fresh.map((m) => m.job_type) });
    return;
  }

  if (sub === 'list') {
    const plan = await needPlan();
    const approved = new Set((Array.isArray(brand.identity?.media) ? brand.identity.media : []).map((m) => m?.id));
    const lines = [`Budget ${plan.budget} credits, about ${Math.round(spentOf(plan))} spent.`, ''];
    for (const s of plan.slots) {
      lines.push(slotLine(s));
      for (const r of s.results) {
        lines.push(`      ${r.id.padEnd(30)} ${r.file ?? '(not downloaded)'}${approved.has(r.id) ? '  APPROVED' : ''}${r.picked ? '  picked' : ''}`);
      }
      const last = s.failures.at(-1);
      if (last) lines.push(`      last failure: ${last.error}`);
    }
    emit(lines.join('\n'), { ok: true, budget: plan.budget, spent: spentOf(plan), slots: plan.slots.map((s) => ({ ...s, state: slotState(s), stalePrompt: Boolean(promptIsStale(s)) })), approved: [...approved] });
    return;
  }

  if (sub === 'add') {
    const id = args[0];
    const plan = (await loadPlan(brandDir)) ?? emptyPlan();
    if (plan.slots.some((s) => s.id === id)) return fail(`There is already a slot called ${id}. Change it with brandi media set.`);
    const given = jsonFlag(flags, 'params') ?? {};
    const slot = newSlot(id, {
      kind: flags.kind,
      model: typeof flags.model === 'string' ? flags.model : undefined,
      title: typeof flags.title === 'string' ? flags.title : undefined,
      prompt: typeof flags.prompt === 'string' ? flags.prompt : undefined,
      params: given,
      refs: jsonFlag(flags, 'refs') ?? {},
      count: flags.count,
    });
    // What was given is what the job wants, so it is fitted with the rest: a
    // 16:9 asked of a model that offers 3:2 at most becomes 3:2 rather than a
    // refusal, and the top quality rungs come too unless something was named.
    slot.intent = { ...slot.intent, ...given };
    const m = (await loadCatalogue(brandDir))?.models?.find((x) => x.job_type === slot.model);
    if (m) slot.params = fitParams(slot.intent, m, { quality: MEDIA_KINDS[slot.kind]?.quality }).params;
    plan.slots.push(slot);
    await savePlan(brandDir, plan);
    emit(`Added ${slot.id} (${slot.kind}, ${slot.model}, ${slotState(slot)}).`, { ok: true, slot: { ...slot, state: slotState(slot) } });
    return;
  }

  if (sub === 'set') {
    const [id, field, ...value] = args;
    if (!id || !field || !value.length) return fail('usage: brandi media set <id> <field> <value>');
    const plan = await needPlan();
    const slot = slotById(plan, id);
    setSlotField(slot, field, value.join(' '));
    // A new model gets the job's intent fitted to what it takes, rather than
    // the last model's parameters, which it may refuse. Anything set by hand
    // stays set.
    if (field === 'model' && slot.intent) {
      const m = (await loadCatalogue(brandDir))?.models?.find((x) => x.job_type === slot.model);
      if (m) {
        const kept = Object.fromEntries(Object.entries(slot.params).filter(([k]) => slot.overrides.includes(`params.${k}`)));
        slot.params = { ...fitParams(slot.intent, m, { quality: MEDIA_KINDS[slot.kind]?.quality }).params, ...kept };
      }
    }
    await savePlan(brandDir, plan);
    emit(`${slot.id}: ${field} set. Now ${slotState(slot)}.`, { ok: true, slot: { ...slot, state: slotState(slot) } });
    return;
  }

  if (sub === 'trial') {
    const [id] = args;
    if (!id) return fail('usage: brandi media trial <slot> [--models a,b,c] [--top N]');
    const plan = await needPlan();
    const base = slotById(plan, id);
    if (base.kind === 'ideation') return fail('A spark wall is already a trial across models. Trial a slot that ships.');
    const { catalogue, note } = await catalogueNow();
    if (!catalogue) return fail(note ?? 'No catalogue to choose contenders from.');
    const need = NEEDS[base.need] ? base.need : base.kind;
    const named = typeof flags.models === 'string' ? flags.models.split(',').map((x) => x.trim()).filter(Boolean) : null;
    const models = named ?? trialModels(need, catalogue, { include: base.model, top: intFlag(flags, 'top', 6, { min: 2, max: 12 }) });
    const made = [];
    const skipped = [];
    for (const model of models) {
      const m = catalogue.models.find((x) => x.job_type === model);
      if (!m) { skipped.push(`${model}: not in the catalogue`); continue; }
      const slot = trialSlot(base, m, { quality: MEDIA_KINDS[base.kind]?.quality });
      if (plan.slots.some((s2) => s2.id === slot.id)) { skipped.push(`${slot.id}: already trialled`); continue; }
      plan.slots.push(slot);
      made.push(slot);
    }
    await savePlan(brandDir, plan);
    const ids = made.map((s2) => s2.id);
    emit([
      `${plural(made.length, 'contender')} for ${base.id}, same prompt, each on its own model with its own top settings:`,
      ...made.map((s2) => `  ${s2.id.padEnd(40)} ${JSON.stringify(s2.params)}`),
      ...(skipped.length ? ['', ...skipped.map((x) => `  skipped ${x}`)] : []),
      '',
      `Then: brandi media cost ${ids.join(' ')}`,
      `      brandi media run ${ids.join(' ')}`,
      `      brandi media board --kind ${base.kind}, look at them side by side, and pin the winner:`,
      `      brandi media use ${need} <model> --why "<what it did better>"`,
    ].join('\n'), { ok: true, of: base.id, need, trial: made.map((s2) => ({ id: s2.id, model: s2.model, params: s2.params })), skipped });
    return;
  }

  // Which slots `cost` and `run` act on: the ones named, or every ready one.
  const selection = (plan) => {
    const force = Boolean(flags.force);
    const named = args.map((id) => slotById(plan, id));
    const pool = named.length ? named : plan.slots.filter((s) => slotState(s) === 'ready' || (force && slotState(s) === 'done'));
    const skipped = [];
    const chosen = [];
    for (const s of pool) {
      const st = slotState(s);
      if (st === 'ready' || (force && st === 'done')) chosen.push(s);
      else skipped.push({ id: s.id, why: st === 'done' ? 'already has its results (pass --force to make more)' : st === 'needs-prompt' ? 'has no prompt yet' : st === 'blocked' ? s.blocked : st });
    }
    return { chosen, skipped, force };
  };
  const skippedLines = (skipped) => (skipped.length ? ['', 'Not included:', ...skipped.map((s) => `  ${s.id}: ${s.why}`)] : []);

  if (sub === 'cost' || sub === 'run') {
    const plan = await needPlan();
    const { chosen, skipped, force } = selection(plan);
    if (!chosen.length) return fail(['Nothing to run.', ...skippedLines(skipped)].join('\n'), { skipped });
    const probe = await ready();
    const est = await estimate(chosen, { bin: probe.bin, projectRoot, force });
    const budget = flags.budget !== undefined ? intFlag(flags, 'budget', DEFAULT_BUDGET, { min: 1, max: 1000000 }) : (plan.budget ?? DEFAULT_BUDGET);
    const spent = spentOf(plan);
    const priced = est.priced.map((p) => `  ${p.slot.id.padEnd(28)} ${String(p.slot.model).padEnd(26)} ${p.calls} x ${p.each} = ${+(p.total.toFixed(2))}`);
    const errors = est.errors.map((e) => `  ${e.id}: ${e.error}`);
    const summary = `About ${+(est.total.toFixed(2))} credits for ${plural(est.priced.length, 'slot')}. Spent so far about ${Math.round(spent)}, budget ${budget}, account ${probe.credits == null ? 'unknown' : Math.floor(probe.credits)}.`;
    const machine = { priced: est.priced.map((p) => ({ id: p.slot.id, model: p.slot.model, calls: p.calls, each: p.each, total: p.total })), errors: est.errors, total: est.total, spent, budget, credits: probe.credits, skipped };

    if (sub === 'cost') {
      emit([summary, '', ...priced, ...(errors.length ? ['', 'Could not be priced:', ...errors] : []), ...skippedLines(skipped)].join('\n'), { ok: true, ...machine });
      return;
    }

    if (spent + est.total > budget) {
      return fail([
        `Refused before anything was created: this run would take the plan to about ${Math.round(spent + est.total)} credits against a budget of ${budget}.`,
        '', ...priced, '',
        `Run fewer slots, or raise the budget: brandi media run --budget ${Math.ceil(spent + est.total)} (this run), or brandi media plan --budget <n> (the plan).`,
      ].join('\n'), machine);
    }
    if (probe.credits != null && est.total > probe.credits) {
      return fail(`Refused: this run needs about ${Math.ceil(est.total)} credits and the account has ${Math.floor(probe.credits)}.`, machine);
    }
    if (!est.priced.length) return fail(['Nothing could be priced, so nothing ran.', ...errors].join('\n'), machine);

    const concurrency = intFlag(flags, 'concurrency', 3, { min: 1, max: 8 });
    const release = await takeRunLock(brandDir, `run ${chosen.map((c) => c.id).join(' ')}`.slice(0, 200));
    let made;
    let failed;
    try {
      ({ made, failed } = await runSlots(est.priced, {
        bin: probe.bin, brandDir, projectRoot, concurrency, ffmpeg: findFfmpeg(), save: () => savePlan(brandDir, plan),
      }));
      await savePlan(brandDir, plan);
    } finally {
      await release();
    }
    const lines = [
      `Made ${plural(made.length, 'file')}, about ${+(made.reduce((n, r) => n + (r.credits ?? 0), 0).toFixed(2))} credits.`,
      ...made.map((r) => `  ${r.id.padEnd(30)} ${r.file}${r.landing ? `  ${r.landing.lands ? 'lands on the mark' : 'DRIFTS off the mark'} (SSIM ${r.landing.ssim})` : ''}`),
    ];
    if (failed.length) lines.push('', 'Failed:', ...failed.map((f) => `  ${f.id}: ${f.error}`));
    if (errors.length) lines.push('', 'Not run, could not be priced:', ...errors);
    lines.push(...skippedLines(skipped), '', 'Look at them before anybody else does: brandi media board, then publish or preview it.');
    emit(lines.join('\n'), { ok: failed.length === 0, made, failed, ...machine });
    if (failed.length) process.exitCode = 1;
    return;
  }

  if (sub === 'import') {
    if (!args.length) return fail('usage: brandi media import <job_id>... --slot <id> | --kind <kind>');
    const plan = (await loadPlan(brandDir)) ?? emptyPlan();
    let slot;
    if (typeof flags.slot === 'string') slot = slotById(plan, flags.slot);
    else {
      slot = newSlot(`import-${String(args[0]).slice(0, 8).toLowerCase()}`, {
        kind: flags.kind,
        title: typeof flags.title === 'string' ? flags.title : 'Imported from Higgsfield',
      });
      // An imported slot is a record of work done elsewhere, not a request for more.
      slot.count = 0;
      if (plan.slots.some((s) => s.id === slot.id)) slot = plan.slots.find((s) => s.id === slot.id);
      else plan.slots.push(slot);
    }
    const probe = await ready();
    const made = [];
    const failed = [];
    const release = await takeRunLock(brandDir, `import ${args.join(' ')}`.slice(0, 200));
    try {
      for (const jobId of args) {
        try {
          made.push(await importJob(jobId, slot, { bin: probe.bin, brandDir, projectRoot, ffmpeg: findFfmpeg() }));
        } catch (e) {
          failed.push({ jobId, error: cleanError(e) });
        }
      }
      await savePlan(brandDir, plan);
    } finally {
      await release();
    }
    emit([
      `Imported ${plural(made.length, 'job')} into ${slot.id}.`,
      ...made.map((r) => `  ${r.id.padEnd(30)} ${r.file}`),
      ...(failed.length ? ['', 'Not imported:', ...failed.map((f) => `  ${f.jobId}: ${f.error}`)] : []),
    ].join('\n'), { ok: failed.length === 0, slot: slot.id, made, failed });
    if (failed.length) process.exitCode = 1;
    return;
  }

  if (sub === 'board') {
    const plan = await needPlan();
    const approved = new Set((Array.isArray(brand.identity?.media) ? brand.identity.media : []).map((m) => m?.id));
    const kind = typeof flags.kind === 'string' ? flags.kind : null;
    const res = await writeBoards(plan, { brandDir, projectRoot, brandName: brand.meta?.name ?? 'Brand', approved, kind });
    if (!res.boards.length) return fail(`No results${kind ? ` of kind ${kind}` : ''} to put on a board yet. Run: brandi media run`);
    const dirRel = rel(res.dir);
    emit([
      `Wrote ${plural(res.boards.length, 'board')} to ${dirRel}.`,
      ...res.boards.map((b) => `  ${b.file}`),
      ...(res.missing.length ? ['', `${plural(res.missing.length, 'preview')} missing on disk, shown as file names: ${res.missing.join(', ')}`] : []),
      '',
      `Publish: brandi validate --dir ${dirRel}, then brandi canvas --dir ${dirRel} --title "${brand.meta?.name ?? 'Brand'} generated media" --out ${slugify(brand.meta?.name ?? 'brand')}-media.html`,
      `No canvas here: node <brandi>/scripts/preview.mjs --dir ${dirRel} --out <dir>`,
    ].join('\n'), { ok: true, dir: dirRel, boards: res.boards, missing: res.missing });
    return;
  }

  if (sub === 'pick') {
    const plan = await needPlan();
    if (!args.length) return fail('usage: brandi media pick <result>... [--clear]');
    const hits = args.map((id) => {
      const hit = findResult(plan, id);
      if (!hit) throw new Error(`No result called ${id}. See: brandi media list`);
      return hit;
    });
    for (const { result } of hits) result.picked = !flags.clear;
    await savePlan(brandDir, plan);
    const sparks = hits.filter((h) => h.slot.kind === 'ideation');
    emit([
      `${flags.clear ? 'Unpicked' : 'Picked'} ${args.join(', ')}.`,
      ...(sparks.length && !flags.clear
        ? ['', 'Picked sparks go to the forge: one vector drawing agent per spark, each seeing only its own slot brief and its own spark.',
          ...sparks.map((h) => `  ${h.result.id} -> forge slot ${h.slot.forgeSlot}: ${h.result.file}`)]
        : []),
    ].join('\n'), { ok: true, picked: flags.clear ? [] : args, sparks: sparks.map((h) => ({ id: h.result.id, forgeSlot: h.slot.forgeSlot, file: h.result.file })) });
    return;
  }

  if (sub === 'approve') {
    const plan = await needPlan();
    const records = await approveResults({ brand, plan, ids: args, approvedBy: flags['approved-by'], brandDir, projectRoot });
    await saveBrand(file, brand);
    emit([
      `Approved ${plural(records.length, 'file')} into the brand, by ${records[0].approvedBy}.`,
      ...records.map((r) => `  ${r.id.padEnd(30)} ${r.file}`),
      '',
      'They reach the book on the next brandi book, labelled as generated, and the handover carries brand/media/approved.',
    ].join('\n'), { ok: true, approved: records });
    return;
  }

  return fail(`Unknown subcommand "${sub}".\n\n${MEDIA_USAGE}`);
}

async function cmdHandoff(flags) {
  const { file, brand, system } = await resolveSystem(flags);
  const brandDir = path.dirname(file);
  const outDir = path.resolve(flags.out ?? path.join(path.dirname(brandDir), 'handover'));

  const result = await buildHandoff({ brandDir, outDir, brand, system });
  const rel = (f) => path.relative(process.cwd(), f);

  const lines = [`Assembled ${plural(result.present.length, 'part')} into ${rel(outDir)}`, ''];
  for (const p2 of result.present) lines.push(`  ${p2.dest.padEnd(18)} ${p2.size ?? ''}`.trimEnd(), `      for ${p2.who}`);
  if (result.absent.length) {
    lines.push('', 'Not in the package, and named rather than left out:');
    for (const p2 of result.absent) lines.push(`  ${p2.title}`, `      produce it with: ${p2.make}`);
  }
  lines.push('', `Open ${rel(result.index)}. It says who takes what, which is the part a folder of files cannot.`);

  // A handover missing the source of truth is not a handover.
  const fatal = result.absent.filter((p2) => p2.id === 'brand' || p2.id === 'book');
  if (fatal.length) {
    lines.push('', `Incomplete: ${fatal.map((p2) => p2.title.toLowerCase()).join(' and ')} missing. Everything else is generated from those.`);
  }
  emit(lines.join('\n'), {
    ok: fatal.length === 0,
    outDir: rel(outDir),
    index: rel(result.index),
    present: result.present.map((p2) => ({ id: p2.id, dest: p2.dest, who: p2.who, size: p2.size })),
    absent: result.absent.map((p2) => ({ id: p2.id, title: p2.title, make: p2.make })),
  });
  if (fatal.length) process.exitCode = 1;
}

/**
 * The scroll height of a rendered page, measured in headless Chrome, capped
 * at 8000px so a runaway layout cannot ask for a screenshot the size of a
 * wall. Falls back to the frame height when the probe cannot be read.
 * The probe waits for the load event and the fonts, not for animation
 * frames: under a virtual time budget a small headless window never ran the
 * frame callback, and every tall artboard came back at its frame height.
 */
async function documentHeight(chrome, htmlPath, width, fallback) {
  const probe = htmlPath.replace(/\.html$/, '.probe.html');
  const html = await readFile(htmlPath, 'utf8');
  // Measured at load, and again once the fonts settle, so a font that never
  // arrives (offline, a licensed face) still leaves the load-time height.
  const script = '<script>window.addEventListener("load",function(){var d=document.documentElement;function m(){d.setAttribute("data-scroll-height",String(d.scrollHeight));}m();document.fonts.ready.then(m);});</script>';
  await writeFile(probe, /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${script}</body>`) : `${html}${script}`);
  try {
    const { stdout } = await runChrome(chrome, [
      '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      '--force-device-scale-factor=1', '--virtual-time-budget=4000', `--window-size=${width},${fallback}`, '--dump-dom', pathToFileURL(probe).href,
    ]);
    const m = /data-scroll-height="(\d+)"/.exec(stdout);
    return m ? Math.min(8000, Number(m[1])) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * The artboards the brand-in-use chapter shows.
 *
 * The applications `brand.json` lists, in that order, then every mockup
 * `brandi mockup build` wrote. Each is looked for in brand/proof first and then
 * brand/canvas, because a run that keeps its territory sketches in brand/canvas
 * puts the proof beside them. Taking "every authored artboard in brand/canvas"
 * printed three territory sketches and a logo round board as the brand in use,
 * and found the territories' contents page under the name the home page was
 * listed as, while the real proof sat unread in brand/proof. An authored
 * artboard that is neither an application nor a mockup is left out and named,
 * so nothing disappears silently. A brand that lists no application files
 * keeps the old rule: every authored artboard.
 *
 * Each is rendered to PNG through headless Chrome at the frame width
 * canvas.json records and at the taller of the frame and the document. Without
 * a browser each one becomes a page that says so, rather than a page that is
 * missing.
 */
async function proofArtboards(brand, brandDir) {
  const dirs = ['proof', 'canvas'].map((d) => path.join(brandDir, d)).filter((d) => existsSync(d));
  const frames = new Map();
  const listing = new Map();
  for (const dir of dirs) {
    let manifest = null;
    try { manifest = JSON.parse(await readFile(path.join(dir, 'canvas.json'), 'utf8')); } catch { manifest = null; }
    frames.set(dir, new Map((manifest?.artboards ?? []).map((a) => [a.file, a])));
    listing.set(dir, (await readdir(dir)).filter((f) => f.endsWith('.dc.html')).sort());
  }
  const generated = async (dir, file) => (await readFile(path.join(dir, file), 'utf8')).slice(0, 4096).includes(GENERATED_MARKER);
  const apps = (brand.applications ?? []).filter((a) => a && typeof a === 'object');
  const listed = apps.map((a) => a.file).filter((f) => typeof f === 'string' && f.endsWith('.dc.html'));

  const chosen = [];
  const taken = new Set();
  const take = (dir, file) => { chosen.push({ dir, file }); taken.add(path.join(dir, file)); };
  if (listed.length) {
    for (const file of [...new Set(listed)]) {
      const dir = dirs.find((d) => listing.get(d).includes(file));
      if (dir) take(dir, file);
    }
    for (const dir of dirs) for (const file of listing.get(dir)) if (/^Mockup/.test(file) && !taken.has(path.join(dir, file))) take(dir, file);
  } else {
    for (const dir of dirs) {
      for (const file of listing.get(dir)) {
        if (/^Mockup/.test(file) || !(await generated(dir, file))) take(dir, file);
      }
    }
  }
  const leftOut = [];
  for (const dir of dirs) {
    for (const file of listing.get(dir)) {
      if (taken.has(path.join(dir, file)) || await generated(dir, file)) continue;
      leftOut.push(path.relative(brandDir, path.join(dir, file)));
    }
  }

  const chrome = findChrome();
  const out = [];
  for (const { dir, file } of chosen) {
    const full = path.join(dir, file);
    const mockup = /^Mockup/.test(file);
    const stem = file.replace(/\.dc\.html$/, '');
    const source = await readFile(full, 'utf8');
    const app = apps.find((a) => a.file === file);
    // A mockup's frame is the photograph's own, and `mockupBody` wrote it into
    // the artboard. Falling back to the 1440x900 desktop frame letterboxed a
    // 1400x582 composite into half a page of nothing.
    const drawn = mockup ? /<div style="position:relative;width:(\d+)px;height:(\d+)px/.exec(source) : null;
    const frame = (drawn ? { w: Number(drawn[1]), h: Number(drawn[2]) } : null) ?? frames.get(dir).get(file);
    const entry = {
      file, stem, kind: mockup ? 'mockup' : 'proof',
      title: app?.name ?? (mockup ? stem.replace(/^Mockup/, '') : stem),
      purpose: app?.purpose ?? null, notes: app?.notes ?? null,
      w: frame?.w ?? FRAMES.desktop.w, h: frame?.h ?? FRAMES.desktop.h,
      png: null, reason: null,
      // The caption says the brand is composited on the photograph, so ask the
      // artboard whether it is. `mockup build` refuses an artwork-less surface
      // now, but a file written before that, or by hand, can still be here.
      composited: mockup ? /data-artwork="yes"/.test(source) : null,
    };
    if (!chrome) {
      entry.reason = 'no headless browser on this machine';
    } else {
      const tmp = await mkdtemp(path.join(tmpdir(), 'brandi-book-'));
      try {
        // The preview is written to a scratch directory, so a photograph the
        // artboard references by a relative path (a mockup's, for one) is
        // resolved back to the artboard's own directory with a <base>.
        const base = `<base href="${pathToFileURL(dir + path.sep).href}">`;
        const preview = toPreviewHtml(source, { width: entry.w, height: entry.h, label: file });
        const htmlPath = path.join(tmp, `${stem}.preview.html`);
        await writeFile(htmlPath, /<head[^>]*>/i.test(preview) ? preview.replace(/<head[^>]*>/i, (m) => `${m}${base}`) : `${base}${preview}`);
        // The frame is a minimum, not a crop: an artboard that runs past it is
        // rendered at its own scroll height, so the page shows it as drawn.
        entry.renderedH = Math.max(entry.h, await documentHeight(chrome, htmlPath, entry.w, entry.h));
        const pngPath = path.join(tmp, `${stem}.png`);
        await screenshot(chrome, htmlPath, pngPath, { width: entry.w, height: entry.renderedH });
        entry.png = `data:image/png;base64,${(await readFile(pngPath)).toString('base64')}`;
      } catch (e) {
        entry.reason = `the render failed: ${e.message}`;
      } finally {
        await rm(tmp, { recursive: true, force: true });
      }
    }
    out.push(entry);
  }
  return { boards: out, leftOut };
}

/**
 * The finished illustration library, loaded for the book: every file
 * `brandi illustration add` recorded, as a data URI, in the order recorded.
 */
async function loadIllustrationLibrary(brand, brandDir) {
  const projectRoot = path.resolve(brandDir, '..');
  const MAX = 4 * 1024 * 1024;
  const out = [];
  for (const item of brand.identity?.illustration?.library ?? []) {
    if (!item || typeof item.file !== 'string' || path.isAbsolute(item.file)) continue;
    const full = path.resolve(projectRoot, item.file);
    const mime = ILLUSTRATION_TYPES[path.extname(full).slice(1).toLowerCase()];
    let src = null;
    if (mime && existsSync(full) && await reallyInside(full, projectRoot)) {
      const s = await stat(full);
      if (s.isFile() && s.size <= MAX) src = `data:${mime};base64,${(await readFile(full)).toString('base64')}`;
    }
    out.push({ ...item, src });
  }
  return out;
}

const ILLUSTRATION_TYPES = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

/**
 * `brandi illustration`: the finished illustration library.
 *
 * Illustration a person approves is part of the identity, like the mark, not a
 * generated sample. On a real run the whole library was drawn, coloured by a
 * script and filed under brand/illustration, and none of it reached the book or
 * the handover, because nothing recorded it. This records it: the book prints
 * every drawing, the handover carries every file, and the companion skill names
 * where they are.
 */
async function cmdIllustration(flags, positional) {
  const [sub, ...files] = positional;
  const { file, brand } = await needBrand(flags);
  const projectRoot = path.resolve(path.dirname(file), '..');
  brand.identity ??= {};
  brand.identity.illustration ??= {};
  const library = brand.identity.illustration.library ?? [];

  if (!sub || sub === 'list') {
    return emit(
      library.length
        ? [`${plural(library.length, 'illustration')} in the library:`, ...library.map((i) => `  ${i.file}${i.set ? `  (${i.set})` : ''}${i.title ? `  ${i.title}` : ''}`)].join('\n')
        : 'The illustration library is empty. Record finished drawings with: brandi illustration add <files...> --set "<the set>"',
      { library },
    );
  }
  if (!files.length) return fail(`usage: brandi illustration ${sub} <files...>${sub === 'add' ? ' [--set "Christmas"] [--title "..."]' : ''}`);

  const resolved = [];
  for (const f of files) {
    const full = path.resolve(f);
    if (!existsSync(full)) return fail(`No such file: ${f}`);
    if (!(await reallyInside(full, projectRoot))) return fail(`${f} is outside the project, so the book and the handover could not carry it.`);
    resolved.push(path.relative(projectRoot, full));
  }

  if (sub === 'remove') {
    const gone = new Set(resolved);
    brand.identity.illustration.library = library.filter((i) => !gone.has(i.file));
    await saveBrand(file, brand);
    return emit(`Removed ${plural(library.length - brand.identity.illustration.library.length, 'illustration')}. ${plural(brand.identity.illustration.library.length, 'illustration')} left.`, { library: brand.identity.illustration.library });
  }
  if (sub !== 'add') return fail('usage: brandi illustration [add|remove|list] <files...>');

  const refused = resolved.filter((f) => !ILLUSTRATION_TYPES[path.extname(f).slice(1).toLowerCase()]);
  if (refused.length) return fail(`The book prints SVG, PNG, JPEG and WebP. Not: ${refused.join(', ')}`);
  const set = typeof flags.set === 'string' ? flags.set : null;
  const title = typeof flags.title === 'string' ? flags.title : null;
  const kept = library.filter((i) => !resolved.includes(i.file));
  const added = resolved.map((f) => ({ file: f, ...(set ? { set } : {}), ...(title && resolved.length === 1 ? { title } : {}) }));
  brand.identity.illustration.library = [...kept, ...added];
  await saveBrand(file, brand);
  emit(
    `Recorded ${plural(added.length, 'illustration')}${set ? ` in "${set}"` : ''}. The library has ${plural(brand.identity.illustration.library.length, 'drawing')}.\n`
      + 'The book prints them after the Illustration page, and the handover carries the files.',
    { added, library: brand.identity.illustration.library },
  );
}

// An artifact page takes 16MB and a file 15MB. One publish call carries 255 files and 64MB, so the
// images go 250 and 48MB to a call, which leaves room for the page that rides in each.
const PAGE_BYTES = 16 * 1024 * 1024;
const BOOK_CALL_BYTES = 48 * 1024 * 1024;

/** Writes the book as a page with its images beside it, and the Artifact calls that send them. */
async function writeBookPublish({ html, dir, stem, title }) {
  const root = path.join(dir, '.publish', `${slugify(title)}-${stem}`);
  const split = splitInlineImages(asPageFragment(html));
  const pageBytes = Buffer.byteLength(split.html);
  if (pageBytes > PAGE_BYTES) {
    throw new Error(`The book is ${(pageBytes / 1048576).toFixed(1)}MB as a page with its images moved out, over the 16MB a page takes.`);
  }
  const big = split.files.filter((f) => f.bytes.length > CANVAS_FILE_BYTES);
  if (big.length) {
    throw new Error(`Too large to publish (15MB a file): ${big.map((f) => `${f.name} ${(f.bytes.length / 1048576).toFixed(1)}MB`).join(', ')}. Write a smaller copy of the image the brand file names.`);
  }
  await rm(root, { recursive: true, force: true });
  await mkdir(path.join(root, 'book-assets'), { recursive: true });
  const page = path.join(root, `${stem}.html`);
  await writeFile(page, split.html);
  for (const f of split.files) await writeFile(path.join(root, f.name), f.bytes);
  const groups = [];
  let current = null;
  for (const f of split.files) {
    if (!current || current.count >= 250 || current.bytes + f.bytes.length > BOOK_CALL_BYTES) {
      current = { files: {}, count: 0, bytes: 0 };
      groups.push(current);
    }
    current.files[f.name] = f.name;
    current.count += 1;
    current.bytes += f.bytes.length;
  }
  const calls = (groups.length ? groups : [{ files: {} }]).map((g) => ({ root, file_path: page, files: g.files }));
  return { root, page, pageBytes, files: split.files.map((f) => f.name), calls };
}

async function cmdBook(flags) {
  const { file, brand, system } = await resolveSystem(flags);
  const dir = path.dirname(file);
  const assets = await loadLogoAssets(brand, dir);
  const print = Boolean(flags.print);
  let html;
  let pages;
  // The print book's <section class="page"> elements are sections that flow
  // over as many A4 sheets as they need, so its page count is only known once
  // a PDF exists. Until then the count is reported as sections.
  let sections = null;
  let leftOut = [];
  if (print) {
    html = renderBrandBook({ brand, system, assets });
    sections = (html.match(/<section class="page"/g) ?? []).length;
    pages = null;
  } else {
    const proof = await proofArtboards(brand, dir);
    leftOut = proof.leftOut;
    const deck = renderBrandDeck({
      brand, system, assets, artboards: proof.boards,
      media: await loadApprovedMedia(brand, dir), illustrations: await loadIllustrationLibrary(brand, dir),
    });
    html = deck.html;
    pages = deck.pages.filter((p) => !p.absent).length;
  }
  const stem = print ? 'brand-book-print' : 'brand-book';
  const htmlPath = path.join(dir, `${stem}.html`);
  await writeFile(htmlPath, html);
  const written = [path.relative(process.cwd(), htmlPath)];
  const format = print ? 'print' : 'deck';
  let published = null;
  if (flags.publish) {
    try {
      published = await writeBookPublish({ html, dir, stem, title: brand.meta?.name ?? 'brand' });
    } catch (e) {
      return fail(e.message);
    }
  }
  const publishLines = published ? [
    '',
    `Wrote the book as a page to publish: ${path.relative(process.cwd(), published.root)}`,
    `  ${(published.pageBytes / 1048576).toFixed(1)}MB page, ${plural(published.files.length, 'image')} beside it, ${plural(published.calls.length, 'publish call')}`,
    'Publish it with the Artifact tool, as a page (the PDF stays a file, for print and email):',
    ...published.calls.map((c, i) => (i === 0
      ? `  1. root: "${c.root}", file_path: "${c.file_path}", files: ${JSON.stringify(c.files)}, icon "book". Keep the url it returns.`
      : `  ${i + 1}. url: that url, root: "${c.root}", file_path: "${c.file_path}", files: ${JSON.stringify(c.files)}`)),
    'Republishing: the same calls with url set to the page that exists.',
  ] : [];

  let pdfPath = null;
  if (flags.pdf) {
    const chrome = findChrome();
    if (!chrome) {
      emit(`Wrote ${written.join(', ')}. No headless browser found, so no PDF.`, { ok: true, files: written, pdf: null, format, pages, sections });
      return;
    }
    pdfPath = path.join(dir, `${stem}.pdf`);
    try {
      await runChrome(chrome, pdfChromeArgs({ htmlUrl: pathToFileURL(htmlPath).href, pdfPath }), { timeout: 180000 });
      written.push(path.relative(process.cwd(), pdfPath));
      if (print) pages = ((await readFile(pdfPath, 'latin1')).match(/\/Type\s*\/Page(?![s])/g) ?? []).length;
    } catch (e) {
      emit(`Wrote ${written.join(', ')}. The PDF step failed: ${e.message}`, { ok: true, files: written, pdf: null, format, pages, sections });
      return;
    }
  }
  const named = (brand.identity?.logo?.files ?? []).length;
  const embedded = (brand.identity?.logo?.files ?? []).filter((f) => assets[typeof f === 'string' ? f : f?.path]).length;
  const count = pages != null ? plural(pages, 'page') : plural(sections, 'section');
  emit(
    `Wrote ${written.join('\n       ')}\n       ${count}, ${print ? 'A4 print book' : '1920x1080 deck'}.` +
      (named && embedded < named ? `\n\n${named - embedded} of ${named} logo files could not be embedded, so the logo chapter names them instead of showing them.` : '') +
      (leftOut.length ? `\n\nLeft out of Brand in use, because no application lists them and they are not mockups:\n  ${leftOut.join('\n  ')}\nList an application's file under applications to put it in the book.` : '') +
      (print ? '' : '\nThe A4 print book is still available: brandi book --print.') +
      publishLines.join('\n'),
    { ok: true, files: written, pdf: pdfPath, logosEmbedded: embedded, logosNamed: named, format, pages, sections, leftOut, publish: published },
  );
}

// ---------------------------------------------------------------------------
// fonts
// ---------------------------------------------------------------------------

/**
 * Confirm the chosen typefaces can actually be loaded.
 *
 * The canvas and every generated sheet load fonts from Google Fonts and nowhere
 * else. A licensed face like Söhne produces a 404, the browser silently falls
 * back, and the brand book renders in Georgia while the licences table proudly
 * names the foundry. Nothing anywhere reports it, which is exactly the kind of
 * quiet wrongness this project exists to refuse.
 */
async function cmdFonts(flags) {
  const { brand, system } = await resolveSystem(flags, { gate: false });
  const families = Object.entries(system.type.fonts).filter(([, v]) => v);
  if (!families.length) return emit('No typefaces chosen yet.', { ok: true, fonts: [] });

  const results = [];
  for (const [role, family] of families) {
    const name = Array.isArray(family) ? family[0] : family;
    const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(String(name).trim()).replace(/%20/g, '+')}:wght@400&display=swap`;
    let status = null;
    let error = null;
    try {
      const res = await fetch(url, { method: 'GET', headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(12000) });
      status = res.status;
    } catch (e) {
      error = e.message;
    }
    results.push({ role, family: name, onGoogleFonts: status === 200, status, error });
  }

  const missing = results.filter((r) => !r.onGoogleFonts && !r.error);
  const unknown = results.filter((r) => r.error);
  const lines = results.map((r) =>
    `  ${r.role.padEnd(8)} ${String(r.family).padEnd(28)} ${r.error ? `could not check (${r.error})` : r.onGoogleFonts ? 'available' : `NOT on Google Fonts (HTTP ${r.status})`}`,
  );
  if (missing.length) {
    lines.push('');
    lines.push(`${missing.map((r) => r.family).join(', ')} will not load on the design canvas or in the`);
    lines.push('generated sheets, and nothing will say so: the text simply renders in the fallback.');
    lines.push('Either choose a face Google Fonts serves, or embed it as a @font-face data: URI in');
    lines.push('the artboards and accept that the canvas is the only place it will be right.');
  }
  emit(lines.join('\n'), { ok: missing.length === 0, fonts: results, missing: missing.map((r) => r.family), uncheckable: unknown.map((r) => r.family) });
  if (missing.length) process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// guardian
// ---------------------------------------------------------------------------

async function cmdGuardian(flags) {
  const { file, brand, system } = await resolveSystem(flags);
  const target = path.resolve(flags.out ?? path.join(process.env.HOME ?? '.', '.claude', 'skills', `${brand.meta.slug ?? 'brand'}-brand`));
  const written = await emitGuardianSkill({ brand, system, dir: target, brandFile: file });
  // The default location is Claude Code's. Codex reads ~/.agents/skills, so when
  // that exists the same emit is linked there too. An explicit --out is left
  // exactly where it was asked for.
  const codex = flags.out ? { linked: null, reason: '--out given' } : await linkForCodex(target);
  emit(
    [
      `Wrote the ${brand.meta.name ?? 'brand'} enforcement skill to ${target}`,
      ...written.map((w) => `  ${path.basename(w)}`),
      ...(codex.linked ? [`Linked it at ${codex.linked}, which is where Codex reads skills from.`] : []),
      ...(codex.reason && /already exists|could not link/.test(codex.reason) ? [`Not linked for Codex: ${codex.reason}.`] : []),
      '',
      `From now on, any Claude Code${codex.linked ? ' or Codex' : ''} session in a project that uses this brand can`,
      'load it and check its own work before shipping.',
    ].join('\n'),
    { ok: true, dir: target, files: written, linked: codex.linked, linkNote: codex.reason },
  );
}

async function cmdCheck(flags, positional) {
  const { brand, system } = await resolveSystem(flags);
  const targets = positional.length ? positional : ['.'];
  const result = await checkFiles({ brand, system, targets, root: process.cwd() });
  // Group before printing. Checking a large tree produced tens of thousands of
  // findings, and a report nobody can read is not a report: it is the exact
  // failure the guardian skill warns about, produced by the guardian itself.
  const byRule = {};
  const byFile = {};
  // Keyed by rule AND level: one rule can emit both (a recorded banned face
  // warns, a stray one errors), and "2 error banned-font" for one of each was
  // a summary that disagreed with its own findings list.
  for (const f of result.findings) {
    const key = `${f.rule}:${f.level}`;
    byRule[key] ??= { rule: f.rule, level: f.level, count: 0 };
    byRule[key].count++;
    byFile[f.file] = (byFile[f.file] ?? 0) + 1;
  }
  const rules = Object.values(byRule).sort((a, b) => b.count - a.count);
  const worstFiles = Object.entries(byFile).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const limit = intFlag(flags, 'limit', 40);

  const lines = [`Checked ${plural(result.filesChecked, 'file')} against ${brand.meta.name ?? 'the brand'}.`];
  if (result.generatedSkipped?.length) {
    lines.push(`Skipped ${plural(result.generatedSkipped.length, 'file')} generated from the brand itself, which would only be checking its own arithmetic.`);
  }
  if (!result.findings.length) {
    lines.push('', 'Nothing off-brand found.');
  } else {
    lines.push('', `${plural(result.counts.error, 'error')}, ${plural(result.counts.warn, 'warning')}, ${plural(result.counts.info, 'note')}.`);
    lines.push('', 'By rule:', ...rules.map((r) => `  ${String(r.count).padStart(6)}  ${r.level.padEnd(5)} ${r.rule}`));
    if (result.findings.length > limit && worstFiles.length > 1) {
      lines.push('', 'Worst files:', ...worstFiles.map(([f, n]) => `  ${String(n).padStart(6)}  ${f}`));
    }
    lines.push('', result.findings.length > limit
      ? `The ${limit} most consequential, worst first. ${result.findings.length - limit} more; pass --limit to see further.`
      : 'Every finding, worst first:');
    for (const f of result.findings.slice(0, limit)) {
      lines.push('', `${f.level.toUpperCase()}  ${f.file}${f.line ? `:${f.line}` : ''}`);
      lines.push(`  ${f.message}`);
      if (f.fix) lines.push(`  ${f.fix}`);
    }
    if (result.findings.length > limit) {
      lines.push('', 'A count this large usually means the target is wider than the brand. Point it at the');
      lines.push('files that actually carry the brand rather than the whole tree, and fix by rule rather');
      lines.push('than by line.');
    }
  }

  emit(lines.join('\n'), { ...result, byRule: rules, worstFiles: worstFiles.map(([file, count]) => ({ file, count })) });
  if (result.findings.some((f) => f.level === 'error')) process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// complete
// ---------------------------------------------------------------------------

async function cmdComplete(flags, positional) {
  const id = positional[0];
  if (!id) return fail(`usage: brandi complete <phase>. Phases: ${PHASES.map((p) => p.id).join(', ')}`);
  const { file, brand } = await needBrand(flags);
  let next;
  try {
    next = completePhase(brand, id);
  } catch (e) {
    return fail(e.message, { findings: e.findings });
  }
  if (flags.decision && flags.rationale) {
    addDecision(brand, { decision: String(flags.decision), rationale: String(flags.rationale) });
  }
  await saveBrand(file, brand);
  const done = PHASES.find((p) => p.id === id);
  const pending = PHASES.find((p) => !brand.brandi.completed.includes(p.id));
  emit(`${done.name} complete. Next: ${pending?.name ?? 'nothing, the system is published'}`, { ok: true, completed: id, phase: next });
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// product
// ---------------------------------------------------------------------------

const PRODUCT_USAGE = `brandi product: the product layer, for the product-system skill.

  brandi product tokens [--input <file>] [--out product]
      Every role a working screen needs, in both themes, solved for contrast,
      then audited. Reads brand/brand.json, or --input: a brand file, or a
      plain system input ({ "primary": "#...", "accents": [...], "type": {...} })
      for a brand brandi has never built. Decided roles come from
      product/product.json ("roles": { "primary": { "light", "dark" }, ... }).
      Directions ("directions": [{ "name", "roles", "note" }]) are solved as
      the system with their roles over the decided ones, audited under their
      names, and drawn on a board by a class in tokens.css (.direction-<name>).
      Writes tokens.json, tokens.css and contrast-audit.json.

  brandi product measure --url <the brand's live site> [--url <another page> ...] [--follow <n>]
      Read the site's computed styles in the installed Chrome and suggest the shape
      families (press, control, card, frame) and the shell, each with its source.
      --url once per page; --follow also measures n of the first page's links
      on the same site: one page likely to hold a form (contact, careers, sign
      up and the like), then one from each section of the site in turn, and
      says why it took each. Each page votes once per family with its own most
      common radius, the family takes what most pages agree on (a tie goes to
      the page measured first), and its source shows each page's own. A form in
      a frame from another site is named, since it cannot be read. The
      guidelines come first; these fill only what they leave unsaid.

  brandi product fonts [--input <file>] [--out product] [--subset latin,latin-ext]
      The faces the product's type names, as files: for each with no file in
      product/fonts/, the woff2 Google Fonts serves (the latin subset unless
      --subset names others; the whole weight range where the face has a
      weight axis, else the weights the type sets; italics only where it sets
      them) and the licence file from the family's download. Adds each file to
      product.json's fonts with its licence and where that came from. A face
      Google does not host is the brand's to supply, recorded as an open
      question. With no network, says what is missing and where to get it by
      hand. Run it before product tokens.

  brandi product audit [--tokens product/tokens.json]
      Measure every pair a tokens file declares, in both themes, and list every
      shape and shell choice the kit made because the brand was not measured.

  brandi product globals [--tokens product/tokens.json] [--out product/globals.css]
      The starter's globals.css for Next.js, Tailwind CSS 4 and shadcn/ui, from
      the tokens. The starter ships the same generator, so the two never drift.

  brandi product theme [--tokens product/tokens.json] [--out product/shadcn-theme.json]
      The system's colours, corner radius and faces as a shadcn/ui registry item
      (registry:theme), resolved to plain values. \`npx shadcn add\` on the file or
      its URL dresses any shadcn project, whatever its primitives. The type styles
      and the rest stay in globals.css.

  brandi product starter [--tokens product/tokens.json] [--out product/starter] [--kit] [--alias @scope/name] [--system-css]
      Copy the product kit into a Next.js starter and write what the system owns:
      tokens, identity, globals.css, the market's locale, the product's name and
      the brand's faces. A second run rewrites only those files; --kit copies the
      kit's components and tools again too. Identity comes from product.json
      (productName, namespace, global, locale, currency, lang, version, nav).
      For an app that takes the starter as source and moves to it page by page:
      --alias @acme/system writes that import prefix in place of "@/" (source,
      tsconfig paths, components.json), so the app's own "@/" stays its own;
      --system-css writes app/system.css beside globals.css (the same tokens,
      scoped to [data-system], no resets) and puts data-system on the portal
      content in components/ui. Both change the kit's files as they are copied,
      so a change of either needs --kit, and the starter remembers them for the
      next --kit run (--alias @ and --system-css=false go back to the defaults).
      A turbopack block you add to next.config.ts survives --kit.

  brandi product bundle [--starter product/starter] [--out product]
      Build the canvas bundle from the starter's own components, then write each
      component's card (README.md, preview.html) and preview board from its one
      definition, and install the system beside the canvas boards. Needs npm
      install in the starter first.

  brandi product boards [--starter product/starter] [--no-measure] [--heights]
      The canvas boards the system generates for itself into product/canvas:
      colour, type, shape and icons from the tokens, one board per component
      group from the definitions' examples, a dark twin beside each, a
      contents Main, and canvas.json rows under title notes. Heights are
      measured in a browser. Says the y authored rows start at. Authored
      boards are never touched, except with --heights: each is measured at
      its width in its device's window (a page at its whole height) and its
      $preview height and canvas.json entry are written, with the rows under
      a board that grew moved down.

  brandi product ds --title "<name>" [--live <design-system.json>] [--blobs <file>] [--tagline "<line>"] [--all]
      The Design System artifact, assembled under product/.publish/ds: the
      written system (product/docs), tokens.json, every component card, the
      bundle and types, the fonts, the starter (its package.json and
      tsconfig.json renamed, since the type refuses them), a cover, and
      design-system.json last. Prints the calls, and the pictures to upload
      as assets; run it again with --blobs to record them.
      With --live it is a republish: only what changed since the last staging
      is sent, and what went is sent as null; --all sends everything.

  brandi product gates [--round N] [--only Button,Dialog] [--serve] [--route <url> ...]
      The machine gates for a round: the token audit, the pinned detector at
      1440, 820 and 390 in light and dark, axe, and every scripted check, on
      every component preview and canvas board, and the starter's routes:
      --serve builds and starts the starter and scans tools/routes.json, or
      --route names a running page (once for each). Holds the canvas to the
      surfaces product.json lists (a board at each width, a states board for
      each module, or one for a surface with none unless it only sends
      messages or its "states" skips them with a reason, and on a surface
      with modules each core page on the board its "pages" names, or skipped
      with a reason), measures every board's
      frame against its content, and leaves out detector findings
      product.json "accepted" records with a reason. Writes product/rounds/round-N/gates.json with every tool
      version, and heights.json with the height each board's frame wants.
      Exits 1 when a machine gate fails.

  brandi product round --round N [--critique <file>] [--rules <file>] [--sign-off <name>]
      Fold the craft critique (Nielsen's ten, from Impeccable) and the rules
      review (ui-ux-pro-max) into the round, hold every gate against the bar
      (each heuristic under 4 needs a note on what cost the point), and
      write record.md and record.json: each review's method, each finding
      with where, evidence, owner and class, the accepted deviations with
      their reasons, and what is still open with its owner. Exits 1 until the
      bar is met.

  brandi product specs [--dir product/platform] [--components <list|file>] [--platforms <list>]
      Check every platform spec (the stamp, all thirteen fields, every value
      citing a key the stamp lists and the reference's registry holds), and
      report which component and platform pairs have no spec. The platforms
      come from product.json ("platforms": ["web", "ios-ipados", ...]), else
      from its surfaces' platforms; ios and ipados mean ios-ipados, and any
      other name (email) is said and left out.

  brandi product standards [--dir product/platform] [--markers <file>] [--fetch] [--mark-stale]
      The monthly standards check: compare every stamped marker with a fresh
      one (fetched where the plain web serves it, else from --markers), list
      the specs each moved marker touches, mark them stale with --mark-stale,
      and write the report. A source nobody fetched is "not fetched".

  brandi product drift [--starter product/starter]
      Canvas against system against code: the tokens copied into the canvas and
      the starter, globals.css, every copy of the bundle by checksum, the
      components and props mounted on boards, the starter's components against
      the catalogue, board sizes, raw colours typed into boards, and local-only
      files in the canvas folder. Exits 1 on any difference.

  brandi product sync --from <shipped product> [--apply]
      Pull a shipped product back into the system: roles added, changed and
      removed, components new, changed (by their props) and removed. --apply
      copies the shipped tokens in as they are, records the repo, commit and
      method, and audits them. Nothing is deleted: removals are listed.`;

/**
 * The system the product layer builds on, and the brand's motion signature with where it was read. The signature lives
 * only in the brand record (identity.motionSignature); the system and the brand's own tokens carry its stance's
 * durations and brandi's curves, never the signature. Route B's input file holds it as motionSignature, in the same form.
 */
async function productSource(flags) {
  // Anything but an object goes on as it is, for the tokens to refuse with what it was.
  const signature = (sig, field, source) => (sig && typeof sig === 'object' && !Array.isArray(sig) ? { ...sig, source: `${field} in ${source}` } : sig ?? null);
  if (typeof flags.input === 'string') {
    const parsed = JSON.parse(await readFile(path.resolve(flags.input), 'utf8'));
    const brand = parsed.brandi ? migrateBrand(parsed) : null;
    const input = brand ? systemInputFromBrand(brand) : parsed;
    const source = path.relative(process.cwd(), path.resolve(flags.input));
    const motion = brand ? signature(brand.identity?.motionSignature, 'identity.motionSignature', source) : signature(parsed.motionSignature, 'motionSignature', source);
    return { system: buildSystem(input), name: parsed.meta?.name ?? parsed.name ?? null, source, motion, brand };
  }
  const { file, brand, system } = await resolveSystem(flags, { gate: false });
  const source = path.relative(process.cwd(), file);
  return { system, name: brand.meta?.name ?? null, source, motion: signature(brand.identity?.motionSignature, 'identity.motionSignature', source), brand };
}

/**
 * The illustration library beside the character's moments, as the starter says it: the block to fill, and every
 * drawing to pick from. Which drawing marks which moment is a person's pick, so the starter never guesses one.
 */
function starterIllustrationLines(ill) {
  if (!ill) return [];
  const taken = Object.keys(ill.taken);
  return [
    '',
    `The brand's illustration library has ${plural(ill.drawings.length, 'drawing')}, and the character has ${plural(CHARACTER_STATES.length, 'moment')}. Which drawing marks which moment is a pick, so none was guessed${taken.length ? `; taken by their exact names: ${taken.join(', ')}` : ''}.`,
    'Pick one for each moment that has a drawing (leave the rest out), add this to product/product.json, and run the starter again:',
    ill.block,
    'The drawings:',
    ...ill.drawings.map((d) => `  ${d.file}${d.title ? `  ${d.title}` : ''}${d.set ? ` (${d.set})` : ''}`),
  ];
}

/**
 * A brand with no drawn logo, as the starter says it: which files the record names and nobody has drawn, and how to
 * add them. The stand-in is the kit's, never a mark made for the brand, so the starter only says what to do.
 */
function starterStandInLines(b) {
  return [
    `lib/brand.ts: ${b.name} has no drawn logo yet, so it carries the kit's stand-in mark under the name "${b.name}", and says in the file that it is not the brand's logo. The lockups draw the stand-in's rounded square beside "${b.name}" in words, never its letters PRODUCT. ${b.character ? 'With the character.' : `${b.name} has no character, so Character draws nothing.`}`,
    b.missing.length
      ? `  Not drawn yet: ${b.missing.join(', ')}, which ${b.from} names. Looked for in the brand folder and the project root.`
      : '  No logo on record: brand.json names no primary logo file, and product.json names no marks.',
    `  To add it: put the brand's outlined artwork ${b.missing.length ? 'at that path' : 'in brand.json\'s identity.logo.files'}, make one with the logo forge (\`brandi logo plan\` to \`brandi logo master\`), or set an interim typeset wordmark (\`brandi logo wordmark\`, brand-system references/08-logo-system.md section 7). Or name the files in product.json's brand.marks. Then run \`brandi product starter\` again.`,
  ];
}

function productAuditLines(audit) {
  const lines = [auditSummary(audit)];
  for (const f of audit.fails) {
    const where = `${f.theme.padEnd(5)} ${f.direction ? `direction ${f.direction}: ` : ''}${f.fg} on ${f.bg}`;
    lines.push(f.problem ? `  fail  ${where}: ${f.problem}` : `  fail  ${where}: ${f.ratio}:1, below ${f.min}:1`);
  }
  for (const n of audit.notes) lines.push(`  note  ${n}`);
  if (audit.warnings.length) lines.push('', `${plural(audit.warnings.length, 'warning')}:`);
  for (const w of audit.warnings) lines.push(`  ${w.theme.padEnd(5)} ${w.area.padEnd(13)} ${w.message}`);
  return lines;
}

async function cmdProduct(flags, positional) {
  const [sub] = positional;
  if (!sub || flags.help) return emit(PRODUCT_USAGE, { usage: PRODUCT_USAGE });
  if (sub === 'tokens') {
    const dir = path.resolve(typeof flags.out === 'string' ? flags.out : 'product');
    const configFile = path.join(dir, 'product.json');
    const config = existsSync(configFile) ? JSON.parse(await readFile(configFile, 'utf8')) : {};
    const { system, name, source, motion, brand: brandRecord } = await productSource(flags);
    // Before directions were part of the system, runs recorded their picks under the same key, as
    // { family: { picked, boards, ... } }. A record like that moves no role: it is left as it is, nothing is solved
    // from it, and the run is told how to draw a direction by class. A single direction not in a list is still refused.
    const given = config.directions;
    const picks = given && typeof given === 'object' && !Array.isArray(given) && !('roles' in given) && Object.values(given).every((d) => d && typeof d === 'object' && !('roles' in d)) ? Object.keys(given) : null;
    const tokens = buildProductTokens(system, {
      name: config.name ?? (name ? `${name} product system` : 'Product system'),
      roles: config.roles ?? {},
      displayForTitles: config.displayForTitles ?? true,
      displayCase: config.displayCase ?? null,
      headingWeight: config.headingWeight ?? null, navCurrent: config.nav?.current ?? 'bar',
      labelFace: config.labelFace ?? null,
      charts: config.charts ?? {},
      brandColours: config.brandColours ?? null,
      fonts: config.fonts ?? [],
      shape: config.shape ?? {},
      directions: picks ? [] : (given ?? []),
      source,
      motion,
    });
    const audit = auditProductTokens(tokens);
    await mkdir(dir, { recursive: true });
    const written = [];
    const write = async (file, content) => {
      await writeFile(path.join(dir, file), content);
      written.push(path.relative(process.cwd(), path.join(dir, file)));
    };
    await write('tokens.json', JSON.stringify(tokens, null, 2) + '\n');
    await write('tokens.css', toProductCss(tokens));
    await write('contrast-audit.json', JSON.stringify({ summary: auditSummary(audit), ...audit }, null, 2) + '\n');
    // Each direction, with the class a board draws it by and how much it moves.
    const directions = (tokens.meta.directions ?? []).map((d) => {
      const moved = Object.keys(d.light).filter((n) => !n.startsWith('rail-mark-'));
      return `  direction ${d.name}: .${d.class}, ${moved.length ? `${plural(moved.length, 'role')} moved (${moved.slice(0, 6).join(', ')}${moved.length > 6 ? ', ...' : ''})` : "nothing moved: it is today's system"}`;
    });
    if (picks) directions.push(`  directions in product.json records picks (${picks.join(', ')}), not roles to solve, so no direction class was written. To draw a direction by class, list it as [{ "name", "roles", "note" }] (06-canvas.md, Directions).`);
    // Whose each duration and curve is, so the kit's motion is never taken for the brand's (02-brand-to-product.md, Motion).
    const moving = [...tokens.easing.tokens, ...tokens.duration.tokens];
    const motionLines = ['Motion:', ...moving.map((t) => `  ${t.name}  ${t.value}  ${t.source ? `the brand's: ${t.source}` : `the kit's: ${t.derived}`}`)];
    // A colour the brand names in words and its record does not carry is a question for the brand, said here.
    const asks = neutralsInWords(brandRecord, { asked: [...(config.openQuestions ?? []), ...(config.decisions ?? [])] });
    const lines = [`${tokens.name}: product tokens written.`, '', ...productAuditLines(audit), ...(directions.length ? ['', ...directions] : []), '', ...motionLines, ...(asks.length ? ['', 'To ask the brand:', ...asks.map((a) => `  ${a}`)] : []), '', ...written.map((w) => `  ${w}`)];
    emit(lines.join('\n'), { ok: audit.ok, summary: auditSummary(audit), fails: audit.fails, warnings: audit.warnings, notes: audit.notes, motion: moving.map(({ name: n, value, source: s, derived }) => ({ name: n, value, ...(s ? { source: s } : { derived }) })), files: written });
    if (!audit.ok) process.exitCode = 1;
    return;
  }
  if (sub === 'measure') {
    // The brand's own live work, read for its shape families: evidence for where the guidelines are silent. One page
    // can mislead (a site's buttons differed page by page), so --url repeats and --follow takes the navigation's pages.
    const urls = (Array.isArray(flags.url) ? flags.url : [flags.url]).filter((u) => typeof u === 'string');
    if (!urls.length || urls.some((u) => !/^(https?|file):\/\//.test(u))) return fail('measure needs --url, the brand\'s own live site (https://...), once for each page.');
    const follow = flags.follow === undefined ? 0 : Number(flags.follow);
    if (!Number.isInteger(follow) || follow < 0) return fail('--follow needs a whole number: how many of the first page\'s navigation links to measure too.');
    let run;
    try { run = await measurePages(urls, { follow }); } catch (e) { return fail(e.message); }
    if (!run.pages.length) return fail(`Nothing could be measured:\n${run.errors.map((e) => `  ${e.url}: ${e.error}`).join('\n')}`);
    const s = summariseShapes(run.pages);
    const shape = { families: s.families, ...(s.shell ? { shell: s.shell } : {}) };
    // Which links --follow took and why, so a run that measured only menu pages can see it did.
    const followed = follow > 0 ? (run.followed.length ? [`Followed ${run.followed.length} of the first page's links:`, ...run.followed.map((f) => `  ${f.url} (${f.why})`)] : ['--follow found no link to another page of the site on the first page.']) : [];
    emit([
      `Measured ${plural(run.pages.length, 'page')} at 1440 wide: ${run.pages.map((p) => p.url).join(', ')}`,
      ...followed,
      ...run.errors.map((e) => `  not measured: ${e.url} (${e.error})`),
      ...['press', 'control', 'card', 'frame'].map((k) => (s.families[k] ? `  ${k.padEnd(8)}${String(s.families[k].px === 'pill' ? 'pill' : `${s.families[k].px}px`).padEnd(7)}${s.families[k].source}` : `  ${k.padEnd(8)}(none on the ${run.pages.length === 1 ? 'page' : 'pages'} measured)`)),
      // A form embedded from another site is said, not passed over as no form at all.
      ...s.frames.map((f) => `          ${f.page} shows a ${f.w}x${f.h} frame from ${f.origin}, which cannot be read from the page: a form inside it is not measured.`),
      s.shell ? `  shell   ${s.shell.form.padEnd(7)}${s.shell.source}` : '  shell   (no header or navigation found)',
      ...(s.families.control ? [] : ['', 'No page measured shows a form field. Try --url with a page that holds one: a contact or enquiries page, careers, sign up or log in, catering or franchise.']),
      '',
      'Guidelines first: check each family against the brand\'s own guidelines, keep what they settle, and take these',
      'only where they say nothing. A value the brand pass chose to fill a gap (brand.json provenance "decided" or "assumed",',
      'or a radius read off its scale) gives way to both. Then write the ones you keep into product.json under "shape"',
      '(02-brand-to-product.md, Shape):',
      JSON.stringify(shape, null, 2),
    ].join('\n'), { ok: true, urls: run.pages.map((p) => p.url), followed: run.followed, shape, frames: s.frames, errors: run.errors, raw: run.pages });
    return;
  }
  if (sub === 'fonts') {
    // The brand's faces as files (02-brand-to-product.md, Type). It runs before product tokens: the faces and weights
    // come from the brand and product.json as the tokens will take them, and the entries it adds to product.json's
    // fonts are what tokens.css then writes an @font-face for.
    const dir = path.resolve(typeof flags.out === 'string' ? flags.out : 'product');
    const configFile = path.join(dir, 'product.json');
    const config = existsSync(configFile) ? JSON.parse(await readFile(configFile, 'utf8')) : {};
    const subsets = typeof flags.subset === 'string' ? flags.subset.split(',').map((x) => x.trim()).filter(Boolean) : ['latin'];
    let tokens;
    try {
      const { system } = await productSource(flags);
      tokens = buildProductTokens(system, { displayForTitles: config.displayForTitles ?? true, displayCase: config.displayCase ?? null, headingWeight: config.headingWeight ?? null, navCurrent: config.nav?.current ?? 'bar', labelFace: config.labelFace ?? null, charts: config.charts ?? {}, fonts: config.fonts ?? [] });
    } catch (e) { return fail(e.message); }
    // BRANDI_GOOGLE_FONTS points both of Google's hosts somewhere else: the tests' fixture server.
    const google = process.env.BRANDI_GOOGLE_FONTS;
    const run = await fetchFonts({ tokens, productDir: dir, subsets, ...(google ? { bases: { css: google, site: google } } : {}) });
    // What arrived goes into product.json's fonts, in place of any stale entry for the same face, and a face the brand
    // must supply, or one that came with no licence file, becomes an open question, asked once.
    const got = new Set(run.fetched.map((f) => f.family));
    const fonts = [...(config.fonts ?? []).filter((f) => !got.has(f.family)), ...run.fetched.flatMap((f) => f.entries)];
    const asked = config.openQuestions ?? [];
    let n = Math.max(0, ...asked.map((q) => Number(/^pq(\d+)$/.exec(q.id ?? '')?.[1] ?? 0)));
    const openQuestions = [
      ...run.notHosted.map((f) => ({ family: f.family, question: `${f.family}: the font files and their licence. Google Fonts does not host it, so the brand supplies both.`, assumption: `The fallback stands in until they arrive: ${f.fallback}.` })),
      ...run.fetched.filter((f) => !f.licence).map((f) => ({ family: f.family, question: `${f.family}: its licence. Google's download of the family carries no licence file.`, assumption: 'Open source, as Google hosts it; not yet on record.' })),
    ].filter((q) => !asked.some((a) => String(a.question ?? '').startsWith(`${q.family}:`)))
      .map(({ family, ...q }) => ({ id: `pq${++n}`, ...q }));
    const changed = run.fetched.length > 0 || openQuestions.length > 0;
    if (changed) {
      await mkdir(dir, { recursive: true });
      await writeFile(configFile, `${JSON.stringify({ ...config, ...(asked.length || openQuestions.length ? { openQuestions: [...asked, ...openQuestions] } : {}), fonts }, null, 2)}\n`);
    }
    const rel = (f) => path.relative(process.cwd(), path.join(dir, f));
    const lines = [
      ...run.fetched.map((f) => [
        `  ${f.family}: fetched ${f.entries.map((e) => `${rel(e.file)} (${e.weight}${e.style === 'italic' ? ' italic' : ''})`).join(', ')}.`,
        f.licence ? `    ${f.licence.name}, in ${rel(f.licence.file)}, from ${f.licence.source}.` : '    No licence file in Google\'s download of the family: an open question.',
        ...(f.missing.length ? [`    The type sets ${f.missing.join(', ')}, which the face does not have: the nearest it has stands in.`] : []),
        ...(f.absent.length ? [`    Google serves no ${f.absent.join(' or ')} subset of it.`] : []),
      ].join('\n')),
      ...run.present.map((f) => `  ${f.family}: ${f.why}.${f.why.startsWith('has a file') ? ' List it under fonts in product.json with its weight, style and licence.' : ''}`),
      ...run.notHosted.map((f) => `  ${f.family}: Google Fonts does not host it. The brand supplies the files and the licence: put the files in ${rel('fonts')}/, list them under fonts in product.json with the licence, and run this again.`),
      ...run.offline.map((f) => `  ${f.family}: could not reach Google Fonts (${f.error}). By hand: open ${f.css} in a browser (ask only for the weights the face has), save the file under each /* ${subsets.join(' */ and /* ')} */ block into ${rel('fonts')}/, list them under fonts in product.json, and take the licence file from the family's download at ${f.specimen}.`),
      ...run.failed.map((f) => `  ${f.family}: not fetched: ${f.error}`),
    ];
    const faces = run.fetched.length + run.present.length + run.notHosted.length + run.offline.length + run.failed.length;
    emit([
      faces ? `The faces the product's type names, as files (${subsets.join(', ')}):` : "The product's type names no face of the brand's own: nothing to fetch.",
      ...lines,
      ...(changed ? ['', `Wrote ${rel('product.json')}: ${[run.fetched.length ? `fonts (${plural(fonts.length, 'file')})` : null, openQuestions.length ? `open questions ${openQuestions.map((q) => q.id).join(', ')}` : null].filter(Boolean).join(' and ')}.`] : []),
      ...(faces ? ['', 'Then run `brandi product tokens`, so tokens.css carries an @font-face for each file listed under fonts.'] : []),
    ].join('\n'), { ok: !run.offline.length && !run.failed.length, subsets, ...run, fonts, openQuestions, wrote: changed ? configFile : null });
    if (run.offline.length || run.failed.length) process.exitCode = 1;
    return;
  }
  if (sub === 'audit') {
    const file = path.resolve(typeof flags.tokens === 'string' ? flags.tokens : path.join('product', 'tokens.json'));
    if (!existsSync(file)) return fail(`No tokens file at ${path.relative(process.cwd(), file)}. Run \`brandi product tokens\` first.`);
    const tokens = JSON.parse(await readFile(file, 'utf8'));
    const audit = auditProductTokens(tokens);
    // Not a fail: a brand can lack the evidence. Listed so nobody mistakes the kit's choice for the brand's.
    const kit = shapeKitDefaults(tokens);
    const shape = kit.length ? ['', 'Shape the kit chose, not the brand (measure these, 02-brand-to-product.md):', ...kit.map((d) => `  ${d.choice}, ${d.value}: ${d.how}`)] : ['', "Every shape and shell choice is the brand's, each with its source."];
    emit([...productAuditLines(audit), ...shape].join('\n'), { ok: audit.ok, summary: auditSummary(audit), fails: audit.fails, warnings: audit.warnings, notes: audit.notes, shapeKitDefaults: kit });
    if (!audit.ok) process.exitCode = 1;
    return;
  }
  if (sub === 'globals') {
    const file = path.resolve(typeof flags.tokens === 'string' ? flags.tokens : path.join('product', 'tokens.json'));
    if (!existsSync(file)) return fail(`No tokens file at ${path.relative(process.cwd(), file)}. Run \`brandi product tokens\` first.`);
    const target = path.resolve(typeof flags.out === 'string' ? flags.out : path.join('product', 'globals.css'));
    const css = toStarterGlobals(JSON.parse(await readFile(file, 'utf8')));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, css);
    const rel = path.relative(process.cwd(), target);
    emit(`Wrote ${rel} (${css.split('\n').length} lines) from ${path.relative(process.cwd(), file)}.`, { ok: true, file: rel });
    return;
  }
  if (sub === 'theme') {
    const file = path.resolve(typeof flags.tokens === 'string' ? flags.tokens : path.join('product', 'tokens.json'));
    if (!existsSync(file)) return fail(`No tokens file at ${path.relative(process.cwd(), file)}. Run \`brandi product tokens\` first.`);
    const target = path.resolve(typeof flags.out === 'string' ? flags.out : path.join('product', 'shadcn-theme.json'));
    const item = toShadcnTheme(JSON.parse(await readFile(file, 'utf8')));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, `${JSON.stringify(item, null, 2)}\n`);
    const rel = path.relative(process.cwd(), target);
    emit(`Wrote ${rel}, the shadcn theme ${item.name}: ${Object.keys(item.cssVars.light).length} variables in light, ${Object.keys(item.cssVars.dark).length} in dark. Apply it with npx shadcn add ./${rel}`, { ok: true, file: rel, name: item.name });
    return;
  }
  if (sub === 'starter') {
    const productDir = path.resolve('product');
    const file = path.resolve(typeof flags.tokens === 'string' ? flags.tokens : path.join('product', 'tokens.json'));
    if (!existsSync(file)) return fail(`No tokens file at ${path.relative(process.cwd(), file)}. Run \`brandi product tokens\` first.`);
    const tokens = JSON.parse(await readFile(file, 'utf8'));
    const configFile = path.join(path.dirname(file), 'product.json');
    const config = existsSync(configFile) ? JSON.parse(await readFile(configFile, 'utf8')) : {};
    let brandName = config.brandName ?? null;
    let brandRecord = null;
    let brandRoot = null;
    let brandDir;
    try {
      const resolved = await resolveSystem(flags, { gate: false });
      brandRecord = resolved.brand;
      brandRoot = path.dirname(path.dirname(resolved.file));
      // brand.json's paths are relative to its own folder, whatever --dir called it.
      brandDir = path.dirname(resolved.file);
      brandName ??= resolved.brand.meta?.name ?? null;
    } catch { /* route B: there is no brand file */ }
    let identity;
    try { identity = systemIdentity(config, { brandName: brandName ?? tokens.name?.replace(/ product system$/, '') }); } catch (e) { return fail(e.message); }
    const out = path.resolve(typeof flags.out === 'string' ? flags.out : path.join('product', 'starter'));
    if (flags.alias === true) return fail('--alias needs the import prefix to use, such as --alias @acme/system. "@" is the default.');
    let res;
    try {
      res = await writeStarter({ out, tokens, identity, refreshKit: Boolean(flags.kit), alias: typeof flags.alias === 'string' ? flags.alias : undefined, systemCss: flags['system-css'] === undefined ? undefined : flags['system-css'] === true || flags['system-css'] === 'true', fontsDir: path.join(path.dirname(file), 'fonts'), platformOut: path.join(path.dirname(file), 'platform'), product: config, brandName, brand: brandRecord, brandRoot, brandDir, productDir: path.dirname(file) });
    } catch (e) { return fail(e.message); }
    const rel = path.relative(process.cwd(), out);
    emit([
      `${res.fresh ? 'Wrote' : 'Refreshed'} the ${identity.name} starter in ${rel}: namespace ${identity.namespace}, global ${identity.global}, ${identity.locale} ${identity.currency}.`,
      ...res.written.map((w) => `  ${w}`),
      ...res.kept.map((k) => `  kept ${k}: it no longer carries the generated marker, so it is the product's own`),
      ...(res.retired?.removed ?? []).map((r) => `  removed ${r}: the kit no longer has it, and nobody had changed it`),
      ...(res.retired?.kept ?? []).map((r) => `  kept ${r}: the kit dropped it, but it has changed since the kit wrote it. Remove it if it is only the kit's old copy`),
      res.brand && !res.placeholder ? `lib/brand.ts: ${res.brand.marks.join(', ')}${res.brand.character ? ', the character' : ''}, from ${res.brand.from}${res.brand.kept.length ? `. Kit defaults for ${res.brand.kept.join(', ')}` : ''}.` : '',
      ...(res.placeholder ? starterStandInLines(res.brand) : []),
      ...(!res.placeholder && res.brand?.missing?.length ? [`  Not drawn yet, so left out: ${res.brand.missing.join(', ')}. Put each file where ${res.brand.from} says and run the starter again.`] : []),
      ...(res.brand?.refused ?? []).map((r) => `  Not used: ${r}`),
      ...(res.brand?.derived ?? []).map((d) => `  Derived, not the brand's own file: ${d}.`),
      ...(res.brand?.asks ?? []).map((a) => `  Ask the brand for ${a}.`),
      ...(res.brand?.inkPoses?.length ? [`  Drawn in one ink, so they take the text colour on dark: ${res.brand.inkPoses.join(', ')}.`] : []),
      ...(res.brand?.notes ?? []).map((n) => `  Logo: ${n}.`),
      ...starterIllustrationLines(res.brand?.illustrations),
      '',
      res.options.alias !== '@' || res.options.systemCss ? `Kit options: ${[res.options.alias !== '@' ? `import alias ${res.options.alias}` : '', res.options.systemCss ? 'system.css, with data-system on the portal content' : ''].filter(Boolean).join('; ')}. Remembered in ${rel}/.brandi/kit-options.json for the next --kit.` : '',
      res.fresh ? `Next: npm install in ${rel}, then \`brandi product bundle\`.` : flags.kit ? 'Copied the kit\'s components and tools again, and rewrote the generated files. Next: `brandi product bundle`.' : 'Generated files only. Pass --kit to copy the kit\'s components and tools again.',
    ].join('\n'), { ok: true, identity, fresh: res.fresh, files: res.written, kept: res.kept, retired: res.retired, starter: rel });
    return;
  }
  if (sub === 'bundle') {
    const starter = path.resolve(typeof flags.starter === 'string' ? flags.starter : path.join('product', 'starter'));
    const productDir = path.resolve(typeof flags.out === 'string' ? flags.out : 'product');
    if (!existsSync(path.join(starter, 'system', 'system.json'))) return fail(`No starter at ${path.relative(process.cwd(), starter)}. Run \`brandi product starter\` first.`);
    let res;
    try { res = await buildBundle({ starter, productDir }); } catch (e) { return fail(e.message); }
    const byGroup = {};
    for (const c of res.components) byGroup[c.group] = (byGroup[c.group] ?? 0) + 1;
    const files = res.manifest.files;
    emit([
      `${res.system.name}: ${res.manifest.exports.length} exports under ${res.system.global}, bundle.js ${(files['bundle.js'].bytes / 1024).toFixed(0)} KB, bundle.css ${(files['bundle.css'].bytes / 1024).toFixed(0)} KB.`,
      `${plural(res.components.length, 'component card')}: ${Object.entries(byGroup).map(([g, n]) => `${g} ${n}`).join(', ')}.`,
      `${res.components.reduce((n, c) => n + c.checks, 0)} scripted checks in the definitions.`,
      `Cards in ${path.relative(process.cwd(), path.join(productDir, 'components'))}, preview boards in ${path.relative(process.cwd(), res.previews)}, the system installed under canvas/ds/${res.system.namespace}/.`,
    ].join('\n'), { ok: true, system: res.system, exports: res.manifest.exports, components: res.components, files });
    return;
  }
  if (sub === 'boards') {
    const productDir = path.resolve(typeof flags.out === 'string' ? flags.out : 'product');
    const starter = path.resolve(typeof flags.starter === 'string' ? flags.starter : path.join(productDir, 'starter'));
    if (!existsSync(path.join(starter, 'system', 'system.json'))) return fail('No starter yet. Run `brandi product starter`, then `brandi product bundle`.');
    if (!existsSync(path.join(productDir, 'canvas', 'ds'))) return fail('The system is not installed beside the canvas boards yet. Run `brandi product bundle` first.');
    if (flags.heights && flags['no-measure']) return fail('--heights measures the authored boards in a browser, so it cannot run with --no-measure.');
    const res = await writeProductBoards({ productDir, starter, measure: !flags['no-measure'], heights: Boolean(flags.heights), log: (l) => process.stderr.write(`${l}\n`) });
    emit([
      `Wrote ${plural(res.boards.length, 'generated board')} into ${path.relative(process.cwd(), path.join(productDir, 'canvas'))}${res.measured ? `, ${res.measured} measured in a browser` : ', unmeasured'}.`,
      res.ranInto ? `The generated rows now end at y ${res.generatedEnd}, and authored rows keep ${res.authoredFrom - res.generatedEnd}px clear below them, so the first authored row (y ${res.ranInto.top}) and every authored board and note after it moved down ${res.shifted}px, to start at y ${res.authoredFrom}.` : '',
      `Authored rows start at y ${res.authoredFrom} or below, a section's title note first: a script that places its own boards starts there.`,
      flags.heights && !res.measured ? 'The authored boards were not measured: run npm install in the starter, so Playwright can.' : '',
      flags.heights && res.heightsSkipped ? `No heights written: ${res.heightsSkipped}.` : '',
      flags.heights && res.measured && !res.heightsSkipped ? (res.heights.length ? `Wrote ${plural(res.heights.length, 'authored board')} at ${res.heights.length === 1 ? 'its' : 'their'} measured height${res.heights.length === 1 ? '' : 's'}: ${res.heights.map((h) => `${h.file.replace(/\.dc\.html$/, '')} ${h.from ?? 'unplaced'} to ${h.to}`).join(', ')}.` : 'Every authored board is already at its measured height.') : '',
      `Validate with \`brandi validate --dir ${path.relative(process.cwd(), path.join(productDir, 'canvas'))}\`.`,
    ].filter(Boolean).join('\n'), { ok: true, ...res, manifest: undefined });
    return;
  }
  if (sub === 'ds') {
    const productDir = path.resolve(typeof flags.out === 'string' ? flags.out : 'product');
    const starter = path.resolve(typeof flags.starter === 'string' ? flags.starter : path.join(productDir, 'starter'));
    if (typeof flags.title !== 'string') return fail('ds needs --title, the system\'s name as people say it.');
    if (!existsSync(path.join(productDir, 'components', 'bundle.js'))) return fail('No bundle yet. Run `brandi product bundle` first.');
    const readJson = async (k) => (typeof flags[k] === 'string' ? JSON.parse(await readFile(path.resolve(flags[k]), 'utf8')) : null);
    let res;
    try {
      res = assembleDesignSystem({ productDir, starter, outDir: path.join(productDir, '.publish', 'ds'), title: flags.title, live: await readJson('live'), blobs: (await readJson('blobs')) ?? {}, by: typeof flags.by === 'string' ? flags.by : undefined, tagline: typeof flags.tagline === 'string' ? flags.tagline : undefined, all: Boolean(flags.all) });
    } catch (e) { return fail(e.message); }
    const rel = (p) => path.relative(process.cwd(), p);
    emit([
      `Assembled the ${flags.title} Design System: ${plural(res.files.length, 'file')} in ${plural(res.calls.length, 'publish call')}, the index last.`,
      res.unchanged.length ? `A republish: ${plural(res.unchanged.length, 'file')} unchanged since the last staging are not sent${res.gone.length ? `, and ${plural(res.gone.length, 'file')} that went are sent as null` : ''} (--all sends everything). Publish each staging, or the next comparison is against files the system never got.` : '',
      res.licences.missing.length ? `No licence recorded for ${res.licences.missing.join(', ')}: the Licences group says so. Record each in product.json's fonts (\`brandi product fonts\` does it for a Google face) and run this again before publishing (12-design-system-artifact.md).` : '',
      res.uploads.length ? `Upload these first, each with asset: true to the system's url, then run this again with --blobs <file> mapping "<Group>/<file>" to { id, size, type }:\n${res.uploads.map((u) => `  ${u.group}/${u.file}  ${rel(u.path)}`).join('\n')}` : '',
      '',
      'A new system: publish with the Design System type\'s type_url, the title, auto_open "after_first_write" and nothing else. Keep the url.',
      ...res.calls.map((c, i) => `  ${i + 1}. url: that url, root: "${c.root}", file_path: "${c.file_path}", files: ${Object.keys(c.files).length} more`),
      'An existing system: read project/design-system.json first and pass it as --live <file>; the calls then carry only what changed.',
    ].filter(Boolean).join('\n'), { ok: true, calls: res.calls, uploads: res.uploads, files: res.files, unchanged: res.unchanged, gone: res.gone, licences: res.licences });
    return;
  }
  if (sub === 'gates' || sub === 'round') {
    const productDir = path.resolve(typeof flags.out === 'string' ? flags.out : 'product');
    const starter = path.resolve(typeof flags.starter === 'string' ? flags.starter : path.join(productDir, 'starter'));
    const roundsDir = path.join(productDir, 'rounds');
    const existing = existsSync(roundsDir) ? (await readdir(roundsDir)).map((d) => Number(/^round-(\d+)$/.exec(d)?.[1])).filter(Number.isFinite) : [];
    const round = flags.round !== undefined ? Number(flags.round) : sub === 'gates' ? (existing.length ? Math.max(...existing) + 1 : 1) : Math.max(0, ...existing);
    if (!Number.isInteger(round) || round < 1) return fail('--round must be a whole number from 1.');
    // Detector findings a person accepted as recorded deviations (08-quality-gates.md), read at judging time, so a
    // reason written after the gates ran counts without another run of 30 to 90 minutes.
    let accepted = null;
    try { accepted = JSON.parse(await readFile(path.join(productDir, 'product.json'), 'utf8')).accepted ?? null; } catch { /* none recorded */ }
    if (sub === 'gates') {
      if (!existsSync(path.join(productDir, 'tokens.json'))) return fail('No product/tokens.json. Run `brandi product tokens` first.');
      if (!existsSync(path.join(starter, 'node_modules', 'playwright'))) return fail(`${path.relative(process.cwd(), starter)} has no node_modules with Playwright. Run npm install there first.`);
      const routes = (Array.isArray(flags.route) ? flags.route : flags.route ? [flags.route] : []).filter((r) => typeof r === 'string').map((url) => ({ url, label: new URL(url).pathname }));
      const lines = [];
      const log = (l) => { lines.push(l); if (!flags.json) process.stderr.write(`${l}\n`); };
      let server = null;
      if (flags.serve) {
        try { server = await serveStarter(starter, { log }); } catch (e) { return fail(e.message); }
        routes.push(...starterRoutes(starter, server.base));
      }
      let gates;
      try {
        gates = await runGates({ productDir, starter, round, routes, only: typeof flags.only === 'string' ? flags.only.split(',') : null, log });
      } finally {
        server?.stop();
      }
      const judged = judgeRound(gates, { accepted });
      const machine = judged.verdicts.filter((v) => MACHINE_GATES.includes(v.gate));
      const short = (gates.coverage?.surfaces ?? []).flatMap((s) => s.missing.map((m) => `        ${s.name}: ${m}`));
      const sized = gates.sizes?.off ? [
        ...gates.sizes.off.map((o) => `        ${o.board}: frame ${o.declared}px, content ${o.want}px (${o.fit})`),
        ...gates.sizes.clipped.map((c) => `        ${c.board}: ${c.what} shows ${c.shown}px of ${c.content}px`),
        ...(gates.sizes.off.length ? ['        Write the heights with `brandi product boards --heights`.'] : []),
      ] : [];
      emit([`Round ${round} machine gates:`, ...machine.flatMap((v) => [`  ${v.pass ? 'pass' : 'FAIL'}  ${v.gate}: ${v.detail}`, ...(v.gate === 'Coverage' ? short : v.gate === 'Board sizes' ? sized : [])]), '', `Written to ${path.relative(process.cwd(), path.join(roundsDir, `round-${round}`, 'gates.json'))}. Then run the craft critique and the rules review, and \`brandi product round --round ${round}\`.`].join('\n'),
        { ok: machine.every((v) => v.pass), round, gates });
      // Exits 1 when a machine gate fails, as the other checks do: a run read exit 0 as every gate passing.
      if (!machine.every((v) => v.pass)) process.exitCode = 1;
      return;
    }
    const gatesFile = path.join(roundsDir, `round-${round}`, 'gates.json');
    if (!existsSync(gatesFile)) return fail(`No gates for round ${round}. Run \`brandi product gates --round ${round}\` first.`);
    const gates = JSON.parse(await readFile(gatesFile, 'utf8'));
    const readJson = async (k) => (typeof flags[k] === 'string' ? JSON.parse(await readFile(path.resolve(flags[k]), 'utf8')) : null);
    const critique = await readJson('critique');
    const rules = await readJson('rules');
    const signOff = typeof flags['sign-off'] === 'string' ? flags['sign-off'] : null;
    const judged = judgeRound(gates, { critique, rules, accepted });
    let system = {};
    try { system = JSON.parse(await readFile(path.join(starter, 'system', 'system.json'), 'utf8')); } catch { /* no starter yet */ }
    const dir = path.dirname(gatesFile);
    // A Published section written after the round (version ids) survives the rewrite.
    const recordFile = path.join(dir, 'record.md');
    const published = existsSync(recordFile) ? publishedSection(await readFile(recordFile, 'utf8')) : '';
    const byEyeFile = path.join(dir, 'by-eye.md');
    const byEye = existsSync(byEyeFile) ? await readFile(byEyeFile, 'utf8') : null;
    await writeFile(recordFile, `${roundMarkdown(gates, judged, { system, critique, rules, signOff, byEye })}${published ? `\n${published}` : ''}`);
    await writeFile(path.join(dir, 'record.json'), `${JSON.stringify({ round, system, met: judged.met, verdicts: judged.verdicts, critique, rules, accepted: judged.detector.accepted.map((a) => ({ ...a.entry, findings: a.findings.length })), unusedAcceptances: judged.detector.unused, signOff, versions: gates.versions }, null, 2)}\n`);
    emit([`Round ${round}: ${judged.met ? 'the bar is met' : 'the bar is not met yet'}.`, ...judged.verdicts.map((v) => `  ${v.pass ? 'pass' : 'FAIL'}  ${v.gate}: ${v.detail}`), '', `Record: ${path.relative(process.cwd(), path.join(dir, 'record.md'))}`].join('\n'), { ok: judged.met, round, verdicts: judged.verdicts });
    if (!judged.met) process.exitCode = 1;
    return;
  }
  if (sub === 'specs' || sub === 'standards') {
    const productDir = path.resolve('product');
    const dir = path.resolve(typeof flags.dir === 'string' ? flags.dir : path.join(productDir, 'platform'));
    const specs = loadSpecs(dir);
    const sources = loadSources();
    let config = {};
    try { config = JSON.parse(await readFile(path.join(productDir, 'product.json'), 'utf8')); } catch { /* defaults */ }
    if (sub === 'specs') {
      const starter = path.resolve(typeof flags.starter === 'string' ? flags.starter : path.join(productDir, 'starter'));
      // --components and --platforms name the set directly (a comma list, or a file with one name per
      // line), for specs written before a starter exists.
      const listFlag = async (v) => (typeof v !== 'string' ? null : existsSync(path.resolve(v)) ? (await readFile(path.resolve(v), 'utf8')).split(/\s+/).filter(Boolean) : v.split(',').map((x) => x.trim()).filter(Boolean));
      const components = (await listFlag(flags.components))
        ?? (existsSync(path.join(starter, 'components', 'system')) ? (await loadDefinitions(path.join(starter, 'components', 'system'))).map((d) => d.name) : []);
      const { platforms, ignored } = specPlatforms({ listed: await listFlag(flags.platforms), config });
      const problems = specs.flatMap((sp) => checkSpec(sp, { sources, components: components.length ? components : null }));
      const cov = coverage(specs, { components, platforms });
      const stale = specs.filter((sp) => /^stale/.test(sp.stamp?.status ?? ''));
      emit([
        `${plural(specs.length, 'spec')} checked against ${sources.size} registry keys: ${problems.length ? `${plural(problems.length, 'problem')}` : 'all complete'}.`,
        ...problems.map((p) => `  ${p}`),
        `Coverage: ${cov.present} of ${cov.total} component and platform pairs (${platforms.join(', ')}).`,
        ignored.length ? `Not platforms with specs, so left out: ${ignored.join(', ')}. The platforms are ${PLATFORMS.join(', ')} (ios and ipados mean ios-ipados).` : '',
        ...cov.missing.slice(0, 40).map((m) => `  missing  ${m.component} on ${m.platform}`),
        cov.missing.length > 40 ? `  and ${cov.missing.length - 40} more` : '',
        stale.length ? `Stale, so no native code from these until reviewed: ${stale.map((sp) => sp.file).join(', ')}` : '',
      ].filter(Boolean).join('\n'), { ok: !problems.length && !cov.missing.length, problems, coverage: cov, stale: stale.map((sp) => sp.file), ignored });
      if (problems.length || cov.missing.length) process.exitCode = 1;
      return;
    }
    const date = typeof flags.date === 'string' ? flags.date : new Date().toISOString().slice(0, 10);
    const fresh = typeof flags.markers === 'string' ? JSON.parse(await readFile(path.resolve(flags.markers), 'utf8')) : {};
    if (flags.fetch) {
      const keys = [...new Set(specs.flatMap((sp) => (sp.stamp?.sources ?? []).map((x) => x.key)))];
      for (const key of keys) {
        if (fresh[key]?.marker) continue;
        // A row can name more than one page (a spec and its errata): read them all, so a move on any shows.
        const stamped = specs.flatMap((sp) => sp.stamp?.sources ?? []).find((x) => x.key === key)?.url;
        const urls = [...new Set([stamped, ...(sources.get(key)?.urls ?? [])].filter(Boolean))];
        const read = [];
        for (const url of urls) read.push(await fetchMarker(key, url));
        const markers = read.filter((r) => r.marker).map((r) => r.marker);
        fresh[key] = !urls.length ? { error: 'no URL' } : markers.length ? { marker: markers.join('; ') } : read[0];
      }
    }
    const result = compareMarkers(specs, fresh);
    const report = standardsReport(result, { date, sources });
    const file = path.join(dir, `standards-${date}.md`);
    await mkdir(dir, { recursive: true });
    await writeFile(file, report);
    const staled = flags['mark-stale'] ? writeStale(specs, result.changes, date) : [];
    emit([report.split('\n')[2], `Report: ${path.relative(process.cwd(), file)}`, staled.length ? `Marked stale: ${staled.join(', ')}` : ''].filter(Boolean).join('\n'),
      { ok: !result.changes.length && !result.notFetched.length, changes: result.changes, notFetched: result.notFetched, report: path.relative(process.cwd(), file), staled });
    return;
  }
  if (sub === 'drift') {
    const productDir = path.resolve(typeof flags.out === 'string' ? flags.out : 'product');
    const starter = path.resolve(typeof flags.starter === 'string' ? flags.starter : path.join(productDir, 'starter'));
    if (!existsSync(path.join(productDir, 'tokens.json'))) return fail('No product/tokens.json. Run `brandi product tokens` first.');
    const result = await driftCheck({ productDir, starter });
    emit(driftReport(result), { ok: !result.differences.length, differences: result.differences, unchecked: result.unchecked });
    if (result.differences.length) process.exitCode = 1;
    return;
  }
  if (sub === 'sync') {
    if (typeof flags.from !== 'string') return fail('sync needs --from <path to the shipped product>.');
    const shipped = path.resolve(flags.from);
    if (!existsSync(shipped)) return fail(`No such folder: ${flags.from}`);
    const productDir = path.resolve(typeof flags.out === 'string' ? flags.out : 'product');
    const starter = path.resolve(typeof flags.starter === 'string' ? flags.starter : path.join(productDir, 'starter'));
    const diff = await compareProduct({ shipped, system: existsSync(path.join(starter, 'system', 'tokens.json')) ? starter : productDir });
    const prov = provenance(shipped);
    const lines = [syncReport(diff, prov)];
    let applied = null;
    if (flags.apply) {
      try { applied = applyTokens(diff, { productDir, prov }); } catch (e) { return fail(e.message); }
      lines.push('', `Copied the shipped tokens into product/tokens.json. ${applied.summary}.`, applied.fails.length ? 'A shipped contrast miss is a finding to raise with its team, not a value to keep quietly: see brandi product audit.' : '');
    }
    emit(lines.filter(Boolean).join('\n'), { ok: true, provenance: prov, roles: diff.roles, components: diff.components, applied });
    return;
  }
  return fail(`Unknown product subcommand "${sub}".\n\n${PRODUCT_USAGE}`);
}

const COMMANDS = {
  init: cmdInit,
  status: cmdStatus,
  scan: cmdScan,
  set: cmdSet,
  evidence: cmdEvidence,
  decision: cmdDecision,
  question: cmdQuestion,
  system: cmdSystem,
  tokens: cmdTokens,
  sheets: cmdSheets,
  validate: cmdValidate,
  canvas: cmdCanvas,
  book: cmdBook,
  fonts: cmdFonts,
  logo: cmdLogo,
  images: cmdImages,
  illustration: cmdIllustration,
  mockup: cmdMockup,
  media: cmdMedia,
  assets: cmdAssets,
  handoff: cmdHandoff,
  guardian: cmdGuardian,
  check: cmdCheck,
  complete: cmdComplete,
  product: cmdProduct,
};

async function main() {
  const argv = process.argv.slice(2);
  const { flags, positional, positionalAt } = parseArgs(argv);
  out.json = Boolean(flags.json);
  const [command, ...rest] = positional;
  if (!command || command === 'help' || flags.help) {
    // The whole header comment, not a fixed number of its lines: a count that
    // was right when it was written silently dropped the last three commands
    // added after it, and the drift test read the source rather than this.
    // `brandi logo --help` is the forge's question, not this file's, and
    // `brandi mockup --help` is the mockup's: a subcommand that asks for help
    // and gets the top-level help has not been answered.
    if (command === 'logo') return cmdLogo(flags, rest, ['--help']);
    if (command === 'mockup') return cmdMockup({ ...flags, help: true }, rest);
    if (command === 'media') return cmdMedia({ ...flags, help: true }, rest);
    if (command === 'product') return cmdProduct({ ...flags, help: true }, rest);
    const source = String(await readFile(fileURLToPath(import.meta.url)));
    // Drop the shebang and the comment opener by what they are, not by line
    // count: slicing a fixed number of lines printed `/**` as the first line.
    console.log(source.slice(0, source.indexOf(' */'))
      .split('\n')
      .filter((l) => !/^#!/.test(l) && !/^\/\*\*?\s*$/.test(l))
      .map((l) => l.replace(/^ \* ?/, ''))
      .join('\n')
      .trim());
    return;
  }
  const fn = COMMANDS[command];
  if (!fn) {
    return fail(`Unknown command "${command}". Try one of: ${Object.keys(COMMANDS).join(', ')}`);
  }
  // The logo forge parses its own arguments, so it gets the raw tail after the
  // command word, flags and all.
  const rawTail = positionalAt.length ? argv.slice(positionalAt[0] + 1) : [];
  await fn(flags, rest, rawTail);
}

main().catch((e) => {
  fail(e.message, { findings: e.findings });
});
