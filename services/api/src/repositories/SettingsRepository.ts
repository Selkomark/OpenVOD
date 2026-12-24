import type { Kysely } from 'kysely';
import type { Database } from '../db/types';

export class SettingsRepository {
  constructor(private readonly db: Kysely<Database>) {}

  /** Undefined when it was never set */
  async get(name: string): Promise<unknown> {
    const row = await this.db.selectFrom('settings').select('value').where('name', '=', name).executeTakeFirst();
    return row?.value;
  }

  async set(name: string, value: unknown) {
    const change = { value: JSON.stringify(value), updated_at: new Date() };
    await this.db.insertInto('settings').values({ name, ...change }).onConflict(on => on.column('name').doUpdateSet(change)).execute();
  }
}
