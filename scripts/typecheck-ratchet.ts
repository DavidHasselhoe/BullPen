/**
 * Type-error ratchet. `next.config.ts` sets `ignoreBuildErrors`, so nothing
 * else stops new tsc errors piling up. This counts them and fails if the count
 * rose above the committed baseline. Lower the baseline when you fix some.
 *
 *   npm run typecheck-ratchet
 */
import { spawnSync } from 'child_process';
import { readFileSync } from 'fs';
import { join } from 'path';

const baselinePath = join(__dirname, 'typecheck-baseline.json');
const { errors: baseline } = JSON.parse(readFileSync(baselinePath, 'utf8')) as { errors: number };

const tsc = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '--noEmit', '-p', '.'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
const out = (tsc.stdout ?? '') + (tsc.stderr ?? '');
const errorLines = out.split('\n').filter((l) => / error TS\d+:/.test(l));
const count = errorLines.length;

// tsc failing without printing a single TS error means it never ran properly.
if (tsc.status !== 0 && count === 0) {
  console.error(`tsc failed without reporting type errors:\n${out}`);
  process.exit(1);
}

if (count > baseline) {
  console.error(errorLines.join('\n'));
  console.error(
    `\n✗ Type errors went UP: ${count} now, baseline ${baseline} (+${count - baseline}).\n` +
      '  Fix the new errors above (likely in files you touched). Do not raise the baseline.',
  );
  process.exit(1);
}

if (count < baseline) {
  console.log(
    `✓ Type errors went down: ${count} now, baseline ${baseline}.\n` +
      `  Lower the baseline: set "errors": ${count} in scripts/typecheck-baseline.json and commit it.`,
  );
} else {
  console.log(`✓ Type errors unchanged at ${count}.`);
}
