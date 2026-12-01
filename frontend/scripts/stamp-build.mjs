// يكتب بصمة النسخة قبل كل build: lib/build-id.generated.ts
// الواجهة تقارن بصمتها ببصمة الخادم (/app-version) لتعرف أن نسخة جديدة نُشرت.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'build-id.generated.ts');
let id = 'dev';
if (process.argv[2] !== 'dev') {
  let sha = '';
  try { sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* لا git */ }
  id = `${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)}${sha ? '-' + sha : ''}`;
}
writeFileSync(out, `// ملف مولَّد تلقائياً قبل البناء. لا تعدّله ولا ترفعه إلى git.\nexport const BUILD_ID: string = '${id}';\n`);
console.log(`build id: ${id}`);
