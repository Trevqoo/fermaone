import React from 'react';

interface LogoProps {
  compact?: boolean;
  lightText?: boolean;
  responsiveSize?: boolean;
  className?: string;
}

export function FermaOneLogo({
  compact = false,
  lightText = false,
  responsiveSize = false,
  className = '',
}: LogoProps) {
  return (
    <span className={`inline-flex items-center ${responsiveSize ? 'gap-1.5 sm:gap-2.5' : 'gap-2.5'} select-none ${className}`}>
      <svg
        viewBox="0 0 48 48"
        className={`${responsiveSize ? 'h-8 w-8 sm:h-9 sm:w-9' : 'h-9 w-9'} shrink-0`}
        aria-hidden="true"
        fill="none"
      >
        <rect width="48" height="48" rx="12" fill="#174B3A" />
        <path
          d="M15 35V14.5C15 13.6716 15.6716 13 16.5 13H32.5C33.3284 13 34 13.6716 34 14.5V16.5C34 17.3284 33.3284 18 32.5 18H20.5V22.5H28.5C29.3284 22.5 30 23.1716 30 24V26C30 26.8284 29.3284 27.5 28.5 27.5H20.5V35C20.5 35.8284 19.8284 36.5 19 36.5H16.5C15.6716 36.5 15 35.8284 15 35Z"
          fill="#F8F7F2"
        />
        <path d="M27.5 35C27.5 30.2 31.1 26.5 36 26.5C36 31.3 32.3 35 27.5 35Z" fill="#8FAF96" />
        <path d="M28.5 34.5C30.8 32 33 30 35.5 27" stroke="#174B3A" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {!compact && (
        <span className={`${responsiveSize ? 'text-[17px] sm:text-xl' : 'text-xl'} font-bold tracking-tight leading-none`}>
          <span className={lightText ? 'text-[#F8F7F2]' : 'text-[var(--brand-forest)]'}>Ferma</span>
          <span className={lightText ? 'text-[#8FAF96]' : 'text-[var(--brand-primary)]'}>One</span>
        </span>
      )}
    </span>
  );
}
