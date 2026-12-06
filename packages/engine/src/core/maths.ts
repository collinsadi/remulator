// The engine's own maths.
//
// A night has to be the same on every machine, to the last bit. The language defines addition,
// subtraction, multiplication and division exactly, and square root is correctly rounded by every
// processor. It leaves sine, cosine, the exponential, the logarithm and their relatives to each
// implementation, and browsers differ in the last bit. So the engine uses these versions, which
// are built from the exact operations alone and therefore give the same bits everywhere.
//
// They are accurate to a few units in the last place. Being the same everywhere is what matters.

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
export const HALF_PI = 1.5707963267948966;
export const LN2 = 0.6931471805599453;
export const LN10 = 2.302585092994046;
export const SQRT2 = 1.4142135623730951;

// ---------------------------------------------------------------- powers of two

// 2^k for every k a double can hold, by repeated doubling and halving, which are exact.
const POW2_OFFSET = 1100;
const POW2 = new Float64Array(2 * POW2_OFFSET + 1);
{
  let up = 1;
  let down = 1;
  for (let k = 0; k <= POW2_OFFSET; k += 1) {
    POW2[POW2_OFFSET + k] = up;
    POW2[POW2_OFFSET - k] = down;
    up *= 2;
    down *= 0.5;
  }
}

/** 2 to the power of a whole number, exactly. Infinity above 1023, zero below -1074. */
export function pow2(k: number): number {
  if (k > POW2_OFFSET) return Infinity;
  if (k < -POW2_OFFSET) return 0;
  return POW2[POW2_OFFSET + k]!;
}

// 1 / n! for the series below. Each is one correctly rounded division of 1 by an exact whole number.
const INVERSE_FACTORIAL = new Float64Array(23);
{
  let factorial = 1;
  INVERSE_FACTORIAL[0] = 1;
  for (let n = 1; n < INVERSE_FACTORIAL.length; n += 1) {
    factorial *= n;
    INVERSE_FACTORIAL[n] = 1 / factorial;
  }
}
const F = INVERSE_FACTORIAL;

// ---------------------------------------------------------------- exponential and logarithm

// ln 2 in two parts. The first has trailing zero bits, so a whole number times it is exact.
const LN2_HI = 6.9314718036912381649e-1;
const LN2_LO = 1.90821492927058770002e-10;
const INV_LN2 = 1.442695040888963387;

/** e to the power x. */
export function exp(x: number): number {
  if (x !== x) return NaN;
  if (x > 709.782712893384) return Infinity;
  if (x < -745.1332191019412) return 0;
  // x = k ln 2 + r, with r no larger than half of ln 2.
  const k = Math.floor(x * INV_LN2 + 0.5);
  const r = x - k * LN2_HI - k * LN2_LO;
  // e^r by its series, to the term that no longer changes a double.
  let p = F[13]!;
  for (let n = 12; n >= 2; n -= 1) p = p * r + F[n]!;
  p = 1 + r + r * r * p;
  // Scaling by 2^k in two steps keeps the ends of the range from overflowing early.
  if (k > 1000) return p * pow2(k - 1000) * pow2(1000);
  if (k < -1000) return p * pow2(k + 1000) * pow2(-1000);
  return p * pow2(k);
}

const TWO_54 = 18014398509481984;
const MIN_NORMAL = 2.2250738585072014e-308;

