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
const EVENT_POSTER_PROMPT = `You must decide whether the supplied image is an EVENT POSTER.

Return ONLY valid JSON with this exact shape:
{
  "isEventPoster": true or false,
  "reason": "short explanation if not a poster, otherwise null",
  "eventName": "string or null",
  "category": "string or null",
  "eventDate": "YYYY-MM-DD or null",
  "endDate": "YYYY-MM-DD or null",
  "registrationCloseDate": "YYYY-MM-DD or null",
  "startTime": "HH:MM or null",
  "endTime": "HH:MM or null",
  "venue": "string or null",
  "description": "string or null",
  "organizer": "string or null",
  "contact": "string or null",
  "expectedAttendees": number or null,
  "registrationLink": "string or null"
}

WHAT COUNTS AS AN EVENT POSTER:
- A promotional/advertising graphic for an event (poster, flyer, banner).
- Contains an event title, date, and usually some of: time, venue, organiser, description, contact, registration link.

WHAT DOES NOT COUNT:
- Project proposals, reports, meeting minutes, timetables, receipts, invoices, assignments, letters, forms, certificates, slides, or text-heavy documents without a promotional layout.
- If it is one of these, set "isEventPoster": false and set ALL other fields to null.

STRICT EXTRACTION RULES:
- Only return a value if it is EXPLICITLY PRINTED on the poster.
- NEVER invent or fill default values. If not printed, return null.
- eventDate / endDate / registrationCloseDate → YYYY-MM-DD; null if unclear.
  * If the poster shows ONE event date (e.g. "12 Dec 2026"), set eventDate = that date and endDate = the SAME date.
  * If the poster shows a RANGE (e.g. "15–17 Dec 2026", "15 Dec 2026 – 17 Dec 2026", "15 to 17 Dec 2026"), set eventDate = start date and endDate = end date.
  * If only a start date is printed and no range, set endDate = eventDate.
  * registrationCloseDate: ONLY extract if the poster explicitly states a registration closing / deadline / last day to register date (e.g. "Register by 10 Dec 2026", "Registration closes 10 Dec 2026", "Closing date: 10/12/2026", "Tarikh tutup: 10 Dis 2026"). If NOT explicitly printed, return null. Do NOT guess and do NOT use eventDate as the close date.
- startTime / endTime → 24-hour HH:MM; null if unclear.
- expectedAttendees → integer. "≈ 50" → 50. If not printed, null.
- registrationLink → only if printed. null otherwise.
- organizer → only if printed. null otherwise.
- contact → only if printed (email or phone). null otherwise.
- description → 1–2 sentence summary (max 250 chars) of the printed poster text. Do not invent details.
- reason → if isEventPoster=false, short sentence describing what the image is.

CATEGORY RULE (VERY IMPORTANT):
- The category field MUST be exactly ONE string from this fixed list:
  ["Leadership", "Award", "Career", "Academic", "Volunteer", "Cultural", "Sustainability", "Entrepreneurship", "Sport", "Donation", "Innovation"].
- Choose the SINGLE most relevant category based on the poster's title, description, and theme.
- IGNORE any category/tag printed on the poster that is NOT in the list above.
- Return ONLY ONE string, not a comma-separated list.
- If no category from the fixed list fits at all, return null.

If isEventPoster=false, ALL extraction fields must be null.`;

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

// ── Mode 2: re-extract from URL ──────────────────────────────────────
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