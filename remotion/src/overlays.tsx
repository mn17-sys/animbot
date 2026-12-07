// Handwritten text layer: hook, label, caption, headline, stat, title card (HTML on top of the picture).
import React from 'react';
import {CREAM, GOLD, clamp, css, easeInOut, easeOutBack} from './lib';

export const FADE = 0.45;
const FONT: React.CSSProperties = {fontFamily: 'Kalam', fontWeight: 700};

/** Text that appears character by character, wrapping by words. */
function Reveal({text, t, t0, cps, rise, color, alpha = 1}: {text: string; t: number; t0: number; cps: number; rise: number; color: number[]; alpha?: number}) {
  let i = 0;
  const words = text.split(/(\s+)/);
  return (
    <>
      {words.map((w, wi) => {
        if (/^\s+$/.test(w)) {
          i += w.length;
          return <span key={wi}> </span>;
        }
        return (
          <span key={wi} style={{display: 'inline-block', whiteSpace: 'nowrap'}}>
            {w.split('').map((ch, ci) => {
              const a = clamp((t - t0 - (i++) / cps) / 0.18, 0, 1);
              return (
                <span key={ci} style={{opacity: a * alpha, display: 'inline-block', transform: `translateY(${(rise * (1 - a)).toFixed(1)}px)`, color: css(color)}}>
                  {ch}
                </span>
              );
            })}
          </span>
        );
      })}
    </>
  );
}

