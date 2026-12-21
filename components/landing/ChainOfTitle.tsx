'use client';

import React, { useRef } from 'react';
import { motion, useScroll, useTransform, type MotionValue } from 'framer-motion';

// "Time machine" title search: a stack of the property's documents, newest on top.
// Scrolling reads each page (stamp), flips it away, and goes one step back in time.
// Sample data, not a real property.
type Verdict = 'ok' | 'risk' | 'gap';
const PAGES: { y: number; title: string; no: string; flow: string; v: Verdict; log: string }[] = [
  { y: 2026, title: '7/12 Extract & Mutation', no: 'Entry No. 4471', flow: 'Recorded owner: Legal heirs', v: 'ok', log: 'Owner in 7/12 matches the deeds' },
  { y: 2019, title: 'Reconveyance Deed', no: 'Deed No. 1188', flow: 'Bank → Owner', v: 'ok', log: 'Bank released its charge' },
  { y: 2011, title: 'Mortgage Deed', no: 'Deed No. 9902', flow: 'Owner → Bank', v: 'risk', log: 'Bank mortgage found · released 2019' },
  { y: 1998, title: 'Heirship Entry', no: 'Entry No. 3810', flow: 'K. Shah → Legal heirs', v: 'ok', log: 'All heirs on record' },
  { y: 1986, title: 'Gift Deed', no: 'Deed No. 712', flow: 'M. Shah → K. Shah', v: 'gap', log: 'Page missing from file · traced at Sub-Registrar' },
  { y: 1974, title: 'Sale Deed', no: 'Deed No. 2231', flow: 'R. Patel → M. Shah', v: 'ok', log: 'Root of title · 52 years back' },
];
const N = PAGES.length;
const START = 0.04, STEP = 0.15; // scroll per page
const toIdx = (p: number) => Math.max(0, (p - START) / STEP); // 0 = top page in view, 1 = next page...
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const stampAt = (idx: number, i: number) => clamp((idx - i - 0.12) / 0.2);
const VERDICT_IDX = N - 1 + 0.5;

const STAMP: Record<Verdict, { text: string; cls: string }> = {
  ok: { text: '✓ Verified', cls: 'border-emerald-800/80 text-emerald-800' },
  risk: { text: '⚠ Charge · Released 2019', cls: 'border-[#9b2c2c]/80 text-[#9b2c2c]' },
  gap: { text: '✓ Traced', cls: 'border-emerald-800/80 text-emerald-800' },
};

