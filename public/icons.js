// Our own line icons, drawn on a 24 by 24 grid. Colour and line width come from the style sheet, unless
// an icon says otherwise.
const SCREEN = '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/>';
const MIC = '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>';
const SPEAKER = '<path d="M3 9.5v5h4l5 4v-13l-5 4z"/>';
const CLOUD = '<path d="M8 19.500a4 4 0 0 1-.500-7.970 5.500 5.500 0 0 1 10.600 1.170A3.500 3.500 0 0 1 17.500 19.500z"/>';
const RAISED = '<path d="M8 14a4 4 0 0 1-.500-7.970 5.500 5.500 0 0 1 10.600 1.170A3.500 3.500 0 0 1 17.500 14z"/>'; // a cloud with room below it
const SLASH = '<path d="M4 3l16 18"/>';

const ICONS = {
  mic: MIC,
  'mic-off': MIC + SLASH,
  screen: SCREEN,
  'screen-off': SCREEN + SLASH,
  game: '<rect x="3" y="7" width="18" height="10" rx="5"/><path d="M8 10.5v3M6.5 12h3M15.5 12h.01M17.5 12h.01"/>',
  remote: `${SCREEN}<path d="M10.5 7.5L8 10l2.5 2.5M13.5 7.5L16 10l-2.5 2.5"/>`,
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>',
  folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v8.500a1.5 1.5 0 0 1-1.5 1.500h-15A1.5 1.5 0 0 1 3 17.500z"/>',
  profile: '<path d="M12 3.500l9 4.500-9 4.500-9-4.500z"/><path d="M3 12.300l9 4.500 9-4.500M3 16.500L12 21l9-4.500"/>',
  windows: '<rect x="3" y="9" width="13" height="11" rx="1.5"/><path d="M8 9V5.500A1.5 1.5 0 0 1 9.5 4h10A1.5 1.5 0 0 1 21 5.500v8a1.5 1.5 0 0 1-1.5 1.500H16"/>',
  power: '<path d="M12 3v8M7 6.200a8 8 0 1 0 10 0"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  timer: '<path d="M8 5.200a8 8 0 1 0 8 0"/><path d="M12 3v9.500l3.500 2"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  minimize: '<path d="M5 20h14M12 4v10M8 10.5l4 4 4-4"/>',
  container: '<rect x="3" y="3" width="18" height="18" rx="2.500"/><path d="M7 7h3.500v3.500H7zM13.500 7H17v3.500h-3.500zM7 13.500h3.500V17H7zM13.500 13.500H17V17h-3.500z"/>',
  video: '<rect x="2.500" y="5" width="19" height="14" rx="3"/><path d="M10 9v6l5-3z"/>',
  live: '<circle cx="12" cy="12" r="2.200"/><path d="M8 8a5.700 5.700 0 0 0 0 8M16 8a5.700 5.700 0 0 1 0 8M5.200 5.200a9.600 9.600 0 0 0 0 13.600M18.800 5.200a9.600 9.600 0 0 1 0 13.600"/>',
  news: '<path d="M4 5h13v12.500a1.5 1.5 0 0 0 3 0V9h-3M4 5v12.500A1.5 1.5 0 0 0 5.500 19h13"/><path d="M7 8.500h7M7 12h7M7 15.500h4"/>',
  chat: '<path d="M5.500 4.500h13A1.5 1.5 0 0 1 20 6v9a1.5 1.5 0 0 1-1.5 1.500H12L7.500 20v-3.500h-2A1.5 1.5 0 0 1 4 15V6a1.5 1.5 0 0 1 1.5-1.500z"/><path d="M8 9h8M8 12.500h5"/>',
  'chat-dots': '<path d="M5.500 4.500h13A1.5 1.5 0 0 1 20 6v9a1.5 1.5 0 0 1-1.5 1.500h-2V20L12 16.500H5.500A1.5 1.5 0 0 1 4 15V6a1.5 1.5 0 0 1 1.5-1.500z"/><path d="M8 10.500h.01M12 10.500h.01M16 10.500h.01" stroke-width="2.400"/>',
  grid: '<rect x="3" y="4" width="7.5" height="7" rx="1"/><rect x="13.5" y="4" width="7.5" height="7" rx="1"/><rect x="3" y="13.5" width="7.5" height="7" rx="1"/><rect x="13.5" y="13.5" width="7.5" height="7" rx="1"/>',
  previous: '<path d="M19 5v14L8.5 12zM5 5v14"/>',
  heart: '<path d="M12 20C5 15 3 11.700 3 8.700A4.700 4.700 0 0 1 12 6.900 4.700 4.700 0 0 1 21 8.700C21 11.700 19 15 12 20z"/>',
  music: '<path d="M9 17.500V5.500l11-2v12"/><circle cx="6.300" cy="17.500" r="2.700"/><circle cx="17.300" cy="15.500" r="2.700"/>',
  resume: '<path d="M7 4.500v15l12-7.500z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  // These two have their own colours, red and blue like the ones people know from UniKey.
  'key-v': '<rect x="2" y="2" width="20" height="20" rx="3" fill="#fff1f0" stroke="#e05a55"/><path d="M7.300 7l4.700 10.200L16.700 7" stroke="#d01f1f" stroke-width="2.800"/>',
  'key-e': '<rect x="2" y="2" width="20" height="20" rx="3" fill="#eef4ff" stroke="#5b8def"/><path d="M16 7H8.500v10H16M8.500 12h6" stroke="#2450c4" stroke-width="2.800"/>',
  play: '<path d="M4 5v14l9-7zM17 5v14M21 5v14"/>',
  next: '<path d="M5 5v14l10.5-7zM19 5v14"/>',
  desktop: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M8 10l4 4 4-4"/>',
  quieter: `${SPEAKER}<path d="M16 12h5"/>`,
  louder: `${SPEAKER}<path d="M16 12h5M18.5 9.500v5"/>`,
  sound: `${SPEAKER}<path d="M15.5 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>`,
  volume: '<path d="M3 8h18"/><circle cx="14" cy="8" r="2.800" fill="currentColor"/><path d="M4 17.500h5M15 17.500h5M17.500 15v5"/>',
  'sound-off': `${SPEAKER}<path d="M16 9.500l5 5M21 9.500l-5 5"/>`,
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600L7 7M17 17l1.400 1.400M5.600 18.400L7 17M17 7l1.400-1.400"/>',
  moon: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>',
  'sun-cloud': '<path d="M9 3v1.500M3.500 8.500H5M4.900 4.400L6 5.500M13.100 4.400L12 5.500M6 10.300A3.500 3.500 0 0 1 12.300 7.200"/>' + CLOUD,
  cloud: CLOUD,
  fog: '<path d="M4 8h12M8 12h12M4 16h12M19 8h1M4 12h1M19 16h1"/>',
  rain: RAISED + '<path d="M8.500 17l-1 3M12.500 17l-1 3M16.500 17l-1 3"/>',
  snow: RAISED + '<path d="M8 17.500h.01M12 17.500h.01M16 17.500h.01M10 20.500h.01M14 20.500h.01" stroke-width="2.200"/>',
  storm: RAISED + '<path d="M12.500 14l-2.500 3.500h3.500L11 21"/>',
  speakers: '<rect x="6" y="3" width="12" height="18" rx="2"/><circle cx="12" cy="14.500" r="3.500"/><path d="M12 7h.01"/>',
  screenshot: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><circle cx="12" cy="12" r="3.2"/>',
};

export function drawIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name] || '';
  return svg;
}
