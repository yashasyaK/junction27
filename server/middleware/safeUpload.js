import multer from 'multer';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const SAFE_UPLOAD_MIME_TYPES = new Set([
  ...IMAGE_MIME_TYPES,
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export function memoryUpload({
  allowedMimeTypes = SAFE_UPLOAD_MIME_TYPES,
  fields = 0,
  unsupportedMessage = 'Unsupported file type. Upload a JPG, PNG, WEBP, CSV, or XLSX file.',
} = {}) {
  const parser = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields, parts: fields + 1 },
    fileFilter: (_req, file, callback) => {
      if (!allowedMimeTypes.has(file.mimetype)) {
        const error = new Error(unsupportedMessage);
        error.status = 415;
        callback(error);
        return;
      }
      callback(null, true);
    },
  });

  return (req, res, next) => {
    parser.single('file')(req, res, (error) => {
      if (!error) return next();
      if (error instanceof multer.MulterError) {
        const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        return res.status(status).json({
          error: status === 413 ? 'File exceeds the 5MB upload limit.' : 'Upload must contain one file and only the allowed form fields.',
        });
      }
      return res.status(error.status || 400).json({ error: error.message });
    });
  };
}

export function validateFileSignature(file) {
  const { buffer, mimetype } = file;
  let valid = false;

  if (mimetype === 'image/jpeg') {
    valid = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  } else if (mimetype === 'image/png') {
    valid = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  } else if (mimetype === 'image/webp') {
    valid = buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  } else if (mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    valid = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  } else if (mimetype === 'text/csv') {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      valid = text.length > 0 && !text.includes('\u0000');
    } catch {
      valid = false;
    }
  }

  if (!valid) {
    const error = new Error('File content does not match its allowed file type.');
    error.status = 415;
    throw error;
  }
}
