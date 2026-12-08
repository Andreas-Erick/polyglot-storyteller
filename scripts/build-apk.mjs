// Builds the web app, copies it into the Android project and produces Storyteller.apk.
// Uses Android Studio's bundled Java when JAVA_HOME is not set.
//
// Signing: with a release key the APK is signed exactly like a GitHub release, so it installs
// over a release (and a release installs over it). The key comes from the ANDROID_KEYSTORE_PATH,
// ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD environment variables,
// or from android/keystore.properties (git-ignored):
//   storeFile=C:/Users/you/.android/polyglot-storyteller-release.jks
//   storePassword=...
//   keyAlias=...
//   keyPassword=...
// Without a key it falls back to a debug build, which cannot share an install with releases.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const env = { ...process.env };
if (!env.JAVA_HOME) {
  const studio = join(env.LOCALAPPDATA ?? '', 'Programs', 'Android Studio', 'jbr');
  if (existsSync(studio)) env.JAVA_HOME = studio;
}
const run = (cmd, cwd = '.') => execSync(cmd, { stdio: 'inherit', cwd, env });

const propsFile = 'android/keystore.properties';
if (!env.ANDROID_KEYSTORE_PATH && existsSync(propsFile)) {
  const props = Object.fromEntries(
    readFileSync(propsFile, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() && !line.trim().startsWith('#'))
      .map((line) => {
        const i = line.indexOf('=');
        return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
      }),
  );
  for (const key of ['storeFile', 'storePassword', 'keyAlias', 'keyPassword']) {
    if (!props[key]) throw new Error(`${propsFile} is missing ${key}`);
  }
  env.ANDROID_KEYSTORE_PATH = resolve('android', props.storeFile);
  env.ANDROID_KEYSTORE_PASSWORD = props.storePassword;
  env.ANDROID_KEY_ALIAS = props.keyAlias;
  env.ANDROID_KEY_PASSWORD = props.keyPassword;
}
const signed = Boolean(env.ANDROID_KEYSTORE_PATH);
if (signed && !existsSync(env.ANDROID_KEYSTORE_PATH)) {
  throw new Error(`Keystore not found: ${env.ANDROID_KEYSTORE_PATH}`);
}

// The same versionCode rule as the release workflow: 1.4.2 becomes 10402.
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const [major, minor, patch] = version.split('.').map(Number);
const versionCode = major * 10000 + minor * 100 + patch;
const gradlew = process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew';
const task = signed ? 'assembleRelease' : 'assembleDebug';

run('npm run build');
run('npx cap sync android');
run(`${gradlew} ${task} -PversionName=${version} -PversionCode=${versionCode}`, 'android');
copyFileSync(
  signed
    ? 'android/app/build/outputs/apk/release/app-release.apk'
    : 'android/app/build/outputs/apk/debug/app-debug.apk',
  'Storyteller.apk',
);

if (signed) {
  console.log(`\nDone: Storyteller.apk (${version}, signed with the release key)`);
} else {
  console.warn(
    `\nDone: Storyteller.apk (${version}, DEBUG-signed).\n` +
      'It cannot install over a GitHub release (or the reverse) without uninstalling first.\n' +
      `To sign with the release key, create ${propsFile}; see the top of scripts/build-apk.mjs.`,
  );
}
