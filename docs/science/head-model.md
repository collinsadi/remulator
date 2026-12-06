# The head as a volume conductor

Where the electrodes are on a spherical head, and what potential a current dipole inside that head raises at each of them.

The code is in `packages/engine/src/head/`:

- `vector.ts`: three-component vectors.
- `sites.ts`: the 10-20 and 10-10 sites as directions, the mastoids, a site moved along the scalp, the eyes and the two eye
  electrodes.
- `sphere.ts`: the head as concentric shells, the scalp potential of a dipole by the shell series and by the closed form, the lead
  field.

Beside it:

- `packages/engine/tests/head-sites.test.ts` and `head-sphere.test.ts`: the unit tests.
- `packages/engine/tests/head-golden.json`: seventeen potentials, verified by `check_sphere.py` and pinned by the unit tests.
- `packages/engine/src/cli/head-export.ts`: a Node script that writes what the Python checks read.
- `tools/validate/checks/head/check_sites.py` and `check_sphere.py`: the checks against MNE-Python and against brute force.

The three engine files use only arithmetic, square roots and the engine's own sine, cosine and arccosine, so they give the same
bits on every machine. They have no dependencies and nothing from Node or a browser. Their numbers (the shells, the angles, the
sizes of the eye) are in the parameter register, under `head.`.

## Frame and units

Metres. The origin is the centre of the sphere. +X points to the subject's left ear, +Y up to the vertex, +Z forward to the nose: a
right-handed frame, that of the 3D model. MNE's head frame is +X right, +Y forward, +Z up; the conversion (x, y, z) to (-x, z, y) is
made in the Python checks only.

Conductivities are in siemens per metre, dipole moments in ampere-metres, potentials in volts. A lead-field entry is in volts per
ampere-metre: times a moment in nanoampere-metres it is a potential in nanovolts, and times `MICROVOLTS_PER_NANOVOLT` (0.001) as
well, in microvolts. A radial dipole of 10 nA m just under the surface of the brain gives a few microvolts above it.

## Sites

A site is a unit vector from the centre. `siteDirections()` builds them all; `siteDirection(name)` returns one.

### Construction

The sites are generated from fractions of arcs, as the 10-20 system (Jasper 1958) and its 10-10 extension (Oostenveld and
Praamstra 2001) are defined. Neither paper was read: the construction is the one commonly described, and it is checked against a
table that was computed independently (see the checks).

- The midline arc, nasion over the vertex to inion, in tenths: Nz, Fpz, AFz, Fz, FCz, Cz, CPz, Pz, POz, Oz, Iz.
- The coronal arc, left preauricular point over the vertex to the right one, in tenths: LPA, T7, C5, C3, C1, Cz, C2, C4, C6, T8, RPA.
- The ring through Fpz, T7, Oz and T8. Each half in tenths: Fpz, Fp1, AF7, F7, FT7, T7, TP7, P7, PO7, O1, Oz, and the mirror image.
- The rows AF, F, FC, C, CP, P and PO. A row is the circle through its ring site, its midline site and the ring site of the other
  side (F7, Fz, F8). Its sites divide each half of that circle equally: F7, F5, F3, F1, Fz. The AF and PO rows have one site between
  (AF3, PO3), the others three.
- The lower ring, a tenth of the midline arc below the first, through the nasion, the preauricular points and the inion: F9, FT9, T9,
  TP9, P9 under F7, FT7, T7, TP7, P7, and the mirror image.

The sphere is the idealisation in which Fpz, T7, Oz and T8 lie on the equator, 90 degrees from Cz. A tenth of the midline arc is
then 22.5 degrees, and the nasion, the inion and the preauricular points lie 112.5 degrees from Cz. `siteDirections(angle)` takes
another nasion angle, for comparison with tables made in other conventions; the engine uses the default.

In polar terms, with the angle from the vertex first and the angle round from the front toward the left ear second: Fpz (90, 0),
Fp1 (90, 18), F7 (90, 54), T7 (90, 90), O1 (90, 162), Fz (45, 0), C3 (45, 90), F3 (59.68, 38.77), AF3 (73.86, 21.71),
FC5 (69.19, 68.84), FC1 (31.35, 43.54).

