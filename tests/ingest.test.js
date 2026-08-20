const request = require('supertest');
const app = require('../src/app');
const pool = require('../src/db/pool');

// Bersihkan tabel sebelum semua test
beforeAll(async () => {
  await pool.query('DELETE FROM mentions');
});

// Tutup koneksi pool setelah semua test selesai
afterAll(async () => {
  await pool.end();
});

// ================================================
// TEST NORMALISE FUNCTIONS
// ================================================
const {
  normaliseSource,
  normaliseDate,
  normaliseEngagement,
  normaliseContent,
  normaliseTitle,
} = require('../src/utils/normalise');

describe('normaliseSource', () => {
  test('lowercase dan trim spasi', () => {
    expect(normaliseSource('The Star')).toBe('the star');
    expect(normaliseSource('TWITTER')).toBe('twitter');
    expect(normaliseSource('malaysiakini ')).toBe('malaysiakini');
  });

  test('source null -> unknown', () => {
    expect(normaliseSource(null)).toBe('unknown');
    expect(normaliseSource(undefined)).toBe('unknown');
  });
});

describe('normaliseDate', () => {
  test('ISO 8601 string', () => {
    const result = normaliseDate('2026-08-10T08:15:00Z');
    expect(result).toBeInstanceOf(Date);
    expect(result.getFullYear()).toBe(2026);
  });

  test('Unix timestamp', () => {
    const result = normaliseDate(1786435200);
    expect(result).toBeInstanceOf(Date);
  });

  test('DD/MM/YYYY format', () => {
    const result = normaliseDate('11/08/2026');
    expect(result).toBeInstanceOf(Date);
    expect(result.getFullYear()).toBe(2026);
    expect(result.getMonth()).toBe(7); // bulan 0-indexed
    expect(result.getDate()).toBe(11);
  });

  test('null -> null', () => {
    expect(normaliseDate(null)).toBeNull();
    expect(normaliseDate(undefined)).toBeNull();
  });
});

describe('normaliseEngagement', () => {
  test('string dengan koma', () => {
    expect(normaliseEngagement('1,204')).toBe(1204);
    expect(normaliseEngagement('3,402')).toBe(3402);
  });

  test('angka biasa', () => {
    expect(normaliseEngagement(412)).toBe(412);
  });

  test('null -> 0', () => {
    expect(normaliseEngagement(null)).toBe(0);
  });
});

describe('normaliseContent', () => {
  test('hapus HTML tag', () => {
    const result = normaliseContent('<p>Hello world</p>');
    expect(result).toBe('Hello world');
  });

  test('hapus script tag berbahaya', () => {
    const result = normaliseContent('<p>Safe</p><script>alert(1)</script>');
    expect(result).toBe('Safe');
  });

  test('null -> null', () => {
    expect(normaliseContent(null)).toBeNull();
  });
});

describe('normaliseTitle', () => {
  test('string kosong -> null', () => {
    expect(normaliseTitle('')).toBeNull();
    expect(normaliseTitle('   ')).toBeNull();
  });

  test('null -> null', () => {
    expect(normaliseTitle(null)).toBeNull();
  });

  test('trim whitespace', () => {
    expect(normaliseTitle('  Hello  ')).toBe('Hello');
  });
});

// ================================================
// TEST BULK INGEST ENDPOINT
// ================================================
describe('POST /internal/mentions/bulk', () => {
  test('berhasil insert records baru', async () => {
    const records = [
      {
        external_id: 'test-001',
        source: 'Test Source',
        title: 'Test Title',
        content: '<p>Test content</p>',
        url: 'https://example.com/test-001',
        author: 'Test Author',
        published_at: '2026-08-01T00:00:00Z',
        engagement: 100,
      },
    ];

    const res = await request(app)
      .post('/internal/mentions/bulk')
      .send(records);

    expect(res.status).toBe(200);
    expect(res.body.summary.inserted).toBe(1);
    expect(res.body.summary.updated).toBe(0);
    expect(res.body.summary.skipped).toBe(0);
  });

  test('idempotent — post sama dua kali tidak buat duplikat', async () => {
    const records = [
      {
        external_id: 'test-002',
        source: 'Test Source',
        title: 'Idempotent Test',
        content: 'Content here',
        url: 'https://example.com/test-002',
        author: null,
        published_at: '2026-08-02T00:00:00Z',
        engagement: 50,
      },
    ];

    // Post pertama
    const res1 = await request(app)
      .post('/internal/mentions/bulk')
      .send(records);
    expect(res1.body.summary.inserted).toBe(1);

    // Post kedua — harus update bukan insert
    const res2 = await request(app)
      .post('/internal/mentions/bulk')
      .send(records);
    expect(res2.body.summary.inserted).toBe(0);
    expect(res2.body.summary.updated).toBe(1);
  });

  test('body bukan array -> 400', async () => {
    const res = await request(app)
      .post('/internal/mentions/bulk')
      .send({external_id: 'test-003'});

    expect(res.status).toBe(400);
  });

  test('array kosong -> 400', async () => {
    const res = await request(app).post('/internal/mentions/bulk').send([]);

    expect(res.status).toBe(400);
  });

  test('record tanpa external_id -> skipped', async () => {
    const records = [
      {
        source: 'Test Source',
        title: 'No ID',
        content: 'Content',
        url: 'https://example.com/no-id',
        published_at: '2026-08-01T00:00:00Z',
        engagement: 10,
      },
    ];

    const res = await request(app)
      .post('/internal/mentions/bulk')
      .send(records);

    expect(res.status).toBe(200);
    expect(res.body.summary.skipped).toBe(1);
    expect(res.body.summary.errors.length).toBe(1);
  });
});

// ================================================
// TEST SEARCH ENDPOINT
// ================================================
describe('GET /mentions', () => {
  test('return data dengan pagination', async () => {
    const res = await request(app).get('/mentions');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('pagination');
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  test('filter by source', async () => {
    const res = await request(app).get('/mentions?source=test+source');

    expect(res.status).toBe(200);
    res.body.data.forEach((item) => {
      expect(item.source).toBe('test source');
    });
  });
});

// ================================================
// TEST STATS ENDPOINT
// ================================================
describe('GET /mentions/stats', () => {
  test('group_by=source return label dan count', async () => {
    const res = await request(app).get('/mentions/stats?group_by=source');

    expect(res.status).toBe(200);
    expect(res.body.group_by).toBe('source');
    expect(Array.isArray(res.body.data)).toBe(true);
    res.body.data.forEach((item) => {
      expect(item).toHaveProperty('label');
      expect(item).toHaveProperty('count');
      expect(typeof item.count).toBe('number');
    });
  });

  test('group_by=day return label dan count', async () => {
    const res = await request(app).get('/mentions/stats?group_by=day');

    expect(res.status).toBe(200);
    expect(res.body.group_by).toBe('day');
  });

  test('group_by invalid -> 400', async () => {
    const res = await request(app).get('/mentions/stats?group_by=invalid');
    expect(res.status).toBe(400);
  });

  test('tanpa group_by -> 400', async () => {
    const res = await request(app).get('/mentions/stats');
    expect(res.status).toBe(400);
  });
});
