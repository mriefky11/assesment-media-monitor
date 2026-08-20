const pool = require('../db/pool');
const {normaliseMention} = require('../utils/normalise');

async function bulkIngest(records) {
  const results = {
    inserted: 0,
    updated: 0,
    skipped: 0,
    errors: [],
  };

  for (const raw of records) {
    // Validasi: external_id wajib ada
    if (!raw.external_id) {
      results.skipped++;
      results.errors.push({record: raw, reason: 'missing external_id'});
      continue;
    }

    try {
      const mention = normaliseMention(raw);

      // INSERT ... ON CONFLICT DO UPDATE
      // Inilah kunci idempotency:
      // - Kalau external_id belum ada -> INSERT baru
      // - Kalau external_id sudah ada -> UPDATE data yang ada
      // - Posting file yang sama 2x tidak akan buat duplikat
      const query = `
        INSERT INTO mentions (
          external_id,
          source,
          title,
          content,
          url,
          author,
          published_at,
          engagement,
          updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
        ON CONFLICT (external_id)
        DO UPDATE SET
          source       = EXCLUDED.source,
          title        = EXCLUDED.title,
          content      = EXCLUDED.content,
          url          = EXCLUDED.url,
          author       = EXCLUDED.author,
          published_at = EXCLUDED.published_at,
          engagement   = EXCLUDED.engagement,
          updated_at   = NOW()
        RETURNING id, (xmax = 0) AS is_inserted
      `;

      const values = [
        mention.external_id,
        mention.source,
        mention.title,
        mention.content,
        mention.url,
        mention.author,
        mention.published_at,
        mention.engagement,
      ];

      const {rows} = await pool.query(query, values);

      // xmax = 0 artinya row baru (inserted)
      // xmax != 0 artinya row lama (updated)
      if (rows[0].is_inserted) {
        results.inserted++;
      } else {
        results.updated++;
      }
    } catch (err) {
      results.skipped++;
      results.errors.push({external_id: raw.external_id, reason: err.message});
    }
  }

  return results;
}

module.exports = {bulkIngest};
