/** 5×7 dot-matrix numerals: Fitzen's hero readings, drawn as one SVG path (no font to load). */
const GLYPH: Record<string, number[]> = {
  0: [14, 17, 17, 17, 17, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14],
  4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8],
  8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12], '—': [0, 0, 0, 31, 0, 0, 0],
};
const NARROW: Record<string, number[]> = { '.': [0, 0, 0, 0, 0, 0, 1], ',': [0, 0, 0, 0, 0, 1, 1], ':': [0, 0, 1, 0, 1, 0, 0] };

export function DotNumber({ value, height = 72 }: { value: string | number; height?: number }) {
  const text = String(value);
  if ([...text].some((c) => !GLYPH[c] && !NARROW[c])) return <>{text}</>;
  let lit = '', off = '', x = 0;
  for (const c of text) {
    const rows = GLYPH[c] ?? NARROW[c]!, width = GLYPH[c] ? 5 : 1;
    rows.forEach((row, r) => {
      for (let i = 0; i < width; i++) {
        const dot = `M${x + i + .5} ${r + .5}h0`;
        if (row >> (width - 1 - i) & 1) lit += dot; else if (width > 1) off += dot;
      }
    });
    x += width + 1;
  }
  const w = Math.max(1, x - 1);
  return <>
    <span className="sr-only">{text}</span>
    <svg className="x-dotnum" viewBox={`0 0 ${w} 7`} width={(w / 7) * height} height={height} fill="none" stroke="currentColor" strokeWidth=".8" strokeLinecap="round" aria-hidden>
      <path d={off} opacity=".09" /><path d={lit} />
    </svg>
  </>;
}
