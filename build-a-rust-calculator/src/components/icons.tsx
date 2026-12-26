import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function CopyIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M15 5.5V6M5 15V6.5A2 2 0 0 1 7 4.5h8" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m5 13 4.5 4.5L19 7" />
    </svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l.9 11.2h9.2L17.5 7" />
    </svg>
  );
}

export function BoltIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M13.5 3 5 13.5h5.5L9.5 21 19 10h-6l.5-7Z" />
    </svg>
  );
}

export function BracesIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M9 4c-2 0-2.5 1.2-2.5 3v2.2c0 1.4-.6 2.1-2 2.6v.4c1.4.5 2 1.2 2 2.6V19c0 1.8.5 3 2.5 3M15 4c2 0 2.5 1.2 2.5 3v2.2c0 1.4.6 2.1 2 2.6v.4c-1.4.5-2 1.2-2 2.6V19c0 1.8-.5 3-2.5 3" />
    </svg>
  );
}
