const pdfParse = require('pdf-parse');

async function extractTextFromPdfBuffer(buffer) {
  try {
    const data = await pdfParse(buffer);
    // Preserve line breaks so headings and bullet points can be parsed cleanly
    const text = (data.text || '')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return {
      text,
      numPages: data.numpages || 1,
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
