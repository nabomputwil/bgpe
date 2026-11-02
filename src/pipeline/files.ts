import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { sha256 } from '../inventory.ts';

/** Ensure a relative path stays within `root` and return its absolute location. */
export function resolveInsideRoot(root: string, relativePath: string, label: string): string {
  if (relativePath.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(relativePath)) {
    throw new Error(`${label} must be a relative path: ${relativePath}`);
  }
  const absoluteRoot = resolve(root);
  const target = resolve(absoluteRoot, relativePath);
  const rootWithSep = absoluteRoot.endsWith(sep) ? absoluteRoot : `${absoluteRoot}${sep}`;
  if (target !== absoluteRoot && !target.startsWith(rootWithSep)) {
    throw new Error(`${label} escapes workspace root: ${relativePath}`);
  }
  return target;
}

/** Normalize a POSIX relative path and reject traversal segments. */
export function normalizeRelativePath(value: string, label: string): string {
  const posix = value.split(sep).join('/');
  if (posix.split('/').some((segment) => segment === '..' || segment === '.' || segment.length === 0)) {
    throw new Error(`${label} contains an invalid path segment: ${value}`);
  }
  return posix;
}

/**
 * Write bytes only when the target does not already contain the exact same bytes.
 * Returns true when a write occurred, false when the existing file was unchanged.
 */
export async function writeIfChanged(absolutePath: string, content: Buffer | string): Promise<boolean> {
  const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
  const digest = sha256(bytes);
  const existing = await readFile(absolutePath).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return null;
    }
    throw error;
  });
  if (existing !== null && existing.length === bytes.length && sha256(existing) === digest) {
    return false;
  }
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, bytes);
  return true;
}

/** Write deterministic JSON text with a trailing newline only if content changed. */
export async function writeJsonIfChanged(absolutePath: string, value: unknown): Promise<boolean> {
  return writeIfChanged(absolutePath, `${JSON.stringify(value, null, 2)}\n`);
}

/** Compute a POSIX relative path from `root` to `absolutePath`. */
export function relativeToRoot(root: string, absolutePath: string): string {
  return relative(resolve(root), absolutePath).split(sep).join('/');
}
