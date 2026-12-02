import "dotenv/config";
import postgres from "postgres";

if (process.env.NODE_ENV === "production") throw new Error("Reset in Produktion verboten.");
const sql = postgres(process.env.DATABASE_URL!, { onnotice: () => {} });
await sql.unsafe("drop schema if exists public cascade; create schema public;");
await sql.end();
console.log("Datenbank geleert.");
