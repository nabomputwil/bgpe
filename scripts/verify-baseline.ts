import { verifyBaseline } from '../src/verify-baseline.ts';

const result = await verifyBaseline('data/baseline-inventory.json');
if (result.ok) {
  console.log(`Baseline verified: ${result.checked} files unchanged.`);
} else {
  for (const issue of result.issues) {
    console.error(`[${issue.kind}] ${issue.path}: ${issue.detail}`);
  }
  process.exitCode = 1;
}