### TP9, TP10 and the mastoids

TP9 and TP10 are on the lower ring, 18 degrees behind the preauricular points and straight below TP7 and TP8: (112.5, 108) and its
mirror image. That is below the equator and behind the ears, on the upper part of the mastoid bone.

M1 and M2 are not sites of the 10-10 system. They are placed on the meridian of TP9 and TP10, 12.5 degrees further from the vertex:
(125, 108) and its mirror image. On a head 57.6 cm round that is 20 mm below TP9, on the mastoid process behind the lobe of the ear.
The placement follows the template of realistic positions that MNE ships as `colin27_1005` (formerly `standard_1005`), whose M1 is
25 mm behind and 20 mm below its left preauricular point, 22 mm under its TP9. It is a choice, not a standard.

### A site moved along the scalp

`offsetAlongScalp(direction, rightMm, upMm, scalpRadius)` and `siteWithOffset(name, rightMm, upMm, scalpRadius)` move a point by a
distance over the scalp, because a band can sit off its designed place.

- `upMm` is toward the vertex, along the meridian through the point.
- `rightMm` is at right angles to that, along the level circle through the point, clockwise seen from above. On the front of the head
  that is toward the subject's right. On the back it is toward the subject's left, on the left side forward, on the right side
  backward. So a band that has slipped round the head moves all its sites by one `rightMm`.
- The point travels along the great circle that leaves it in the combined direction, for the combined distance.
- At the vertex, where every direction is down, right is the subject's right and up is backward: what both become as a site on the
  forehead climbs to the vertex.

### The eyes and the eye electrodes

`eyes(scalpRadius)` returns the centres of the two eyeballs as positions, and the outer canthi and the electrodes E1 and E2 as
directions. A sphere has no face, so this much is assumed:

- Both eyes are at the height of the nasion: Y = R cos 112.5 degrees.
- The centres of the eyeballs are 63 mm apart, 31.5 mm each side of the midline.
- An eyeball is 24 mm across, and its centre is as deep as lets the eyeball touch the surface of the sphere from inside: 12 mm in
  from the scalp, measured along its own radius.
- Each outer canthus is on the surface of the sphere, at the same height, 14 mm further to the side than the centre of its eye, which
  puts the two canthi 91 mm apart.
- E1 is 10 mm below and 10 mm to the side of the left outer canthus, E2 10 mm above and 10 mm to the side of the right one: the usual
  placement in sleep recording, as open sources restate the AASM manual, which was not read. Both offsets are distances over the scalp,
  applied together with `offsetAlongScalp`.
- These sizes are an adult's and do not change with the size of the head. The 24 mm and 63 mm are common round figures; the 14 mm is
  an estimate. None of the three is taken from a source that was read.

On a head 57 cm round (scalp radius 90.72 mm) the left eye is centred at (31.50, -34.72, 63.24) mm, 0.868 of the scalp radius from
the centre. The left canthus is at (112.50, 32.88) in the polar terms above, E1 at (118.65, 40.07) and E2 at (106.06, -39.44). E1
is 21.7 mm from the centre of the left eye, E2 26.1 mm from the centre of the right.

## Potentials

### The head

`createHead(circumference)` makes a head. Its scalp radius is the circumference over 2 pi. It has four concentric shells with the
relative radii and conductivities that MNE's `make_sphere_model` has by default (read in MNE's source):

| Shell               | Outer radius / scalp radius | Conductivity, S/m |
| ------------------- | --------------------------- | ----------------- |
| brain               | 0.90                        | 0.33              |
| cerebrospinal fluid | 0.92                        | 1.0               |
| skull               | 0.97                        | 0.004             |
| scalp               | 1.00                        | 0.33              |

Other shells can be passed. Electrodes are points on the outer surface.

### Notation

