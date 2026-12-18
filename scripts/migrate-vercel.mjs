import {readdir,readFile} from 'node:fs/promises';
import {openDatabase} from '../server/libsql.js';

const client=openDatabase(process.env);
try {
  await client.execute('CREATE TABLE IF NOT EXISTS momty_schema_migrations (name TEXT PRIMARY KEY)');
  const migrations=(await readdir(new URL('../drizzle/',import.meta.url))).filter(name=>name.endsWith('.sql')).sort();
  for (const name of migrations) {
    const transaction=await client.transaction('write');
    try {
      const exists=await transaction.execute({sql:'SELECT 1 FROM momty_schema_migrations WHERE name=?',args:[name]});
      if (!exists.rows.length) {
        const sql=await readFile(new URL('../drizzle/'+name,import.meta.url),'utf8');
        for (const statement of sql.split('--> statement-breakpoint')) await transaction.execute(statement.trim());
        await transaction.execute({sql:'INSERT INTO momty_schema_migrations(name) VALUES(?)',args:[name]});
      }
      await transaction.commit();
      console.log(name);
    } catch (error) {
      await transaction.rollback();
      throw error;
    } finally {
      transaction.close();
    }
  }
} finally {
  client.close();
}
