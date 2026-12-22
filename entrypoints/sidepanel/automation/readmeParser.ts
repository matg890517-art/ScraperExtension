export interface ParsedGameMetadata {
  title: string;
  shortDescription: string;
  description: string;
  controls: string;
  category: string;
  extraCategories: string[];
  tags: string[];
  orientation: 'landscape' | 'portrait' | 'both';
  devices: string[];
  languages: string[];
  ageRating: 'everyone' | 'teen' | 'mature';
  sdkVersion: string;
  version: string;
  zipFileName?: string;
  coverHue: number;
}

const CATEGORY_ALIASES: Record<string, string> = {
  'touch friendly': 'touch',
  '2 player': '2-player',
  'two player': '2-player',
  car: 'driving',
  cars: 'driving',
  race: 'racing',
  shoot: 'shooting',
  shooter: 'shooting',
  puzzles: 'puzzle',
  platform: 'platformer',
  'strategy & defense': 'strategy',
  'tower defense': 'strategy',
  'board & card': 'board',
  casual: 'casual',
  arcade: 'arcade',
  action: 'action',
  adventure: 'adventure',
  simulation: 'simulation',
  sports: 'sports',
  skill: 'skill',
  '3d': '3d',
  '2d': '2d',
  difficult: 'difficult',
  multiplayer: 'multiplayer',
  clicker: 'clicker',
  idle: 'idle',
  horror: 'horror',
  io: 'io',
};

const LANGUAGE_MAP: Record<string, string> = {
  english: 'en',
  spanish: 'es',
  french: 'fr',
  german: 'de',
  portuguese: 'pt',
  italian: 'it',
  russian: 'ru',
  japanese: 'ja',
  korean: 'ko',
  chinese: 'zh',
  polish: 'pl',
  turkish: 'tr',
  dutch: 'nl',
  arabic: 'ar',
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&');
}

