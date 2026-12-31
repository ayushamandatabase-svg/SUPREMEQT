import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: '25mb' }));

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const PRICE_LIST_SCHEMA = {
  type: 'object',
  properties: {
    documentTitle: { type: 'string' },
    notes: { type: 'string' },
    products: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          category: { type: 'string' },
          size: { type: 'string' },
          brand: { type: 'string' },
          code: { type: 'string' },
          mrp: { type: 'number' },
          purchaseRate: { type: 'number' },
          sellingRate: { type: 'number' },
          unit: { type: 'string' },
        },
        required: ['name', 'category', 'size', 'brand', 'code', 'mrp', 'purchaseRate', 'sellingRate', 'unit'],
      },
    },
  },
  required: ['documentTitle', 'notes', 'products'],
};

const SYSTEM_INSTRUCTION = `You are a precision data extraction engine for an Indian plumbing, pipes, fittings, water tanks, pumps, and hardware distributor (M D SALES CORPORATION, Khurja).
Extract EVERY single product row visible in the uploaded price list document or scanned image.
Rules:
1. Preserve the EXACT original product name, item code, brand, and numeric prices accurately. Do not invent or round prices.
2. Perform careful OCR if the PDF or image is scanned, angled, dense, or tabular.
3. If a table has multiple size columns or separate size rows (e.g., 20mm, 25mm, 32mm, 1/2", 3/4", 1"), emit each product+size combination as its own item row with its matching rate.
4. Map "category" to the closest category from the provided category list when clearly matching (e.g., PVC, CPVC, SWR, UPVC, Column Pipes, Agricultural Pipes, Pipe Fittings, Water Tanks, Pumps & Motors, Valves, Other Products). If a section header specifies a category, apply it to rows below it until changed.
5. For prices:
   - If only one price column is shown (e.g. List Price / MRP), put it in mrp AND sellingRate (unless labeled Dealer/Net/Purchase rate).
   - If both MRP and Dealer/Purchase/Rate are shown, place them in their exact fields. If sellingRate is not explicitly separate, copy MRP or the primary rate column into sellingRate.
   - Missing numeric fields must be 0.
6. Normalize unit concisely (PCS, NOS, BOX, MTR, METER, KG, SET, ROLL, LENGTH, PKT). Default to "PCS" if unspecified.
7. Never include table header rows, subtotal rows, or footnote text as products.
8. Return valid JSON matching the requested schema only.`;

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'md-sales-catalogue' });
});

app.post('/api/parse-price-list', async (req: Request, res: Response) => {
  try {
    const {
      base64Data,
      mimeType,
      fileName,
      categories,
      pageHint,
    } = req.body as {
      base64Data?: string;
      mimeType?: string;
      fileName?: string;
      categories?: string[];
      pageHint?: string;
    };

    if (!base64Data || typeof base64Data !== 'string') {
      res.status(400).json({ error: 'Missing file data.' });
      return;
    }

    const allowedPdfTypes = ['application/pdf'];
    const allowedImageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const normalizedMime = (mimeType || '').toLowerCase() === 'image/jpg' ? 'image/jpeg' : (mimeType || '').toLowerCase();

    if (!allowedPdfTypes.includes(normalizedMime) && !allowedImageTypes.includes(normalizedMime)) {
      res.status(400).json({ error: `Unsupported file type: ${mimeType || 'unknown'}. Upload a PDF, JPG, PNG, or WEBP file.` });
      return;
    }

    // Strip data URL prefix if present
    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const isPdf = normalizedMime === 'application/pdf';
    const categoryList = Array.isArray(categories) && categories.length > 0
      ? categories.slice(0, 40).join(', ')
      : 'PVC, CPVC, SWR, UPVC, Column Pipes, Agricultural Pipes, Pipe Fittings, Water Tanks, Pumps & Motors, Valves, Other Products';

    const promptText = [
      `Extract all product rows from this price list file (${fileName || 'uploaded file'}).`,
      pageHint ? `Chunk context: ${pageHint}` : '',
      `Available categories: ${categoryList}.`,
      'Extract every row accurately without skipping items or altering names/rates.',
    ].filter(Boolean).join('\n');

    const ai = getGeminiClient();

    const inputBlock = isPdf
      ? { type: 'document' as const, mime_type: 'application/pdf', data: cleanBase64 }
      : { type: 'image' as const, mime_type: normalizedMime, data: cleanBase64 };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: SYSTEM_INSTRUCTION,
      input: [
        inputBlock,
        { type: 'text', text: promptText },
      ],
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PRICE_LIST_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'The document parser returned an empty response. Please try a clearer scan or smaller page range.' });
      return;
    }

    let parsed: {
      documentTitle?: string;
      notes?: string;
      products?: Array<{
        name?: string;
        category?: string;
        size?: string;
        brand?: string;
        code?: string;
        mrp?: number;
        purchaseRate?: number;
        sellingRate?: number;
        unit?: string;
      }>;
    };

    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({ error: 'Could not parse structured product JSON from document. Try uploading fewer pages at a time.' });
      return;
    }

    const products = Array.isArray(parsed.products)
      ? parsed.products
          .filter((p) => p && typeof p.name === 'string' && p.name.trim().length > 0)
          .map((p) => ({
            name: String(p.name || '').trim(),
            category: String(p.category || '').trim(),
            size: String(p.size || '').trim(),
            brand: String(p.brand || '').trim(),
            code: String(p.code || '').trim(),
            mrp: Number.isFinite(Number(p.mrp)) && Number(p.mrp) >= 0 ? Number(p.mrp) : 0,
            purchaseRate: Number.isFinite(Number(p.purchaseRate)) && Number(p.purchaseRate) >= 0 ? Number(p.purchaseRate) : 0,
            sellingRate: Number.isFinite(Number(p.sellingRate)) && Number(p.sellingRate) >= 0 ? Number(p.sellingRate) : 0,
            unit: String(p.unit || 'PCS').trim().toUpperCase() || 'PCS',
          }))
      : [];

    res.json({
      documentTitle: parsed.documentTitle || fileName || 'Price List',
      notes: parsed.notes || '',
      products,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error while extracting price list.';
    const lower = message.toLowerCase();
    if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
      res.status(403).json({
        error: 'Document OCR service key is invalid or unauthorized. Please verify the API key in Settings > Secrets.',
      });
      return;
    }
    if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
      res.status(429).json({
        error: 'Document OCR quota reached. Please wait a moment and retry, or check your API plan in Settings > Secrets.',
      });
      return;
    }
    console.error('Price list parse error:', message);
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      app.get('*', (_req, res) => {
        res.status(500).send('Application build not found. Run npm run build first.');
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`M D Sales server listening on http://localhost:${PORT}`);
  });
}

startServer();
