const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log("pg_restore (PostgreSQL) 19.0");
  process.exit(0);
}
console.error("fake pg_restore --list failure");
process.exit(1);
