const { Pool } = require('pg');
let pool;
function query(text, params) {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true }, max: 5 });
  }
  return pool.query(text, params);
}
module.exports = { query };
