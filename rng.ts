/** SplitMix64, matching ciphermind-ios SeededRNG. */
const MASK = 0xffff_ffff_ffff_ffffn;
const INC = 0x9e37_79b9_7f4a_7c15n;
const M1 = 0xbf58_476d_1ce4_e5b9n;
const M2 = 0x94d0_49bb_1331_11ebn;

export class SeededRNG {
  state: bigint;

  constructor(seed: bigint | number) {
    this.state = BigInt(seed) & MASK;
  }

  next(): bigint {
    this.state = (this.state + INC) & MASK;
    let z = this.state;
    z = ((z ^ (z >> 30n)) * M1) & MASK;
    z = ((z ^ (z >> 27n)) * M2) & MASK;
    return z ^ (z >> 31n);
  }

  /** A value in [lo, hi], using 53 bits of the next UInt64. */
  float(lo: number, hi: number): number {
    const unit = Number(this.next() >> 11n) / 2 ** 53;
    return lo + (hi - lo) * unit;
  }

  /** An integer in [lo, hiExclusive). */
  int(lo: number, hiExclusive: number): number {
    const span = Math.max(0, Math.floor(hiExclusive) - Math.floor(lo));
    if (span <= 0) return Math.floor(lo);
    return Math.floor(lo) + Number(this.next() % BigInt(span));
  }
}
