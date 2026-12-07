/** `VISUAL_BASELINES=generate` runs the matrix while its baselines are not committed yet. */
export function generating(): boolean {
  return process.env.VISUAL_BASELINES === "generate";
}
