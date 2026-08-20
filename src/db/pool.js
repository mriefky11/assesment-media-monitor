const {Pool} = require('pg');
require('dotenv').config();

// Pool = kumpulan koneksi ke database
// Supaya tidak perlu buka-tutup koneksi setiap request
const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

// Test koneksi saat pertama kali dijalankan
pool.on('connect', () => {
  console.log('Connected to PostgreSQL');
});

pool.on('error', (err) => {
  console.error('PostgreSQL error:', err.message);
});

module.exports = pool;
