import React from 'react';

interface SectionHeadingProps {
  eyebrow: string;
  title: React.ReactNode;
  description?: string;
  align?: 'left' | 'center';
  tone?: 'light' | 'dark';
  className?: string;
}

// One heading system for every section: eyebrow rule, serif title, optional lede.
export const SectionHeading: React.FC<SectionHeadingProps> = ({
  eyebrow,
  title,
  description,
  align = 'left',
  tone = 'light',
  className = '',
}) => {
  const dark = tone === 'dark';
  return (
    <div className={`${align === 'center' ? 'text-center mx-auto' : ''} max-w-2xl ${className}`}>
      <div
        className={`flex items-center gap-3 mb-5 font-mono text-[11px] uppercase tracking-[0.22em] ${
          align === 'center' ? 'justify-center' : ''
        } ${dark ? 'text-luxury-gold-bright' : 'text-luxury-gold-deep'}`}
      >
        <span className={`h-px w-8 shrink-0 ${dark ? 'bg-luxury-gold-bright/60' : 'bg-luxury-gold'}`} />
        {eyebrow}
      </div>
      <h2
        className={`font-serif font-semibold text-4xl md:text-[3.5rem] leading-[1.04] tracking-[-0.01em] ${
          dark ? 'text-luxury-bg' : 'text-luxury-text'
        }`}
      >
        {title}
      </h2>
      {description && (
        <p className={`mt-5 text-[15px] md:text-base leading-relaxed ${dark ? 'text-luxury-beige/75' : 'text-luxury-muted'}`}>
          {description}
        </p>
      )}
    </div>
  );
};
