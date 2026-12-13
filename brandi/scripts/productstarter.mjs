/**
 * brandi product layer: the starter a product is built from, and the bundle the canvas mounts.
 *
 * `brandi product starter` copies the kit (brandi/product/kit) into product/starter, then writes the
 * files the system owns: its tokens, its identity, globals.css, the market's locale, the product's
 * name and the brand's faces through next/font, and PRODUCT.md and DESIGN.md for Impeccable. A second
 * run rewrites only those generated files, so whatever a product has added survives; --kit copies the
 * kit's own folders again as well.
 *
 * `brandi product bundle` builds the canvas bundle from the starter's own components (one
 * implementation, built twice) and writes every component's Design System card and preview from its
 * one definition.
 */

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

import { toStarterGlobals, toSystemCss, railIsDark } from './productglobals.mjs';
import { textureMove } from './producttokens.mjs';
import { hostedFontsUrl, loadDefinitions, checkDefinition, componentReadme, previewBoard, previewPage, typesFile } from './productdocs.mjs';
import { productMd, designMd, CONTEXT_MARKER } from './productcontext.mjs';
import { brandSources, brandConstant, brandModule, shrinkStill } from './productbrand.mjs';
import { toPreviewHtml, declaredFrame, SHIM } from './preview.mjs';
import { ensurePageReact } from './pagereact.mjs';

/**
 * The definitions' fingerprint, which a product repo's component checks compare against its rendered
 * previews: sha256 over each components/system/*.def.mjs in filename order, each "<name>\n<contents>\n".
 */
export function definitionsHash(systemDir) {
  const files = readdirSync(systemDir).filter((f) => f.endsWith('.def.mjs')).sort();
  const hash = createHash('sha256');
  for (const f of files) hash.update(`${f}\n${readFileSync(path.join(systemDir, f), 'utf8')}\n`, 'utf8');
  return { sha256: hash.digest('hex'), files: files.length };
}

const here = path.dirname(fileURLToPath(import.meta.url));
export const KIT = path.resolve(here, '..', 'product', 'kit');
export const GLOBALS_SOURCE = path.join(here, 'productglobals.mjs');
export const PLATFORM_SPECS = path.resolve(here, '..', 'product', 'platform');

// Files and folders a product makes for itself, never copied from the kit.
const NOT_FROM_KIT = new Set(['node_modules', '.next', 'system', 'next-env.d.ts', 'tsconfig.tsbuildinfo']);

// What the kit wrote into a starter last time, path -> sha256, so a refresh can take back a file the kit has
// since dropped, and only while nobody has changed it.
export const KIT_MANIFEST = '.brandi/kit-files.json';
// Files the kit dropped before it kept a manifest, with every version it ever shipped. The placeholder home
// page went when the worked example arrived, and left behind it shadowed the example's own "/".
const RETIRED = {
  'app/page.tsx': ['0dd47f4f00bde01e528ad93b27cfe55cfef70d611d933d3b5c61104e2aaf65fb'],
};

const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

// Where a starter records how its kit was copied, when it was not the default, so a later --kit refresh does the same.
export const KIT_OPTIONS = '.brandi/kit-options.json';

// Files the kit's copy transforms read as text: everything else (fonts, images) is copied as it is.
const TEXT_FILE = /\.(?:tsx?|mjs|cjs|js|json|md|css|ya?ml)$/i;

/**
 * The import alias a starter's source uses for itself. "@" is the kit's own (`@/lib/utils`); any Next app maps
 * "@/*" to its own src/, so an app that takes the starter as source needs another, such as "@enviz/system".
 */
