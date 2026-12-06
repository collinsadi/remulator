"""Checks the scalp potentials of the head model (packages/engine/src/head/sphere.ts) against brute force and against MNE-Python.

Run it in the Python environment that holds MNE, numpy and scipy:

    python check_sphere.py [--export FILE] [--golden FILE]

Without --export the script runs `node packages/engine/src/cli/head-export.ts sphere` from the engine, which needs Node 24 or later on
the PATH. --export reads a file made by that command instead. --golden names the pinned values to
verify; the default is packages/engine/tests/head-golden.json.

What is compared, for one head 57 cm round with MNE's default four shells:

  1. The coefficient of each order of the shell series, against an exact solution of the boundary
     conditions in rational arithmetic, and against the coefficients MNE computes for its own fit.
  2. The potentials of a grid of dipoles at every generated site, against the same series summed in
     Python: exact coefficients, scipy's Legendre functions, more terms.
  3. The closed form for a sphere of one conductivity, against its series summed in Python, and
     against the closed form in MNE's code.
  4. The potentials against MNE's forward solution. MNE does not sum the series: it replaces the
     head by three dipoles in a sphere of one conductivity (Berg and Scherg), fitted to the
     coefficients of the series. The same series summed with the coefficients of MNE's three
     dipoles must reproduce MNE's forward solution, which shows that any gap is the fit's.
  5. The pinned values in golden.json, each recomputed from its own numbers.

Potentials compared with MNE are referenced first: the mean over the electrodes is taken from each
pattern on both sides. An error is given as a fraction of the largest potential of the dipole's
pattern. The script prints one table and exits non-zero if any line fails.

After the table, for information, it prints how far MNE's fit is from the exact series at depths inside
and outside the grid, both summed here: at the generated sites, and at points spread over the scalp.

Frames. The export is in the frame of the model: +X toward the left ear, +Y up, +Z forward. MNE's head
frame has +X right, +Y forward, +Z up. The conversion is done here, in `to_mne`.
"""

import argparse
import json
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

import mne
import numpy as np
import scipy.special

HERE = Path(__file__).resolve().parent
REPOSITORY = HERE.parents[3]
EXPORT = REPOSITORY / 'packages/engine/src/cli/head-export.ts'

SERIES_TARGET = 1e-10
COEFFICIENT_TARGET = 1e-12
FIT_TARGET = 1e-8
MNE_TARGET = 0.02

# Orders summed by brute force: far more than either series needs.
SHELL_ORDERS = 400
HOMOGENEOUS_ORDERS = 8000

# Scalp points for the comparison of MNE's fit with the exact series away from the electrodes.
LATTICE_POINTS = 2000


def load_export(mode, path):
    """The JSON that `node packages/engine/src/cli/head-export.ts <mode>` writes, from a file or by running it."""
    if path is not None:
        return json.loads(Path(path).read_text())
    done = subprocess.run(['node', str(EXPORT), mode], capture_output=True, text=True, check=False)
    if done.returncode != 0:
        sys.stderr.write(done.stderr)
        sys.exit('Could not run head-export.ts. Node 24 or later must be on the PATH, or pass --export FILE.')
    return json.loads(done.stdout)


def to_mne(vectors):
    """From the model's frame (+X left, +Y up, +Z forward) to MNE's head frame (+X right, +Y forward, +Z up)."""
    v = np.asarray(vectors, float)
    return np.stack([-v[..., 0], v[..., 2], v[..., 1]], axis=-1)


