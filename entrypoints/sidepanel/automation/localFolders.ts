import { parseDareHopReadme } from './readmeParser';

/** A game subfolder from the picked local folder, exposed to scripts as {{item.*}}. */
export interface LocalGameFolder {
  folderName: string;
  /** Title parsed from README.md, or the folder name without its version suffix. */
  title: string;
  readmeText: string;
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

export interface LocalFolderState {
  name: string;
  folders: LocalGameFolder[];
}

function titleCase(value: string): string {
  return value.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function folderTitle(folderName: string): string {
  return folderName.replace(/\s+v?\d+\.\d+(\.\d+)?\s*$/i, '').trim() || folderName;
}

async function readText(dir: FileSystemDirectoryHandle, name: string): Promise<string> {
  try {
    const fh = await dir.getFileHandle(name);
    return await (await fh.getFile()).text();
  } catch {
    return '';
  }
}

export async function indexLocalFolder(
  root: FileSystemDirectoryHandle,
): Promise<LocalGameFolder[]> {
  const out: LocalGameFolder[] = [];
  const rootFiles: string[] = [];

  const scan = async (dir: FileSystemDirectoryHandle, folderName: string) => {
    let readmeName = '';
    let cover: File | null = null;
    let zip: File | null = null;
    const entries = (dir as unknown as {
      entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
    }).entries();
    const subdirs: Array<[string, FileSystemDirectoryHandle]> = [];
    for await (const [name, handle] of entries) {
      if (handle.kind === 'directory') {
        subdirs.push([name, handle as FileSystemDirectoryHandle]);
        continue;
      }
      const lower = name.toLowerCase();
      if (lower === 'readme.md') readmeName = name;
      else if (/^cover\.(png|jpe?g|webp)$/.test(lower) && (!cover || lower === 'cover.png')) {
        cover = await (handle as FileSystemFileHandle).getFile();
      } else if (lower.endsWith('.zip') && (!zip || lower.includes('darehop'))) {
        zip = await (handle as FileSystemFileHandle).getFile();
      }
    }
    return { readmeName, cover, zip, subdirs };
  };

  const rootScan = await scan(root, root.name);
  void rootFiles;

  const addFolder = async (
    dir: FileSystemDirectoryHandle,
    folderName: string,
    info: { readmeName: string; cover: File | null; zip: File | null },
  ) => {
    const readmeText = info.readmeName ? await readText(dir, info.readmeName) : '';
    const meta = parseDareHopReadme(readmeText || undefined, folderTitle(folderName));
    out.push({
      folderName,
      title: meta.title,
      readmeText,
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
      hasCover: Boolean(info.cover),
      hasZip: Boolean(info.zip),
      coverName: info.cover?.name ?? '',
      zipName: info.zip?.name ?? '',
      coverFile: info.cover,
      zipFile: info.zip,
    });
  };

  for (const [name, dir] of rootScan.subdirs) {
    const info = await scan(dir, name);
    if (info.readmeName || info.zip || info.cover) {
      await addFolder(dir, name, info);
      continue;
    }
    // One level deeper (e.g. production-upload-104/<studio>/<Game> 1.1.0)
    for (const [subName, subDir] of info.subdirs) {
      const subInfo = await scan(subDir, subName);
      if (subInfo.readmeName || subInfo.zip || subInfo.cover) {
        await addFolder(subDir, subName, subInfo);
      }
    }
  }

  // If the picked folder is itself a single game folder
  if (out.length === 0 && (rootScan.readmeName || rootScan.zip || rootScan.cover)) {
    await addFolder(root, root.name, rootScan);
  }

  out.sort((a, b) => a.folderName.localeCompare(b.folderName, undefined, { sensitivity: 'base' }));
  return out;
}

export async function findFileInFolder(
  folders: LocalGameFolder[],
  folderName: string,
  fileName: string,
): Promise<File | null> {
  const folder = folders.find((f) => f.folderName === folderName);
  if (!folder) return null;
  const lower = fileName.toLowerCase();
  if (lower === folder.coverName.toLowerCase() || /^cover\./.test(lower)) return folder.coverFile;
  if (lower === folder.zipName.toLowerCase() || lower.endsWith('.zip')) return folder.zipFile;
  return null;
}
