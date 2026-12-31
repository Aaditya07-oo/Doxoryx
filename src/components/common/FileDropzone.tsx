import React, { useRef, useState } from 'react';
import { AlertCircle, FileUp, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { MAX_FILE_SIZE_MB } from '../../data/tools';
import { validateFileHeader } from '../../lib/pdf/pdfEngine';
import { generateSamplePdfFile } from '../../lib/pdf/samplePdf';

interface FileDropzoneProps {
  acceptedTypes?: string[];
  acceptLabel?: string;
  multiple?: boolean;
  onFilesSelected: (files: File[]) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  showSampleButton?: boolean;
  buttonLabel?: string;
}

export const FileDropzone: React.FC<FileDropzoneProps> = ({
  acceptedTypes = ['application/pdf', '.pdf'],
  acceptLabel = 'PDF files',
  multiple = false,
  onFilesSelected,
  title,
  subtitle,
  compact = false,
  showSampleButton = true,
  buttonLabel = 'Browse Files',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);

  const acceptAttr = acceptedTypes.join(',');
  const supportsPdf = acceptedTypes.some((t) => t.includes('pdf'));

  const processList = async (list: FileList | File[]) => {
    setError(null);
    const arr = Array.from(list);
    if (arr.length === 0) return;

    const toCheck = multiple ? arr : [arr[0]];
    setValidating(true);
    const validFiles: File[] = [];
    const errors: string[] = [];

    for (const file of toCheck) {
      const check = await validateFileHeader(file, acceptedTypes);
      if (check.valid) {
        validFiles.push(file);
      } else if (check.error) {
        errors.push(check.error);
      }
    }
    setValidating(false);

    if (errors.length > 0) {
      setError(errors[0]);
    }
    if (validFiles.length > 0) {
      onFilesSelected(validFiles);
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget === e.target) setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      void processList(e.dataTransfer.files);
    }
  };

  const handleSampleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setError(null);
    setLoadingSample(true);
    try {
      const sample = await generateSamplePdfFile();
      onFilesSelected([sample]);
    } catch {
      setError('Could not generate the sample PDF. Please try again.');
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="w-full">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative group rounded-2xl border-2 border-dashed transition-all duration-200 select-none text-center focus:outline-none focus:ring-4 focus:ring-blue-500/20 ${
          isDragging
            ? 'border-blue-600 bg-blue-50/70 scale-[1.01] shadow-lg shadow-blue-500/10'
            : 'border-slate-300 bg-white hover:border-blue-400 hover:bg-blue-50/20 card-shadow'
        } ${compact ? 'px-5 py-7' : 'px-6 py-10 sm:px-10 sm:py-12'}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={acceptAttr}
          multiple={multiple}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void processList(e.target.files);
            }
          }}
        />

        <div className="flex flex-col items-center">
          <div
            className={`mb-4 flex items-center justify-center rounded-2xl transition-all duration-200 ${
              isDragging
                ? 'bg-blue-600 text-white scale-110 shadow-md shadow-blue-600/25'
                : 'bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white group-hover:shadow-md group-hover:shadow-blue-600/20'
            } ${compact ? 'h-12 w-12' : 'h-16 w-16'}`}
          >
            {isDragging ? (
              <FileUp className={compact ? 'h-6 w-6' : 'h-8 w-8'} />
            ) : (
              <Upload className={compact ? 'h-5 w-5' : 'h-7 w-7'} />
            )}
          </div>

          <p
            className={`font-semibold text-slate-900 ${
              compact ? 'text-base' : 'text-lg sm:text-xl'
            }`}
          >
            {isDragging
              ? 'Release to open your file'
              : title ||
                (multiple
                  ? `Drag & drop ${acceptLabel} here`
                  : `Drag & drop your ${acceptLabel} here`)}
          </p>

          <p className="mt-1.5 text-sm text-slate-500 max-w-md">
            {subtitle ||
              `Supports ${acceptLabel} up to ${MAX_FILE_SIZE_MB} MB each. Magic-byte verified & processed locally.`}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={validating}
              onClick={(e) => {
                e.stopPropagation();
                inputRef.current?.click();
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-600/25 transition hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60"
            >
              <Upload className="h-4 w-4" />
              {validating ? 'Validating...' : buttonLabel}
            </button>

            {showSampleButton && supportsPdf && (
              <button
                type="button"
                disabled={loadingSample}
                onClick={handleSampleClick}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4 text-violet-600" />
                {loadingSample ? 'Creating sample...' : 'Try with Sample PDF'}
              </button>
            )}
          </div>

          <div className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 border border-slate-200/80">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Processed locally in your browser — files never leave your device</span>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
