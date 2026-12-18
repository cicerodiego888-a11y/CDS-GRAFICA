import { config } from "dotenv";
import pg from "pg";
import { resolve } from "path";

config({ path: resolve(".env.local"), quiet: true });
const url = new URL(process.env.DATABASE_URL);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const r = await pool.query(`
  SELECT current_user AS usr,
         current_database() AS db,
         has_database_privilege(current_user, current_database(), 'CREATE') AS can_create_schema,
         pg_catalog.has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_in_public
`);
console.log(JSON.stringify({
  user: r.rows[0].usr,
  db: r.rows[0].db,
  host: url.hostname,
  can_create_schema: r.rows[0].can_create_schema,
  can_create_in_public: r.rows[0].can_create_in_public,
}));
await pool.end();
