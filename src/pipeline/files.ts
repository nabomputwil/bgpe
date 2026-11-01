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
