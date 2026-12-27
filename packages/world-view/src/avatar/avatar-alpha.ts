export const DIMMED_ALPHA = 0.4;

export function avatarAlpha(fadeIn: number, dimmed: boolean): number {
  return dimmed ? fadeIn * DIMMED_ALPHA : fadeIn;
}
