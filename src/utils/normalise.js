const striptags = require('striptags');

// Normalise nama source
// "TWITTER" / "twitter" / "Twitter" -> "twitter"
// "malaysiakini " (ada spasi) -> "malaysiakini"
function normaliseSource(source) {
  if (!source) return 'unknown';
  return source.trim().toLowerCase();
}

// Parse berbagai format tanggal jadi Date object
// Format yang ada di data:
// - ISO 8601: "2026-08-10T08:15:00Z"
// - Dengan timezone: "2026-08-11T14:02:33+08:00"
// - Tanpa T: "2026-08-10 08:20:00"
// - Unix timestamp: 1786435200
// - DD/MM/YYYY: "11/08/2026"
// - null
function normaliseDate(raw) {
  if (!raw) return null;

  // Unix timestamp (angka)
  if (typeof raw === 'number') {
    return new Date(raw * 1000);
  }

  // DD/MM/YYYY
  if (typeof raw === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(raw)) {
    const [day, month, year] = raw.split('/');
    return new Date(`${year}-${month}-${day}T00:00:00Z`);
  }

  // Semua format lain (ISO, dengan spasi, dengan timezone)
  const parsed = new Date(raw);
  if (isNaN(parsed.getTime())) return null;
  return parsed;
}

// Parse engagement jadi integer
// "1,204" -> 1204
// "3,402" -> 3402
// 412 -> 412
// null -> 0
function normaliseEngagement(raw) {
  if (!raw) return 0;
  if (typeof raw === 'number') return Math.floor(raw);
  // Hapus koma, lalu parse
  const cleaned = String(raw).replace(/,/g, '');
  const parsed = parseInt(cleaned, 10);
  return isNaN(parsed) ? 0 : parsed;
}

// Bersihkan HTML dari content
// "<p>Hello</p><script>alert(1)</script>" -> "Hello"
function normaliseContent(raw) {
  if (!raw) return null;

  // Hapus tag script dan style beserta isinya terlebih dahulu
  // sebelum striptags dijalankan
  let cleaned = raw
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');

  // Baru hapus semua tag HTML lainnya
  cleaned = striptags(cleaned);

  return (
    cleaned
      .replace(/&nbsp;/g, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim() || null
  );
}

// Normalise title
// null -> null
// "" (string kosong) -> null
function normaliseTitle(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}

// Fungsi utama: normalise satu record
function normaliseMention(raw) {
  return {
    external_id: raw.external_id,
    source: normaliseSource(raw.source),
    title: normaliseTitle(raw.title),
    content: normaliseContent(raw.content),
    url: raw.url || null,
    author: raw.author || null,
    published_at: normaliseDate(raw.published_at),
    engagement: normaliseEngagement(raw.engagement),
  };
}

module.exports = {
  normaliseMention,
  normaliseSource,
  normaliseDate,
  normaliseEngagement,
  normaliseContent,
  normaliseTitle,
};
