import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { detectEncoding, inspectFile, sha256, toPosixPath, type DetectedEncoding } from '../../src/inventory.ts';
import { createSlugCandidate, resolveSlugCollisions } from './slug.ts';

export const DEFAULT_SOURCE_PREFIX = '2026';
export const DEFAULT_DESTINATION_DIR = 'content/corpus';
export const DEFAULT_MANIFEST_PATH = 'data/corpus-manifest.json';

export interface CorpusEntry {
  /** Original POSIX path relative to the repository root. */
  source: string;
  /** Destination POSIX path relative to the repository root. */
  destination: string;
  /** Normalized, collision-free slug (without extension). */
  slug: string;
  /** Human-readable document title. */
  title: string;
  /** File size in bytes (identical to source). */
  bytes: number;
  /** Hex-encoded SHA-256 digest of the copied bytes. */
  sha256: string;
  /** Detected text encoding. */
  encoding: DetectedEncoding;
}

export interface CorpusManifest {
  version: number;
  generatedAt: string;
  root: string;
  sourcePrefix: string;
  destinationDir: string;
  fileCount: number;
  totalBytes: number;
  entries: CorpusEntry[];
}

export interface MigrateOptions {
  /** Workspace root (defaults to process.cwd()). */
  root?: string;
  /** Only copy root-level `.md` files whose name starts with this prefix. */
  sourcePrefix?: string;
  /** Destination directory relative to root. */
  destinationDir?: string;
  /** Manifest output path relative to root. */
  manifestPath?: string;
  /** ISO timestamp override for deterministic manifest output. */
  generatedAt?: string;
  /** Preview the migration without writing any files. */
  dryRun?: boolean;
}

export interface MigrationReport {
  dryRun: boolean;
  manifestPath: string;
  destinationDir: string;
  manifest: CorpusManifest;
  copied: number;
  verified: number;
}

/** Ensure a user-supplied relative path stays inside the workspace root. */
export function assertInsideRoot(root: string, relativePath: string, label: string): string {
  if (relativePath.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(relativePath)) {
    throw new Error(`${label} must be a relative path: ${relativePath}`);
  }
  const target = resolve(root, relativePath);
  const rootWithSep = root.endsWith(sep) ? root : `${root}${sep}`;
  if (target !== root && !target.startsWith(rootWithSep)) {
    throw new Error(`${label} escapes workspace root: ${relativePath}`);
  }
  return target;
}

/** List root-level Markdown source files matching the configured prefix. */
export async function discoverSourceFiles(root: string, sourcePrefix: string): Promise<string[]> {
  if (typeof sourcePrefix !== 'string' || sourcePrefix.length === 0 || sourcePrefix.includes('/') || sourcePrefix.includes('\\')) {
    throw new Error(`Invalid sourcePrefix: ${JSON.stringify(sourcePrefix)}`);
  }
  const dirents = await readdir(root, { withFileTypes: true });
  return dirents
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.toLowerCase().endsWith('.md') &&
        entry.name.startsWith(sourcePrefix) &&
        entry.name !== 'README.md' &&
        entry.name !== 'CHANGELOG.md',
    )
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Copy matching root-level reports into `content/corpus/` using deterministic
 * slugs and write a manifest describing every migrated file.
 */
