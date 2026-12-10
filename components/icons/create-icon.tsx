import type { ComponentType, CSSProperties, SVGProps } from 'react';

/** Takes the same props as a Lucide icon, so a swap is an import change. Stroke props are accepted and ignored: these icons are filled. */
export type IconProps = SVGProps<SVGSVGElement> & {
  size?: number | string;
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
};

/** For config objects that hold an icon (nav items, tool lists). A Lucide icon fits it too while both are in use. */
export type IconComponent = ComponentType<{
  className?: string;
  size?: number | string;
  style?: CSSProperties;
  'aria-hidden'?: boolean | 'true' | 'false';
}>;

/** [main shape, optional half-opacity highlight] in a 24 by 24 box. */
type Paths = readonly [main: string, highlight?: string];

/**
 * Builds a BullPen icon component. `rotate` turns the shape (one drawing serves
 * every direction of a chevron or arrow); a turned icon drops its highlight,
 * which is drawn for the upright shape and would land on the wrong edge.
 */
export function createIcon(displayName: string, [main, highlight]: Paths, rotate = 0) {
  function Icon({ size = 24, strokeWidth: _strokeWidth, absoluteStrokeWidth: _absolute, ...props }: IconProps) {
    const labelled = props['aria-label'] != null || props['aria-labelledby'] != null;
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="currentColor"
        aria-hidden={labelled ? undefined : true}
        {...props}
      >
        {rotate ? (
          <path fillRule="evenodd" d={main} transform={`rotate(${rotate} 12 12)`} />
        ) : (
          <>
            <path fillRule="evenodd" d={main} />
            {highlight && <path fillRule="evenodd" fillOpacity={0.5} d={highlight} />}
          </>
        )}
      </svg>
    );
  }
  Icon.displayName = displayName;
  return Icon;
}
