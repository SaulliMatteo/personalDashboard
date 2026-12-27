import type { ReactNode } from "react";

/* Icone del Carrello, come nel mockup (viewBox 24, solo tratto). */

interface IconProps {
  size?: number;
  stroke?: number;
}

function Icon({ size = 18, stroke = 1.7, children }: IconProps & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const CartIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 4h2.4l2.3 11h10.2l2.1-8H6.2" />
    <circle cx="9.3" cy="19" r="1.3" />
    <circle cx="16.4" cy="19" r="1.3" />
  </Icon>
);
export const FlagIcon = (p: IconProps) => <Icon {...p}><path d="M6 21V4h11l-2.4 4L17 12H6" /></Icon>;
export const PlusIcon = (p: IconProps) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>;
export const CheckIcon = (p: IconProps) => <Icon {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
export const OpenIcon = (p: IconProps) => <Icon {...p}><path d="M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9" /></Icon>;
export const CrossIcon = (p: IconProps) => <Icon {...p}><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const UpIcon = (p: IconProps) => <Icon {...p}><path d="M7 14l5-5 5 5" /></Icon>;
export const DownIcon = (p: IconProps) => <Icon {...p}><path d="M7 10l5 5 5-5" /></Icon>;
export const LinkIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 14l4-4M11 8l1.500-1.500a3.500 3.500 0 0 1 5 5L16 13M13 16l-1.500 1.500a3.500 3.500 0 0 1-5-5L8 11" />
  </Icon>
);

/** Casella disegnata a mano (Quaderno). */
export const HandBox = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3.200 3.800c4-.6 9-.7 13.300-.300.4 4 .2 8.800-.100 13-4.200.3-8.900.4-13 0-.4-4.200-.5-8.600-.200-12.700z" />
  </svg>
);
