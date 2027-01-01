import { cn } from "@/lib/utils"

/**
 * The red grease pencil a photo editor marks keepers with. Only for a perfect day, today, and the active tab; never for
 * errors, deletes or text. It is decoration: the words next to it must say the same (or pass `label`).
 */
interface PencilProps {
  className?: string
  /** Read by screen readers when no visible text says it */
  label?: string
  /** Draw the mark once, after the server has accepted something. Nothing moves with reduced motion. */
  animate?: boolean
}

/** An uneven loop that overshoots where it closes; a smaller `corner` hugs a big box. It stretches without thinning the line. */
function loop(corner: number): string {
  const points: [number, number][] = []
  for (let t = -2.5; t < 4.25; t += 0.15) {
    const along = (t + 2.5) / 6.75
    const [c, s] = [Math.cos(t), Math.sin(t)]
    const drift = (along - 0.5) * 3 + Math.sin(t * 2.3 + 1) * 0.8
    points.push([50 + Math.sign(c) * Math.abs(c) ** corner * (50 + drift * corner * 1.3), 50 + Math.sign(s) * Math.abs(s) ** corner * (50 + drift * corner * 3.3)])
  }
  const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`
  let d = `M${at(...points[0])}`
  for (let i = 1; i < points.length - 1; i++) {
    const [[x, y], [nx, ny]] = [points[i], points[i + 1]]
    d += `Q${at(x, y)} ${at((x + nx) / 2, (y + ny) / 2)}`
  }
  return d
}
const LOOP = loop(0.3)
const PAGE_LOOP = loop(0.09)

/**
 * Circles its parent: a finished row, a page of eight frames, the words "Perfect day". The parent needs `relative` and
 * a few pixels of free space around it. Put it last, so it lies on top.
 */
export function PencilLoop({ className, label, animate, width = 4, page = false }: PencilProps & { width?: number; /** Around a whole page of frames: stays at the edge */ page?: boolean }) {
  const d = page ? PAGE_LOOP : LOOP
  return (
    <>
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className={cn("text-pencil pointer-events-none absolute -inset-1.5 z-10 h-[calc(100%+0.75rem)] w-[calc(100%+0.75rem)] overflow-visible", animate && "animate-pencil", className)}
      >
        <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <path d={d} strokeWidth={width} vectorEffect="non-scaling-stroke" />
          {/* A second, thinner pass beside the first: wax never lays down one clean line. */}
          <path d={d} strokeWidth={width * 0.35} opacity="0.55" vectorEffect="non-scaling-stroke" transform={page ? "translate(0.3 -0.35)" : "translate(0.4 -0.9) rotate(0.4 50 50)"} />
        </g>
      </svg>
      {label ? <span className="sr-only">{label}</span> : null}
    </>
  )
}

/** A tick on a small cell: a perfect day in Ranks and Journey. Its white edge keeps it visible on any photo. */
export function PencilTick({ className, label, animate }: PencilProps) {
  return (
    <>
      <svg aria-hidden="true" viewBox="0 0 16 14" className={cn("text-pencil h-3.5 w-4 overflow-visible", animate && "animate-pencil", className)}>
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 8 6 12 14 2" stroke="#fff" strokeWidth="6" opacity="0.92" />
          <path d="M2 8 6 12 14 2" stroke="currentColor" strokeWidth="3.2" />
        </g>
      </svg>
      {label ? <span className="sr-only">{label}</span> : null}
    </>
  )
}

/** A short stroke under a word: the active tab, today, the chosen view. */
export function PencilUnderline({ className, label, animate }: PencilProps) {
  return (
    <>
      <svg aria-hidden="true" viewBox="0 0 38 6" className={cn("text-pencil h-1.5 overflow-visible", animate && "animate-pencil", className)} preserveAspectRatio="none">
        <path d="M2 3.6Q12 1.6 20 3T36 2.2" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {label ? <span className="sr-only">{label}</span> : null}
    </>
  )
}