def exact_coefficients(shells, orders):
    """The coefficient of each order, from the boundary conditions solved exactly.

    In shell j the part of the potential of order n is A_j r^n + B_j r^-(n+1), with B_1 = 1 for the
    source. The potential and the radial current are continuous at each boundary and no current
    leaves the outer surface: 2N - 1 equations for A_1 and the A_j, B_j of the other shells. They are
    solved by elimination in fractions, with the radii and conductivities taken as the decimal
    numbers they are written as, so the only rounding is the last conversion to a double.
    """
    radii = [Fraction(repr(shell['relativeRadius'])) for shell in shells]
    sigma = [Fraction(repr(shell['conductivity'])) for shell in shells]
    count = len(shells)
    size = 2 * count - 1

    def a_index(j):
        return 0 if j == 1 else 2 * (j - 1) - 1

    def b_index(j):
        return 2 * (j - 1)

    coefficients = []
    for n in range(1, orders + 1):
        matrix = [[Fraction(0)] * size for _ in range(size)]
        rhs = [Fraction(0)] * size
        row = 0
        for j in range(1, count):
            r = radii[j - 1]
            rising = r**n
            falling = 1 / r ** (n + 1)
            rising_slope = n * rising / r
            falling_slope = -(n + 1) * falling / r
            # The potential is continuous.
            matrix[row][a_index(j)] += rising
            matrix[row][a_index(j + 1)] -= rising
            matrix[row][b_index(j + 1)] -= falling
            if j == 1:
                rhs[row] -= falling
            else:
                matrix[row][b_index(j)] += falling
            row += 1
            # The radial current is continuous.
            matrix[row][a_index(j)] += sigma[j - 1] * rising_slope
            matrix[row][a_index(j + 1)] -= sigma[j] * rising_slope
            matrix[row][b_index(j + 1)] -= sigma[j] * falling_slope
            if j == 1:
                rhs[row] -= sigma[j - 1] * falling_slope
            else:
                matrix[row][b_index(j)] += sigma[j - 1] * falling_slope
            row += 1
        # No current leaves the outer surface, at radius 1.
        if count == 1:
            matrix[row][0] += n
            rhs[row] += n + 1
        else:
            matrix[row][a_index(count)] += n
            matrix[row][b_index(count)] -= n + 1
        for column in range(size):
            pivot = next(i for i in range(column, size) if matrix[i][column] != 0)
            matrix[column], matrix[pivot] = matrix[pivot], matrix[column]
            rhs[column], rhs[pivot] = rhs[pivot], rhs[column]
            for i in range(column + 1, size):
                if matrix[i][column] != 0:
                    factor = matrix[i][column] / matrix[column][column]
                    for k in range(column, size):
                        matrix[i][k] -= factor * matrix[column][k]
                    rhs[i] -= factor * rhs[column]
        solution = [Fraction(0)] * size
        for i in range(size - 1, -1, -1):
            rest = rhs[i] - sum(matrix[i][k] * solution[k] for k in range(i + 1, size))
            solution[i] = rest / matrix[i][i]
        surface = solution[0] + 1 if count == 1 else solution[a_index(count)] + solution[b_index(count)]
        # The same order in a sphere of the outer conductivity alone has (2n + 1) / n at the surface.
        coefficients.append(float(sigma[-1] / sigma[0] * surface * n / (2 * n + 1)))
    return np.array(coefficients)


def legendre_series(coefficients, position, moment, directions, radius, conductivity):
    """The series summed as it is written, at every direction, in volts.

    V = 1 / (4 pi sigma R^2) * sum over n of (2n + 1) / n * c_n * f^(n-1) * (n q_r P_n(cos g) + q_t P_n^1(cos g))

    with q_r the moment along the dipole's radius, q_t the moment along the tangent at the dipole that
    points toward the electrode, g the angle between dipole and electrode seen from the centre, and
    P_n^1 = sin g * dP_n/dx, the associated Legendre function without the Condon-Shortley sign.
    """
    position = np.asarray(position, float)
    moment = np.asarray(moment, float)
    directions = np.asarray(directions, float)
    distance = np.linalg.norm(position)
    outward = position / distance if distance > 0 else np.array([0.0, 1.0, 0.0])
    cosine = np.clip(directions @ outward, -1.0, 1.0)
    sine = np.sqrt(1.0 - cosine**2)
    orders = len(coefficients)
    n = np.arange(1, orders + 1)
    both = scipy.special.legendre_p_all(orders, cosine, diff_n=1)
    legendre = both[0][1:]
    associated = sine * both[1][1:]
    radial = moment @ outward
    tangent = directions - cosine[:, None] * outward
    tangent = np.where(sine[:, None] > 1e-12, tangent / np.maximum(sine[:, None], 1e-300), 0.0)
    tangential = tangent @ moment
    weight = (2 * n + 1) / n * coefficients * (distance / radius) ** (n - 1.0)
    terms = weight[:, None] * (n[:, None] * radial * legendre + tangential[None, :] * associated)
    return terms.sum(axis=0) / (4 * np.pi * conductivity * radius**2)


