// Builds the web app, copies it into the Android project and produces Storyteller.apk.
// Uses Android Studio's bundled Java when JAVA_HOME is not set.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const env = { ...process.env };
if (!env.JAVA_HOME) {
  const studio = join(env.LOCALAPPDATA ?? '', 'Programs', 'Android Studio', 'jbr');
  if (existsSync(studio)) env.JAVA_HOME = studio;
}
const run = (cmd, cwd = '.') => execSync(cmd, { stdio: 'inherit', cwd, env });

run('npm run build');
run('npx cap sync android');
run(process.platform === 'win32' ? '.\\gradlew.bat assembleDebug' : './gradlew assembleDebug', 'android');
copyFileSync('android/app/build/outputs/apk/debug/app-debug.apk', 'Storyteller.apk');
console.log('\nDone: Storyteller.apk');
