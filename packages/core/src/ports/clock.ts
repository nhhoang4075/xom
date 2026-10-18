/** Time source. Real adapter: system clock. Fake: a clock tests can advance. */
export interface Clock {
  now(): Date;
}
