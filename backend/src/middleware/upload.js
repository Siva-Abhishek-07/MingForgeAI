const multer = require('multer');

const storage = multer.memoryStorage();

function createPdfUpload(maxSizeMb = 50) {
  const uploader = multer({
    storage,
    limits: {
      fileSize: maxSizeMb * 1024 * 1024,
    },
    fileFilter: (req, file, cb) => {
      req.uploadMaxMb = maxSizeMb;
      if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
        cb(null, true);
      } else {
        cb(new Error('Only PDF files (.pdf) are allowed.'));
      }
    },
  });
  return uploader;
}

const uploadSyllabusPdf = createPdfUpload(50);
const uploadMaterialPdf = createPdfUpload(200);
const uploadPdf = uploadMaterialPdf;

module.exports = {
  createPdfUpload,
  uploadPdf,
  uploadSyllabusPdf,
  uploadMaterialPdf,
};