const Page: React.FC<{ d: (typeof PAGES)[number]; i: number; p: MotionValue<number> }> = ({ d, i, p }) => {
  const idx = useTransform(p, toIdx);
  const flip = useTransform(idx, (x) => (i === N - 1 ? 0 : clamp((x - i - 0.5) / 0.5)));
  const depth = useTransform(idx, (x) => Math.max(0, i - x));
  const y = useTransform([depth, flip] as MotionValue<number>[], ([dp, f]: number[]) => dp * 16 - f * 90);
  const scale = useTransform(depth, (dp) => 1 - dp * 0.045);
  const rotateX = useTransform(flip, (f) => f * -100);
  const opacity = useTransform([depth, flip] as MotionValue<number>[], ([dp, f]: number[]) => (dp > 3 ? 0 : 1) * (f < 0.6 ? 1 : 1 - (f - 0.6) / 0.4));
  const stamp = useTransform(idx, (x) => stampAt(x, i));
  const stampScale = useTransform(stamp, [0, 1], [1.8, 1]);
  const missing = useTransform(stamp, (s) => 1 - s);

  return (
    <motion.article
      style={{ y, scale, rotateX, opacity, zIndex: N - i, transformPerspective: 1400, transformOrigin: 'top center' }}
      className="absolute inset-0 rounded-sm border border-luxury-espresso/15 bg-[#FFFDF8] p-7 shadow-[0_30px_60px_-30px_rgba(38,30,20,0.55)] bg-[repeating-linear-gradient(transparent_0_23px,rgba(140,115,82,0.07)_23px_24px)]"
    >
      <div className="flex items-start justify-between border-b-2 border-double border-luxury-espresso/40 pb-3">
        <div>
          <div className="font-mono text-[9px] tracking-[0.3em] text-luxury-gold-deep">GOVT. OF GUJARAT · REGISTRATION</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-luxury-text leading-tight">{d.title}</div>
        </div>
        <div className="font-serif text-3xl font-semibold text-luxury-gold">{d.y}</div>
      </div>
      <div className="mt-4 font-mono text-[12px] text-luxury-text">{d.no}</div>
      <div className="font-mono text-[12px] text-luxury-muted">{d.flow}</div>
      {/* body text lines */}
      <div className="mt-5 space-y-2.5">
        {[96, 88, 92, 70, 94, 84, 60, 90, 76].map((w, k) => (
          <div key={k} style={{ width: `${w}%` }} className="h-[5px] rounded-full bg-luxury-espresso/[0.09]" />
        ))}
      </div>
      <div className="absolute bottom-7 left-7 right-7 flex items-end justify-between">
        <div className="grid h-16 w-16 place-items-center rounded-full border-2 border-luxury-gold/40 font-mono text-[7px] tracking-widest text-luxury-gold-deep">SEAL</div>
        <div className="text-right">
          <svg width="110" height="30" viewBox="0 0 110 30" className="ml-auto text-luxury-espresso/60">
            <path d="M2 22 C 15 2, 22 30, 34 14 S 52 4, 60 18 S 80 26, 90 10 L 108 12" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <div className="border-t border-luxury-espresso/30 pt-1 font-mono text-[9px] tracking-[0.2em] text-luxury-muted">SUB-REGISTRAR</div>
        </div>
      </div>

      {d.v === 'gap' && (
        <motion.div style={{ opacity: missing }} className="absolute inset-0 grid place-items-center rounded-sm border-2 border-dashed border-[#9b2c2c]/60 bg-[#fbf3ef] text-center text-[#9b2c2c]">
          <div>
            <div className="font-serif text-8xl leading-none">?</div>
            <div className="mt-3 font-mono text-[11px] uppercase tracking-[0.25em]">Page missing · {d.y}</div>
            <div className="font-mono text-[11px]">Chain broken between 1974 → 1998</div>
          </div>
        </motion.div>
      )}

      <motion.div
        style={{ opacity: stamp, scale: stampScale, rotate: -12 }}
        className={`absolute left-1/2 top-[44%] -ml-[115px] w-[230px] rounded-md border-[4px] border-double bg-[#FFFDF8]/40 py-2 text-center font-mono text-lg font-bold uppercase tracking-[0.12em] mix-blend-multiply ${STAMP[d.v].cls}`}
      >
        {STAMP[d.v].text}
      </motion.div>
    </motion.article>
  );
};

