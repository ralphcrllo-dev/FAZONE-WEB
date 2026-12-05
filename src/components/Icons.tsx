import type { ReactNode } from "react";

const paths = {
  home: <path d="M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10M10 19.5v-5h4v5" />,
  jump: <path d="M12 20V5m0 0-5 5m5-5 5 5M6 20h12" />,
  book: <path d="M7 3v3m10-3v3M4 9h16M5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5Zm3.5 8h2m3 0h2m-7 3.5h2" />,
  pin: <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.800 12 21 12 21Zm0-8.500a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  back: <path d="M15 5l-7 7 7 7" />,
  chevron: <path d="M9 5l7 7-7 7" />,
  check: <path d="m5 12.500 4.500 4.500L19 7.500" />,
  phone: <path d="M6.500 3.500h3l1.500 4-2 1.500a11 11 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2 2A15.500 15.500 0 0 1 4.500 5.500a2 2 0 0 1 2-2Z" />,
  mail: <path d="M4 6.500h16v11H4v-11Zm0 .5 8 6 8-6" />,
  lock: <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6v-9Zm6 3.500v2" />,
  user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8.500a7 7 0 0 1 14 0" />,
  clock: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2" />,
  flame: <path d="M12 21c4 0 6.500-2.600 6.500-6 0-3-2-5-3.500-7-.5 1.500-1.500 2.500-2.500 3 0-3-1-5.500-3.500-7.500C9.500 8 6 10.500 6 15c0 3.400 2.500 6 6 6Z" />,
  trophy: <path d="M8 4h8v5a4 4 0 0 1-8 0V4Zm0 2H4.500c0 3 1 4.500 3.500 5M16 6h3.500c0 3-1 4.500-3.500 5M12 13v4m-3.500 3h7M10 17h4" />,
  chart: <path d="M4 19.500h16M6.500 16v-4m5 4V8m5 8V5" />,
  database: <path d="M5 6c0-1.400 3.100-2.500 7-2.500S19 4.600 19 6s-3.100 2.500-7 2.500S5 7.400 5 6Zm0 0v12c0 1.400 3.100 2.500 7 2.500s7-1.100 7-2.500V6M5 12c0 1.400 3.100 2.500 7 2.500s7-1.100 7-2.500" />,
  wallet: <path d="M4 7.500A2.500 2.500 0 0 1 6.500 5H18v3M4 7.500v10A2.500 2.500 0 0 0 6.500 20H20V8H6.500A2.500 2.500 0 0 1 4 5.500m12.500 6.500h.5" />,
  clipboard: <path d="M9 4h6v3H9V4Zm-2 1.500H5.500v15h13v-15H17m-8 7 2 2 4-4" />,
  navigation: <path d="m4 11 16-7-7 16-2.500-6.500L4 11Z" />,
  car: <path d="M5 16.500v2m14-2v2M4 16.500h16v-4.500l-2-5H6l-2 5v4.500Zm2-3.500h.01M18 13h.01" />,
  bus: <path d="M6 4h12a1 1 0 0 1 1 1v11H5V5a1 1 0 0 1 1-1Zm-1 8h14M7 16v3m10-3v3M8.500 14.500h.01m6.990 0h.01" />,
  star: <path d="m12 4 2.400 5 5.600.7-4.100 3.800 1.100 5.500L12 16.300 7 19l1.100-5.500L4 9.700 9.600 9 12 4Z" />,
  facebook: <path d="M14 8.500h2.500V5H14a3.500 3.500 0 0 0-3.500 3.500V11H8v3.500h2.500V21H14v-6.500h2.500L17 11h-3V8.500Z" />,
  messenger: <path d="M12 3.500c-4.700 0-8.500 3.500-8.500 7.900 0 2.400 1.100 4.500 2.900 5.900V21l2.800-1.600c.9.300 1.800.4 2.800.4 4.700 0 8.500-3.500 8.500-7.900S16.700 3.500 12 3.500Zm-4.200 10 3.400-3.600 2.200 2 3.800-2-3.400 3.600-2.200-2-3.800 2Z" />,
  instagram: <path d="M8 3.500h8A4.500 4.500 0 0 1 20.500 8v8a4.500 4.500 0 0 1-4.500 4.500H8A4.500 4.500 0 0 1 3.500 16V8A4.500 4.500 0 0 1 8 3.500Zm4 5.500a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm4.800-1.800h.01" />,
  tiktok: <path d="M14 3.500v11.200a3.200 3.200 0 1 1-3.200-3.200M14 3.500c.3 2.300 1.800 3.800 4 4" />,
  external: <path d="M14 4h6v6m0-6-9 9M18 14v5H5V6h5" />,
  sliders: <path d="M5 7h14M5 12h14M5 17h14M9 5v4m6 1v4M8 15v4" />,
  qr: <path d="M4 4h6v6H4V4Zm10 0h6v6h-6V4ZM4 14h6v6H4v-6Zm10 0h3v3h-3v-3Zm3 3h3v3h-3v-3Zm-3 3h1.5M19.5 14H20" />,
  shield: <path d="M12 3 4.5 6.5v5.2c0 4.8 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5 7.5-9.8V6.5L12 3Zm-3 9 2 2 4-4" />,
  copy: <path d="M9 9h10v11H9V9ZM5 15H4V4h10v1" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
