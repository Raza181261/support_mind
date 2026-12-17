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
    <form
      onSubmit={onSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="mb-5 flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="size-5"
          >
            <path
              d="M13.5 3.75H7A2.25 2.25 0 0 0 4.75 6v12A2.25 2.25 0 0 0 7 20.25h10A2.25 2.25 0 0 0 19.25 18V9.5L13.5 3.75Z"
              stroke="currentColor"
              strokeLinejoin="round"
              strokeWidth="1.7"
            />
            <path
              d="M13.25 4v5.75H19M12 12v5m-2.5-2.5L12 12l2.5 2.5"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.7"
            />
          </svg>
        </span>
        <div>
          <h2 className="font-semibold tracking-tight text-slate-900">
            Add a document
          </h2>
          <p className="mt-1 text-sm leading-5 text-slate-600">
            TXT, MD, PDF or DOCX, up to 10 MB. Scanned PDFs without a text layer
            cannot be read yet.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
        <label
          htmlFor="document-file"
          className="mb-2 block text-sm font-semibold text-slate-700"
        >
          Document file
        </label>
        <input
          id="document-file"
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS.join(',')}
          onChange={onChange}
          className="block w-full cursor-pointer text-sm text-slate-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-white file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-teal-800 file:shadow-sm file:ring-1 file:ring-slate-200 transition hover:file:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
        />
        <p
          aria-live="polite"
          className={`mt-3 truncate text-xs ${
            file ? 'font-medium text-teal-800' : 'text-slate-500'
          }`}
        >
          {file ? `Selected: ${file.name}` : 'No document selected'}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          Your document will be indexed for AI-powered answers.
        </p>
        <button
          type="submit"
          disabled={!file || uploading || validateFile(file) !== null}
          className="h-11 cursor-pointer rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-900 active:bg-teal-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Upload document
        </button>
      </div>
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
    </form>
  );
}