import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local", quiet: true });
const url = process.env.DATABASE_URL;
if (!url) {
  console.log(JSON.stringify({ presente: false }));
} else {
  const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  console.log(JSON.stringify({ presente: true, banco: nome }));
}