R is the scalp radius and e the unit vector toward the electrode, so the electrode is at the point r = R e. The dipole is at the
point r_q, with moment q. A name stands for a vector or for its length, as the formula around it makes plain. Then

```
f   = |r_q| / R                    the dipole's eccentricity
u   = r_q / |r_q|                  the dipole's own radial direction
x   = u . e                        the cosine of the angle between dipole and electrode, seen from the centre
q_r = q . u                        the radial part of the moment
q_e = q . e - x q_r                the moment along the tangent at the dipole that points to the electrode, times sin(angle)
d   = r - r_q,  d = |d|            from the dipole to the electrode
```

P_n is the Legendre polynomial and P_n' its derivative. sqrt(1 - x^2) P_n'(x) is the associated Legendre function of order 1
without the Condon-Shortley sign, so q_e P_n'(x) is the usual "tangential moment times P_n^1".

### A sphere of one conductivity: the series

Derived here.

```
V = 1 / (4 pi sigma R^2) * sum over n >= 1 of  (2n + 1) / n * f^(n-1) * ( n q_r P_n(x) + q_e P_n'(x) )
```

Derivation. A point source at r_q in an unbounded medium has the potential 1 / (4 pi sigma |r - r_q|), which for r > r_q is
1 / (4 pi sigma) times the sum of r_q^n / r^(n+1) P_n(x). Inside a sphere, a term A_n r^n P_n(x) is added to each order so that no
current crosses r = R, which needs A_n = (n + 1) / n * r_q^n / R^(2n+1). On the surface the two together are
(2n + 1) / n * r_q^n / R^(n+1) P_n(x). A dipole is the derivative of a point source along q with respect to the place of the source,
and the gradient of r_q^n P_n(x) with respect to r_q is r_q^(n-1) ( n P_n(x) u + P_n'(x) (e - x u) ). The order n = 0 is a constant
and drops out, so the mean of V over the sphere is zero.

### A sphere of one conductivity: the closed form

`homogeneousPotential`. Derived here from the series. The potential itself is the one Brody, Terry and Ideker (1973) gave; this is
another arrangement of it.

```
V = 1 / (4 pi sigma) * (  2 (q . d) / d^3  +  ( (q . d) / d + q . e ) / ( R (d + R - e . r_q) )  )
```

Derivation. The surface potential of the point source, summed over n >= 1, is 1 / (4 pi sigma R) times
2 S_1 + S_2, with S_1 the sum of f^n P_n(x) and S_2 the sum of f^n P_n(x) / n. With D = sqrt(1 - 2 f x + f^2) = d / R, the
generating function of the Legendre polynomials gives S_1 = 1 / D - 1, and S_2 = -ln( (1 - f x + D) / 2 ), which can be confirmed by
differentiating with respect to f: the derivative of S_2 is (1 / D - 1) / f. So the point source gives, up to a constant,
1 / (4 pi sigma) * ( 2 / d - ln(R d + R^2 - r . r_q) / R ), and its gradient with respect to r_q, taken along q, is the expression
above: the gradient of the distance d is minus the unit vector along d, and that of r . r_q is r.

Mosher, Leahy and Lewis write the same potential as ((c1 - c2 (r . r_q)) r_q + c2 r_q^2 r) . q, with
c1 = (2 (d . r_q) / d^3 + 1 / d - 1 / r) / (4 pi sigma r_q^2), c2 = (2 / d^3 + (d + r) / (r F)) / (4 pi sigma r_q^2) and
F = d (r d + r^2 - r_q . r) (equations 11 and 25 to 27 of their report, read), and call it an algebraic reformulation of Brody, Terry
and Ideker's. MNE's `_do_eeg_spherepot_coil` computes that form (read). The two arrangements are equal, by algebra and to 2e-14 in
the check. The one used here has no division by r_q^2 and holds at the centre of the sphere. The dipole must be inside the sphere,
not on it.

This solution stands for sources outside the skull, such as the eyes and the scalp muscles: the whole head is taken to have the
conductivity of the scalp.

### Shells: the series

`shellPotential`. For a dipole inside the innermost shell, with sigma_N the conductivity of the scalp:

```
V = 1 / (4 pi sigma_N R^2) * sum over n >= 1 of  (2n + 1) / n * c_n * f^(n-1) * ( n q_r P_n(x) + q_e P_n'(x) )
```

Each order of the series above is multiplied by a coefficient c_n that depends only on the shells. This is the series of de Munck
(1988) and Zhang (1995), in the form Mosher, Leahy and Lewis give it (equation 15 of their report, read; the first two were not
read). It is also derived here, as follows.

Number the shells 1 to N from the inside, with outer radii r_1 < ... < r_N = R and conductivities sigma_1 ... sigma_N. In shell j
the part of the potential of order n is ( A_j r^n + B_j r^-(n+1) ) P_n(x). In shell 1, B_1 is the strength of the source,
r_q^n / (4 pi sigma_1). At each boundary r_j the potential and the radial current sigma dV/dr are continuous, and at R no current
leaves. With s_j = sigma_j / sigma_(j+1), the two conditions at r_j, solved for the inner pair, are

```
(2n + 1) s_j A_j = ( n + (n + 1) s_j ) A_(j+1)  +  (n + 1) (s_j - 1) r_j^-(2n+1) B_(j+1)
(2n + 1) s_j B_j = n (s_j - 1) r_j^(2n+1) A_(j+1)  +  ( (n + 1) + n s_j ) B_(j+1)
```

and the condition at the scalp is n A_N R^(2n+1) = (n + 1) B_N. These are the 2 by 2 transfer matrices of equation 17 of the report
and of MNE's `_fwd_eeg_get_multi_sphere_model_coeffs` (both read). The report prints the radius of the dipole, r_q, in the two
off-diagonal terms where the radius of the scalp belongs; with r_q the coefficients would depend on the depth of the dipole. MNE's
code and this derivation have the radius of the scalp.

`shellCoefficients` carries the pair (u, v) = (A rho^(2n+1), B), taken at the radius rho where it stands, inward from the scalp:

```
at the scalp           (u, v) = (n + 1, n)
across shell j + 1     u  ->  u * (r_j / r_(j+1))^(2n+1)
at the boundary r_j    u  ->  ( (n + (n + 1) s_j) u + (n + 1) (s_j - 1) v ) / (2n + 1)
                       v  ->  ( n (s_j - 1) u + ((n + 1) + n s_j) v ) / (2n + 1)
after the innermost    c_n = n / v
```

The factor 1 / s_j of each boundary is left out; their product, sigma_N / sigma_1, turns the 1 / (4 pi sigma_1) of the source into
the 1 / (4 pi sigma_N) of the formula. At the scalp u + v = 2n + 1 stands for the surface potential, and in shell 1 v stands for
B_1, so the surface term of order n is r_q^n / R^(n+1) * (2n + 1) / v, against (2n + 1) / n for one conductivity: hence n / v. In
this form every factor is a ratio of radii below 1 or a small polynomial in n, so no power overflows at any order.

Two limits, both tested. Shells of one conductivity give c_n = 1. As n grows, c_n tends to the product over the boundaries of
2 sigma_(j+1) / (sigma_j + sigma_(j+1)), which is 0.02368 for the default head; c_1 is 0.8104.

For three shells whose brain and scalp conduct alike, the coefficient reduces to the formula that Hallez et al. (2007) give as
their equation 21, after Ary, Klein and Fender (1981): the term of order n carries X (2n + 1)^3 / (g_n (n + 1) n), with X the
conductivity of the skull over that of the brain and
g_n = ((n + 1) X + n) (n X / (n + 1) + 1) + (1 - X) ((n + 1) X + n) (f_1^(2n+1) - f_2^(2n+1)) - n (1 - X)^2 (f_1 / f_2)^(2n+1).
That equation was read on the open-access page of the review, whose text loses the fraction bars; the layout written here is the one
that agrees with `shellCoefficients`, which it does to 1e-13 in 200 orders for three sets of radii and conductivities (tested).

### Shells: where the series stops

The rule. For a moment of size 1, the term of order n is at most (2n + 1) |c_n| f^(n-1). This follows from the addition theorem of
the Legendre functions, which gives P_n^2 + 2 (P_n^1)^2 / (n (n + 1)) <= 1 and so | n q_r P_n + q_t P_n^1 | <= n (derived here).
Everything after order N is therefore at most

```
max |c|  *  f^N  *  (2N + 3 - (2N + 1) f) / (1 - f)^2
```

and the sum stops at the first N for which that is no more than `SERIES_TOLERANCE` = 1e-12 times 3 |c_1|, the bound of the first
term. `seriesOrders(head, f)` returns that N.

The cap. The coefficients are worked out once per head, for the number of orders the rule gives at the boundary of the innermost
shell, where the series converges slowest: 336 for the default head. No dipole inside the shell needs more. A dipole at 0.3 of the
brain radius takes 24 terms, one at 0.95 takes 221. A head whose innermost shell would need 5000 orders or more is refused, and so is
a dipole that is not inside the innermost shell.

### What MNE computes

MNE does not sum this series. It replaces the head by three dipoles in a sphere of one conductivity, at mu_k r_q with moments
lambda_k q (Berg and Scherg 1994, not read; equation 18 of the report, read; `_fwd_eeg_fit_berg_scherg` in MNE, read). In the terms
of the series this replaces c_n by the sum over k of lambda_k mu_k^(n-1), fitted to the first 200 coefficients. For the default
head MNE finds mu = 0.9434, 0.6643, -0.0216 and lambda sigma_N = 0.1404, 0.6854, -0.0154. Since the largest mu is below 1, the
fitted coefficients fall away with n while the true ones level off at 0.0237: the fit is good for deep dipoles and less good for the
shallowest.

### The lead field

`leadField(head, dipoles, directions, conductor)` returns the potential at each electrode from each dipole with a moment of 1 A m
along its orientation, in volts per ampere-metre, at `values[electrode * dipoles + dipole]`. `conductor` is `'shells'` for dipoles in
the innermost shell and `'homogeneous'` for the sphere of scalp. No reference is taken: the values are potentials whose mean over the
whole sphere is zero, and whatever uses them subtracts its reference.

### Sources

Read:

- MNE-Python 1.13.2, the source: `make_sphere_model`, `_fwd_eeg_get_multi_sphere_model_coeffs` and `_fwd_eeg_fit_berg_scherg` in
  `bem.py`, and `_do_eeg_spherepot_coil` in `forward/_compute_forward_numba.py`. From it: the radii and conductivities of the shells,
  and the coefficients, the closed form and the three-dipole fit as code.
- Mosher JC, Leahy RM, Lewis PS. Matrix kernels for the forward problem in EEG and MEG. Los Alamos technical report LA-UR-97-3812,
  1997: equations 11, 13 to 18 and 25 to 27. It is the report form of their paper "EEG and MEG: forward solutions for inverse
  methods", IEEE Trans Biomed Eng 46:245-259, 1999, which was not read.
- Hallez H, Vanrumste B, Grech R, et al. Review on solving the forward problem in EEG source analysis. J NeuroEng Rehabil 4:46,
  2007: equation 21, in the text of the open-access page, which loses the fraction bars.
- The site tables shipped in MNE-Python, as data: `spherical_1005` (from the eeg-positions package), `easycap-M1`, `colin27_1005`
  and `fsaverage_1005`.

Not read. Unless noted, the details are as the report or the review above cites them; the last three are given as they are
commonly cited:

- de Munck JC. The potential distribution in a layered anisotropic spheroidal volume conductor. J Appl Phys 64:464-470, 1988. Its
  details are from a bibliographic listing. The report cites the later de Munck JC, Peters MJ. A fast method to compute the potential
  in the multisphere model. IEEE Trans Biomed Eng 40:1166-1174, 1993.
- Zhang Z. A fast method to compute surface potentials generated by dipoles within multilayer anisotropic spheres. Phys Med Biol
  40:335-349, 1995.
- Berg P, Scherg M. A fast method for forward computation of multiple-shell spherical head models. Electroenceph clin Neurophysiol
  90:58-64, 1994.
- Brody DA, Terry FH, Ideker RE. Eccentric dipole in a spherical medium: generalized expression for surface potentials. IEEE Trans
  Biomed Eng, March 1973, pages 141-143.
- Ary JP, Klein SA, Fender DH. Location of sources of evoked scalp potentials: corrections for skull and scalp thicknesses. IEEE
  Trans Biomed Eng 28:447-452, 1981. The review also names Salu et al., IEEE Trans Biomed Eng 37:699-705, 1990, for its equation 21.
- Jasper HH. The ten-twenty electrode system of the International Federation. Electroenceph clin Neurophysiol 10:371-375, 1958.
- Oostenveld R, Praamstra P. The five percent electrode system for high-resolution EEG and ERP measurements. Clin Neurophysiol
  112:713-719, 2001.
- The AASM manual for the scoring of sleep and associated events, for the placement of E1 and E2.

Derived here: the series for one conductivity and for the shells, the recursion for the coefficients, the arrangement of the closed
form, and the bound that stops the series.

Assumed: the sizes of the eye model, the place of the mastoid electrodes, and the meaning of `rightMm`.

## Checks

The commands run from the root of the repository, with Node 24 or later on the PATH. The Python checks run in the validation
environment, which holds MNE, numpy and scipy.

```sh
npx vitest run packages/engine/tests/head-sites.test.ts packages/engine/tests/head-sphere.test.ts
uv run --project tools/validate python tools/validate/checks/head/check_sites.py
uv run --project tools/validate python tools/validate/checks/head/check_sphere.py
```

Each Python check runs `head-export.ts` itself, prints one table and exits non-zero if a line fails. The numbers below are from
MNE 1.13.2, scipy 1.18.1 and numpy 2.5.5.

### 1. Sites against MNE's montages (`check_sites.py`)

The reference for the construction is `spherical_1005`: an idealised spherical montage computed by the eeg-positions package, by the
same construction of arc fractions and three-point circles. It and its two subsets, `spherical_1010` and `spherical_1020`, are the
only tables in MNE made that way, and it has every site generated here except the mastoids. It is in another convention: the nasion,
the inion and the preauricular points are on its equator, so a tenth of its midline arc is 18 degrees. Two comparisons follow.

- The construction, run in that convention (`siteDirections(90)`), against the table: 75 sites, largest error 0.0044 degrees (F5).
  The table has four decimals.
- The sites as the engine uses them, against the table with every angle from the vertex stretched by 112.5 / 90: 75 sites, largest
  error 0.36 degrees (F5). The stretch is exact on the midline, the coronal arc and the two rings, where the error is under 0.005
  degrees; a row circle does not stay a circle under it, which is the 0.08 to 0.36 degrees on the row sites.

Both are within the target of 2 degrees. The engine's convention is also checked against its definition with no table: the 49 sites
on the arcs and rings are at their stated angles to 1e-13 degrees, and in each row the sites lie in the plane of their three anchors
and are equally spaced, to 1e-14 degrees.

The other spherical table in MNE, `easycap-M1`, is reported and is not a target. It differs from the model by up to 5.2 degrees (FC3,
FC4), 1.9 degrees on average, with 49 of 73 sites within 2 degrees. Two things make the difference. Its tenth is 23 degrees, not
22.5, which moves the ring by 2 degrees and the lower ring by 2.5. And its row sites are not placed by arc fractions: with the
construction run at 23 degrees to a tenth, all 45 of its sites on the arcs and rings agree with it exactly, and its 28 row sites
still differ by up to 4.5 degrees (FC3 4.5, CP3 3.9, AF3 and PO3 3.5). The table gives FC3 53 degrees from the vertex and CP3 52,
which no symmetric construction does.

Realistic templates differ more, as a head is not a sphere. A sphere is fitted by least squares to the 72 electrode sites common to
the template and the model, each site is projected on it from its centre, and the whole is turned by the rotation that best matches
the model.

| In degrees                                        | `colin27_1005`                       | `fsaverage_1005`                    |
| ------------------------------------------------- | ------------------------------------ | ----------------------------------- |
| What it is                                        | one head; formerly `standard_1005`   | an average head                     |
| Fitted sphere                                     | radius 97.8 mm                       | radius 97.8 mm                      |
| Turn that best matches the model                  | 4.8                                  | 0.9                                 |
| Sites on and above the ring (61)                  | max 6.6 (FT8), mean 2.5, 29 within 2 | max 5.0 (F7), mean 2.3, 31 within 2 |
| The same without the turn                         | max 8.6 (Oz), mean 4.6               | max 5.4 (P7), mean 2.4              |
| Lower ring and inion (11)                         | max 7.2 (T10), mean 5.7              | max 5.7 (T10), mean 4.1             |
| Nasion, LPA, RPA                                  | max 6.8, mean 6.5                    | max 8.9, mean 6.3                   |
| Mastoids                                          | 4.0 and 4.1                          | not in the template                 |
| On and above the ring, with 23 degrees to a tenth | mean 2.4                             | mean 1.8                            |
| On and above the ring, with 18 degrees to a tenth | mean 14.0                            | mean 14.6                           |

The largest differences are at the temples and below the ring, where a head is flatter and longer than a sphere. The last two rows
run the same comparison in the other conventions. With a tenth of 18 degrees, the convention of `spherical_1005`, the sites are 14
degrees off on average: an equator through Fpz, T7, Oz and T8 is the one that fits a head. With a tenth of 23 degrees, that of
`easycap-M1`, they are 2.4 and 1.8 degrees off, against 2.5 and 2.3 for the 22.5 degrees used here: half a degree more to the tenth
would fit the average head a little better.

The eyes and the eye electrodes have no reference in MNE. The check prints where the model puts them.

### 2. The series against brute force (`check_sphere.py`)

One head 57 cm round, the default shells, 79 electrodes (every generated site, E1 and E2), and a grid of 162 dipoles: nine depths
from 0.3 to 0.95 of the brain radius, six directions from the centre, one radial and two tangential orientations at each.

| Check                                                                                                     | Largest error | Target |
| --------------------------------------------------------------------------------------------------------- | ------------- | ------ |
| Coefficients c_1 to c_336 against an exact solution of the boundary conditions in rational arithmetic     | 1.8e-15       | 1e-12  |
| Coefficients against the ones MNE computes for its fit                                                    | 1.8e-15       | 1e-12  |
| Potentials against the series summed in Python: exact coefficients, scipy's Legendre functions, 400 terms | 1.6e-14       | 1e-10  |
| The seventeen pinned values, each recomputed from its own numbers                                         | 1.6e-14       | 1e-10  |

Errors of potentials are fractions of the largest potential of the dipole's pattern. The Python sum is written from the formula
with the tangent vector and the associated Legendre function, not from the code of `sphere.ts`, and its coefficients come from
solving the 2N - 1 boundary conditions of each order by elimination in fractions, not from the transfer matrices.

### 3. The closed form against brute force (`check_sphere.py`)

150 dipoles in a sphere of the conductivity of the scalp: eight depths from the centre to 0.99 of the scalp radius, the same
directions and orientations, and the centres of the two eyes with moments along each axis.

| Check                                                                     | Largest error | Target |
| ------------------------------------------------------------------------- | ------------- | ------ |
| Closed form against the one-shell series summed in Python, 8000 terms     | 3.0e-13       | 1e-10  |
| Closed form against the closed form in MNE's code, one dipole with mu = 1 | 2.0e-14       | 1e-10  |

### 4. The series against MNE's forward solution (`check_sphere.py`)

MNE's forward solution for the same head (`make_sphere_model`, `make_forward_solution`), electrodes and dipoles. The mean over the
electrodes is taken from each pattern on both sides, and the error is a fraction of the largest potential of the pattern.

| Depth, of the brain radius | Terms summed | Largest error | Radial | Tangential |
| -------------------------- | ------------ | ------------- | ------ | ---------- |
| 0.30                       | 24           | 0.08%         | 0.06%  | 0.08%      |
| 0.40                       | 31           | 0.11%         | 0.07%  | 0.11%      |
| 0.50                       | 40           | 0.12%         | 0.08%  | 0.12%      |
| 0.60                       | 52           | 0.14%         | 0.08%  | 0.14%      |
| 0.70                       | 71           | 0.16%         | 0.08%  | 0.16%      |
| 0.80                       | 101          | 0.19%         | 0.09%  | 0.19%      |
| 0.85                       | 126          | 0.24%         | 0.11%  | 0.24%      |
| 0.90                       | 162          | 0.32%         | 0.15%  | 0.32%      |
| 0.95                       | 221          | 0.45%         | 0.34%  | 0.45%      |

The target of 2% holds over the whole grid. The difference that remains is MNE's approximation and not an error of either side:
the same series, summed in Python with the coefficients of MNE's three dipoles in place of the true ones, reproduces MNE's forward
solution to 5e-15.

The approximation grows worse toward the surface of the brain. The check also sums the exact series and the series with MNE's
coefficients in Python at depths outside the grid, at the generated sites and at 2000 points spread over the scalp together with the
point straight above the dipole. The worst dipole at each depth:

| Depth, of the brain radius | At the generated sites | Anywhere on the scalp |
| -------------------------- | ---------------------- | --------------------- |
| 0.05                       | 0.02%                  | 0.01%                 |
| 0.30                       | 0.08%                  | 0.06%                 |
| 0.60                       | 0.13%                  | 0.11%                 |
| 0.90                       | 0.32%                  | 0.25%                 |
| 0.95                       | 0.45%                  | 0.51%                 |
| 0.97                       | 0.73%                  | 1.10%                 |
| 0.98                       | 1.08%                  | 1.59%                 |
| 0.99                       | 1.64%                  | 2.30%                 |
| 0.995                      | 2.02%                  | 2.77%                 |
| 0.999                      | 2.40%                  | 3.21%                 |

So MNE's forward solution is within 2% of the series for every dipole up to 0.98 of the brain radius, wherever the electrodes are.
It misses 2% only in the outer 1 to 2 percent of the brain radius, the last millimetre or so under the surface of the brain (the
last 0.4 mm at the generated sites), and there the series is the one to trust.

### Unit tests

`head-sites.test.ts` and `head-sphere.test.ts`, 56 tests: unit vectors, the mirror in X, Cz at +Y and Fpz at +Z, the arc fractions, the rows,
the offsets, the eyes; the symmetry of a radial dipole about its axis, mirrored dipoles, the largest potential above a radial
dipole, linearity in the moment, a mean of zero over the sphere, the convergence of the series when its number of terms and its cap
are doubled, the closed form against the series and against the form of Mosher, Leahy and Lewis, the three-shell formula, the
pinned values, and that the engine files use nothing but exact operations.

To pin other values, run `node packages/engine/src/cli/head-export.ts golden > packages/engine/tests/head-golden.json`, format the
file, run `check_sphere.py`, and only when it passes copy the numbers into `head-sphere.test.ts`.

## Limits

- The head is a sphere. Above the ring, realistic sites lie about 2.5 degrees from these on average and up to 7 at the temples; on
  the lower ring they lie 4 to 6 degrees away on average, and the preauricular points of the average head 8 to 9.
- The dipole of the shell series must be inside the innermost shell. Sources in the fluid, the skull or the scalp are not solved in
  the shells; the one-conductivity sphere stands in for those outside the skull and ignores the skull between them and far electrodes.
- An electrode is a point. No reference is applied.
- The mastoid sites, the eye model and the meaning of `rightMm` are choices made here, stated above.
