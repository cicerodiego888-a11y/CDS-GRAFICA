import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log("pg_dump (PostgreSQL) 19.0");
  process.exit(0);
}
const fileIndex = args.indexOf("--file");
if (fileIndex >= 0 && args[fileIndex + 1]) {
  writeFileSync(args[fileIndex + 1], "");
}
process.exit(0);
