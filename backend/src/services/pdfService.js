const pdfParse = require('pdf-parse');

async function extractTextFromPdfBuffer(buffer) {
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
}

module.exports = {
  extractTextFromPdfBuffer,
};