export async function migrateCorpus(options: MigrateOptions = {}): Promise<MigrationReport> {
  const root = resolve(options.root ?? process.cwd());
  const rootInfo = await stat(root).catch(() => null);
  if (!rootInfo?.isDirectory()) {
    throw new Error(`Workspace root is not an existing directory: ${root}`);
  }

  const sourcePrefix = options.sourcePrefix ?? DEFAULT_SOURCE_PREFIX;
  const destinationDir = toPosixPath(options.destinationDir ?? DEFAULT_DESTINATION_DIR).replace(/\/+$/, '');
  const manifestPath = toPosixPath(options.manifestPath ?? DEFAULT_MANIFEST_PATH);
  const dryRun = options.dryRun ?? false;

  assertInsideRoot(root, destinationDir, 'destinationDir');
  assertInsideRoot(root, manifestPath, 'manifestPath');

  const sources = await discoverSourceFiles(root, sourcePrefix);
  const draft: Array<{
    source: string;
    buffer: Buffer;
    bytes: number;
    sha256: string;
    encoding: DetectedEncoding;
    slug: string;
    title: string;
  }> = [];

  for (const source of sources) {
    const inspected = await inspectFile(root, source);
    const buffer = await readFile(resolve(root, source));
    if (buffer.length !== inspected.bytes || sha256(buffer) !== inspected.sha256) {
      throw new Error(`Source file changed while reading: ${source}`);
    }
    if (detectEncoding(buffer) !== inspected.encoding) {
      throw new Error(`Encoding detection is inconsistent for: ${source}`);
    }
    const candidate = createSlugCandidate(source, buffer, inspected.encoding);
    draft.push({
      source,
      buffer,
      bytes: inspected.bytes,
      sha256: inspected.sha256,
      encoding: inspected.encoding,
      slug: candidate.slug,
      title: candidate.title,
    });
  }

  const slugBySource = resolveSlugCollisions(draft.map(({ source, slug }) => ({ source, slug })));
  const entries: CorpusEntry[] = draft.map((item) => {
    const slug = slugBySource.get(item.source) ?? item.slug;
    return {
      source: item.source,
      destination: `${destinationDir}/${slug}.md`,
      slug,
      title: item.title,
      bytes: item.bytes,
      sha256: item.sha256,
      encoding: item.encoding,
    };
  });

  const manifest: CorpusManifest = {
    version: 1,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    root: '.',
    sourcePrefix,
    destinationDir,
    fileCount: entries.length,
    totalBytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
    entries,
  };

  if (dryRun) {
    return {
      dryRun: true,
      manifestPath,
      destinationDir,
      manifest,
      copied: 0,
      verified: 0,
    };
  }

  const destinationAbsolute = assertInsideRoot(root, destinationDir, 'destinationDir');
  await mkdir(destinationAbsolute, { recursive: true });

  let verified = 0;
  for (const [index, entry] of entries.entries()) {
    const sourceAbsolute = assertInsideRoot(root, entry.source, 'source');
    const targetAbsolute = assertInsideRoot(root, entry.destination, 'destination');
    await mkdir(dirname(targetAbsolute), { recursive: true });
    await copyFile(sourceAbsolute, targetAbsolute);
    const copiedBuffer = await readFile(targetAbsolute);
    if (sha256(copiedBuffer) !== entry.sha256 || copiedBuffer.length !== entry.bytes) {
      throw new Error(`Checksum verification failed after copying ${entry.source} to ${entry.destination}`);
    }
    verified += 1;
    if (index % 100 === 99) {
      // Keep the event loop responsive on large corpora without changing output order.
      await new Promise<void>((done) => setImmediate(done));
    }
  }

  const manifestAbsolute = assertInsideRoot(root, manifestPath, 'manifestPath');
  await mkdir(dirname(manifestAbsolute), { recursive: true });
  await writeFile(manifestAbsolute, `${JSON.stringify(manifest, null, 2)}\n`, 'utf-8');

  return {
    dryRun: false,
    manifestPath,
    destinationDir,
    manifest,
    copied: entries.length,
    verified,
  };
}

/** Re-verify that every manifest entry exists at its destination with matching bytes. */
export async function verifyCorpusManifest(root: string, manifestPath: string = DEFAULT_MANIFEST_PATH): Promise<string[]> {
  const absoluteRoot = resolve(root);
  const raw = await readFile(resolve(absoluteRoot, manifestPath), 'utf-8');
  const manifest = JSON.parse(raw) as CorpusManifest;
  if (!Array.isArray(manifest.entries)) {
    throw new Error('Invalid corpus manifest: entries must be an array');
  }
  const errors: string[] = [];
  for (const entry of manifest.entries) {
    try {
      const inspected = await inspectFile(absoluteRoot, entry.destination);
      if (inspected.sha256 !== entry.sha256 || inspected.bytes !== entry.bytes) {
        errors.push(`Checksum mismatch: ${entry.destination}`);
      }
    } catch {
      errors.push(`Missing destination: ${entry.destination}`);
    }
  }
  return errors;
}
