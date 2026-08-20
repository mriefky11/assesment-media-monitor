const express = require('express');
const router = express.Router();
const pool = require('../db/pool');

// GET /mentions
// Query params:
// - q: keyword search di title dan content
// - source: filter by source
// - from: tanggal mulai (YYYY-MM-DD)
// - to: tanggal akhir (YYYY-MM-DD)
// - page: halaman (default 1)
// - limit: jumlah per halaman (default 20, max 100)
router.get('/', async (req, res) => {
  try {
    const {q, source, from, to, page = 1, limit = 20} = req.query;

    // Validasi pagination
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    // Bangun query secara dinamis
    const conditions = [];
    const values = [];
    let paramIndex = 1;

    // Filter keyword — pakai Full Text Search PostgreSQL
    if (q) {
      conditions.push(`
        to_tsvector('english', COALESCE(title, '') || ' ' || COALESCE(content, ''))
        @@ plainto_tsquery('english', $${paramIndex})
      `);
      values.push(q);
      paramIndex++;
    }

    // Filter source
    if (source) {
      conditions.push(`source = $${paramIndex}`);
      values.push(source.trim().toLowerCase());
      paramIndex++;
    }

    // Filter dari tanggal
    if (from) {
      conditions.push(`published_at >= $${paramIndex}`);
      values.push(new Date(from));
      paramIndex++;
    }

    // Filter sampai tanggal
    if (to) {
      conditions.push(`published_at <= $${paramIndex}`);
      values.push(new Date(to));
      paramIndex++;
    }

    const whereClause =
      conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    // Query utama
    // Sort by published_at DESC, lalu id DESC sebagai tiebreaker
    // Ini stable sort: urutan selalu sama kalau data sama
    const dataQuery = `
      SELECT
        id,
        external_id,
        source,
        title,
        content,
        url,
        author,
        published_at,
        engagement,
        created_at,
        updated_at
      FROM mentions
      ${whereClause}
      ORDER BY published_at DESC NULLS LAST, id DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;
    values.push(limitNum, offset);

    // Query untuk total count (pagination)
    const countQuery = `
      SELECT COUNT(*) as total
      FROM mentions
      ${whereClause}
    `;
    // Count query pakai values tanpa limit dan offset
    const countValues = values.slice(0, -2);

    const [dataResult, countResult] = await Promise.all([
      pool.query(dataQuery, values),
      pool.query(countQuery, countValues),
    ]);

    const total = parseInt(countResult.rows[0].total, 10);
    const totalPages = Math.ceil(total / limitNum);

    res.json({
      data: dataResult.rows,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        total_pages: totalPages,
        has_next: pageNum < totalPages,
        has_prev: pageNum > 1,
      },
    });
  } catch (err) {
    console.error('GET /mentions error:', err.message);
    res.status(500).json({error: 'Internal server error'});
  }
});

module.exports = router;
