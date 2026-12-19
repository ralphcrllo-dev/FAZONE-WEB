import type { ReactNode } from "react";

const paths = {
  home: <path d="M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10M10 19.5v-5h4v5" />,
  jump: <path d="M12 20V5m0 0-5 5m5-5 5 5M6 20h12" />,
  book: <path d="M7 3v3m10-3v3M4 9h16M5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5Zm3.5 8h2m3 0h2m-7 3.5h2" />,
  pin: <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Zm0-8.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  back: <path d="M15 5l-7 7 7 7" />,
  chevron: <path d="M9 5l7 7-7 7" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  phone: <path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2Z" />,
  mail: <path d="M4 6.5h16v11H4v-11Zm0 .5 8 6 8-6" />,
  lock: <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6v-9Zm6 3.5v2" />,
  unlock: <path d="M7 11V8a5 5 0 0 1 9.5-2M6 11h12v9H6v-9Zm6 3.5v2" />,
  user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8.5a7 7 0 0 1 14 0" />,
  clock: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2" />,
  flame: <path d="M12 21c4 0 6.5-2.6 6.5-6 0-3-2-5-3.5-7-.5 1.5-1.5 2.5-2.5 3 0-3-1-5.5-3.5-7.5C9.5 8 6 10.5 6 15c0 3.4 2.5 6 6 6Z" />,
  trophy: <path d="M8 4h8v5a4 4 0 0 1-8 0V4Zm0 2H4.5c0 3 1 4.5 3.5 5M16 6h3.5c0 3-1 4.5-3.5 5M12 13v4m-3.5 3h7M10 17h4" />,
  chart: <path d="M4 19.5h16M6.5 16v-4m5 4V8m5 8V5" />,
  database: <path d="M5 6c0-1.4 3.1-2.5 7-2.5S19 4.6 19 6s-3.1 2.5-7 2.5S5 7.4 5 6Zm0 0v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" />,
  wallet: <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5v10A2.5 2.5 0 0 0 6.5 20H20V8H6.5A2.5 2.5 0 0 1 4 5.5m12.5 6.5h.5" />,
  clipboard: <path d="M9 4h6v3H9V4Zm-2 1.5H5.5v15h13v-15H17m-8 7 2 2 4-4" />,
  navigation: <path d="m4 11 16-7-7 16-2.5-6.5L4 11Z" />,
  car: <path d="M5 16.5v2m14-2v2M4 16.5h16v-4.5l-2-5H6l-2 5v4.5Zm2-3.5h.01M18 13h.01" />,
  bus: <path d="M6 4h12a1 1 0 0 1 1 1v11H5V5a1 1 0 0 1 1-1Zm-1 8h14M7 16v3m10-3v3M8.5 14.5h.01m6.99 0h.01" />,
  star: <path d="m12 4 2.4 5 5.6.7-4.1 3.8 1.1 5.5L12 16.3 7 19l1.1-5.5L4 9.7 9.6 9 12 4Z" />,
  facebook: <path d="M14 8.5h2.5V5H14a3.5 3.5 0 0 0-3.5 3.5V11H8v3.5h2.5V21H14v-6.5h2.5L17 11h-3V8.5Z" />,
  messenger: <path d="M12 3.5c-4.7 0-8.5 3.5-8.5 7.9 0 2.4 1.1 4.5 2.9 5.9V21l2.8-1.6c.9.3 1.8.4 2.8.4 4.7 0 8.5-3.5 8.5-7.9S16.7 3.5 12 3.5Zm-4.2 10 3.4-3.6 2.2 2 3.8-2-3.4 3.6-2.2-2-3.8 2Z" />,
  instagram: <path d="M8 3.5h8A4.5 4.5 0 0 1 20.5 8v8a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 16V8A4.5 4.5 0 0 1 8 3.5Zm4 5.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm4.8-1.8h.01" />,
  tiktok: <path d="M14 3.5v11.2a3.2 3.2 0 1 1-3.2-3.2M14 3.5c.3 2.3 1.8 3.8 4 4" />,
  external: <path d="M14 4h6v6m0-6-9 9M18 14v5H5V6h5" />,
  sliders: <path d="M5 7h14M5 12h14M5 17h14M9 5v4m6 1v4M8 15v4" />,
  qr: <path d="M4 4h6v6H4V4Zm10 0h6v6h-6V4ZM4 14h6v6H4v-6Zm10 0h3v3h-3v-3Zm3 3h3v3h-3v-3Zm-3 3h1.5M19.5 14H20" />,
  shield: <path d="M12 3 4.5 6.5v5.2c0 4.8 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5 7.5-9.8V6.5L12 3Zm-3 9 2 2 4-4" />,
  copy: <path d="M9 9h10v11H9V9ZM5 15H4V4h10v1" />,
  play: <path d="M7 5.5 18.5 12 7 18.5V5.5Z" />,
  pause: <path d="M8 5.5v13M16 5.5v13" />,
  video: <path d="M4 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4V7Zm13 3.5 3.5-2v7L17 13.5" />,
  swap: <path d="M16 4l3 3-3 3M5 7h14M8 20l-3-3 3-3m11 3H5" />,
  dumbbell: <path d="M6.5 7.5v9M17.5 7.5v9M3.5 9.5v5M20.5 9.5v5M6.5 12h11" />,
  zap: <path d="M13 3 4.5 13.5H12l-1 7.5 8.5-10.5H12l1-7.5Z" />,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />,
  droplet: <path d="M12 3.5 6.5 11a5.5 5.5 0 1 0 11 0L12 3.5Z" />,
  download: <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />,
  upload: <path d="M12 16V5m0 0-4 4m4-4 4 4M5 19h14" />,
  wifi: <path d="M5 9.5a10 10 0 0 1 14 0M8.5 13a5.5 5.5 0 0 1 7 0M12 17.5h.01" />,
  wifiOff: <path d="m4 4 16 16M5 9.5a10 10 0 0 1 6.2-2.7M16.5 13a5.5 5.5 0 0 0-5.2-1.4M12 17.5h.01" />,
  calendar: <path d="M7 3v3m10-3v3M4 9h16M5 5h14v14H5V5Z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />,
  activity: <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />,
  barbell: <path d="M2 12h20M6 7v10M18 7v10M3.5 9v6M20.5 9v6" />,
  timer: <path d="M10 2h4M12 14l3-3M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z" />,
  cpu: <path d="M9 9h6v6H9V9Zm-3-3h12v12H6V6Zm3-3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3" />,
  layers: <path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Zm-9 9 9 4.5 9-4.5M3 16.5 12 21l9-4.5" />,
  volume: <path d="M11 5 6 9H3v6h3l5 4V5Zm4.5 3.5a5 5 0 0 1 0 7m2.8-9.8a9 9 0 0 1 0 12.6" />,
  volumeOff: <path d="M11 5 6 9H3v6h3l5 4V5Zm10 4-6 6m0-6 6 6" />,
  target: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-3.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;

export function Icon({
  name,
  size = 20,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
