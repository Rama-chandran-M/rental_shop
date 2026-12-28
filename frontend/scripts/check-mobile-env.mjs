import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');

function parseVersion(ver) {
  const cleaned = String(ver).replace(/^[^\d]*/, '').trim();
  const [major = 0, minor = 0, patch = 0] = cleaned
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  return { major, minor, patch };
}

function isVersionAtLeast(current, minimum) {
  if (current.major !== minimum.major) return current.major > minimum.major;
  if (current.minor !== minimum.minor) return current.minor > minimum.minor;
  return current.patch >= minimum.patch;
}

const errors = [];

// 1. Verify Node.js version against frontend/package.json and @capacitor/cli
const frontendPkg = JSON.parse(
  fs.readFileSync(path.join(frontendDir, 'package.json'), 'utf8'),
);
const currentNode = parseVersion(process.versions.node);

const checks = [
  { label: 'frontend/package.json', range: frontendPkg.engines?.node },
];

const capCliPkgPath = path.join(
  frontendDir,
  'node_modules',
  '@capacitor',
  'cli',
  'package.json',
);
if (fs.existsSync(capCliPkgPath)) {
  const capCliPkg = JSON.parse(fs.readFileSync(capCliPkgPath, 'utf8'));
  checks.push({ label: '@capacitor/cli', range: capCliPkg.engines?.node });
}

for (const check of checks) {
  if (!check.range) continue;
  const minVer = parseVersion(check.range);
  if (!isVersionAtLeast(currentNode, minVer)) {
    errors.push(
      `Node.js v${process.versions.node} does not satisfy ${check.label} engines.node (${check.range})`,
    );
  }
}

// 2. Verify required Capacitor Android files exist
const requiredFiles = [
  'capacitor.config.ts',
  'android/gradlew',
  'android/build.gradle',
  'android/variables.gradle',
  'android/app/build.gradle',
  'android/app/src/main/AndroidManifest.xml',
];

for (const relPath of requiredFiles) {
  const fullPath = path.join(frontendDir, relPath);
  if (!fs.existsSync(fullPath)) {
    errors.push(`Missing required Capacitor Android file: ${relPath}`);
  }
}

const manifestPath = path.join(
  frontendDir,
  'android/app/src/main/AndroidManifest.xml',
);
if (fs.existsSync(manifestPath)) {
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  if (!manifest.includes('android:usesCleartextTraffic="true"')) {
    errors.push(
      'AndroidManifest.xml is missing android:usesCleartextTraffic="true"',
    );
  }
}

if (errors.length > 0) {
  console.error('Mobile preflight check failed:');
  for (const err of errors) {
    console.error(` - ${err}`);
  }
  process.exit(1);
}

console.log(
  `Mobile preflight check passed (Node v${process.versions.node}, Capacitor Android project valid).`,
);
