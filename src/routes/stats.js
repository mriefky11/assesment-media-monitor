const express = require('express');
const router = express.Router();
const pool = require('../db/pool');

// GET /mentions/stats?group_by=source
// GET /mentions/stats?group_by=day
router.get('/', async (req, res) => {
  try {
    const {group_by} = req.query;

    // Validasi group_by — hanya boleh 'source' atau 'day'
    if (!group_by || !['source', 'day'].includes(group_by)) {
      return res.status(400).json({
        error: 'group_by parameter is required and must be "source" or "day"',
      });
    }

    let query;

    if (group_by === 'source') {
      // Hitung jumlah artikel per source
      query = `
        SELECT
          source AS label,
          COUNT(*) AS count
        FROM mentions
        GROUP BY source
        ORDER BY count DESC
      `;
    } else {
      // Hitung jumlah artikel per hari
      // DATE() mengambil bagian tanggal saja dari TIMESTAMPTZ
      // NULLS LAST supaya artikel tanpa tanggal tidak error
      query = `
        SELECT
          TO_CHAR(published_at, 'YYYY-MM-DD') AS label,
          COUNT(*) AS count
        FROM mentions
        WHERE published_at IS NOT NULL
        GROUP BY label
        ORDER BY label ASC
      `;
    }

    const {rows} = await pool.query(query);

    // Parse count jadi integer
    // PostgreSQL mengembalikan COUNT sebagai string
    const data = rows.map((row) => ({
      label: row.label,
      count: parseInt(row.count, 10),
    }));

    res.json({
      group_by,
      data,
    });
  } catch (err) {
    console.error('GET /mentions/stats error:', err.message);
    res.status(500).json({error: 'Internal server error'});
  }
});

module.exports = router;
