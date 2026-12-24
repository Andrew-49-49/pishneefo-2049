import React from 'react';

export const labelCls = 'block font-mono text-[10px] uppercase tracking-[0.14em] text-inkmuted';
export const fieldCls = 'w-full border border-hairline bg-paper px-3 py-2.5 text-xs text-cobalt focus:border-cobalt focus:outline-none';
export const monoFieldCls = `${fieldCls} font-mono`;

export const SearchInput: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string }> = ({ value, onChange, placeholder }) => (
  <div className="w-full md:w-72 border border-hairline focus-within:border-cobalt bg-paper flex items-center px-3">
    <svg className="w-3.5 h-3.5 text-inkmuted shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="M20 20l-3.5-3.5" /></svg>
    <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="w-full bg-transparent pl-2.5 py-2 text-xs text-cobalt placeholder:text-inkmuted/70 focus:outline-none" />
  </div>
);

/** Slide-over panel, shared by every drawer. */
export const Drawer: React.FC<{ open: boolean; eyebrow: string; title: string; onClose: () => void; children: React.ReactNode }> = ({ open, eyebrow, title, onClose, children }) => (
  <>
    {open && <div className="fixed inset-0 z-40 bg-cobalt-deep/40" onClick={onClose} />}
    <aside aria-hidden={!open} className={`fixed top-0 right-0 z-50 w-full max-w-lg h-full bg-paper border-l border-hairline flex flex-col transition-transform duration-[260ms] ${open ? 'translate-x-0' : 'translate-x-full'}`}>
      <div className="px-6 py-5 border-b border-hairline flex items-center justify-between">
        <div><span className={labelCls}>{eyebrow}</span><h2 className="font-serif text-3xl text-cobalt leading-none mt-0.5">{title}</h2></div>
        <button type="button" onClick={onClose} className="border border-hairline hover:border-cobalt px-2.5 py-1 font-mono text-[11px] uppercase text-inkmuted hover:text-cobalt">Close</button>
      </div>
      {children}
    </aside>
  </>
);

export const Emblem: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 40 40" className={`${className} border border-cobalt/15 shrink-0`} aria-hidden="true">
    <rect width="40" height="40" fill="#A7D8F7" />
    <path d="M9.5 21 C13.5 15.5, 26.5 15.5, 30.5 21 C26.5 26.5, 13.5 26.5, 9.5 21 Z" stroke="#0E2F6B" fill="#F4D03F" strokeWidth="1.35" />
    <circle cx="20" cy="21" r="2.9" fill="#0E2F6B" />
    <text x="20" y="34" textAnchor="middle" fill="#0E2F6B" fontFamily="Georgia, serif" fontSize="7.5" fontWeight="700">2049</text>
  </svg>
);
