const icons = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  film: 'M4 3h16v18H4z M8 3v18 M16 3v18 M4 9h4 M4 15h4 M16 9h4 M16 15h4',
  people: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 4a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-4 M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  chart: 'M3 3v18h18 M8 16v-4 M13 16V8 M18 16V5',
  search: 'M16 16l4 4 M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  plus: 'M12 5v14 M5 12h14',
  play: 'm9 5 11 7-11 7z',
  clock: 'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  chevron: 'm6 9 6 6 6-6',
  close: 'm6 6 12 12 M18 6 6 18',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  edit: 'm15 5 4 4 M4 20l4-1L20 7l-4-4L4 15z',
  calendar: 'M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5',
  trend: 'm3 17 6-6 4 4 7-8 M15 7h5v5',
  tag: 'M3 4h8l10 10-7 7L3 10z M7 8h.01',
  member: 'M12 2l3 2 4 1 1 4 2 3-2 3-1 4-4 1-3 2-3-2-4-1-1-4-2-3 2-3 1-4 4-1z M8 12l3 3 5-6',
  layers: 'm12 3 9 5-9 5-9-5z m-9 9 9 5 9-5 m-18 4 9 5 9-5',
  card: 'M3 5h18v14H3z M3 10h18 M7 15h4',
  bell: 'M18 8a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8 M10 20a2 2 0 0 0 4 0',
  building: 'M4 21V6l8-3 8 3v15 M2 21h20 M8 9h1 M15 9h1 M8 13h1 M15 13h1 M11 21v-4h2v4',
  help: 'M21 11a9 9 0 0 1-9 9c-1 0-2 0-3-1l-5 2 1-5a9 9 0 1 1 16-5 M10 8a2 2 0 1 1 3 2c-1 1-1 1-1 2 M12 15h.01',
  settings: 'M4 7h16 M4 12h16 M4 17h16 M8 4v6 M16 9v6 M10 14v6',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  theme: 'M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14z',
};

export default function Icon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>;
}
