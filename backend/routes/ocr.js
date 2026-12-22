// backend/routes/ocr.js
import express from 'express';
import multer from 'multer';
import { GoogleGenerativeAI } from '@google/generative-ai';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
    ),
  ]);
}

async function tryModel(modelName, content) {
  const model = genAI.getGenerativeModel({ model: modelName });
  const t0 = Date.now();
  console.log(`[OCR] ⏳ trying ${modelName}...`);
  const result = await withTimeout(model.generateContent(content), 60000, `${modelName} request`);
  console.log(`[OCR] ✅ ${modelName} responded in ${Date.now() - t0}ms`);
  return result;
}

async function callGeminiWithRetry(content) {
  let lastError;
  for (const modelName of MODELS) {
    const maxRetries = 2;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await tryModel(modelName, content);
      } catch (err) {
        lastError = err;
        const msg = err.message || '';
        const isRetryable =
          msg.includes('503') || msg.includes('500') || msg.includes('429') || msg.includes('timed out');
        if (!isRetryable) throw err;
        if (attempt === maxRetries - 1) break;
        const delay = Math.pow(2, attempt) * 1000 + Math.random() * 500;
        console.log(`[OCR] ⚠️ ${modelName} attempt ${attempt + 1} failed, retry in ${Math.round(delay)}ms`);
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }
  throw lastError;
}

// ── Prompt 1: Approval Letter ────────────────────────────────────────
const APPROVAL_PROMPT = `Extract these fields from this approval letter. Return ONLY valid JSON:
{
  "clubName": "string or null",
  "eventName": "string or null",
  "eventDate": "YYYY-MM-DD or null",
  "eventTime": "string or null",
  "venue": "string or null",
  "attendees": number or null,
  "signatory": "string or null",
  "eventPurpose": "string or null",
  "approvalStatus": "string or null"
}

Rules:
- LANGUAGE: Detect the language of the letter.
  - If English, DO NOT translate anything.
  - If Malay, translate text field values to English (including clubName and eventName).
  - DO NOT translate person names (signatory).
- eventTime: "HH:MM – HH:MM" (24-hour, en dash) or "Whole Day".
- eventPurpose: short 1–2 sentence English summary (max ~150 chars).
- signatory: person who signed on behalf of the club (ignore "FOR OFFICE USE ONLY" / "APPROVED BY").
- approvalStatus: ALWAYS English. Normalise Malay: DILULUSKAN/DILULUS/LULUS → APPROVED, MENUNGGU/BELUM DILULUSKAN → PENDING, DITOLAK/GAGAL → REJECTED. null if none.
- Use null when a field is not present. Do not invent values.`;

// ── Prompt 2: Event Poster ───────────────────────────────────────────
// ── Prompt 2: Event Poster ───────────────────────────────────────────
const EVENT_POSTER_PROMPT = `Extract these fields from this event poster. Return ONLY valid JSON:
{
  "eventName": "string or null",
  "category": "string or null",
  "eventDate": "YYYY-MM-DD or null",
  "startTime": "HH:MM or null",
  "endTime": "HH:MM or null",
  "venue": "string or null",
  "description": "string or null",
  "organizer": "string or null",
  "contact": "string or null",
  "expectedAttendees": number or null,
  "registrationLink": "string or null"
}

Rules:
- LANGUAGE: Detect the language of the poster. If Malay, translate values to English. If English, return as-is.
- eventDate: convert any date format (e.g. "12 Dec 2026", "12/12/2026") to YYYY-MM-DD. null if unclear.
- startTime / endTime: 24-hour HH:MM (e.g. "09:00", "12:00"). If poster says "9:00 AM – 12:00 PM", return startTime "09:00", endTime "12:00". null if unclear.
- venue: venue/location name only (no full address). e.g. "Seminar Hall, SUB".
- category: if the poster prints categories/tags, return them as one string separated by commas (e.g. "Workshop, Talk, Competition"). If NOT printed, INFER 1–3 short categories from the event title/description (e.g. "AI in Industry" + talk/workshop → "Technology, Talk, Workshop"). Do not leave it empty if you can infer.
- description: 1–2 sentence English summary of the event from the poster text (max ~250 chars). Strip filler like "Describe your event here...".
- organizer: club/organizer name printed on poster.
- contact: email or phone printed on the poster. null if none.
- expectedAttendees: integer. If poster says "≈ 50" or "= 50", return 50. null if none.
- registrationLink: full URL printed on the poster (e.g. "https://forms.gle/abc123xyz"). If no URL is printed but there is a QR code, return null.
- Use null when a field is not present. Do not invent values except for category inference.`;

function parseExtracted(result) {
  const raw = result.response.text().trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(raw);
}

function getPrompt(mode) {
  if (mode === 'event-poster') return EVENT_POSTER_PROMPT;
  return APPROVAL_PROMPT;
}

// ── Mode 1: upload file ──────────────────────────────────────────────
router.post('/api/ocr', upload.single('file'), async (req, res) => {
  const t0 = Date.now();
  console.log(`[OCR] ▶ upload request: ${req.file?.size ?? 0}B ${req.file?.mimetype}`);
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.includes(req.file.mimetype)) {
      return res.status(400).json({ error: `Unsupported: ${req.file.mimetype}` });
    }

    const base64 = req.file.buffer.toString('base64');
    const prompt = getPrompt(req.body?.mode);

    const result = await callGeminiWithRetry([
      { inlineData: { mimeType: req.file.mimetype, data: base64 } },
      { text: prompt },
    ]);

    const extracted = parseExtracted(result);
    console.log(`[OCR] ✅ upload success in ${Date.now() - t0}ms`);
    res.json(extracted);
  } catch (err) {
    console.error(`[OCR] ❌ upload error after ${Date.now() - t0}ms:`, err.message);
    res.status(500).json({ error: err.message || 'OCR failed' });
  }
});

// ── Mode 2: re-extract from URL (approval letter OR event poster) ────
router.post('/api/ocr-from-url', async (req, res) => {
  const t0 = Date.now();
  const { url, mode } = req.body || {};
  console.log(`[OCR-URL] ▶ url=${url} mode=${mode || 'approval-letter'}`);

  try {
    if (!url) return res.status(400).json({ error: 'url is required' });

    const fileRes = await fetch(url);
    if (!fileRes.ok) {
      return res.status(400).json({ error: `Failed to download file: ${fileRes.status}` });
    }
    const contentType = fileRes.headers.get('content-type') || 'application/pdf';
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.some(t => contentType.includes(t))) {
      return res.status(400).json({ error: `Unsupported content-type: ${contentType}` });
    }

    const buf = Buffer.from(await fileRes.arrayBuffer());
    console.log(`[OCR-URL] downloaded ${buf.length}B, type=${contentType}`);

    const base64 = buf.toString('base64');
    const prompt = getPrompt(mode);

    const result = await callGeminiWithRetry([
      { inlineData: { mimeType: contentType, data: base64 } },
      { text: prompt },
    ]);

    const extracted = parseExtracted(result);
    console.log(`[OCR-URL] ✅ success in ${Date.now() - t0}ms`);
    res.json(extracted);
  } catch (err) {
    console.error(`[OCR-URL] ❌ error after ${Date.now() - t0}ms:`, err.message);
    res.status(500).json({ error: err.message || 'OCR failed' });
  }
});

export default router;