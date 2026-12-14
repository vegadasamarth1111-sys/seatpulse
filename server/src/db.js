import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let database = null;
let transactionDepth = 0;

export function getDb() {
  if (database) return database;

  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  database = new DatabaseSync(config.dbPath);
  database.exec('PRAGMA journal_mode = WAL');
  database.exec('PRAGMA synchronous = NORMAL');
  database.exec('PRAGMA foreign_keys = ON');
  database.exec('PRAGMA busy_timeout = 5000');
  return database;
}

export function migrate() {
  const db = getDb();
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schema);
  return db;
}

/**
 * Run synchronous work inside a write transaction. Nested calls reuse the
 * outer transaction, which keeps service functions composable.
 *
 * BEGIN IMMEDIATE takes the write lock up front. Combined with synchronous
 * SQLite calls, this is what prevents two requests from claiming a seat.
 */
export function transaction(fn) {
  if (transactionDepth > 0) return fn();
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  transactionDepth += 1;
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // The transaction may already be rolled back by SQLite.
    }
    throw error;
  } finally {
    transactionDepth -= 1;
  }
}

export function closeDb() {
  if (database) {
    database.close();
    database = null;
  }
}

export function isUniqueConstraintError(error) {
  return Boolean(error && /UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE/i.test(String(error.message)));
}
