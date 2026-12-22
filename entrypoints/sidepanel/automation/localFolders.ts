import { parseDareHopReadme, parseReadmeDetails } from './readmeParser';

/** One file from the picked local folder, exposed to scripts as an item of "$localFiles". */
export interface LocalFile {
  name: string;
  /** Lower-case extension without the dot, e.g. "pdf". Empty when the name has none. */
  extension: string;
  sizeKb: number;
  /** Name of the folder the file sits in. */
  folderName: string;
  /** The file itself, for uploadFile: "fileVar": "item.file". */
  file: File;
}

/** A folder from the picked local folder, exposed to scripts as an item of "$localFolders". */
export interface LocalFolderItem {
  folderName: string;
  /** True for the picked folder itself, false for a folder inside it. */
  isPickedFolder: boolean;
  /** The files directly inside the folder, sorted by name. */
  files: LocalFile[];
  /** The same file names as one comma-separated text, handy for "contains" conditions. */
  fileNames: string;
  fileCount: number;
  readmeText: string;
  /** Every "- **Label:** value" line and "## Heading" section of README.md, keyed in camelCase. */
  details: Record<string, string>;
  /** Title from README.md, or the folder name without a trailing version number. */
  title: string;

  // Game-store fields read from README.md, used by the DareHop uploader preset.
  shortDescription: string;
  description: string;
  controls: string;
  category: string;
  extraCategories: string;
  tags: string;
  orientation: string;
  devices: string;
  ageRating: string;
  version: string;
  hasCover: boolean;
  hasZip: boolean;
  coverName: string;
  zipName: string;
  coverFile: File | null;
  zipFile: File | null;
}

type FolderScan = {
  files: File[];
  subdirs: Array<[string, FileSystemDirectoryHandle]>;
};

/** Files the operating system adds by itself; they are never something to upload. */
const IGNORED_FILE = /^(\..*|thumbs\.db|desktop\.ini)$/i;

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

function titleCase(value: string): string {
  return value.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function folderTitle(folderName: string): string {
  return folderName.replace(/\s+v?\d+\.\d+(\.\d+)?\s*$/i, '').trim() || folderName;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

async function scan(dir: FileSystemDirectoryHandle): Promise<FolderScan> {
  const files: File[] = [];
  const subdirs: Array<[string, FileSystemDirectoryHandle]> = [];
  const entries = (dir as unknown as {
    entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
  }).entries();
  for await (const [name, handle] of entries) {
    if (handle.kind === 'directory') {
      subdirs.push([name, handle as FileSystemDirectoryHandle]);
    } else if (!IGNORED_FILE.test(name)) {
      files.push(await (handle as FileSystemFileHandle).getFile());
    }
  }
  files.sort((a, b) => byName(a.name, b.name));
  subdirs.sort((a, b) => byName(a[0], b[0]));
  return { files, subdirs };
}

async function buildItem(folderName: string, isPickedFolder: boolean, found: File[]): Promise<LocalFolderItem> {
  const readme = found.find((f) => f.name.toLowerCase() === 'readme.md');
  const readmeText = readme ? await readme.text().catch(() => '') : '';

  // Conveniences for the game uploader: the cover image and the build to upload.
  const covers = found.filter((f) => /^cover\.(png|jpe?g|webp)$/i.test(f.name));
  const cover = covers.find((f) => f.name.toLowerCase() === 'cover.png') ?? covers[0] ?? null;
  const zips = found.filter((f) => f.name.toLowerCase().endsWith('.zip'));
  const zip = zips.find((f) => f.name.toLowerCase().includes('darehop')) ?? zips[0] ?? null;

  const meta = parseDareHopReadme(readmeText || undefined, folderTitle(folderName));
  return {
    folderName,
    isPickedFolder,
    files: found.map((file) => ({
      name: file.name,
      extension: extensionOf(file.name),
      sizeKb: Math.round(file.size / 1024),
      folderName,
      file,
    })),
    fileNames: found.map((f) => f.name).join(', '),
    fileCount: found.length,
    readmeText,
    details: parseReadmeDetails(readmeText),
    title: meta.title,
    shortDescription: meta.shortDescription,
    description: meta.description,
    controls: meta.controls,
    category: titleCase(meta.category.replace(/-/g, ' ')),
    extraCategories: meta.extraCategories.map((c) => titleCase(c.replace(/-/g, ' '))).join(', '),
    tags: meta.tags.join(', '),
    orientation: titleCase(meta.orientation),
    devices: meta.devices.map(titleCase).join(', '),
    ageRating: titleCase(meta.ageRating),
    version: meta.version,
    hasCover: Boolean(cover),
    hasZip: Boolean(zip),
    coverName: cover?.name ?? '',
    zipName: zip?.name ?? '',
    coverFile: cover,
    zipFile: zip,
  };
}

/**
 * Index the picked folder. Every folder inside it that holds files becomes one entry. A folder
 * that holds only other folders is a group: the folders inside it become entries instead.
 * The picked folder itself is an entry too when it holds files of its own.
 */
export async function indexLocalFolder(root: FileSystemDirectoryHandle): Promise<LocalFolderItem[]> {
  const out: LocalFolderItem[] = [];
  const rootScan = await scan(root);

  for (const [name, dir] of rootScan.subdirs) {
    const info = await scan(dir);
    if (info.files.length > 0) {
      out.push(await buildItem(name, false, info.files));
      continue;
    }
    for (const [subName, subDir] of info.subdirs) {
      const subInfo = await scan(subDir);
      if (subInfo.files.length > 0) out.push(await buildItem(subName, false, subInfo.files));
    }
  }

  out.sort((a, b) => byName(a.folderName, b.folderName));
  if (rootScan.files.length > 0) out.unshift(await buildItem(root.name, true, rootScan.files));
  return out;
}

/**
 * Items for "$localFolders": the folders inside the picked folder, or the picked folder
 * itself when it has no folders with files in it.
 */
export function localFolderItems(index: LocalFolderItem[]): LocalFolderItem[] {
  const inside = index.filter((f) => !f.isPickedFolder);
  return inside.length > 0 ? inside : index;
}

/** Items for "$localFiles": every indexed file, the picked folder's own files first. */
export function localFileItems(index: LocalFolderItem[]): LocalFile[] {
  return index.flatMap((f) => f.files);
}

function patternToRegExp(pattern: string): RegExp {
  const body = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp('^' + body + '$', 'i');
}

function matchIn(folder: LocalFolderItem, pattern: string): File | null {
  const lower = pattern.toLowerCase();
  const exact = folder.files.find((f) => f.name.toLowerCase() === lower);
  if (exact) return exact.file;
  if (/[*?]/.test(pattern)) {
    const re = patternToRegExp(pattern);
    const hit = folder.files.find((f) => re.test(f.name));
    if (hit) return hit.file;
  }
  // Older scripts name the cover or the build loosely ("cover.png" for a cover.jpg).
  if (/^cover\./.test(lower)) return folder.coverFile;
  if (lower.endsWith('.zip')) return folder.zipFile;
  return null;
}

/**
 * Find a file by name. The name may use "*" and "?" wildcards, e.g. "*.pdf". With a folder
 * name only that folder is searched; without one, every indexed folder is.
 */
export function findFileInFolder(index: LocalFolderItem[], folderName: string, fileName: string): File | null {
  const pattern = fileName.trim();
  if (!pattern) return null;
  const named = folderName ? index.filter((f) => f.folderName === folderName) : [];
  for (const folder of named.length > 0 ? named : index) {
    const hit = matchIn(folder, pattern);
    if (hit) return hit;
  }
  return null;
}