export function checkAlias(alias) {
  if (alias === '@') return alias;
  if (typeof alias !== 'string' || !/^@[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/.test(alias)) {
    throw new RangeError(`alias ${JSON.stringify(alias)} must be "@" (the default) or a scope such as @acme/system: an @, then letters, digits, ".", "_" or "-", with no trailing slash`);
  }
  return alias;
}

// The portal content in components/ui, by file: the element each portal renders outermost, as its data-slot. A portal
// renders into <body>, outside the wrapper that scopes system.css, so each of these carries data-system itself.
export const PORTAL_CONTENT = {
  'components/ui/dialog.tsx': ['dialog-overlay'],
  'components/ui/dropdown-menu.tsx': ['dropdown-menu-content'],
  'components/ui/hover-card.tsx': ['hover-card-content'],
  'components/ui/popover.tsx': ['popover-content'],
  'components/ui/select.tsx': ['select-content'],
  'components/ui/sheet.tsx': ['sheet-overlay', 'sheet-content'],
  'components/ui/tooltip.tsx': ['tooltip-content'],
};

/** Put data-system="" on the portal content a file names, right after its data-slot. Idempotent; loud when the kit moves. */
export function stampPortals(rel, text) {
  let out = text;
  for (const slot of PORTAL_CONTENT[rel] ?? []) {
    const anchor = new RegExp(`^([ \\t]*)data-slot="${slot}"\\n(?![ \\t]*data-system=)`, 'm');
    if (!anchor.test(out)) {
      if (new RegExp(`data-slot="${slot}"\\n[ \\t]*data-system=`).test(out)) continue;
      throw new Error(`${rel}: no element with data-slot="${slot}" on a line of its own, so data-system cannot go on it. The kit moved: update PORTAL_CONTENT in productstarter.mjs.`);
    }
    out = out.replace(anchor, (_, indent) => `${indent}data-slot="${slot}"\n${indent}data-system=""\n`);
  }
  return out;
}

/** The alias written into a source file: every "@/..." in quotes or backticks. */
export function rewriteAlias(text, alias) {
  return alias === '@' ? text : text.replace(/(["'`])@\//g, (_, q) => `${q}${alias}/`);
}

/** What the kit's copy does to a file on the way into a starter, by its path in the kit. The default does nothing. */
export function kitTransform({ alias = '@', systemCss = false } = {}) {
  checkAlias(alias);
  return (rel, text) => {
    let out = text;
    if (systemCss) out = stampPortals(rel, out);
    return rewriteAlias(out, alias);
  };
}

/** The kit's options a starter recorded last time, or the defaults. */
export function readKitOptions(out) {
  try {
    const o = JSON.parse(readFileSync(path.join(out, KIT_OPTIONS), 'utf8'));
    return { alias: o.alias ?? '@', systemCss: Boolean(o.systemCss) };
  } catch { return { alias: '@', systemCss: false }; }
}

/** Every file the kit carries into a starter, relative, with the hash of what is written there. */
function kitFiles(kit, transform = (_rel, text) => text) {
  const out = {};
  const walk = (dir, rel = '') => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      if (!rel && NOT_FROM_KIT.has(entry.name)) continue;
      if (entry.name === 'node_modules' || r === 'canvas/dist') continue;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), r);
      else if (TEXT_FILE.test(entry.name)) out[r] = createHash('sha256').update(transform(r, readFileSync(path.join(dir, entry.name), 'utf8'))).digest('hex');
      else out[r] = sha(path.join(dir, entry.name));
    }
  };
  walk(kit);
  return out;
}

const closeOf = (text, open) => {
  // The index of the brace that closes the one at `open`, past strings and comments.
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') { for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2); if (i < 0) return -1; i++; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
};

/**
 * next.config.ts is the kit's, and a product adds to it: an app that takes the starter as source tells Turbopack where
 * the project root is, with `turbopack: { root: ... }` and the import it needs. A kit copy would drop both, so they are
 * carried into the kit's file, with the comment above the block. A kit that gains its own turbopack block wins.
 */
