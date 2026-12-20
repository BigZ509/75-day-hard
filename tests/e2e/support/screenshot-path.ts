import path from "node:path"

const EVIDENCE_ROOT = "docs/screenshots"

/**
 * Where a spec writes a screenshot. By default it is the committed evidence path under docs/screenshots. With
 * LOCKED75_SCREENSHOT_DIR set (for example test-results/screenshots, which git ignores), the same relative layout
 * (m1/, m2/, t05/, ...) is written below that directory instead, so verification runs never overwrite evidence.
 */
export function screenshotPath(evidencePath: string): string {
  const dir = process.env.LOCKED75_SCREENSHOT_DIR
  if (!dir) return evidencePath
  const relative = path.relative(EVIDENCE_ROOT, evidencePath)
  if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error(`Screenshot path outside ${EVIDENCE_ROOT}: ${evidencePath}`)
  return path.join(dir, relative)
}
