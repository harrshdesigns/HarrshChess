// Builds release/LanChess.apk from the website build, with only the Android SDK and a JDK (no Gradle).
// The signing key is made on first use in release-key/. Keep it: an update must be signed with the same key.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

if (!existsSync('dist/web/index.html')) throw new Error('Run "npm run build:web" first.');

const sdk = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk');
const latest = dir => readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1);
const tools = join(sdk, 'build-tools', latest(join(sdk, 'build-tools')));
const androidJar = join(sdk, 'platforms/android-36/android.jar');
const jdk = name => (process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', name) : name);
const run = (file, args) => execFileSync(file, args, { stdio: 'inherit' });
const java = (jar, args) => run(jdk('java'), ['-cp', join(tools, 'lib', jar[0]), jar[1], ...args]);

const work = 'release/apk-work';
rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, 'classes'), { recursive: true });
cpSync('dist/web', join(work, 'assets/www'), { recursive: true });

const aapt2 = join(tools, 'aapt2.exe');
run(aapt2, ['compile', '--dir', 'android/res', '-o', join(work, 'res.zip')]);
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const [major, minor, patch] = version.split('.').map(Number);
run(aapt2, ['link', '-o', join(work, 'unsigned.apk'), '-I', androidJar, '--manifest', 'android/AndroidManifest.xml', '--java', join(work, 'gen'),
  '--min-sdk-version', '29', '--target-sdk-version', '36', '--version-code', String(major * 10000 + minor * 100 + patch), '--version-name', version, join(work, 'res.zip')]);

run(jdk('javac'), ['--release', '17', '-classpath', androidJar, '-d', join(work, 'classes'), 'android/java/MainActivity.java', 'android/java/ReachableService.java', join(work, 'gen/io/github/harrshdesigns/lanchess/R.java')]);
const classes = readdirSync(join(work, 'classes'), { recursive: true }).filter(f => f.endsWith('.class')).map(f => join(work, 'classes', f));
java(['d8.jar', 'com.android.tools.r8.D8'], ['--release', '--min-api', '29', '--lib', androidJar, '--output', work, ...classes]);
// Added with jar, not aapt2 -A: on Windows that stores paths with backslashes, which the app cannot open.
run(jdk('jar'), ['-u', '-f', join(work, 'unsigned.apk'), '-C', work, 'classes.dex', '-C', work, 'assets']);
run(join(tools, 'zipalign.exe'), ['-f', '-p', '4', join(work, 'unsigned.apk'), join(work, 'aligned.apk')]);

const key = 'release-key/lanchess.jks';
const passFile = 'release-key/password.txt';
if (!existsSync(key)) {
  mkdirSync('release-key', { recursive: true });
  writeFileSync(passFile, randomBytes(24).toString('base64url'));
  run(jdk('keytool'), ['-genkeypair', '-keystore', key, '-alias', 'lanchess', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000',
    '-dname', 'CN=LAN Chess', '-storepass:file', passFile, '-keypass:file', passFile]);
}
const out = 'release/LanChess.apk';
java(['apksigner.jar', 'com.android.apksigner.ApkSignerTool'], ['sign', '--ks', key, '--ks-pass', `file:${resolve(passFile)}`, '--out', out, join(work, 'aligned.apk')]);
java(['apksigner.jar', 'com.android.apksigner.ApkSignerTool'], ['verify', '--verbose', out]);
rmSync(`${out}.idsig`, { force: true });
rmSync(work, { recursive: true, force: true });
console.log(`Android app ready: ${out}`);
