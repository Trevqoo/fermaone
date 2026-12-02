'use client';

import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ExternalLink, Maximize2, Minimize2, X, ZoomIn } from 'lucide-react';
import { clsx } from 'clsx';

export interface PhotoThumbProps {
  fileId: string;
  label?: string;
  caption?: string;
  meta?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function PhotoThumb({
  fileId,
  label = 'Photo',
  caption,
  meta,
  size = 'sm',
  className,
}: PhotoThumbProps) {
  const [open, setOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const src = `/api/uploads/${fileId}`;

  const dims =
    size === 'lg'
      ? 'h-16 w-16 rounded-xl'
      : size === 'md'
        ? 'h-12 w-12 rounded-xl'
        : 'h-10 w-10 rounded-lg';

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setZoomed(false);
          setOpen(true);
        }}
        title={label}
        aria-label={label}
        className={clsx(
          'group relative inline-flex items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-subtle)] shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--ring)]',
          dims,
          className,
        )}
      >
        <img
          src={src}
          alt={label}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
        />
        <span className="pointer-events-none absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
          <ZoomIn className="w-3.5 h-3.5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
        </span>
      </button>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="ferma-overlay-anim fixed inset-0 z-[70] bg-black/80 backdrop-blur-xs" />
          <Dialog.Content
            className="fixed left-1/2 top-1/2 z-[71] w-[calc(100vw-20px)] max-w-4xl max-h-[92vh] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/15 bg-[#101815] text-white shadow-2xl flex flex-col overflow-hidden focus:outline-none"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10">
              <div className="min-w-0">
                <Dialog.Title className="text-sm font-semibold truncate">
                  {caption || label}
                </Dialog.Title>
                {meta && (
                  <Dialog.Description className="text-xs text-white/65 truncate mt-0.5">
                    {meta}
                  </Dialog.Description>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  aria-label={zoomed ? 'Ajuster à l’écran' : 'Zoomer 100%'}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-medium min-h-[36px] cursor-pointer"
                >
                  {zoomed ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{zoomed ? 'Ajuster' : '100%'}</span>
                </button>
                <a
                  href={src}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-medium min-h-[36px]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Original</span>
                </a>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Fermer"
                    className="inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 h-9 w-9 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </Dialog.Close>
              </div>
            </div>

            <div className="flex-1 overflow-auto flex items-center justify-center p-3 bg-black/40">
              <img
                src={src}
                alt={caption || label}
                onClick={() => setZoomed((z) => !z)}
                className={clsx(
                  'rounded-lg transition-all cursor-zoom-in',
                  zoomed
                    ? 'max-w-none w-auto h-auto cursor-zoom-out'
                    : 'max-h-[74vh] max-w-full object-contain',
                )}
              />
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
