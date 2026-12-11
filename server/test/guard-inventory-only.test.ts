import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', 'src');
const ALLOWED = [join('db', 'inventory.repo.ts')];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'migrations' ? [] : sourceFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

const files = sourceFiles(SRC).map((path) => ({ path: relative(SRC, path), text: readFileSync(path, 'utf8') }));

describe('Code rules checked by scanning the source', () => {
  it('only inventory.repo.ts writes offers.reserved, offers.sold or reservations.status', () => {
    const writesStock = /UPDATE\s+offers\b[^;`]*\b(reserved|sold)\b\s*=|UPDATE\s+reservations\b[^;`]*\bstatus\s*=/is;
    const offenders = files.filter((file) => !ALLOWED.includes(file.path) && writesStock.test(file.text)).map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  it('the scan really does catch a violation (so the check above means something)', () => {
    const writesStock = /UPDATE\s+offers\b[^;`]*\b(reserved|sold)\b\s*=|UPDATE\s+reservations\b[^;`]*\bstatus\s*=/is;
    expect(writesStock.test('UPDATE offers SET reserved = reserved + 1')).toBe(true);
    expect(writesStock.test(`UPDATE reservations SET status = 'x'`)).toBe(true);
    expect(writesStock.test('SELECT reserved FROM offers')).toBe(false);
  });

  it('inventory.repo.ts is the file that has this SQL', () => {
    const repo = files.find((file) => file.path === join('db', 'inventory.repo.ts'));
    expect(repo?.text).toMatch(/UPDATE offers/);
  });

  it('SQL never reads the database clock', () => {
    const dbClock = /\b(now\s*\(\s*\)|current_timestamp|current_date|clock_timestamp|statement_timestamp|transaction_timestamp|localtimestamp)\b/i;
    const offenders = files.filter((file) => dbClock.test(file.text.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, ''))).map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  it('migrations do not use the database clock either', () => {
    const dir = join(SRC, 'db', 'migrations');
    for (const name of readdirSync(dir)) {
      const sql = readFileSync(join(dir, name), 'utf8').replace(/--.*$/gm, '');
      expect(sql, name).not.toMatch(/\b(now\s*\(\s*\)|current_timestamp|current_date|clock_timestamp|localtimestamp)\b/i);
    }
  });
});
