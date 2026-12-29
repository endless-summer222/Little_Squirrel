import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), 'utf8');

test('发布事实：package.json、Android versionName 与 APK 文件版本一致', () => {
  const pkg = JSON.parse(read('package.json'));
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.version);
  assert.ok(match, 'package.json version 需为 x.y.z');
  const [, major, minor] = match;
  const versionName = `${major}.${minor}`;
  const gradle = read('android/app/build.gradle');
  const androidVersionName = /versionName\s+"([^"]+)"/.exec(gradle)?.[1];
  const versionCode = Number(/versionCode\s+(\d+)/.exec(gradle)?.[1]);
  assert.equal(androidVersionName, versionName);
  assert.ok(Number.isInteger(versionCode) && versionCode > 0);

  const apk = `apk/LittleSquirrel-${versionName}.apk`;
  assert.ok(
    existsSync(join(root, apk)),
    `缺少发布包 ${apk}；按 docs/release-${versionName}.md 的发版步骤打包并生成 .sha256 后重跑`,
  );
  assert.ok(statSync(join(root, apk)).size > 0);
  const checksumFile = `${apk}.sha256`;
  assert.ok(existsSync(join(root, checksumFile)), `缺少校验文件 ${checksumFile}`);
  const expected = read(checksumFile).match(/\b[0-9a-f]{64}\b/i)?.[0]?.toLowerCase();
  assert.ok(expected, 'SHA-256 文件需包含 64 位十六进制摘要');
  const actual = createHash('sha256').update(readFileSync(join(root, apk))).digest('hex');
  assert.equal(actual, expected);
});

test('版本号：package.json、Android、设置页与文档一致', () => {
  const pkg = JSON.parse(read('package.json'));
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.version);
  assert.ok(match, 'package.json version 需为 x.y.z');
  const version = `${match[1]}.${match[2]}`;
  const gradle = read('android/app/build.gradle');
  const versionCode = Number(/versionCode\s+(\d+)/.exec(gradle)?.[1]);
  assert.equal(/versionName\s+"([^"]+)"/.exec(gradle)?.[1], version);

  // 设置页显示的版本来自统一常量，不写死
  const appVersion = /APP_VERSION\s*=\s*'([^']+)'/.exec(read('src/core/version.ts'))?.[1];
  assert.equal(appVersion, version, 'src/core/version.ts 的 APP_VERSION 需与 package.json 一致');
  const settings = read('src/screens/SettingsScreen.tsx');
  assert.match(settings, /\{APP_VERSION\}/, '设置页需引用 APP_VERSION');
  assert.doesNotMatch(
    settings,
    /<span className="muted">\d+\.\d+<\/span>/,
    '设置页不应写死版本号',
  );

  // 文档里的当前版本与 versionCode
  const v = version.replace('.', '\\.');
  const readme = read('README.md');
  assert.match(readme, new RegExp('badge/Version-' + v + '-'), 'README 徽章需为当前版本');
  assert.match(
    readme,
    new RegExp('\\*\\*当前版本：`' + v + '`（versionCode ' + versionCode + '，Android）\\*\\*'),
    'README 需写当前版本与 versionCode',
  );
  const readmeEn = read('README.en.md');
  assert.match(readmeEn, new RegExp('badge/Version-' + v + '-'), 'README.en 徽章需为当前版本');
  assert.match(
    readmeEn,
    new RegExp('\\*\\*Current version: `' + v + '` \\(versionCode ' + versionCode + ', Android\\)\\*\\*'),
    'README.en 需写当前版本与 versionCode',
  );

  const doc = read('项目文档.md');
  assert.match(
    doc,
    new RegExp('源码版本：' + v + '（versionCode ' + versionCode + '）'),
    '项目文档需写源码版本与 versionCode',
  );

  const notes = `docs/release-${version}.md`;
  assert.ok(existsSync(join(root, notes)), `缺少发布说明 ${notes}`);
  const notesText = read(notes);
  assert.match(
    notesText,
    new RegExp('^# Little Squirrel ' + v + ' 发布说明', 'm'),
    '发布说明标题需为当前版本',
  );
  assert.match(
    notesText,
    new RegExp('版本号：' + v + '（versionCode ' + versionCode + '）'),
    '发布说明需写版本号与 versionCode',
  );
});

test('应用标识：Capacitor 与 Android Gradle 使用同一个包名', () => {
  const config = read('capacitor.config.ts');
  const appId = /appId:\s*['"]([^'"]+)['"]/.exec(config)?.[1];
  assert.equal(appId, 'com.icanfly.pixeluv');
  const gradle = read('android/app/build.gradle');
  assert.equal(/namespace\s*=\s*"([^"]+)"/.exec(gradle)?.[1], appId);
  assert.equal(/applicationId\s+"([^"]+)"/.exec(gradle)?.[1], appId);
});

test('法律声明：第三方许可文件、项目 LICENSE 与被引用的源码存在', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.license, 'MIT');
  assert.match(read('LICENSE'), /MIT License/);
  const notices = read('THIRD_PARTY_NOTICES.md');
  assert.match(notices, /Perfect Pixel/);
  assert.match(notices, /src\/core\/perfectPixel\.ts/);
  assert.ok(existsSync(join(root, 'src/core/perfectPixel.ts')));
  assert.match(notices, /MIT License/);
});

test('源码边界：核心像素算法模块不触碰 DOM', () => {
  for (const file of ['pixels.ts', 'selection.ts', 'limits.ts', 'transform.ts', 'perfectPixel.ts', 'frames.ts', 'spritesheet.ts', 'trash.ts', 'crop.ts']) {
    const text = read(`src/core/${file}`);
    assert.equal(/\b(document|window|HTMLElement|HTMLCanvasElement)\b/.test(text), false, file);
  }
});
