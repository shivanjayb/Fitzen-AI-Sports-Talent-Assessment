/* ---------- icons: 24x24 line, stroke 1.5 ---------- */
const PATHS = {
  microphone: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M9 22h6',
  home: 'M3 10 12 3l9 7v11H3z M9 21v-8h6v8',
  vitals: 'M2 12h4l3-8 4 16 3-8h6',
  body: 'M12 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M7 11l5-2 5 2 M12 9v7 M7 21l5-5 5 5 M7 11l-2 5 M17 11l2 5',
  nutrition: 'M5 3v6q0 3 3 3V3 M8 12v9 M19 3q-6 4-3 10h3 M19 3v18',
  journal: 'M5 4h10a4 4 0 0 1 4 4v12H8a3 3 0 0 1-3-3z M5 17a3 3 0 0 1 3-3h11 M9 8h6',
  sleep: 'M20 14A8 8 0 0 1 10 4a9 9 0 1 0 10 10z',
  labs: 'M9 3h6 M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3 M7.5 15h9',
  train: 'M6.5 6.5v11 M17.5 6.5v11 M3 9v6 M21 9v6 M6.5 12h11',
  reports: 'M6 3h9l4 4v14H6z M14 3v5h5 M9 13h7 M9 17h5',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M20 20l-4-4',
  pencil: 'M4 20h4L19 9l-4-4L4 16z M14 6l4 4',
  refresh: 'M20 7V3l-3 3a8 8 0 1 0 3 9 M20 3v5h-5',
  menu: 'M4 9h16 M4 15h16',
  link: 'm9 15 6-6 M8 17l-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0 M16 7l1-1a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0',
  shield: 'M12 2 3 6v6q0 6 9 10 9-4 9-10V6z M8 12l3 3 5-6',
  signout: 'M9 3H3v18h6 M9 12h12 M16 7l5 5-5 5',
  arrow: 'M6 18 18 6 M7 6h11v11',
  close: 'M6 6l12 12 M18 6 6 18',
  plus: 'M12 5v14 M5 12h14',
  camera: 'M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  upload: 'M12 16V4 M6 10l6-6 6 6 M4 20h16',
  play: 'M7 4v16l13-8z',
  trophy: 'M8 21h8 M12 17v4 M7 4h10v5a5 5 0 0 1-10 0z M7 6H4a3 3 0 0 0 3 4 M17 6h3a3 3 0 0 1-3 4',
  watch: 'M8 3h8l1 4H7z M7 17h10l-1 4H8z M7 7h10v10H7z M12 10v3l2 1',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  chevron: 'm9 6 6 6-6 6',
  back: 'M15 18l-6-6 6-6',
  user: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M4 21a8 8 0 0 1 16 0',
  heart: 'M12 20.5s-7.6-4.5-9.7-9.1C.8 8 2.9 4 6.8 4c2.2 0 3.7 1.2 5.2 3.1C13.5 5.2 15 4 17.2 4c3.9 0 6 4 4.5 7.4-2.1 4.6-9.7 9.1-9.7 9.1z',
  people: 'M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7 M2.5 20a6.5 6.5 0 0 1 13 0 M16 4.6a3.5 3.5 0 0 1 0 6.8 M18 14.2a6.5 6.5 0 0 1 3.5 5.8',
  flag: 'M5 21V4 M5 4h11l-2 4 2 4H5',
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={PATHS[name]} />
  </svg>
);
