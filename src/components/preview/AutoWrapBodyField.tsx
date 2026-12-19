import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

interface AutoWrapBodyFieldProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  minRows?: number;
  className: string;
}

/**
 * Multi-line auto-growing body field that preserves newlines and expands
 * vertically to display 100% of user-written text across mobile, tablet, and
 * desktop viewports, window resizes, and late webfont loads.
 */
export const AutoWrapBodyField: React.FC<AutoWrapBodyFieldProps> = ({
  value,
  onChange,
  placeholder,
  ariaLabel,
  minRows = 2,
  className,
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  const syncHeight = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const cs = window.getComputedStyle(el);
    const borderY =
      (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    el.style.height = `${Math.ceil(el.scrollHeight + borderY)}px`;
  }, []);

  useLayoutEffect(() => {
    syncHeight();
  }, [value, syncHeight]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let active = true;
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncHeight())
        : null;
    observer?.observe(el);
    window.addEventListener('resize', syncHeight);
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (active) syncHeight();
      });
    }
    return () => {
      active = false;
      observer?.disconnect();
      window.removeEventListener('resize', syncHeight);
    };
  }, [syncHeight]);

  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
        syncHeight();
      }}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={`resize-none overflow-hidden break-words wrap-anywhere [writing-mode:horizontal-tb] ${className}`}
    />
  );
};
