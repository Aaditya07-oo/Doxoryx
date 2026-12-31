import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatBytes, friendlyPdfError } from '../../lib/pdf/pdfEngine';
import {
  inspectPdfMetadata,
  protectPdf,
  removePdfMetadata,
  unlockPdf,
} from '../../lib/pdf/securityService';
import { PdfMetadataInfo, ProcessedResult, ToolId } from '../../types/pdf';
import { FileDropzone } from '../common/FileDropzone';
import { ProcessingOverlay } from '../common/ProcessingOverlay';
import { ResultCard } from '../common/ResultCard';

interface SecurityToolsProps {
  toolId: ToolId;
  initialFile?: File;
  onOpenInEditor: (file: File) => void;
}

export const SecurityTools: React.FC<SecurityToolsProps> = ({
  toolId,
  initialFile,
  onOpenInEditor,
}) => {
  const [file, setFile] = useState<File | null>(initialFile || null);

  // Protect options
  const [userPassword, setUserPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [algorithm, setAlgorithm] = useState<'AES-256' | 'AES-128'>('AES-256');
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(false);
  const [allowModifying, setAllowModifying] = useState(false);
  const [allowAnnotating, setAllowAnnotating] = useState(false);
  const [allowFillingForms, setAllowFillingForms] = useState(true);

  // Unlock options
  const [unlockPw, setUnlockPw] = useState('');
  const [authorized, setAuthorized] = useState(false);

  // Metadata inspection
  const [metaInfo, setMetaInfo] = useState<PdfMetadataInfo | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(false);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessedResult | null>(null);

  useEffect(() => {
    if (toolId !== 'remove-metadata' || !file) return;
    let cancelled = false;
    setLoadingMeta(true);
    setMetaInfo(null);
    setError(null);
    inspectPdfMetadata(file)
      .then((info) => {
        if (!cancelled) setMetaInfo(info);
      })
      .catch((err) => {
        if (!cancelled) setError(friendlyPdfError(err));
      })
      .finally(() => {
        if (!cancelled) setLoadingMeta(false);
      });
    return () => {
      cancelled = true;
    };
  }, [toolId, file]);

  const reset = () => {
    setFile(null);
    setUserPassword('');
    setConfirmPassword('');
    setOwnerPassword('');
    setUnlockPw('');
    setAuthorized(false);
    setMetaInfo(null);
    setResult(null);
    setError(null);
  };

  const passwordsMismatch =
    confirmPassword.length > 0 && confirmPassword !== userPassword;
  const ownerPasswordTooShort =
    ownerPassword.trim().length > 0 && ownerPassword.trim().length < 4;
  const aes128NonLatin1 =
    algorithm === 'AES-128' &&
    (/[^\x00-\xFF]/.test(userPassword) || /[^\x00-\xFF]/.test(ownerPassword.trim()));
  const canEncrypt =
    userPassword.length >= 4 &&
    confirmPassword === userPassword &&
    !ownerPasswordTooShort &&
    !aes128NonLatin1;

  const pwStrength = (() => {
    const p = userPassword;
    let score = 0;
    if (p.length >= 6) score++;
    if (p.length >= 10) score++;
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++;
    if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) score++;
    return score;
  })();

  if (result) {
    return (
      <ResultCard result={result} onReset={reset} onOpenInEditor={onOpenInEditor} />
    );
  }
  if (processing) {
    return <ProcessingOverlay progress={progress} statusLabel={statusLabel} />;
  }
  if (!file) {
    return <FileDropzone acceptLabel="PDF file" onFilesSelected={(fs) => setFile(fs[0])} />;
  }

  const metaRows: { label: string; value?: string }[] = metaInfo
    ? [
        { label: 'Title', value: metaInfo.title },
        { label: 'Author', value: metaInfo.author },
        { label: 'Subject', value: metaInfo.subject },
        { label: 'Keywords', value: metaInfo.keywords },
        { label: 'Creator App', value: metaInfo.creator },
        { label: 'Producer Engine', value: metaInfo.producer },
        { label: 'Creation Date', value: metaInfo.creationDate },
        { label: 'Modified Date', value: metaInfo.modificationDate },
        {
          label: 'XMP XML Stream',
          value: metaInfo.hasXmpMetadata ? 'Present (will be scrubbed)' : undefined,
        },
      ]
    : [];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 card-shadow space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate max-w-md">{file.name}</p>
          <p className="text-xs text-slate-500 font-mono">{formatBytes(file.size)}</p>
        </div>
        <button
          type="button"
          onClick={reset}
          className="text-xs font-semibold text-slate-500 hover:text-slate-900 underline"
        >
          Change PDF
        </button>
      </div>

      {/* PROTECT PDF */}
      {toolId === 'protect-pdf' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
                Open (User) Password *
              </label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  value={userPassword}
                  onChange={(e) => setUserPassword(e.target.value)}
                  placeholder="Enter a strong passphrase"
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 pr-10 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {userPassword && (
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex flex-1 gap-1">
                    {[1, 2, 3, 4].map((seg) => (
                      <div
                        key={seg}
                        className={`h-1.5 flex-1 rounded-full ${
                          pwStrength >= seg
                            ? pwStrength >= 3
                              ? 'bg-emerald-500'
                              : pwStrength === 2
                              ? 'bg-amber-500'
                              : 'bg-red-500'
                            : 'bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {['Weak', 'Fair', 'Good', 'Strong'][Math.max(0, pwStrength - 1)]}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
                Confirm Open Password *
              </label>
              <input
                type={showPw ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter open password"
                className={`w-full rounded-xl border px-4 py-2.5 text-sm focus:outline-none focus:ring-2 ${
                  passwordsMismatch
                    ? 'border-red-300 focus:border-red-500 focus:ring-red-500/20'
                    : 'border-slate-200 focus:border-blue-500 focus:ring-blue-500/20'
                }`}
              />
              {passwordsMismatch && (
                <p className="mt-1 text-xs font-medium text-red-600">
                  Passwords do not match.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
                Owner Password (optional)
              </label>
              <input
                type={showPw ? 'text' : 'password'}
                value={ownerPassword}
                onChange={(e) => setOwnerPassword(e.target.value)}
                placeholder="Defaults to user password"
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              {ownerPasswordTooShort && (
                <p className="mt-1 text-xs font-medium text-red-600">
                  Owner password must be at least 4 characters.
                </p>
              )}
            </div>
          </div>

          {aes128NonLatin1 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                AES-128 only supports Latin-1 characters in passwords. Switch to{' '}
                <strong>AES-256</strong> for Unicode passphrases.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
                Encryption Algorithm
              </label>
              <select
                value={algorithm}
                onChange={(e) => setAlgorithm(e.target.value as 'AES-256' | 'AES-128')}
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium"
              >
                <option value="AES-256">AES-256 (ISO 32000-2 Recommended)</option>
                <option value="AES-128">AES-128 (Legacy Viewer Compatibility)</option>
              </select>
            </div>
            <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3.5 text-xs text-indigo-900 flex items-start gap-2">
              <Lock className="h-4 w-4 shrink-0 text-indigo-600 mt-0.5" />
              <span>
                Long multi-word passphrases are strongly recommended because PDF encryption handlers allow offline verification.
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 mb-3">
              Reader Permissions
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-slate-700">
              {[
                { label: 'Allow printing', val: allowPrinting, set: setAllowPrinting },
                { label: 'Allow copying text & images', val: allowCopying, set: setAllowCopying },
                { label: 'Allow modifying content', val: allowModifying, set: setAllowModifying },
                { label: 'Allow adding annotations', val: allowAnnotating, set: setAllowAnnotating },
                { label: 'Allow filling form fields', val: allowFillingForms, set: setAllowFillingForms },
              ].map((perm) => (
                <label key={perm.label} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={perm.val}
                    onChange={(e) => perm.set(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>{perm.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* UNLOCK PDF */}
      {toolId === 'unlock-pdf' && (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs sm:text-sm text-amber-900">
            <ShieldAlert className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
            <span>
              Use this tool strictly for PDFs you own or have explicit permission to modify.
              Enter the open password if required, or leave blank to clear owner-only print/copy restrictions.
            </span>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
              Document Password (leave blank if restrictions-only)
            </label>
            <input
              type="password"
              value={unlockPw}
              onChange={(e) => setUnlockPw(e.target.value)}
              placeholder="Enter authorized password..."
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer rounded-xl border border-slate-200 p-3.5 bg-slate-50/60">
            <input
              type="checkbox"
              checked={authorized}
              onChange={(e) => setAuthorized(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <span>
              I confirm that I am the owner or authorized to remove password protection from this PDF.
            </span>
          </label>
        </div>
      )}

      {/* REMOVE METADATA INSPECTOR */}
      {toolId === 'remove-metadata' && (
        <div className="space-y-4">
          {loadingMeta ? (
            <div className="flex items-center justify-center py-8 gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              Inspecting PDF metadata dictionary &amp; XMP stream...
            </div>
          ) : metaInfo ? (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Detected Metadata Fields
                </span>
                <span className="text-xs font-mono text-slate-500">
                  PDF {metaInfo.pdfVersion || '1.x'} · {metaInfo.pageCount} pages
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {metaRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-4 py-2.5 text-xs sm:text-sm"
                  >
                    <span className="font-semibold text-slate-600">{row.label}</span>
                    <span
                      className={`font-mono truncate max-w-md ${
                        row.value ? 'text-slate-900' : 'text-slate-300 italic'
                      }`}
                    >
                      {row.value || 'Empty / not set'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-800">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            All populated Info dictionary properties and embedded XMP XML streams will be permanently wiped on export.
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex justify-end">
        {toolId === 'protect-pdf' && (
          <button
            type="button"
            disabled={!canEncrypt}
            onClick={async () => {
              setError(null);
              setProcessing(true);
              setProgress(12);
              setStatusLabel('Encrypting PDF...');
              try {
                const res = await protectPdf(
                  file,
                  {
                    userPassword,
                    ownerPassword,
                    algorithm,
                    allowPrinting,
                    allowCopying,
                    allowModifying,
                    allowAnnotating,
                    allowFillingForms,
                  },
                  (p, l) => {
                    setProgress(p);
                    setStatusLabel(l);
                  }
                );
                setResult(res);
              } catch (err) {
                setError(friendlyPdfError(err));
              } finally {
                setProcessing(false);
              }
            }}
            className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Encrypt with {algorithm}
          </button>
        )}

        {toolId === 'unlock-pdf' && (
          <button
            type="button"
            disabled={!authorized}
            onClick={async () => {
              setError(null);
              setProcessing(true);
              setProgress(12);
              setStatusLabel('Decrypting PDF...');
              try {
                const res = await unlockPdf(file, unlockPw, (p, l) => {
                  setProgress(p);
                  setStatusLabel(l);
                });
                setResult(res);
              } catch (err) {
                setError(friendlyPdfError(err));
              } finally {
                setProcessing(false);
              }
            }}
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Unlock PDF
          </button>
        )}

        {toolId === 'remove-metadata' && (
          <button
            type="button"
            disabled={loadingMeta || !metaInfo || Boolean(error)}
            onClick={async () => {
              setError(null);
              setProcessing(true);
              setProgress(12);
              setStatusLabel('Removing metadata...');
              try {
                const { result: res } = await removePdfMetadata(file, (p, l) => {
                  setProgress(p);
                  setStatusLabel(l);
                });
                setResult(res);
              } catch (err) {
                setError(friendlyPdfError(err));
              } finally {
                setProcessing(false);
              }
            }}
            className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Scrub All Metadata &amp; Download
          </button>
        )}
      </div>
    </div>
  );
};
