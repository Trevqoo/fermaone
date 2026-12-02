import fs from 'node:fs';
import path from 'node:path';

/**
 * Replaces symlinks inside `.next/` with real directory/file copies so
 * `@netlify/plugin-nextjs` can package standalone bundles on Windows without EPERM.
 */
function derefDir(dirPath) {
  if (!fs.existsSync(dirPath)) return 0;
  let count = 0;
  const entries = fs.readdirSync(dirPath);
  for (const name of entries) {
    const full = path.join(dirPath, name);
    let lst;
    try {
      lst = fs.lstatSync(full);
    } catch {
      continue;
    }
    if (lst.isSymbolicLink()) {
      let target;
      try {
        target = fs.realpathSync(full);
      } catch {
        fs.unlinkSync(full);
        continue;
      }
      const targetStat = fs.statSync(target);
      fs.unlinkSync(full);
      // On Netlify cloud deployments, @netlify/database (cloud Postgres) is used instead of embedded PGlite;
      // avoid duplicating ~16 MB of unused PGlite WASM/data blobs inside .next/node_modules.
      if (
        (process.env.NETLIFY === 'true' || process.env.FERMAONE_NETLIFY_BUILD === 'true') &&
        /@electric-sql[\\/]+pglite/i.test(target)
      ) {
        count += 1;
        continue;
      }
      if (targetStat.isDirectory()) {
        fs.cpSync(target, full, { recursive: true, dereference: true });
      } else {
        fs.copyFileSync(target, full);
      }
      count += 1;
    } else if (lst.isDirectory()) {
      count += derefDir(full);
    }
  }
  return count;
}

const nextDir = path.resolve(process.cwd(), '.next');
const replaced = derefDir(nextDir);
console.log(`[fermaone-netlify] Dereferenced ${replaced} symlink(s) in .next`);