export function carryNextConfig(mine, kit) {
  if (/^\s*turbopack\s*:/m.test(kit)) return kit;
  const at = /^[ \t]*turbopack\s*:\s*\{/m.exec(mine);
  if (!at) return kit;
  const open = at.index + at[0].length - 1;
  const close = closeOf(mine, open);
  if (close < 0) return kit;
  const before = mine.slice(0, at.index).split('\n');
  before.pop();
  const comment = [];
  while (before.length && before[before.length - 1].trim().startsWith('//')) comment.unshift(before.pop());
  const block = [...comment, `${mine.slice(at.index, close + 1)},`].join('\n');
  const object = /=\s*\{[ \t]*\n/.exec(kit);
  if (!object) return kit;
  const objClose = closeOf(kit, object.index + object[0].lastIndexOf('{'));
  if (objClose < 0) return kit;
  const head = kit.slice(0, objClose).replace(/\s+$/, '');
  const needsComma = !/[,{]$/.test(head);
  let next = `${head}${needsComma ? ',' : ''}\n${block}\n${kit.slice(objClose)}`;
  // What the block reads from above the config: the imports it needs, and any helper the product declared there (a
  // `const here = fileURLToPath(...)`), when the kit's file has not got them. A statement runs to the next blank line or
  // the next one starting in column 0; the comment lines above it go with it.
  const head2 = mine.slice(0, /^(?:export\s+)?(?:const|let|var)\s+\w+(?:\s*:\s*[\w.<>]+)?\s*=\s*\{/m.exec(mine)?.index ?? 0);
  const chunks = [];
  let cur = [];
  for (const line of head2.split('\n')) {
    if (!line.trim()) { if (cur.length) chunks.push(cur.join('\n')); cur = []; continue; }
    if (/^(import|const|let|var|function|class|type|interface|export)\b/.test(line) && cur.some((l) => !l.trim().startsWith('//'))) { chunks.push(cur.join('\n')); cur = []; }
    cur.push(line);
  }
  if (cur.length) chunks.push(cur.join('\n'));
  const declared = (chunk) => {
    const code = chunk.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    const imp = /^import\s+(.+?)\s+from\s+["']/s.exec(code);
    if (imp) return imp[1].replace(/^type\s+/, '').replace(/\btype\s+/g, '').replace(/[{}*]/g, ' ').replace(/\bas\b/g, ' ').split(/[\s,]+/).filter(Boolean);
    const decl = /^(?:export\s+)?(?:const|let|var|function|class)\s+(\w+)/.exec(code);
    return decl ? [decl[1]] : [];
  };
  const wanted = new Set();
  let text = block;
  for (let grew = true; grew;) {
    grew = false;
    for (const chunk of chunks) {
      if (wanted.has(chunk) || next.includes(chunk) || !declared(chunk).some((n) => new RegExp(`\\b${n}\\b`).test(text))) continue;
      wanted.add(chunk);
      text += `\n${chunk}`;
      grew = true;
    }
  }
  const carried = chunks.filter((c) => wanted.has(c));
  const imports = carried.filter((c) => /^import\b/m.test(c.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')));
  const helpers = carried.filter((c) => !imports.includes(c));
  if (imports.length) next = `${imports.join('\n')}\n${next}`;
  if (helpers.length) {
    // After the last import, so the file still reads imports first.
    const last = [...next.matchAll(/^import\b[^\n]*$/gm)].pop();
    const at = last ? last.index + last[0].length : 0;
    next = `${next.slice(0, at)}\n\n${helpers.join('\n')}${next.slice(at)}`;
  }
  return next;
}

/**
 * Copy the kit into a starter and take back what the kit has dropped since it last wrote there: a file the
 * last manifest (or the retired list) names, the kit no longer has, and nobody has changed since. A changed
 * one stays, and is reported. Returns { removed, kept }.
 *
 * `alias` and `systemCss` change the files on the way in (kitTransform). A product's own lines in next.config.ts
 * (a turbopack block) are carried into the kit's file (carryNextConfig).
 */
export function refreshKitFiles(out, kit = KIT, { alias = '@', systemCss = false } = {}) {
  const manifestFile = path.join(out, KIT_MANIFEST);
  let before = {};
  try { before = JSON.parse(readFileSync(manifestFile, 'utf8')); } catch { /* none yet: a starter older than the manifest */ }
  const transform = kitTransform({ alias, systemCss });
  const configFile = path.join(out, 'next.config.ts');
  const mineConfig = existsSync(configFile) ? readFileSync(configFile, 'utf8') : null;
  mkdirSync(out, { recursive: true });
  for (const entry of readdirSync(kit)) {
    if (NOT_FROM_KIT.has(entry)) continue;
    cpSync(path.join(kit, entry), path.join(out, entry), { recursive: true, force: true, filter: (src) => !src.includes(`${path.sep}node_modules`) && !src.includes(`${path.sep}canvas${path.sep}dist`) });
  }
  for (const rel of Object.keys(kitFiles(kit))) {
    if (!TEXT_FILE.test(rel)) continue;
    const file = path.join(out, rel);
    const text = readFileSync(file, 'utf8');
    const changed = transform(rel, text);
    if (changed !== text) writeFileSync(file, changed);
  }
  if (mineConfig !== null && existsSync(configFile)) {
    const carried = carryNextConfig(mineConfig, readFileSync(configFile, 'utf8'));
    if (carried !== readFileSync(configFile, 'utf8')) writeFileSync(configFile, carried);
  }
  // What is recorded only when it is not the default, so a default starter is the kit's files and nothing more.
  const optionsFile = path.join(out, KIT_OPTIONS);
  if (alias !== '@' || systemCss) {
    mkdirSync(path.dirname(optionsFile), { recursive: true });
    writeFileSync(optionsFile, `${JSON.stringify({ alias, systemCss }, null, 2)}\n`);
  } else rmSync(optionsFile, { force: true });
  const now = kitFiles(kit, transform);
  const removed = [];
  const kept = [];
  for (const rel of new Set([...Object.keys(before), ...Object.keys(RETIRED)])) {
    if (now[rel]) continue;
    const file = path.join(out, rel);
    if (!existsSync(file)) continue;
    const known = [before[rel], ...(RETIRED[rel] ?? [])].filter(Boolean);
    if (known.includes(sha(file))) { rmSync(file); removed.push(rel); } else kept.push(rel);
  }
  // A route gone leaves Next.js's generated route types pointing at it, and the type check fails until a build.
  if (removed.some((r) => r.startsWith('app/'))) rmSync(path.join(out, '.next', 'types'), { recursive: true, force: true });
  mkdirSync(path.dirname(manifestFile), { recursive: true });
  writeFileSync(manifestFile, `${JSON.stringify(now, null, 2)}\n`);
  return { removed, kept };
}
const GENERATED = ['system/tokens.json', 'system/system.json', 'app/globals.css', 'lib/format-locale.js', 'lib/product.ts', 'app/fonts.ts', 'tools/build-globals.mjs'];

const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
const pascal = (s) => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('').replace(/^(\d)/, 'S$1');

/**
 * Who the system is: its display name, the canvas folder (namespace), the bundle's global, the
 * market's locale and currency, the language its copy is in, and its version. product.json can set
 * any of them; the rest come from the brand's name.
 */
/**
 * "dark" when the light theme's rail is darker than its strong text, as a navy rail is; "light" otherwise. The kit's
 * own rail and top bar follow the rail as it renders (the --rail-mark-* variables); this stays in lib/product.ts for
 * components from an older kit, which read it, and for a product's own code.
 */
export function railTone(tokens) {
  return railIsDark(tokens, 'light') ? 'dark' : 'light';
}

export function systemIdentity(config = {}, { brandName } = {}) {
  const name = config.productName ?? brandName ?? config.name ?? 'Product';
  const namespace = config.namespace ?? (slug(brandName ?? name) || 'product');
  const global = config.global ?? (pascal(brandName ?? name) || 'Product');
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(namespace)) throw new RangeError(`namespace ${JSON.stringify(namespace)} must be lower case letters, digits, _ and -`);
  if (!/^[A-Z][A-Za-z0-9]*$/.test(global)) throw new RangeError(`global ${JSON.stringify(global)} must be PascalCase, such as Acme`);
  const locale = config.locale ?? 'en-AU';
  const currencyDisplay = config.currencyDisplay ?? 'symbol';
  if (!['symbol', 'narrowSymbol', 'code', 'regional'].includes(currencyDisplay)) throw new RangeError(`currencyDisplay ${JSON.stringify(currencyDisplay)} must be "symbol", "narrowSymbol", "code" or "regional"`);
  const navCurrent = config.nav?.current ?? 'bar';
  if (navCurrent !== 'bar' && navCurrent !== 'fill') throw new RangeError(`nav.current ${JSON.stringify(navCurrent)} must be "bar" or "fill"`);
  return {
    name,
    namespace,
    global,
    version: config.version ?? '0.1.0',
    locale,
    currency: config.currency ?? 'AUD',
    lang: config.lang ?? locale,
    // How a currency figure is written: "symbol" ($), "narrowSymbol", "code" (AUD 1,234) or "regional" (A$, US$).
    currencyDisplay,
    // How the product name is set in the lockup: "label" (the default) or "eyebrow" (small, bold, upper case).
    lockupName: config.lockup?.name === 'eyebrow' ? 'eyebrow' : 'label',
    // How the rail marks the page people are on: "bar" (the default, a 3px marker) or "fill" (a tinted fill, no bar).
    navCurrent,
    // How the brand writes a time: "11am to 10.30pm" is { minutes: ".", onTheHour: "drop", space: false }.
    time: {
      minutes: config.time?.minutes === '.' ? '.' : ':',
      onTheHour: config.time?.onTheHour === 'drop' ? 'drop' : 'keep',
      space: config.time?.space !== false,
    },
  };
}

const GENERIC = /^(ui-[a-z-]+|system-ui|-apple-system|serif|sans-serif|monospace|Georgia|"Times New Roman"|Arial|"Segoe UI"|Menlo|Consolas|"SF Mono")$/i;
const ROLE_VAR = { sans: '--font-brand-sans', display: '--font-brand-display', mono: '--font-brand-mono', label: '--font-brand-label' };

/** The weights the type styles ask of each family role, so next/font loads what is used and nothing else. */
function weightsFor(tokens, role) {
  const out = new Set();
  for (const g of tokens.type?.groups ?? []) {
    for (const s of g.styles) if ((s.family ?? g.family) === role) out.add(String(s.fontWeight ?? 400));
  }
  if (!out.size) out.add('400');
  return [...out].sort();
}

/**
 * app/fonts.ts: the brand's faces through next/font, each setting the variable the generated theme
 * reads. A face the system ships as a file loads through next/font/local; a hosted face through
 * next/font/google. A role whose stack starts with a system face sets nothing.
 */
export function fontsModule(tokens) {
  const families = tokens.type?.families ?? {};
  const shipped = tokens.type?.fonts ?? [];
  const imports = new Set();
  const decls = [];
  const vars = [];
  for (const role of ['sans', 'display', 'mono', 'label']) {
    const first = String(families[role] ?? '').split(',')[0].trim();
    if (!first || GENERIC.test(first)) continue;
    const face = first.replace(/^["']|["']$/g, '');
    const id = `${role}Face`;
    const files = shipped.filter((f) => f.family === face);
    if (files.length) {
      imports.add('import localFont from "next/font/local"');
      const src = files.map((f) => `{ path: "./fonts/${path.basename(f.file)}", weight: "${f.weight ?? 400}", style: "${f.style ?? 'normal'}" }`).join(', ');
      decls.push(`const ${id} = localFont({ src: [${src}], variable: "${ROLE_VAR[role]}", display: "swap" })`);
    } else {
      const loader = face.replace(/[^A-Za-z0-9]+/g, '_');
      imports.add(`import { ${loader} } from "next/font/google"`);
      decls.push(`const ${id} = ${loader}({ subsets: ["latin"], weight: ${JSON.stringify(weightsFor(tokens, role))}, variable: "${ROLE_VAR[role]}", display: "swap" })`);
    }
    vars.push(`${id}.variable`);
  }
  return [
    '// The brand\'s faces through next/font, generated by `brandi product starter`. Each sets the variable the generated theme',
    '// reads (--font-brand-sans, --font-brand-display, --font-brand-mono). Regenerate rather than edit.',
    ...[...imports].sort(),
    '',
    ...decls,
    '',
    `export const fontVariables = [${vars.join(', ')}].join(" ")`,
    '',
  ].join('\n');
}

/** lib/format-locale.js: the market's locale and currency, and how the brand writes a time. */
export function localeModule(identity) {
  const t = identity.time ?? { minutes: ':', onTheHour: 'keep', space: true };
  return [
    "// The market's locale and currency. `brandi product starter` writes this file from the system.",
    `export const LOCALE = ${JSON.stringify(identity.locale)}`,
    `export const CURRENCY = ${JSON.stringify(identity.currency)}`,
    '// How a currency figure is written: "symbol" ($, and the locale\'s own for other currencies), "narrowSymbol", "code" (AUD 1,234) or "regional" (A$, US$).',
    `export const CURRENCY_DISPLAY = ${JSON.stringify(identity.currencyDisplay ?? 'symbol')}`,
    '// How a time is written: minutes after a ":" or a ".", minutes on the hour kept or dropped, a space before am or pm or not.',
    `export const TIME = { minutes: ${JSON.stringify(t.minutes)}, onTheHour: ${JSON.stringify(t.onTheHour)}, space: ${t.space !== false} }`,
    '',
  ].join('\n');
}

/** Every file the system owns in a starter, as path -> content. */
export function generatedFiles(tokens, identity) {
  return new Map([
    ['system/tokens.json', `${JSON.stringify(tokens, null, 2)}\n`],
    ['system/system.json', `${JSON.stringify({ ...identity, fontsUrl: hostedFontsUrl(tokens) }, null, 2)}\n`],
    ['app/globals.css', toStarterGlobals(tokens)],
    ['lib/format-locale.js', localeModule(identity)],
    ['lib/product.ts', `// The product's name and language, set once, and three things read off the system. \`brandi product starter\` writes this file.\n// railTone: whether the rail is dark in the light theme. The kit's rail and top bar follow the rail as it renders instead\n// (--rail-mark-on-light and --rail-mark-on-dark, which a direction's class can flip); components from an older kit read this.\n// lockupName: how the product name is set beside the mark, a brand-to-product decision.\n// navCurrent: how the rail marks the page people are on, a 3px bar or a tinted fill (product.json, nav.current).\n// avoidTags: tag tints on a hue the brand keeps off its grounds (charts.avoid), which a name's hash never lands on.\nexport const PRODUCT = { name: ${JSON.stringify(identity.name)}, lang: ${JSON.stringify(identity.lang)}, railTone: ${JSON.stringify(railTone(tokens))}, lockupName: ${JSON.stringify(identity.lockupName ?? 'label')}, navCurrent: ${JSON.stringify(identity.navCurrent ?? 'bar')}, avoidTags: ${JSON.stringify(tokens.meta?.avoidTags ?? [])} } as {\n  name: string\n  lang: string\n  railTone: "light" | "dark"\n  lockupName: "label" | "eyebrow"\n  navCurrent: "bar" | "fill"\n  avoidTags: string[]\n}\n`],
    ['app/fonts.ts', fontsModule(tokens)],
    ['tools/build-globals.mjs', readFileSync(GLOBALS_SOURCE, 'utf8')],
  ]);
}

// Marks a starter while the kit is copied into it, until the run finishes. A run stopped part way leaves it, so the
// next run is fresh again and copies the kit whole: a failed first run once left half a kit, and the rerun only said
// "Refreshed".
const PENDING = '.brandi/starter-pending';

/**
 * Write or refresh a starter. A fresh folder gets the whole kit; an existing one gets only the
 * generated files unless `refreshKit`. Font files the tokens ship are copied in from `fontsDir`, and the
 * texture move's file from `productDir`.
 *
 * Everything that can fail on its inputs (the generated files, the brand's marks, the texture's file) is
 * worked out before anything is written, and a failure says nothing was written.
 */
export async function writeStarter({ out, tokens, identity, kit = KIT, refreshKit = false, alias, systemCss, fontsDir = null, platformOut = null, product = {}, brandName = null, brand = null, brandRoot = null, brandDir, productDir = null }) {
  let files;
  let src;
  let generated;
  let textureFrom = null;
  try {
    files = generatedFiles(tokens, identity);
    // The brand's marks and character, from its own files. With no logo drawn yet, the kit's stand-in mark carries the
    // brand's own name, and a character only when the brand has one: a run's product showed the kit's "Product" and
    // its placeholder figure.
    src = brandSources({ product, brand, productDir, brandRoot, brandDir });
    src.name ??= brandName ?? identity.name;
    // Pose stills go into the bundle drawn down, so boards on the canvas show them too. Headless Chrome can miss
    // one under load, so each gets three tries; one it never draws goes in at full size rather than as a path.
    const stills = new Map();
    for (const rel of [...Object.values(src.character?.poses ?? {}), ...Object.values(src.character?.flat ?? {})]) {
      const still = path.resolve(src.base, rel);
      if (/\.(png|jpe?g|webp)$/i.test(rel) && existsSync(still) && !stills.has(still)) {
        let uri = null;
        for (let i = 0; i < 3 && !uri; i++) uri = await shrinkStill(still);
        if (uri) stills.set(still, uri);
      }
    }
    generated = brandConstant(src, { stills });
    const texture = textureMove(tokens);
    if (texture) {
      textureFrom = productDir ? path.join(productDir, texture.file) : null;
      if (!textureFrom || !existsSync(textureFrom)) throw new Error(`the texture move "${texture.name}" names ${texture.file}, which is not in ${productDir ?? 'the product folder'}. Copy the brand's own file there (02-brand-to-product.md, Shape).`);
    }
  } catch (e) {
    throw new Error(`Nothing was written to ${out}: ${e.message}`);
  }

  const pending = path.join(out, PENDING);
  const fresh = !existsSync(path.join(out, 'package.json')) || existsSync(pending);
  // How the kit is copied: what the caller asks for, else what this starter recorded, else the defaults. A starter's
  // source is rewritten as it is copied, so a change of option reaches it only with the kit.
  const recorded = readKitOptions(out);
  const kitOptions = { alias: checkAlias(alias ?? recorded.alias), systemCss: systemCss ?? recorded.systemCss };
  if (!fresh && !refreshKit && (kitOptions.alias !== recorded.alias || kitOptions.systemCss !== recorded.systemCss)) {
    throw new Error(`Nothing was written to ${out}: this starter was copied with ${recorded.alias === '@' ? 'the default alias' : `--alias ${recorded.alias}`}${recorded.systemCss ? ' and --system-css' : ''}, and a change of either rewrites its source as the kit is copied. Run it again with --kit.`);
  }
  if (kitOptions.systemCss) files.set('app/system.css', toSystemCss(files.get('app/globals.css')));
  if (fresh || refreshKit) {
    mkdirSync(path.dirname(pending), { recursive: true });
    writeFileSync(pending, 'A starter being written. While this file is here, the next run copies the kit again.\n');
  }
  const written = [];
  let retired = { removed: [], kept: [] };
  if (fresh || refreshKit) {
    retired = refreshKitFiles(out, kit, kitOptions);
    for (const entry of readdirSync(kit)) if (!NOT_FROM_KIT.has(entry)) written.push(entry);
  }
  for (const [rel, content] of files) {
    const file = path.join(out, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
    written.push(rel);
  }
  for (const f of tokens.type?.fonts ?? []) {
    const from = fontsDir ? path.join(fontsDir, path.basename(f.file)) : null;
    if (from && existsSync(from)) {
      mkdirSync(path.join(out, 'app', 'fonts'), { recursive: true });
      copyFileSync(from, path.join(out, 'app', 'fonts', path.basename(f.file)));
      written.push(`app/fonts/${path.basename(f.file)}`);
    }
  }
  if (textureFrom) {
    mkdirSync(path.join(out, 'textures'), { recursive: true });
    copyFileSync(textureFrom, path.join(out, 'textures', path.basename(textureFrom)));
    written.push(`textures/${path.basename(textureFrom)}`);
  }
  // The platform specs travel with the kit: a product starts from the kit's and owns its copies,
  // because each product's stamps move on their own schedule.
  if (platformOut && existsSync(PLATFORM_SPECS) && !existsSync(platformOut)) {
    cpSync(PLATFORM_SPECS, platformOut, { recursive: true });
    written.push(path.relative(path.dirname(out), platformOut) || 'platform');
  }
  const { writeIndex } = await import(pathToFileURL(path.join(out, 'tools', 'build-index.mjs')).href);
  writeIndex(out);
  written.push('components/system/index.ts');
  const kept = [];
  let brandMarks = null;
  const brandFile = path.join(out, 'lib', 'brand.ts');
  const kitBrand = path.join(kit, 'lib', 'brand.ts');
  // The types are the kit's, so a generated file takes them from the kit's copy on every run: a starter made before
  // the types carried the stand-in mark kept its older types, and the kit's lockup, which imports the stand-in, then
  // named a constant the file lacked. A file without the markers is the product's own and is left alone.
  const current = readFileSync(existsSync(brandFile) ? brandFile : kitBrand, 'utf8');
  const next = brandModule(current, '') === null ? null : brandModule(readFileSync(kitBrand, 'utf8'), generated.source);
  // The record's minimum and clear space are not said for the stand-in: they belong to the mark nobody has drawn.
  if (next) { writeFileSync(brandFile, next); written.push('lib/brand.ts'); brandMarks = { ...generated, from: src.from, name: src.name, notes: generated.placeholder ? [] : src.notes ?? [], illustrations: src.illustrations ?? null }; } else kept.push('lib/brand.ts');
  // Impeccable's context files. Rewritten while they carry the marker; once a person or Impeccable
  // has taken one over (the marker gone), it is theirs and left alone.
  const defs = await loadDefinitions(path.join(out, 'components', 'system'));
  for (const [rel, content] of [['PRODUCT.md', productMd({ product, identity, brandName })], ['DESIGN.md', designMd({ tokens, identity, defs, brandName })]]) {
    const file = path.join(out, rel);
    if (existsSync(file) && !readFileSync(file, 'utf8').includes(CONTEXT_MARKER)) { kept.push(rel); continue; }
    writeFileSync(file, content);
    written.push(rel);
  }
  rmSync(pending, { force: true });
  return { fresh, written, kept, retired, brand: brandMarks, placeholder: Boolean(brandMarks?.placeholder), options: kitOptions };
}

/**
 * Install the built system in one ds/<namespace>/ folder, as a canvas holds it: the bundle, tokens.json,
 * tokens.css, and beside it the files tokens.css names, its faces in fonts/ and its texture in textures/.
 * bundle.css reaches the same textures/ from components/, as the starter's globals.css does from app/.
 */
export function installSystem(ds, { dist, starter, productDir }) {
  mkdirSync(path.join(ds, 'components'), { recursive: true });
  for (const f of ['bundle.js', 'bundle.css']) copyFileSync(path.join(dist, f), path.join(ds, 'components', f));
  copyFileSync(path.join(starter, 'system', 'tokens.json'), path.join(ds, 'tokens.json'));
  const css = path.join(productDir, 'tokens.css');
  if (existsSync(css)) copyFileSync(css, path.join(ds, 'tokens.css'));
  for (const [folder, kind] of [['fonts', /\.(woff2?|otf|ttf)$/i], ['textures', /\.(png|jpe?g|webp|svg)$/i]]) {
    const from = path.join(productDir, folder);
    if (!existsSync(from)) continue;
    mkdirSync(path.join(ds, folder), { recursive: true });
    for (const f of readdirSync(from).filter((x) => kind.test(x))) copyFileSync(path.join(from, f), path.join(ds, folder, f));
  }
}

/**
 * Build the canvas bundle in the starter, then write every component's card and preview from its
 * definition, and install the built system beside the canvas boards so local previews and the gates
 * render what a canvas will. Throws, with what to do, when the starter is not installed.
 */
export async function buildBundle({ starter, productDir }) {
  if (!existsSync(path.join(starter, 'node_modules', 'esbuild'))) {
    throw new Error(`${starter} has no node_modules. Run npm install there first: the bundle is built with the starter's own esbuild and Tailwind.`);
  }
  const system = JSON.parse(readFileSync(path.join(starter, 'system', 'system.json'), 'utf8'));
  const run = spawnSync(process.execPath, ['tools/build-canvas.mjs'], { cwd: starter, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`The canvas bundle did not build:\n${(run.stderr || run.stdout).trim()}`);
  const dist = path.join(starter, 'canvas', 'dist');
  const components = path.join(productDir, 'components');
  mkdirSync(components, { recursive: true });
  for (const f of ['bundle.js', 'bundle.css', 'manifest.json']) copyFileSync(path.join(dist, f), path.join(components, f));
  const manifest = JSON.parse(readFileSync(path.join(dist, 'manifest.json'), 'utf8'));
  const js = readFileSync(path.join(dist, 'bundle.js'), 'utf8');
  if (/<\/script/i.test(js) || /<!--/.test(js)) throw new Error('bundle.js holds a literal </script or <!--, which the Design System refuses.');

  const defs = await loadDefinitions(path.join(starter, 'components', 'system'));
  const problems = defs.flatMap(checkDefinition);
  const exported = new Set(manifest.exports);
  for (const d of defs) if (!exported.has(d.name)) problems.push(`${d.file}: ${d.name} has a definition but the bundle exports no ${d.name}`);
  if (problems.length) throw new Error(`Definitions are not ready:\n  ${problems.join('\n  ')}`);

  // The type file, from the same definitions, compiled on its own under strict TypeScript.
  const icons = [...readFileSync(path.join(starter, 'lib', 'icons.ts'), 'utf8').matchAll(/^  ([A-Z][A-Za-z0-9]*),$/gm)].map((m) => m[1]);
  const uniqueIcons = [...new Set(icons)].sort();
  const { NUMBER_STYLES } = await import(pathToFileURL(path.join(starter, 'lib', 'format.js')).href);
  writeFileSync(path.join(components, 'index.d.ts'), typesFile(defs, system, { icons: uniqueIcons, numberStyles: [...NUMBER_STYLES] }));
  const tsc = path.join(starter, 'node_modules', '.bin', 'tsc');
  if (existsSync(tsc)) {
    // Checked as a .ts copy: --skipLibCheck skips every .d.ts, so the file itself was only ever
    // parsed, and a type no definition declares passed.
    const copy = path.join(components, 'index.check.ts');
    writeFileSync(copy, readFileSync(path.join(components, 'index.d.ts'), 'utf8'));
    try {
      const check = spawnSync(tsc, ['--noEmit', '--strict', '--skipLibCheck', '--jsx', 'react-jsx', '--moduleResolution', 'bundler', '--module', 'esnext', '--target', 'es2020', '--types', 'react', '--typeRoots', path.join(starter, 'node_modules', '@types'), copy], { cwd: starter, encoding: 'utf8' });
      if (check.status !== 0) throw new Error(`components/index.d.ts does not compile under strict TypeScript:\n${(check.stdout || check.stderr).trim().split('\n').slice(0, 12).join('\n')}`);
    } finally {
      rmSync(copy, { force: true });
    }
  }

  const previews = path.join(components, 'previews');
  rmSync(previews, { recursive: true, force: true });
  mkdirSync(previews, { recursive: true });
  for (const def of defs) {
    const dir = path.join(components, def.name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'README.md'), componentReadme(def, system));
    writeFileSync(path.join(dir, 'preview.html'), previewPage(def, system));
    writeFileSync(path.join(previews, `${def.name}Preview.dc.html`), previewBoard(def, system));
  }
  // The previews a product repo's CI runs the component checks on: rendered into the starter beside one
  // copy of the runtime and of the system, so they need neither brandi nor the network. The checks
  // compare definitions.json with the definitions, so a stale set fails rather than passing.
  const starterPreviews = path.join(starter, 'canvas', 'previews');
  rmSync(starterPreviews, { recursive: true, force: true });
  mkdirSync(path.join(starterPreviews, 'runtime'), { recursive: true });
  let runtime = null;
  try {
    const page = await ensurePageReact();
    for (const [key, file] of Object.entries({ react: page.react, reactDom: page.reactDom, shim: SHIM })) copyFileSync(file, path.join(starterPreviews, 'runtime', path.basename(file)));
    runtime = { react: `runtime/${path.basename(page.react)}`, reactDom: `runtime/${path.basename(page.reactDom)}`, shim: `runtime/${path.basename(SHIM)}` };
  } catch { /* offline with nothing cached: previews still written, and the checks will say they cannot mount */ }
  for (const def of defs) {
    const board = previewBoard(def, system);
    const frame = declaredFrame(board) ?? { w: 960, h: 600 };
    writeFileSync(path.join(starterPreviews, `${def.name}Preview.preview.html`), toPreviewHtml(board, { width: frame.w, height: frame.h, label: `${def.name}Preview.dc.html`, runtime }));
  }
  writeFileSync(path.join(starterPreviews, 'definitions.json'), `${JSON.stringify(definitionsHash(path.join(starter, 'components', 'system')))}\n`);

  // The system installed beside the preview boards, the canvas boards and the starter's previews.
  for (const where of [previews, path.join(productDir, 'canvas'), starterPreviews]) installSystem(path.join(where, 'ds', system.namespace), { dist, starter, productDir });
  return { system, manifest, components: defs.map((d) => ({ name: d.name, group: d.group, status: d.status, checks: d.checks?.length ?? 0 })), previews };
}

export { GENERATED, slug, pascal };
export default { systemIdentity, fontsModule, generatedFiles, writeStarter, buildBundle, installSystem, KIT, GENERATED };
