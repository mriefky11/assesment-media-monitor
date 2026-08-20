const express = require('express');
const app = express();
require('dotenv').config();

const {bulkIngest} = require('./ingest/bulk');
const mentionsRouter = require('./routes/mentions');
const statsRouter = require('./routes/stats');

// Middleware untuk parse JSON body
app.use(express.json({limit: '10mb'}));

// Health check — untuk cek apakah server jalan
app.get('/health', (req, res) => {
  res.json({status: 'ok', timestamp: new Date().toISOString()});
});

// POST /internal/mentions/bulk
// Terima array mentions, normalise, simpan ke database
app.post('/internal/mentions/bulk', async (req, res) => {
  try {
    const records = req.body;

    // Validasi: body harus array
    if (!Array.isArray(records)) {
      return res.status(400).json({
        error: 'Request body must be an array of mentions',
      });
    }

    // Validasi: array tidak boleh kosong
    if (records.length === 0) {
      return res.status(400).json({
        error: 'Array must not be empty',
      });
    }

    const results = await bulkIngest(records);

    res.status(200).json({
      message: 'Bulk ingest completed',
      summary: results,
    });
  } catch (err) {
    console.error('POST /internal/mentions/bulk error:', err.message);
    res.status(500).json({error: 'Internal server error'});
  }
});

// GET /mentions — search dan filter
app.use('/mentions', mentionsRouter);

// GET /mentions/stats — statistik
// Harus didaftarkan SEBELUM /mentions supaya tidak bentrok
app.use('/mentions/stats', statsRouter);

// Handle route yang tidak ditemukan
app.use((req, res) => {
  res.status(404).json({error: `Route ${req.method} ${req.path} not found`});
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.message);
  res.status(500).json({error: 'Internal server error'});
});

module.exports = app;

// Jalankan server hanya kalau file ini dijalankan langsung
// Bukan saat di-require oleh test
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}