const LogLine: React.FC<{ d: (typeof PAGES)[number]; i: number; p: MotionValue<number> }> = ({ d, i, p }) => {
  const opacity = useTransform(p, (v) => stampAt(toIdx(v), i));
  const x = useTransform(opacity, [0, 1], [16, 0]);
  const icon = d.v === 'risk' ? '⚠' : d.v === 'gap' ? '?' : '✓';
  const color = d.v === 'ok' ? 'bg-emerald-700' : d.v === 'risk' ? 'bg-[#9b2c2c]' : 'bg-amber-600';
  return (
    <motion.li style={{ opacity, x }} className="flex gap-3 border-b border-dotted border-luxury-espresso/20 py-3">
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] text-white ${color}`}>{icon}</span>
      <div>
        <div className="font-mono text-[11px] font-bold text-luxury-gold-deep">{d.y} · {d.title}</div>
        <div className="text-[13px] text-luxury-text">{d.log}</div>
      </div>
    </motion.li>
  );
};

export const ChainOfTitle: React.FC = () => {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const year = useTransform(p, PAGES.map((_, i) => START + (i + 0.6) * STEP), PAGES.map((d) => d.y), { clamp: true });
  const yearText = useTransform(year, (v) => String(Math.round(v)));
  const yearsBack = useTransform(year, (v) => { const n = 2026 - Math.round(v); return n === 0 ? "Today" : `${n} year${n === 1 ? "" : "s"} back`; });
  const verdict = useTransform(p, (v) => clamp((toIdx(v) - VERDICT_IDX) / 0.2));
  const verdictScale = useTransform(verdict, [0, 1], [2.4, 1]);
  const hint = useTransform(p, [0, 0.05], [1, 0]);

  return (
    <section ref={ref} className="relative h-[480vh] bg-luxury-bg">
      <div className="sticky top-0 flex h-screen items-center overflow-hidden px-6 md:px-12">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-10 lg:grid-cols-[1fr_400px_1fr]">
          {/* LEFT: the clock running backwards */}
          <div className="text-center lg:text-left">
            <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-luxury-gold-deep">Title search · reading back in time</p>
            <motion.div className="mt-2 font-serif text-[5.5rem] lg:text-[9.5rem] font-semibold leading-none text-luxury-text lining-nums tabular-nums mb-3">{yearText}</motion.div>
            <motion.div className="font-mono text-[12px] tracking-[0.2em] uppercase text-luxury-muted">{yearsBack}</motion.div>
            <h2 className="mt-8 hidden lg:block font-serif text-4xl font-semibold leading-[1.1] text-luxury-text">
              Every property has a past.
              <span className="block italic font-medium text-luxury-gold">We read every page of it.</span>
            </h2>
          </div>

          {/* CENTER: the file, page by page */}
          <div className="relative mx-auto h-[500px] w-[340px] md:w-[400px]">
            {PAGES.map((d, i) => <Page key={d.y} d={d} i={i} p={p} />)}
            <motion.div
              style={{ opacity: verdict, scale: verdictScale, rotate: -8, zIndex: 20 }}
              className="pointer-events-none absolute -left-10 -right-10 top-[58%] rounded-md border-[6px] border-double border-emerald-800 bg-[#FFFDF8]/85 px-4 py-3 text-center text-emerald-800 shadow-xl"
            >
              <div className="font-mono text-[10px] tracking-[0.35em]">TITLEMATRIX · DRAFT OPINION</div>
              <div className="my-1 border-y-2 border-current font-mono text-[26px] font-bold tracking-[0.08em]">CLEAR &amp; MARKETABLE</div>
              <div className="font-mono text-[10px] tracking-[0.3em]">52 YEARS · 6 DOCUMENTS · 0 CHARGES</div>
            </motion.div>
            <motion.div style={{ opacity: hint }} className="absolute -bottom-12 inset-x-0 text-center font-mono text-[11px] tracking-[0.25em] uppercase text-luxury-gold-deep animate-bounce">
              Scroll to turn the page ↓
            </motion.div>
          </div>

          {/* RIGHT: the findings register fills in as pages are read */}
          <div className="hidden lg:block">
            <div className="rounded-sm border border-luxury-espresso/15 bg-white/60 p-6 backdrop-blur">
              <div className="flex items-center justify-between border-b-2 border-luxury-espresso/30 pb-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.25em] text-luxury-text">Findings register</span>
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-600" />
              </div>
              <ul>{PAGES.map((d, i) => <LogLine key={d.y} d={d} i={i} p={p} />)}</ul>
              <motion.div style={{ opacity: verdict }} className="mt-4 font-mono text-[12px] font-bold uppercase tracking-[0.15em] text-emerald-800">
                ✓ Opinion: title clear &amp; marketable
              </motion.div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
