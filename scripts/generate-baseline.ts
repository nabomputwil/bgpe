import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildInventory } from '../src/inventory.ts';

export interface GenerateBaselineOptions {
  root?: string;
  output?: string;
  extension?: string;
  generatedAt?: string;
}

export async function generateBaseline(options: GenerateBaselineOptions = {}): Promise<string> {
  const root = resolve(options.root ?? process.cwd());
  const output = resolve(root, options.output ?? 'data/baseline-inventory.json');
  const inventory = await buildInventory({
    root,
    extension: options.extension,
    generatedAt: options.generatedAt,
  });

  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(inventory, null, 2)}\n`, 'utf-8');
  return output;
}

const isDirectRun = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  const output = await generateBaseline();
  console.log(`Baseline inventory written to ${output}`);
}
