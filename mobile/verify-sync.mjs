import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const appId = 'org.opengameshelf.app';
const webDir = 'dist';
const platforms = {
  android: { assets: 'android/app/src/main/assets', metadata: 'android/app/build.gradle' },
  ios: { assets: 'ios/App/App', metadata: 'ios/App/App.xcodeproj/project.pbxproj' },
};

async function filesUnder(dir, prefix = '') {
  const files = [];
  for (const entry of await readdir(resolve(dir, prefix), { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) files.push(...await filesUnder(dir, `${path}/`));
    else if (entry.isFile()) files.push(path);
    else throw new Error(`Unexpected non-file entry: ${resolve(dir, path)}`);
  }
  return files;
}

const dist = resolve(root, webDir);
const files = (await filesUnder(dist)).sort();
assert(files.includes('index.html'), 'Missing dist/index.html; build the web app first');
for (const [platform, { assets, metadata }] of Object.entries(platforms)) {
  const path = resolve(root, assets);
  const config = JSON.parse(await readFile(resolve(path, 'capacitor.config.json'), 'utf8'));
  assert.equal(config.appId, appId, `${platform} Capacitor app ID`);
  assert.equal(config.webDir, webDir, `${platform} Capacitor webDir`);
  assert.equal(config.server?.url, undefined, `${platform} must load bundled assets, not a remote server`);
  const native = await readFile(resolve(root, metadata), 'utf8');
  assert.match(native, platform === 'android'
    ? /\bapplicationId\s+"org\.opengameshelf\.app"/
    : /\bPRODUCT_BUNDLE_IDENTIFIER\s*=\s*org\.opengameshelf\.app;/, `${platform} native app ID`);
  const publicDir = resolve(path, 'public');
  const copied = (await filesUnder(publicDir)).filter(file => !['cordova.js', 'cordova_plugins.js'].includes(file) || files.includes(file)).sort();
  assert.deepEqual(copied, files, `${platform} bundled web file list`);
  for (const file of files) {
    const [built, bundled] = await Promise.all([readFile(resolve(dist, file)), readFile(resolve(publicDir, file))]);
    assert(built.equals(bundled), `${platform} stale asset: ${file}`);
  }
  console.log(`${platform}: ${files.length} web files match dist; native and Capacitor app IDs verified`);
}
