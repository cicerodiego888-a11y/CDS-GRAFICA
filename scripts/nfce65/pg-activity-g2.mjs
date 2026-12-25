import pg from "pg";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const rows = await client.query(`
  select pid, state, wait_event_type, wait_event, now() - query_start as idade, left(query, 180) as query
  from pg_stat_activity
  where datname = current_database()
    and pid <> pg_backend_pid()
  order by query_start
`);
console.log(JSON.stringify(rows.rows, null, 2));
await client.end();
