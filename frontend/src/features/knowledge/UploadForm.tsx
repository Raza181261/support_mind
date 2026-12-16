'use client';

import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useAppDispatch } from '@/store/hooks';
import { ACCEPTED_EXTENSIONS, validateFile } from './files';
import { uploadSource } from './knowledgeSlice';

export function UploadForm() {
  const dispatch = useAppDispatch();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0] ?? null;
    setFile(chosen);
    setError(chosen ? validateFile(chosen) : null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    const problem = validateFile(file);
    if (problem) {
      setError(problem);
      return;
    }

    setError(null);
    setUploading(true);
    try {
      await dispatch(uploadSource(file)).unwrap();
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
    } catch (err) {
      setError((err as Error).message || 'Upload failed'); // the file stays selected, so the admin can retry
    } finally {
      setUploading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="mb-1 font-semibold">Add a document</h2>
      <p className="mb-3 text-sm text-slate-600">
        TXT, MD, PDF or DOCX, up to 10 MB. Scanned PDFs without a text layer cannot be read yet.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="document-file" className="mb-1 block text-sm font-medium text-slate-700">
            Document file
          </label>
          <input
            id="document-file"
            ref={inputRef}
            type="file"
            accept={ACCEPTED_EXTENSIONS.join(',')}
            onChange={onChange}
            className="text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={!file || uploading || validateFile(file) !== null}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Upload document
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </form>
  );
}