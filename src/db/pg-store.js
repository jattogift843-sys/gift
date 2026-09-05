import { asc, eq, sql as raw } from 'drizzle-orm';
import { orm } from './client.js';
import { tables } from './schema.js';

/**
 * Postgres-backed document store. Same method names as the legacy JSON
 * `Collection` (`all`, `find`, `findById`, `insert`, `update`, `updateWhere`,
 * `remove`, `count`) so the service layer changes are limited to adding
 * `await`.
 *
 * `find` / `findOne` / `count(predicate)` / `updateWhere` still take a JS
 * predicate function — they load the collection and filter in memory. That is
 * fine at this app's data volume; hot paths get real WHERE clauses in a later
 * pass.
 */

const nowISO = () => new Date().toISOString();

class Collection {
  constructor(name) {
    this.name = name;
    this.table = tables[name];
  }

  async all() {
    return orm.select().from(this.table).orderBy(asc(this.table.seq));
  }

  async find(predicate) {
    const rows = await this.all();
    return predicate ? rows.filter(predicate) : rows;
  }

  async findOne(predicate) {
    const rows = await this.all();
    return rows.find(predicate) ?? null;
  }

  async findById(id) {
    if (id == null) return null;
    const rows = await orm.select().from(this.table).where(eq(this.table.id, id)).limit(1);
    return rows[0] ?? null;
  }

  async insert(doc) {
    const row = { ...doc };
    if (this.table.createdAt && row.createdAt === undefined) row.createdAt = nowISO();
    const [inserted] = await orm.insert(this.table).values(row).returning();
    return inserted;
  }

  async update(id, patch) {
    const data = { ...patch };
    delete data.seq;
    if (this.table.updatedAt) data.updatedAt = nowISO();
    if (Object.keys(data).length === 0) return this.findById(id);
    const [updated] = await orm.update(this.table).set(data).where(eq(this.table.id, id)).returning();
    return updated ?? null;
  }

  /** Apply `mutate(row)` (which returns the full next row) to every match. */
  async updateWhere(predicate, mutate) {
    const rows = (await this.all()).filter(predicate);
    for (const row of rows) {
      const next = { ...mutate(row) };
      delete next.seq;
      delete next.id;
      await this.update(row.id, next);
    }
    return rows.length;
  }

  async remove(id) {
    const res = await orm
      .delete(this.table)
      .where(eq(this.table.id, id))
      .returning({ id: this.table.id });
    return res.length > 0;
  }

  async count(predicate) {
    if (!predicate) {
      const [row] = await orm.select({ n: raw`count(*)::int` }).from(this.table);
      return row?.n ?? 0;
    }
    return (await this.find(predicate)).length;
  }
}

export const db = Object.fromEntries(
  Object.keys(tables).map((name) => [name, new Collection(name)]),
);

export { orm };