function normalizeSlugToken(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (CATEGORY_ALIASES[lower]) return CATEGORY_ALIASES[lower];
  return lower.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function extractBullet(md: string, labels: string[]): string | undefined {
  for (const label of labels) {
    const escaped = escapeRegExp(label);
    const re = new RegExp('^\\s*[-*]\\s*\\*\\*' + escaped + ':?\\*\\*:?\\s*(.+)$', 'im');
    const match = md.match(re);
    if (match?.[1]) {
      return match[1].trim().replace(/^\x60|\x60$/g, '');
    }
    const plainRe = new RegExp('^\\s*[-*]\\s*' + escaped + ':\\s*(.+)$', 'im');
    const plainMatch = md.match(plainRe);
    if (plainMatch?.[1]) {
      return plainMatch[1].trim().replace(/^\x60|\x60$/g, '');
    }
  }
  return undefined;
}

function extractSection(md: string, heading: string): string {
  const escaped = escapeRegExp(heading);
  // Capture up to the next heading or the end of the text. "(?![\s\S])" is the end of the
  // text; a plain "$" would match at the end of the first line because of the "m" flag.
  const re = new RegExp('^#{2,4}\\s+' + escaped + '[^\\S\\n]*\\n([\\s\\S]*?)(?=^#{1,4}\\s+|(?![\\s\\S]))', 'im');
  const match = md.match(re);
  return match?.[1]?.trim() ?? '';
}

function parseList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeOrientation(raw?: string): 'landscape' | 'portrait' | 'both' {
  const v = (raw ?? '').toLowerCase();
  if (v.includes('both') || v.includes('any') || v.includes('responsive')) return 'both';
  if (v.includes('portrait') || v.includes('vertical')) return 'portrait';
  return 'landscape';
}

function normalizeAgeRating(raw?: string): 'everyone' | 'teen' | 'mature' {
  const v = (raw ?? '').toLowerCase();
  if (v.includes('mature') || v.includes('17') || v.includes('18')) return 'mature';
  if (v.includes('teen') || v.includes('12') || v.includes('13')) return 'teen';
  return 'everyone';
}

function normalizeDevices(raw?: string): string[] {
  const items = parseList(raw).map((d) => d.toLowerCase());
  const out = new Set<string>();
  for (const item of items) {
    if (item.includes('desktop') || item.includes('pc') || item.includes('web')) out.add('desktop');
    if (item.includes('mobile') || item.includes('phone')) out.add('mobile');
    if (item.includes('tablet') || item.includes('ipad')) out.add('tablet');
  }
  return out.size > 0 ? Array.from(out) : ['desktop', 'mobile'];
}

function normalizeLanguages(raw?: string): string[] {
  const items = parseList(raw);
  const out = new Set<string>();
  for (const item of items) {
    const lower = item.toLowerCase();
    if (LANGUAGE_MAP[lower]) {
      out.add(LANGUAGE_MAP[lower]);
    } else if (/^[a-z]{2}$/.test(lower)) {
      out.add(lower);
    }
  }
  return out.size > 0 ? Array.from(out) : ['en'];
}

function detailKey(label: string): string {
  const words = label
    .replace(/[`*_]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  return words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join('');
}

/**
 * Read a README.md as a set of named values, whatever it describes. Every "- **Label:** value"
 * line (or plain "- Label: value") and every "## Heading" section becomes one entry, keyed in
 * camelCase: "Main category" is "mainCategory". The first value found for a key wins.
 */
export function parseReadmeDetails(markdown: string | undefined): Record<string, string> {
  const md = markdown ?? '';
  const out: Record<string, string> = {};
  const put = (label: string, value: string) => {
    const key = detailKey(label);
    const text = value.trim().replace(/^\x60|\x60$/g, '');
    if (key && text && out[key] === undefined) out[key] = text;
  };

  for (const line of md.split(/\r?\n/)) {
    const bold = line.match(/^\s*[-*]\s*\*\*(.+?):?\*\*:?\s*(.+)$/);
    if (bold?.[1] && bold[2]) {
      put(bold[1], bold[2]);
      continue;
    }
    // A plain bullet counts only when the label is short, so ordinary sentences are left out.
    const plain = line.match(/^\s*[-*]\s*([A-Za-z][^:*]{0,38}):\s+(.+)$/);
    if (plain?.[1] && plain[2] && plain[1].trim().split(/\s+/).length <= 4) put(plain[1], plain[2]);
  }

  const sections = /^#{2,4}\s+(.+?)[^\S\n]*\n([\s\S]*?)(?=^#{1,4}\s+|(?![\s\S]))/gm;
  for (const match of md.matchAll(sections)) {
    if (match[1] && match[2]) put(match[1], match[2]);
  }
  return out;
}

function deterministicHue(title: string): number {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  }
  return (hash % 12) + 1;
}

export function parseDareHopReadme(
  markdown: string | undefined,
  fallbackTitle: string,
): ParsedGameMetadata {
  const md = markdown ?? '';
  const title = extractBullet(md, ['Game name', 'Title', 'Name']) || fallbackTitle;
  const shortDescription =
    extractBullet(md, ['One line about it', 'Short description', 'Tagline', 'Summary']) ||
    'Play ' + title + ' right in your browser.';
  const description = extractSection(md, 'Description');
  const controls = extractSection(md, 'Controls');

  const rawCategory = extractBullet(md, ['Main category', 'Category', 'Genre']) || 'arcade';
  const category = normalizeSlugToken(rawCategory) || 'arcade';

  const extraCategories = parseList(
    extractBullet(md, ['More categories', 'Extra categories', 'Subcategories']),
  )
    .map(normalizeSlugToken)
    .filter((c) => Boolean(c) && c !== category);

  const tags = parseList(extractBullet(md, ['Tags', 'Keywords']))
    .map((t) => t.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean);

  const orientation = normalizeOrientation(extractBullet(md, ['Orientation']));
  const devices = normalizeDevices(extractBullet(md, ['Devices', 'Platforms']));
  const languages = normalizeLanguages(extractBullet(md, ['Languages in the game', 'Languages']));
  const ageRating = normalizeAgeRating(extractBullet(md, ['Age rating', 'Age Rating', 'Rating']));
  const sdkVersion = extractBullet(md, ['SDK version', 'SDK Version', 'SDK']) || '1.0';
  const version = extractBullet(md, ['Version']) || '1.1.0';
  const zipFileName = extractBullet(md, ['Game build (upload this)', 'Game build', 'Build']);

  return {
    title,
    shortDescription,
    description,
    controls,
    category,
    extraCategories,
    tags,
    orientation,
    devices,
    languages,
    ageRating,
    sdkVersion,
    version,
    zipFileName,
    coverHue: deterministicHue(title),
  };
}
