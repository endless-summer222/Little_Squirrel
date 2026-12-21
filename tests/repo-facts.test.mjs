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
  assert.ok(existsSync(join(root, apk)), `缺少发布包 ${apk}`);
  assert.ok(statSync(join(root, apk)).size > 0);
  const checksumFile = `${apk}.sha256`;
  assert.ok(existsSync(join(root, checksumFile)), `缺少校验文件 ${checksumFile}`);
  const expected = read(checksumFile).match(/\b[0-9a-f]{64}\b/i)?.[0]?.toLowerCase();
  assert.ok(expected, 'SHA-256 文件需包含 64 位十六进制摘要');
  const actual = createHash('sha256').update(readFileSync(join(root, apk))).digest('hex');
  assert.equal(actual, expected);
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
  for (const file of ['pixels.ts', 'selection.ts', 'limits.ts', 'transform.ts', 'perfectPixel.ts', 'frames.ts', 'spritesheet.ts']) {
    const text = read(`src/core/${file}`);
    assert.equal(/\b(document|window|HTMLElement|HTMLCanvasElement)\b/.test(text), false, file);
  }
});
