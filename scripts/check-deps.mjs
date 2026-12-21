import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const runtimeLicenses = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'MPL-2.0', '0BSD']);
let failed = false;

for (const kind of ['dependencies', 'devDependencies']) {
  for (const name of Object.keys(pkg[kind] ?? {}).sort()) {
    const manifestPath = join(root, 'node_modules', name, 'package.json');
    if (!existsSync(manifestPath)) {
      console.error(`MISSING  ${kind} ${name}`);
      failed = true;
      continue;
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const license = typeof manifest.license === 'string' ? manifest.license : 'UNKNOWN';
    console.log(`${kind.padEnd(16)} ${name.padEnd(28)} ${(manifest.version ?? '?').padEnd(10)} ${license}`);
    if (kind === 'dependencies' && !runtimeLicenses.has(license)) {
      console.error(`LICENSE  ${name}: ${license}`);
      failed = true;
    }
  }
}

const noticesPath = join(root, 'THIRD_PARTY_NOTICES.md');
const notices = existsSync(noticesPath) ? readFileSync(noticesPath, 'utf8') : '';
if (!notices.includes('Perfect Pixel') || !notices.includes('MIT License')) {
  console.error('NOTICE   第三方许可声明缺少 Perfect Pixel / MIT License');
  failed = true;
}
if (!existsSync(join(root, 'src/core/perfectPixel.ts'))) {
  console.error('NOTICE   声明引用的 src/core/perfectPixel.ts 不存在');
  failed = true;
}
if (!existsSync(join(root, 'LICENSE')) || !readFileSync(join(root, 'LICENSE'), 'utf8').includes('MIT License')) {
  console.error('LICENSE  项目 LICENSE 缺失或不是 MIT');
  failed = true;
}

if (failed) process.exitCode = 1;
else console.log('\n依赖安装、运行时许可证 allowlist、第三方声明引用：通过');
