import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 16, children, ...rest }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden {...rest}>
      {children}
    </svg>
  );
}

export const HomeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M7.35 1.9a1 1 0 0 1 1.3 0l5.2 4.4c.23.19.35.47.35.76v6.44c0 .55-.45 1-1 1H10.1V10.6a.6.6 0 0 0-.6-.6h-3a.6.6 0 0 0-.6.6v3.9H2.8c-.55 0-1-.45-1-1V7.06c0-.29.12-.57.35-.76l5.2-4.4Z"
      fill="currentColor"
    />
  </Svg>
);

export const ChatIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M3.2 2.5h9.6c.94 0 1.7.76 1.7 1.7v5.6c0 .94-.76 1.7-1.7 1.7H7.3l-3.05 2.36c-.33.26-.8.02-.8-.4V11.5h-.25c-.94 0-1.7-.76-1.7-1.7V4.2c0-.94.76-1.7 1.7-1.7Z"
      fill="currentColor"
    />
  </Svg>
);

export const PlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </Svg>
);

export const GearIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="3.9" stroke="currentColor" strokeWidth="1.3" />
    <circle cx="8" cy="8" r="1.5" stroke="currentColor" strokeWidth="1.3" />
    {Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4;
      const x1 = 8 + Math.cos(a) * 4.6;
      const y1 = 8 + Math.sin(a) * 4.6;
      const x2 = 8 + Math.cos(a) * 6.4;
      const y2 = 8 + Math.sin(a) * 6.4;
      return <path key={i} d={`M${x1} ${y1}L${x2} ${y2}`} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />;
    })}
  </Svg>
);

export const VolumeIcon = ({ muted, ...p }: IconProps & { muted?: boolean }) => (
  <Svg {...p}>
    <path
      d="M2.5 6.2c0-.39.31-.7.7-.7h1.9l2.85-2.3c.33-.26.8-.03.8.39v8.82c0 .42-.47.65-.8.39L5.1 10.5H3.2a.7.7 0 0 1-.7-.7V6.2Z"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    {muted ? (
      <path d="m11 6.3 3.2 3.4M14.2 6.3 11 9.7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    ) : (
      <>
        <path d="M10.6 6.1a2.6 2.6 0 0 1 0 3.8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M12.4 4.4a5 5 0 0 1 0 7.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </>
    )}
  </Svg>
);

export const ArrowUpRightIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.5 10.5 10.5 5.5M6.5 5.5h4v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
