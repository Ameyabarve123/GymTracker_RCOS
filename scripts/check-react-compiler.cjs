/* global __dirname */
// React Compiler silently skips components it cannot handle, and those then redraw far more than
// they need to. This lists every skipped component and fails when a new one appears.
const { readFileSync, readdirSync } = require('node:fs');
const { join, relative } = require('node:path');
const { transformSync } = require('@babel/core');

const root = join(__dirname, '..');

// Already fast (their rows are memoized by hand) or too small to matter. See docs/PERFORMANCE.md.
const accepted = new Set([
  'src/app/workout/[date].tsx',
  'src/components/workout-editor.tsx',
  'src/components/floating-tab-bar.tsx',
  'src/app/(auth)/login.tsx',
  'src/app/(auth)/signup.tsx',
]);

function sourceFiles(folder) {
  const files = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) files.push(...sourceFiles(path));
    else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) files.push(path);
  }
  return files;
}

let compiled = 0;
let unexpected = 0;
for (const path of sourceFiles(join(root, 'src'))) {
  const name = relative(root, path).split('\\').join('/');
  const skipped = [];
  const logger = {
    logEvent(_file, event) {
      if (event.kind === 'CompileSuccess') compiled++;
      if (event.kind === 'CompileError') {
        const detail = event.detail;
        skipped.push(detail.reason ?? detail.options?.reason ?? 'unknown reason');
      }
    },
  };
  transformSync(readFileSync(path, 'utf8'), {
    filename: path,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [['babel-plugin-react-compiler', { logger, panicThreshold: 'none' }]],
  });
  for (const reason of skipped) {
    const known = accepted.has(name);
    if (!known) unexpected++;
    console.log(`${known ? 'accepted' : 'SKIPPED '}  ${name}: ${reason}`);
  }
}
console.log(`${compiled} components and hooks compiled, ${unexpected} unexpectedly skipped.`);
if (unexpected > 0) process.exit(1);
