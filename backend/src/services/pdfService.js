const pdfParse = require('pdf-parse');
const { getGeminiClient, generateWithTimeout } = require('../config/gemini');

function cleanPageText(raw) {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function extractTextWithGeminiOcr(buffer, maxPagesHint = 10) {
  const client = getGeminiClient();
  if (!client || !buffer || buffer.length > 18 * 1024 * 1024) return null;
  try {
    const base64Pdf = buffer.toString('base64');
    const response = await generateWithTimeout({
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: base64Pdf,
              },
            },
            {
              text: `Extract ALL readable text from this scanned PDF (up to ${maxPagesHint} pages) preserving headings, unit numbers, subject codes, topic lists, textbooks, reference books, and URLs. Return plain text only.`,
            },
          ],
        },
      ],
      timeoutMs: 28000,
    });
    const ocrText = cleanPageText(response.text || '');
    return ocrText.length >= 20 ? ocrText : null;
  } catch (err) {
    console.warn('Gemini PDF OCR fallback failed:', err.message);
    return null;
  }
}

async function extractTextFromPdfBuffer(buffer, { allowOcr = true } = {}) {
  try {
    const pages = [];
    let pageCounter = 0;

    const data = await pdfParse(buffer, {
      pagerender: async (pageData) => {
        pageCounter += 1;
        const textContent = await pageData.getTextContent();
        let lastY;
        let line = '';
        const lines = [];
        for (const item of textContent.items || []) {
          const y = item.transform ? item.transform[5] : undefined;
          if (lastY === y || lastY === undefined) {
            line += item.str;
          } else {
            lines.push(line);
            line = item.str;
          }
          lastY = y;
        }
        if (line) lines.push(line);
        const pageText = cleanPageText(lines.join('\n'));
        pages.push({ pageNumber: pageCounter, text: pageText });
        return pageText;
      },
    });

    let text = cleanPageText(data.text || pages.map((p) => p.text).join('\n\n'));
    const numPages = data.numpages || pages.length || 1;
    const avgCharsPerPage = text.length / Math.max(1, numPages);
    const isScanned = avgCharsPerPage < 40;
    let extractionMethod = 'pdf-text';

    if (isScanned && allowOcr) {
      const ocrText = await extractTextWithGeminiOcr(buffer, numPages);
      if (ocrText) {
        text = ocrText;
        extractionMethod = 'ocr-gemini';
        if (pages.length === 0) {
          pages.push({ pageNumber: 1, text: ocrText });
        }
      }
    }

    return {
      text,
      numPages,
      pages,
      isScanned,
      extractionMethod,
    };
  } catch {
    const err = new Error('Could not parse this PDF file. Please upload a valid, non-corrupted PDF.');
    err.statusCode = 400;
    throw err;
  }
}

module.exports = {
  extractTextFromPdfBuffer,
};
