/**
 * Width of the charts' drawing area. An iPhone gets a narrower one, so the labels stay readable
 * once the drawing is scaled to the screen.
 */
const onPhone = typeof window !== "undefined" && !!(window as any).webkit?.messageHandlers?.harvest && Math.min(screen.width, screen.height) <= 500;
export const CHART_W = onPhone ? 420 : 760;
