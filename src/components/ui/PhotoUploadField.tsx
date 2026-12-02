'use client';

import React, { useRef, useState } from 'react';
import { Camera, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { PhotoThumb } from '@/components/ui/PhotoLightbox';
import { compressImageToWebp, formatByteSize } from '@/lib/media/compress-image';
import { useFerma } from '@/components/providers/FermaProvider';

export function PhotoUploadField({
  value,
  onChange,
  label,
  uploadingLabel,
  attachedLabel,
  removeLabel,
  required = false,
  disabled = false,
}: {
  value: string | null;
  onChange: (fileId: string | null) => void;
  label: string;
  uploadingLabel: string;
  attachedLabel: string;
  removeLabel: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const { locale } = useFerma();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [stage, setStage] = useState<'idle' | 'compressing' | 'uploading'>('idle');
  const [compressionNote, setCompressionNote] = useState('');
  const [error, setError] = useState('');

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    setError('');
    setCompressionNote('');
    setStage('compressing');

    try {
      const result = await compressImageToWebp(rawFile, { maxSide: 1280, webpQuality: 0.82 });
      if (result.compressed) {
        const fmt = result.outputMime === 'image/webp' ? 'WebP' : 'JPEG';
        setCompressionNote(
          `${formatByteSize(result.originalBytes, locale)} → ${formatByteSize(result.finalBytes, locale)} (${fmt})`,
        );
      } else {
        setCompressionNote(formatByteSize(result.finalBytes, locale));
      }

      setStage('uploading');
      const form = new FormData();
      form.append('file', result.file);
      const res = await fetch('/api/uploads', {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(String(data.message || (locale === 'fr' ? 'Erreur d’envoi' : 'Upload error')));
        return;
      }
      onChange(String(data.id));
    } catch {
      setError(locale === 'fr' ? 'Erreur réseau' : 'Network error');
    } finally {
      setStage('idle');
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  const busy = stage !== 'idle';
  const busyText =
    stage === 'compressing'
      ? locale === 'fr'
        ? 'Optimisation WebP…'
        : 'Optimizing WebP…'
      : uploadingLabel;

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-[var(--text-primary)]">
        {label}
        {required && <span className="text-[var(--status-danger)] ml-1">*</span>}
      </label>

      {value ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <PhotoThumb fileId={value} label={attachedLabel} size="md" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--status-success-text)] truncate">
                {attachedLabel}
              </p>
              {compressionNote && (
                <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1 mt-0.5">
                  <Sparkles className="w-3 h-3 text-[var(--brand-primary)] shrink-0" />
                  <span>{compressionNote}</span>
                </p>
              )}
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setCompressionNote('');
              onChange(null);
            }}
          >
            <Trash2 className="w-3.5 h-3.5" /> {removeLabel}
          </Button>
        </div>
      ) : (
        <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 min-h-[48px] text-sm font-medium text-[var(--brand-forest)] cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors">
          <Camera className="w-4 h-4 shrink-0" />
          <span>{busy ? busyText : label}</span>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            disabled={disabled || busy}
            onChange={(e) => void handleFileSelect(e)}
            className="sr-only"
          />
        </label>
      )}

      {error && <p className="text-xs text-[var(--status-danger-text)]">{error}</p>}
    </div>
  );
}
