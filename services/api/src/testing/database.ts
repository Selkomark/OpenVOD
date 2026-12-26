import { promises as fs } from 'fs';
import path from 'path';
import { FileMigrationProvider, Kysely, Migrator, PostgresDialect } from 'kysely';
import pg from 'pg';
import '../db';
import type { Database } from '../db/types';

/**
 * A database for one test file: a new schema with all migrations, which is removed at the end.
 * Needs a Postgres server that may be written to, and never uses DATABASE_URL:
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres bun test
 * That is the one of the development setup. The finished build opens no port to its database.
 */
export const testDatabaseUrl = process.env.TEST_DATABASE_URL;

export async function createTestDatabase() {
  const schema = `test_${crypto.randomUUID().replaceAll('-', '')}`;
  const pool = new pg.Pool({ connectionString: testDatabaseUrl, options: `-c search_path=${schema}` });
  await pool.query(`CREATE SCHEMA ${schema}`);
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  const migrator = new Migrator({
    db,
    migrationTableSchema: schema,
    provider: new FileMigrationProvider({ fs, path, migrationFolder: path.join(import.meta.dir, '../../migrations') }),
  });
  const { error } = await migrator.migrateToLatest();
  if (error) throw error;
  return {
    db,
    pool,
    close: async () => {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await db.destroy();
    },
  };
}