function Hook({sc, t, W, H}: {sc: any; t: number; W: number; H: number}) {
  const U = Math.min(W, H), portrait = H > W;
  const emph = new Set(String(sc.hook_emphasis || '').split(/\s+/).map((w) => w.replace(/[.,!?"']/g, '').toLowerCase()).filter(Boolean));
  const k = clamp(t / 0.18, 0, 1);
  const scale = k < 1 ? 1 + 0.14 * (1 - easeOutBack(k, 2.2)) : 1;
  const size = U * (portrait ? 0.13 : 0.105);
  const words = String(sc.hook_text || '').split(/\s+/);
  const u = easeInOut((t - 0.2) / 0.3);
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: H * (portrait ? 0.11 : 0.08), display: 'flex', justifyContent: 'center'}}>
      <div style={{...FONT, width: W * (portrait ? 0.88 : 0.8), textAlign: 'center', fontSize: size, lineHeight: 1.12,
        transform: `scale(${scale})`, transformOrigin: '50% 30%'}}>
        {words.map((w, i) => {
          const hot = emph.has(w.replace(/[.,!?"']/g, '').toLowerCase());
          return (
            <React.Fragment key={i}>
              <span style={{position: 'relative', display: 'inline-block', color: css(hot ? GOLD : [250, 240, 220]),
                WebkitTextStroke: `${(size * 0.12).toFixed(1)}px rgba(20,16,40,0.9)`, paintOrder: 'stroke fill',
                textShadow: `${size * 0.04}px ${size * 0.05}px 0 rgba(10,8,25,0.55)`}}>
                {w}
                {hot && u > 0 ? (
                  <span style={{position: 'absolute', left: 0, bottom: -size * 0.02, height: size * 0.07, width: `${u * 100}%`,
                    background: css(GOLD), borderRadius: size, transform: 'rotate(-1.2deg)', boxShadow: '0 0 0 2px rgba(20,16,40,0.6)'}} />
                ) : null}
              </span>{' '}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

function statText(st: any, t: number) {
  const c0 = Number(st.count_start ?? 0.3), c1 = Number(st.count_end ?? 1.6);
  let k = clamp((t - c0) / Math.max(0.1, c1 - c0), 0, 1);
  k = 1 - (1 - k) ** 3;
  const frm = Number(st.from ?? 0), to = Number(st.to ?? 0), v = frm + (to - frm) * k;
  const dec = clamp(Math.round(Number(st.decimals ?? 1)), 0, 3);
  let txt = v.toFixed(dec);
  if ((frm < 0 || to < 0 || st.sign) && v >= 0) txt = '+' + txt;
  return txt.replace('-', '−') + (st.suffix || '');
}

export function Overlays({sc, t, dur, W, H}: {sc: any; t: number; dur: number; W: number; H: number}) {
  if (sc.hook_text) return <Hook sc={sc} t={t} W={W} H={H} />;
  const U = Math.min(W, H), portrait = H > W;
  const outA = clamp((dur - t) / FADE, 0, 1);
  const top = H * (portrait ? 0.055 : 0.07);
  const parts: React.ReactNode[] = [];
  const shadow = `0 ${U * 0.004}px ${U * 0.012}px rgba(10,8,30,0.6)`;

  if (sc.label) {
    const fs = U * (portrait ? 0.06 : 0.045), k = easeInOut(t / 0.5);
    parts.push(
      <div key="label" style={{...FONT, position: 'absolute', left: W * 0.05, top, fontSize: fs, color: css(CREAM), opacity: outA, textShadow: shadow}}>
        {sc.label}
        <div style={{height: U * 0.006, width: `${k * 105}%`, background: css(CREAM, 0.86), borderRadius: 9, transform: 'rotate(-0.8deg)', marginTop: -fs * 0.1}} />
      </div>,
    );
  }

  const stack: React.ReactNode[] = [];
  if (sc.caption) {
    const fs = U * (portrait ? 0.064 : 0.042);
    stack.push(
      <div key="cap" style={{...FONT, fontSize: fs, lineHeight: 1.25, maxWidth: W * (portrait ? 0.86 : 0.6), textAlign: 'center', textShadow: shadow}}>
        <Reveal text={sc.caption} t={t} t0={0.35} cps={32} rise={U * 0.01} color={CREAM} alpha={outA} />
      </div>,
    );
  }
  if (sc.headline) {
    const fs = U * (portrait ? 0.092 : 0.085);
    stack.push(
      <div key="head" style={{...FONT, fontSize: fs, lineHeight: 1.2, maxWidth: W * (portrait ? 0.9 : 0.42),
        textAlign: portrait ? 'center' : 'left', marginTop: U * 0.015, textShadow: shadow,
        ...(portrait ? {} : {position: 'absolute', left: W * 0.05, top: H * 0.27})}}>
        <Reveal text={sc.headline} t={t} t0={0.4} cps={20} rise={U * 0.015} color={GOLD} alpha={outA} />
      </div>,
    );
  }
  const st = sc.stat;
  if (st && st.show) {
    const big = U * (portrait ? 0.15 : 0.085), pop = easeOutBack(clamp((t - 0.2) / 0.4, 0, 1));
    const subA = clamp((t - 0.7) / 0.4, 0, 1) * outA;
    const statEl = (
      <div key="stat" style={{...FONT, textAlign: 'center', marginTop: U * 0.02, ...(portrait ? {} : {position: 'absolute', left: W * 0.72, top: H * 0.16, width: W * 0.22})}}>
        <div style={{fontSize: big, lineHeight: 1.05, color: css(st.highlight ? GOLD : CREAM), opacity: outA * Math.min(1, Math.max(0, pop)),
          transform: `scale(${Math.max(0.3, pop).toFixed(3)})`, textShadow: shadow}}>{statText(st, t)}</div>
        {st.sub ? <div style={{fontSize: U * (portrait ? 0.05 : 0.034), color: css(CREAM), opacity: subA * 0.9, textShadow: shadow}}>{st.sub}</div> : null}
      </div>
    );
    stack.push(statEl);
  }
  if (stack.length) {
    parts.push(
      <div key="stack" style={{position: 'absolute', left: 0, right: 0, top: portrait ? H * 0.11 : top, display: 'flex',
        flexDirection: 'column', alignItems: portrait ? 'center' : 'center'}}>
        {portrait ? stack : stack.map((s, i) => (i === 0 ? <div key="c" style={{display: 'flex', justifyContent: 'center'}}>{s}</div> : s))}
      </div>,
    );
  }

  if (sc.set === 'title') {
    const title = String(sc.title_text || '');
    let ts = U * 0.15;
    const est = (s: number) => title.length * s * 0.5;
    while (est(ts) > W * 0.9 && ts > 10) ts *= 0.92;
    const step = Math.min(0.12, 0.6 / Math.max(1, title.length));
    const tUl = 0.4 + title.length * step + 0.2, k = easeInOut((t - tUl) / 0.8);
    const subs = String(sc.subtitle || '').split('\n').filter(Boolean).slice(0, 3);
    parts.push(
      <div key="title" style={{position: 'absolute', left: 0, right: 0, top: H * (portrait ? 0.38 : 0.34), display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        <div style={{...FONT, fontSize: ts, whiteSpace: 'nowrap', color: 'rgb(250,238,215)', textShadow: shadow}}>
          {title.split('').map((ch, i) => {
            const a = clamp((t - 0.4 - i * step) / 0.15, 0, 1), s = easeOutBack(a);
            return (
              <span key={i} style={{display: 'inline-block', opacity: a * outA, transform: `scale(${(0.6 + 0.4 * s).toFixed(3)})`, transformOrigin: '50% 80%', whiteSpace: 'pre'}}>
                {ch}
              </span>
            );
          })}
        </div>
        <svg width={W * 0.8} height={U * 0.05} style={{marginTop: -ts * 0.1}}>
          <path d={Array.from({length: 60}, (_, i) => {
            const u = (i / 59) * k;
            return `${i ? 'L' : 'M'}${(W * 0.8 * (0.5 - 0.45 + 0.9 * u)).toFixed(1)},${(U * 0.025 + U * 0.008 * Math.sin(u * 22)).toFixed(1)}`;
          }).join(' ')} stroke="rgb(170,140,240)" strokeWidth={U * 0.009} fill="none" strokeLinecap="round" opacity={k > 0 ? outA : 0} />
        </svg>
        {subs.map((s, li) => (
          <div key={li} style={{...FONT, fontSize: U * (portrait ? 0.05 : 0.034), maxWidth: W * 0.86, textAlign: 'center', marginTop: U * 0.01,
            color: li === 0 ? 'rgb(250,238,215)' : 'rgb(170,140,240)', opacity: clamp((t - tUl - 0.1 - li * 0.3) / 0.35, 0, 1) * outA, textShadow: shadow}}>{s}</div>
        ))}
      </div>,
    );
  }
  return <>{parts}</>;
}