/** The natural logarithm. */
export function log(x: number): number {
  if (x !== x || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return Infinity;
  // x = m 2^k with m in [1, 2), found by exact multiplications by powers of two.
  let m = x;
  let k = 0;
  if (m < MIN_NORMAL) {
    m *= TWO_54;
    k = -54;
  }
  for (let s = 512; s >= 1; s /= 2) {
    if (m >= pow2(s)) {
      m *= pow2(-s);
      k += s;
    }
  }
  for (let s = 512; s >= 1; s /= 2) {
    if (m < pow2(1 - s)) {
      m *= pow2(s);
      k -= s;
    }
  }
  // Centre m on 1, so the series below runs on a small number.
  if (m > SQRT2) {
    m *= 0.5;
    k += 1;
  }
  // ln m = 2 atanh(s), s = (m - 1) / (m + 1): s is at most 0.172.
  const s = (m - 1) / (m + 1);
  const z = s * s;
  let p = 1 / 25;
  for (let n = 23; n >= 3; n -= 2) p = p * z + 1 / n;
  const lnM = 2 * s * (1 + z * p);
  return k * LN2_HI + (lnM + k * LN2_LO);
}

export function log2(x: number): number {
  return log(x) / LN2;
}

export function log10(x: number): number {
  return log(x) / LN10;
}

/** x to the power y, for x of zero or more. */
export function pow(x: number, y: number): number {
  if (y === 0) return 1;
  if (x === 0) return y > 0 ? 0 : Infinity;
  if (x < 0 || x !== x || y !== y) return NaN;
  return exp(y * log(x));
}

/** e to the power x, less 1, without losing the small answer when x is small. */
export function expm1(x: number): number {
  if (x !== x) return NaN;
  if (x > 0.5 || x < -0.5) return exp(x) - 1;
  // The series itself, which has no 1 to cancel against.
  let p = F[18]!;
  for (let n = 17; n >= 2; n -= 1) p = p * x + F[n]!;
  return x + x * x * p;
}

/** The hyperbolic tangent. */
export function tanh(x: number): number {
  if (x !== x) return NaN;
  const a = x < 0 ? -x : x;
  if (a > 20) return x < 0 ? -1 : 1;
  const e = expm1(2 * a);
  const t = e / (e + 2);
  return x < 0 ? -t : t;
}

// ---------------------------------------------------------------- sine and cosine

// pi / 2 in three parts, each with trailing zero bits, so a whole number times each is exact.
const PIO2_1 = 1.57079632673412561417;
const PIO2_2 = 6.0771005063039659766e-11;
const PIO2_3 = 2.0222662487111664558e-21;
const PIO2_3T = 8.47842766036889956997e-32;
const TWO_OVER_PI = 6.36619772367581382433e-1;

// The quarter turn the last reduced angle fell in. Set by reduce().
let quadrant = 0;

/** Brings an angle to within a quarter of pi of zero, and notes the quarter turn it was in. */
function reduce(x: number): number {
  const n = Math.floor(x * TWO_OVER_PI + 0.5);
  quadrant = n - 4 * Math.floor(n / 4);
  return x - n * PIO2_1 - n * PIO2_2 - n * PIO2_3 - n * PIO2_3T;
}

// Sine and cosine on [-pi/4, pi/4] by their series, to the term that no longer changes a double.
function sinKernel(r: number): number {
  const z = r * r;
  let p = F[19]!;
  p = p * z - F[17]!;
  p = p * z + F[15]!;
  p = p * z - F[13]!;
  p = p * z + F[11]!;
  p = p * z - F[9]!;
  p = p * z + F[7]!;
  p = p * z - F[5]!;
  p = p * z + F[3]!;
  return r - r * z * p;
}

function cosKernel(r: number): number {
  const z = r * r;
  let p = F[20]!;
  p = p * z - F[18]!;
  p = p * z + F[16]!;
  p = p * z - F[14]!;
  p = p * z + F[12]!;
  p = p * z - F[10]!;
  p = p * z + F[8]!;
  p = p * z - F[6]!;
  p = p * z + F[4]!;
  return 1 - 0.5 * z + z * z * p;
}

/**
 * The sine of an angle in radians. Accurate for angles up to about a million; the engine keeps its
 * phases far below that.
 */
export function sin(x: number): number {
  if (x !== x || x === Infinity || x === -Infinity) return NaN;
  const r = reduce(x);
  switch (quadrant) {
    case 0:
      return sinKernel(r);
    case 1:
      return cosKernel(r);
    case 2:
      return -sinKernel(r);
    default:
      return -cosKernel(r);
  }
}

/** The cosine of an angle in radians. */
export function cos(x: number): number {
  if (x !== x || x === Infinity || x === -Infinity) return NaN;
  const r = reduce(x);
  switch (quadrant) {
    case 0:
      return cosKernel(r);
    case 1:
      return -sinKernel(r);
    case 2:
      return -cosKernel(r);
    default:
      return sinKernel(r);
  }
}

// ---------------------------------------------------------------- arctangent

/** The angle whose tangent is x, between -pi/2 and pi/2. */
export function atan(x: number): number {
  if (x !== x) return NaN;
  const negative = x < 0;
  let t = negative ? -x : x;
  const beyondOne = t > 1;
  if (beyondOne) t = 1 / t;
  // Halve the angle twice: tan(a / 2) = tan a / (1 + sqrt(1 + tan² a)).
  t = t / (1 + Math.sqrt(1 + t * t));
  t = t / (1 + Math.sqrt(1 + t * t));
  // The series on an angle of at most pi / 16.
  const z = t * t;
  let p = 1 / 23;
  for (let n = 21; n >= 3; n -= 2) p = 1 / n - z * p;
  let angle = 4 * (t - t * z * p);
  if (beyondOne) angle = HALF_PI - angle;
  return negative ? -angle : angle;
}

/** The angle of the point (x, y), between -pi and pi. */
export function atan2(y: number, x: number): number {
  if (x !== x || y !== y) return NaN;
  if (x > 0) return atan(y / x);
  if (x < 0) return y >= 0 ? atan(y / x) + PI : atan(y / x) - PI;
  if (y > 0) return HALF_PI;
  if (y < 0) return -HALF_PI;
  return 0;
}

/** The angle whose sine is x. */
export function asin(x: number): number {
  if (x > 1 || x < -1 || x !== x) return NaN;
  return atan2(x, Math.sqrt((1 - x) * (1 + x)));
}

/** The angle whose cosine is x. */
export function acos(x: number): number {
  if (x > 1 || x < -1 || x !== x) return NaN;
  return atan2(Math.sqrt((1 - x) * (1 + x)), x);
}

// ---------------------------------------------------------------- the normal distribution

// Coefficients of a rational approximation to the inverse of the normal distribution function
// (P. J. Acklam, 2003). Its relative error is about one part in a billion.
const A = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
const B = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
const C = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
const D = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
const P_LOW = 0.02425;

/** The value below which a standard normal variable falls with probability p (0 < p < 1). */
export function normalQuantile(p: number): number {
  if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
  if (p < P_LOW) {
    const q = Math.sqrt(-2 * log(p));
    return (
      (((((C[0]! * q + C[1]!) * q + C[2]!) * q + C[3]!) * q + C[4]!) * q + C[5]!) /
      ((((D[0]! * q + D[1]!) * q + D[2]!) * q + D[3]!) * q + 1)
    );
  }
  if (p > 1 - P_LOW) {
    const q = Math.sqrt(-2 * log(1 - p));
    return (
      -(((((C[0]! * q + C[1]!) * q + C[2]!) * q + C[3]!) * q + C[4]!) * q + C[5]!) /
      ((((D[0]! * q + D[1]!) * q + D[2]!) * q + D[3]!) * q + 1)
    );
  }
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((A[0]! * r + A[1]!) * r + A[2]!) * r + A[3]!) * r + A[4]!) * r + A[5]!) * q) /
    (((((B[0]! * r + B[1]!) * r + B[2]!) * r + B[3]!) * r + B[4]!) * r + 1)
  );
}

// ---------------------------------------------------------------- small helpers

export function clamp(x: number, low: number, high: number): number {
  return x < low ? low : x > high ? high : x;
}

/** 0 below `from`, 1 above `to`, and a smooth S-shaped rise between. */
export function smoothstep(from: number, to: number, x: number): number {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/** The logistic curve: 1 / (1 + e^-x). */
export function sigmoid(x: number): number {
  return 1 / (1 + exp(-x));
}