def pattern_error(values, reference):
    """The largest difference of each row, as a fraction of the largest value of the reference row."""
    return np.abs(values - reference).max(axis=1) / np.abs(reference).max(axis=1)


def referenced(values):
    """Each row less its mean over the electrodes."""
    return values - values.mean(axis=1, keepdims=True)


def mne_sphere(head):
    shells = head['shells']
    return mne.make_sphere_model(
        r0=(0.0, 0.0, 0.0),
        head_radius=head['scalpRadius'],
        relative_radii=[shell['relativeRadius'] for shell in shells],
        sigmas=[shell['conductivity'] for shell in shells],
    )


def mne_forward(sphere, head, names, directions, dipoles):
    """MNE's EEG forward solution for the dipoles, one row a dipole, in volts per ampere-metre."""
    info = mne.create_info(list(names), 1000.0, 'eeg')
    places = to_mne(np.asarray(directions) * head['scalpRadius'])
    info.set_montage(mne.channels.make_dig_montage(ch_pos=dict(zip(names, places)), coord_frame='head'))
    # Each place once: MNE gives the three axes of a dipole at each.
    index = {}
    for dipole in dipoles:
        index.setdefault(tuple(dipole['position']), len(index))
    rr = to_mne(np.array(list(index)))
    normals = np.tile([0.0, 0.0, 1.0], (len(rr), 1))
    src = mne.setup_volume_source_space(pos={'rr': rr, 'nn': normals})
    forward = mne.make_forward_solution(info, trans=None, src=src, bem=sphere, meg=False, eeg=True, mindist=0.0)
    if forward['nsource'] != len(rr) or not np.allclose(forward['source_rr'], rr):
        sys.exit('MNE dropped or moved a dipole.')
    gain = forward['sol']['data']
    rows = []
    for dipole in dipoles:
        column = 3 * index[tuple(dipole['position'])]
        rows.append(gain[:, column : column + 3] @ to_mne(dipole['orientation']))
    return np.array(rows)


def mne_closed_form(radius, conductivity, directions, dipoles):
    """The closed form for one conductivity as MNE's code has it: its sphere routine with one dipole."""
    try:
        from mne.forward._compute_forward_numba import _do_eeg_spherepot_coil
    except ImportError:
        return None
    places = to_mne(np.asarray(directions) * radius)
    rr = to_mne(np.array([dipole['position'] for dipole in dipoles]))
    gain = _do_eeg_spherepot_coil(
        rr, places, np.ones(len(places)), np.arange(len(places)), np.zeros(3), radius, np.array([1.0]), np.array([1.0 / conductivity])
    )
    moments = to_mne(np.array([dipole['orientation'] for dipole in dipoles]))
    return np.array([moments[i] @ gain[3 * i : 3 * i + 3] for i in range(len(dipoles))])


def grid_patterns(coefficients, dipoles, directions, radius, conductivity):
    """The series with these coefficients for each dipole of a grid: one row a dipole."""
    return np.array([legendre_series(coefficients, d['position'], d['orientation'], directions, radius, conductivity) for d in dipoles])


def scalp_lattice(count):
    """Points spread evenly over the unit sphere: a Fibonacci lattice."""
    index = np.arange(count)
    height = 1 - 2 * (index + 0.5) / count
    ring = np.sqrt(1 - height**2)
    turn = np.pi * (3 - np.sqrt(5)) * index
    return np.c_[ring * np.cos(turn), height, ring * np.sin(turn)]


