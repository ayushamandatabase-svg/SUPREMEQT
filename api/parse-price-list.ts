import { GoogleGenAI } from '@google/genai';

interface ApiRequest {
  method?: string;
  body?: {
    base64Data?: string;
    mimeType?: string;
    fileName?: string;
    categories?: string[];
    pageHint?: string;
  } | string;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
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

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured in Vercel Project Environment Variables.',
      });
      return;
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const { base64Data, mimeType, fileName, categories, pageHint } = body;

    if (!base64Data || typeof base64Data !== 'string') {
      res.status(400).json({ error: 'Missing file data.' });
      return;
    }

    const allowedPdfTypes = ['application/pdf'];
    const allowedImageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const normalizedMime =
      (mimeType || '').toLowerCase() === 'image/jpg' ? 'image/jpeg' : (mimeType || '').toLowerCase();

    if (!allowedPdfTypes.includes(normalizedMime) && !allowedImageTypes.includes(normalizedMime)) {
      res.status(400).json({
        error: `Unsupported file type: ${mimeType || 'unknown'}. Upload a PDF, JPG, PNG, or WEBP file.`,
      });
      return;
    }

    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const isPdf = normalizedMime === 'application/pdf';
    const categoryList =
      Array.isArray(categories) && categories.length > 0
        ? categories.slice(0, 40).join(', ')
        : 'PVC, CPVC, SWR, UPVC, Column Pipes, Agricultural Pipes, Pipe Fittings, Water Tanks, Pumps & Motors, Valves, Other Products';

    const promptText = [
      `Extract all product rows from this price list file (${fileName || 'uploaded file'}).`,
      pageHint ? `Chunk context: ${pageHint}` : '',
      `Available categories: ${categoryList}.`,
      'Extract every row accurately without skipping items or altering names/rates.',
    ]
      .filter(Boolean)
      .join('\n');

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const inputBlock = isPdf
      ? { type: 'document' as const, mime_type: 'application/pdf', data: cleanBase64 }
      : { type: 'image' as const, mime_type: normalizedMime, data: cleanBase64 };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: SYSTEM_INSTRUCTION,
      input: [inputBlock, { type: 'text', text: promptText }],
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PRICE_LIST_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({
        error: 'The document parser returned an empty response. Please try a clearer scan or smaller page range.',
      });
      return;
    }

    const parsed = JSON.parse(rawText) as {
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
            purchaseRate:
              Number.isFinite(Number(p.purchaseRate)) && Number(p.purchaseRate) >= 0 ? Number(p.purchaseRate) : 0,
            sellingRate:
              Number.isFinite(Number(p.sellingRate)) && Number(p.sellingRate) >= 0 ? Number(p.sellingRate) : 0,
            unit: String(p.unit || 'PCS').trim().toUpperCase() || 'PCS',
          }))
      : [];

    res.status(200).json({
      documentTitle: parsed.documentTitle || fileName || 'Price List',
      notes: parsed.notes || '',
      products,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error while extracting price list.';
    const lower = message.toLowerCase();
    if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
      res.status(403).json({
        error: 'Document OCR service key is invalid or unauthorized. Please check GEMINI_API_KEY in Vercel Environment Variables.',
      });
      return;
    }
    if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
      res.status(429).json({
        error: 'Document OCR quota reached. Please wait a moment and retry.',
      });
      return;
    }
    console.error('Vercel price list parse error:', message);
    res.status(500).json({ error: message });
  }
}
