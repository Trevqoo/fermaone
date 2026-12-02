import fs from 'node:fs';
import path from 'node:path';

const migrationsDir = path.resolve(process.cwd(), 'src/db/migrations');
const outFile = path.resolve(process.cwd(), 'src/db/migrations-bundle.json');

const files = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

const bundle = files.map((file) => ({
  version: file,
  sql: fs.readFileSync(path.join(migrationsDir, file), 'utf8'),
}));

fs.writeFileSync(outFile, JSON.stringify(bundle), 'utf8');
console.log(`[fermaone-migrations] Bundled ${bundle.length} SQL migrations to src/db/migrations-bundle.json`);