def fit_against_exact(exact, fitted, dipoles, directions, head, scalp):
    """The three-dipole fit against the exact series, both summed here, at the sites and all over the scalp. For information."""
    lattice = scalp_lattice(LATTICE_POINTS)
    probes = {}
    for dipole in dipoles:
        outward = np.array(dipole['position']) / np.linalg.norm(dipole['position'])
        probes.setdefault((dipole['towards'], dipole['kind']), (outward, dipole['orientation']))
    print(f'  {"depth":<7}{"at the generated sites":>24}{"anywhere on the scalp":>24}')
    for depth in (0.05, 0.3, 0.6, 0.9, 0.95, 0.97, 0.98, 0.99, 0.995, 0.999):
        worst = [0.0, 0.0]
        for outward, orientation in probes.values():
            position = outward * depth * head['brainRadius']
            # The lattice, and the point straight above the dipole.
            for k, points in enumerate((directions, np.vstack([lattice, outward]))):
                true = legendre_series(exact, position, orientation, points, head['scalpRadius'], scalp)
                approximate = legendre_series(fitted, position, orientation, points, head['scalpRadius'], scalp)
                true -= true.mean()
                approximate -= approximate.mean()
                worst[k] = max(worst[k], np.abs(true - approximate).max() / np.abs(true).max())
        print(f'  {depth:<7}{100 * worst[0]:>23.2f}%{100 * worst[1]:>23.2f}%')


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--export', help='a file written by `node packages/engine/src/cli/head-export.ts sphere`')
    parser.add_argument('--golden', default=str(REPOSITORY / 'packages/engine/tests/head-golden.json'), help='the pinned values to verify')
    arguments = parser.parse_args()
    mne.set_log_level('ERROR')

    data = load_export('sphere', arguments.export)
    head = data['head']
    shells = head['shells']
    radius = head['scalpRadius']
    scalp = shells[-1]['conductivity']
    names = data['electrodes']['names']
    directions = np.array(data['electrodes']['directions'])
    lines = []

    def line(check, value, target):
        lines.append((check, f'{value:.2e}', f'{target:.0e}', 'PASS' if value <= target else 'FAIL'))

    print(f'head: circumference {head["circumference"]} m, scalp radius {1000 * radius:.3f} mm, {len(shells)} shells')
    print(f'electrodes: {len(names)} generated sites; MNE {mne.__version__}, scipy {scipy.__version__}, numpy {np.__version__}')
    print(f'series: tolerance {head["tolerance"]:g}, cap {head["orders"]} orders')

    # 1. Coefficients.
    computed = np.array(head['coefficients'])
    exact = exact_coefficients(shells, SHELL_ORDERS)
    line('coefficients: model against exact rational solution', np.max(np.abs(computed / exact[: len(computed)] - 1)), COEFFICIENT_TARGET)
    sphere = mne_sphere(head)
    print('MNE three-dipole fit: mu ' + ', '.join(f'{mu:.4f}' for mu in sphere['mu']), end='; ')
    print('lambda times scalp conductivity ' + ', '.join(f'{scalp * lam:.4f}' for lam in sphere['lambda']))
    check = "coefficients: model against MNE's series coefficients"
    try:
        from mne.bem import _fwd_eeg_get_multi_sphere_model_coeffs

        from_mne = _fwd_eeg_get_multi_sphere_model_coeffs(sphere, len(computed) + 1)
        line(check, np.max(np.abs(computed / from_mne - 1)), COEFFICIENT_TARGET)
    except ImportError:
        lines.append((check, 'not exposed', '', 'SKIP'))

    # 2. The shell series against brute force.
    dipoles = data['shells']['dipoles']
    model = np.array(data['shells']['potentials'])
    brute = grid_patterns(exact, dipoles, directions, radius, scalp)
    check = f'shell series: model against {SHELL_ORDERS} terms in Python, {len(dipoles)} dipoles'
    line(check, pattern_error(model, brute).max(), SERIES_TARGET)

    # 3. The closed form for one conductivity.
    one = data['homogeneous']
    one_model = np.array(one['potentials'])
    ones = np.ones(HOMOGENEOUS_ORDERS)
    one_brute = grid_patterns(ones, one['dipoles'], directions, radius, one['conductivity'])
    check = f'one-shell closed form: model against {HOMOGENEOUS_ORDERS} terms in Python, {len(one["dipoles"])} dipoles'
    line(check, pattern_error(one_model, one_brute).max(), SERIES_TARGET)
    off_centre = [i for i, d in enumerate(one['dipoles']) if np.linalg.norm(d['position']) > 0]
    closed = mne_closed_form(radius, one['conductivity'], directions, [one['dipoles'][i] for i in off_centre])
    check = "one-shell closed form: model against MNE's closed form"
    if closed is None:
        lines.append((check, 'not exposed', '', 'SKIP'))
    else:
        line(check, pattern_error(one_model[off_centre], closed).max(), SERIES_TARGET)

    # 4. Against MNE's forward solution.
    forward = mne_forward(sphere, head, names, directions, dipoles)
    orders = np.arange(1, SHELL_ORDERS + 1)
    fitted = sum(scalp * sphere['lambda'][k] * sphere['mu'][k] ** (orders - 1.0) for k in range(len(sphere['mu'])))
    fit_series = grid_patterns(fitted, dipoles, directions, radius, scalp)
    line("MNE forward against the series with MNE's three-dipole coefficients", pattern_error(forward, fit_series).max(), FIT_TARGET)
    gap = pattern_error(referenced(forward), referenced(model))
    depths = np.array([d['depth'] for d in dipoles])
    radial = np.array([d['kind'] == 'radial' for d in dipoles])
    used = np.array([d['orders'] for d in dipoles])
    for depth in sorted(set(depths)):
        at = depths == depth
        worst = gap[at].max()
        parts = f'radial {100 * gap[at & radial].max():.3f}%, tangential {100 * gap[at & ~radial].max():.3f}%'
        check = f'model against MNE forward, depth {depth:.2f} of brain radius, {used[at].max()} terms'
        lines.append((check, f'{100 * worst:.3f}% ({parts})', f'{100 * MNE_TARGET:g}%', 'PASS' if worst <= MNE_TARGET else 'FAIL'))

    # 5. The pinned values.
    golden_path = Path(arguments.golden)
    if golden_path.exists():
        golden = json.loads(golden_path.read_text())
        size = (golden['scalpRadius'], golden['shells'][-1]['conductivity'])
        golden_exact = exact_coefficients(golden['shells'], SHELL_ORDERS)
        worst = 0.0
        for case in golden['cases']:
            coefficients = golden_exact if case['conductor'] == 'shells' else ones
            value = legendre_series(coefficients, case['position'], case['moment'], [case['direction']], *size)[0]
            worst = max(worst, abs(value - case['potential']) / abs(value))
        line(f'pinned values: {len(golden["cases"])} in {golden_path.name} against brute force', worst, SERIES_TARGET)
    else:
        lines.append((f'pinned values: {golden_path.name}', 'file not found', '', 'FAIL'))

    width = max(len(entry[0]) for entry in lines)
    middle = max(len(entry[1]) for entry in lines)
    print()
    print(f'{"check":<{width}}  {"value":<{middle}}  {"target":<7} result')
    for check, value, target, result in lines:
        print(f'{check:<{width}}  {value:<{middle}}  {target:<7} {result}')

    print()
    print("the exact series against the series with MNE's three-dipole coefficients, both summed here: worst dipole at each depth,")
    print(f'at the generated sites and at {LATTICE_POINTS} points spread over the scalp with the point straight above the dipole')
    fit_against_exact(exact, fitted, dipoles, directions, head, scalp)

    failed = [entry for entry in lines if entry[3] == 'FAIL']
    print()
    print('FAIL' if failed else 'PASS')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
