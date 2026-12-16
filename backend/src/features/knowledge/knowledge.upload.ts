import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { env } from '../../config/env';
import { AppError } from '../../shared/errors/AppError';

// Files are held in memory (max 10 MB) and go straight into the database
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadBytes, files: 1 },
}).single('file');

export function handleUpload(req: Request, res: Response, next: NextFunction) {
  upload(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') return next(new AppError(413, 'File is too large (maximum 10 MB).'));
      if (error.code === 'LIMIT_UNEXPECTED_FILE') {
        return next(new AppError(400, 'Send the file in a form field named "file".'));
      }
      return next(new AppError(400, 'Invalid upload.'));
    }
    next(error);
  });
}