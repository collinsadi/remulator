"""Checks the generated electrode sites (packages/engine/src/head/sites.ts) against the montages that ship with MNE-Python.

Run it in the Python environment that holds MNE and numpy:

    python check_sites.py [--export FILE]

Without --export the script runs `node packages/engine/src/cli/head-export.ts sites` from the engine, which needs Node 24 or later on
the PATH. --export reads a file made by that command instead.

The references, and why each is used:

  spherical_1005   MNE's idealised spherical montage, computed by the eeg-positions package with the
                   same construction as sites.ts: fractions of arcs, and circles through three sites
                   for the rows. It is the reference for the construction. It puts the nasion, the
                   inion and the preauricular points on the equator, so a tenth of the midline arc is
                   18 degrees, where the model has Fpz, T7, Oz and T8 on the equator and 22.5 degrees.
                   Two comparisons follow from that. First the model's construction is run in the
                   reference's convention and compared site by site. Then the reference is brought to
                   the model's convention by stretching every angle from the vertex by 112.5 / 90 and
                   compared with the model as it is used. The stretch is exact on the midline, the
                   coronal arc and the rings; a row circle does not stay a circle under it, which
                   leaves a small difference on the row sites.

  easycap-M1       The other spherical table in MNE: angles in whole degrees with 23 degrees to a
                   tenth, and row sites that are not placed by arc fractions. Reported, not a target.

  colin27_1005     Realistic positions on one head (what MNE called standard_1005), and
  fsaverage_1005   realistic positions on an average head. A sphere is fitted to the sites by least
                   squares, each site is projected on it from its centre, and the whole is turned by
                   the rotation that best matches the model. Reported, not a target: a head is not a
                   sphere.

The model's own convention is also checked against its definition, with no reference: the angles of
the sites on the arcs and rings, and for each row that its sites lie in the plane of its three
anchors and divide the circle equally.

Frames. The export is in the frame of the model: +X toward the left ear, +Y up, +Z forward. MNE's
montages have +X right, +Y forward, +Z up. The conversion is done here, in `to_model`.
"""

import argparse
import json
import subprocess
import sys
from pathlib import Path

import mne
import numpy as np

HERE = Path(__file__).resolve().parent
REPOSITORY = HERE.parents[3]
EXPORT = REPOSITORY / 'packages/engine/src/cli/head-export.ts'

TARGET_DEGREES = 2.0
DEFINITION_TARGET_DEGREES = 1e-9

# The model's convention, restated: tenths of the midline arc from the vertex, and degrees round from
# the front toward the left ear.
TENTH = 22.5
MIDLINE = {'Nz': 5, 'Fpz': 4, 'AFz': 3, 'Fz': 2, 'FCz': 1, 'Cz': 0, 'CPz': -1, 'Pz': -2, 'POz': -3, 'Oz': -4, 'Iz': -5}
RING = {'Fp1': 18, 'AF7': 36, 'F7': 54, 'FT7': 72, 'T7': 90, 'TP7': 108, 'P7': 126, 'PO7': 144, 'O1': 162}
LOWER_RING = {'F9': 54, 'FT9': 72, 'T9': 90, 'TP9': 108, 'P9': 126, 'LPA': 90}
CORONAL = {'C5': 3, 'C3': 2, 'C1': 1}
MASTOID = {'M1': (125.0, 108.0)}
ROWS = [
    ['AF7', 'AF3', 'AFz', 'AF4', 'AF8'],
    ['F7', 'F5', 'F3', 'F1', 'Fz', 'F2', 'F4', 'F6', 'F8'],
    ['FT7', 'FC5', 'FC3', 'FC1', 'FCz', 'FC2', 'FC4', 'FC6', 'FT8'],
    ['T7', 'C5', 'C3', 'C1', 'Cz', 'C2', 'C4', 'C6', 'T8'],
    ['TP7', 'CP5', 'CP3', 'CP1', 'CPz', 'CP2', 'CP4', 'CP6', 'TP8'],
    ['P7', 'P5', 'P3', 'P1', 'Pz', 'P2', 'P4', 'P6', 'P8'],
    ['PO7', 'PO3', 'POz', 'PO4', 'PO8'],
]
UPPER = [name for row in ROWS for name in row] + ['Fpz', 'Fp1', 'Fp2', 'O1', 'Oz', 'O2']
LOWER = ['F9', 'F10', 'FT9', 'FT10', 'T9', 'T10', 'TP9', 'TP10', 'P9', 'P10', 'Iz']
NOT_ELECTRODES = {'Nz', 'LPA', 'RPA', 'M1', 'M2'}


def load_export(mode, path):
    """The JSON that `node packages/engine/src/cli/head-export.ts <mode>` writes, from a file or by running it."""
    if path is not None:
        return json.loads(Path(path).read_text())
    done = subprocess.run(['node', str(EXPORT), mode], capture_output=True, text=True, check=False)
    if done.returncode != 0:
        sys.stderr.write(done.stderr)
        sys.exit('Could not run head-export.ts. Node 24 or later must be on the PATH, or pass --export FILE.')
    return json.loads(done.stdout)


def to_model(vector):
    """From MNE's frame (+X right, +Y forward, +Z up) to the model's (+X left, +Y up, +Z forward)."""
    v = np.asarray(vector, float)
    return np.array([-v[0], v[2], v[1]])


def angle(a, b):
    """The angle between two vectors in degrees, accurate for small angles too."""
    return float(np.degrees(np.arctan2(np.linalg.norm(np.cross(a, b)), np.dot(a, b))))


def from_angles(polar, azimuth):
    """A unit vector in the model's frame from degrees from the vertex and degrees round from the front."""
    p, a = np.radians(polar), np.radians(azimuth)
    return np.array([np.sin(p) * np.sin(a), np.cos(p), np.sin(p) * np.cos(a)])


def to_angles(direction):
    """Degrees from the vertex and degrees round from the front, of a vector in the model's frame."""
    d = np.asarray(direction, float)
    return float(np.degrees(np.arctan2(np.hypot(d[0], d[2]), d[1]))), float(np.degrees(np.arctan2(d[0], d[2])))


def mirror_name(left):
    if left == 'LPA':
        return 'RPA'
    stem = left.rstrip('0123456789')
    return stem + str(int(left[len(stem) :]) + 1)


def montage_points(montage):
    """Every position of a montage in the model's frame, its fiducials under the names Nz, LPA and RPA."""
    positions = montage.get_positions()
    points = {name: to_model(place) for name, place in positions['ch_pos'].items()}
    for name, key in (('Nz', 'nasion'), ('LPA', 'lpa'), ('RPA', 'rpa')):
        if positions[key] is not None and name not in points:
            points[name] = to_model(positions[key])
    return points


def colin27():
    """The colin27 template with its own fiducials, which the built-in montage replaces by fsaverage's."""
    path = Path(mne.__file__).parent / 'channels' / 'data' / 'montages' / 'colin27_1005.elc'
    if path.exists():
        return mne.channels.read_custom_montage(path, head_size=None)
    return mne.channels.make_standard_montage('colin27_1005')


def stretch(direction, factor):
    """The direction with its angle from the vertex multiplied by a factor."""
    polar, azimuth = to_angles(direction)
    return from_angles(polar * factor, azimuth)


def fit_sphere(points):
    """The centre and radius of the sphere nearest the points, by linear least squares."""
    design = np.c_[2 * points, np.ones(len(points))]
    solution, *_ = np.linalg.lstsq(design, (points**2).sum(axis=1), rcond=None)
    centre = solution[:3]
    return centre, float(np.sqrt(solution[3] + centre @ centre))


def best_rotation(moving, fixed):
    """The rotation that brings the moving unit vectors nearest the fixed ones (Kabsch)."""
    u, _, vt = np.linalg.svd(moving.T @ fixed)
    flip = np.diag([1.0, 1.0, np.sign(np.linalg.det(vt.T @ u.T))])
    return vt.T @ flip @ u.T


def definition_errors(model):
    """How far the model's sites are from their definition, each as an angle in degrees seen from the centre."""
    expected = {name: from_angles(abs(tenths) * TENTH, 0 if tenths >= 0 else 180) for name, tenths in MIDLINE.items()}
    for name, azimuth in RING.items():
        expected[name] = from_angles(4 * TENTH, azimuth)
    for name, azimuth in LOWER_RING.items():
        expected[name] = from_angles(5 * TENTH, azimuth)
    for name, tenths in CORONAL.items():
        expected[name] = from_angles(tenths * TENTH, 90)
    for name, (polar, azimuth) in MASTOID.items():
        expected[name] = from_angles(polar, azimuth)
    for name, direction in list(expected.items()):
        if name not in MIDLINE:
            expected[mirror_name(name)] = direction * np.array([-1.0, 1.0, 1.0])
    on_arcs = max(angle(model[name], direction) for name, direction in expected.items())

    out_of_plane = 0.0
    spacing = 0.0
    for row in ROWS:
        points = np.array([model[name] for name in row])
        normal = np.cross(points[-1] - points[0], points[len(row) // 2] - points[0])
        normal /= np.linalg.norm(normal)
        centre = normal * (normal @ points[0])
        out_of_plane = max(out_of_plane, float(np.degrees(np.abs((points - points[0]) @ normal).max())))
        spokes = points - centre
        steps = np.array([angle(spokes[i], spokes[i + 1]) for i in range(len(row) - 1)])
        spacing = max(spacing, float(np.abs(steps - steps.mean()).max()))
    return {
        f'angles of {len(expected)} sites on the arcs and rings': on_arcs,
        'row sites out of the plane of their anchors': out_of_plane,
        'unequal steps along a row': spacing,
    }


def realistic(points, model):
    """Fit, project and turn a realistic template; the error of each common site in degrees."""
    common = [name for name in model if name in points]
    electrodes = [name for name in common if name not in NOT_ELECTRODES]
    centre, radius = fit_sphere(np.array([points[name] for name in electrodes]))
    projected = {name: (points[name] - centre) / np.linalg.norm(points[name] - centre) for name in common}
    rotation = best_rotation(np.array([projected[name] for name in electrodes]), np.array([model[name] for name in electrodes]))
    turn = float(np.degrees(np.arccos(np.clip((np.trace(rotation) - 1) / 2, -1, 1))))
    as_is = {name: angle(projected[name], model[name]) for name in common}
    turned = {name: angle(rotation @ projected[name], model[name]) for name in common}
    return {'centre': centre, 'radius': radius, 'turn': turn, 'as_is': as_is, 'turned': turned, 'electrodes': electrodes}


def summary(errors, names):
    present = [name for name in names if name in errors]
    values = [errors[name] for name in present]
    worst = max(present, key=lambda name: errors[name])
    within = sum(value <= TARGET_DEGREES for value in values)
    return f'max {max(values):.2f} ({worst}), mean {np.mean(values):.2f}, {within} of {len(values)} within {TARGET_DEGREES:g}'


def print_table(lines):
    width = max(len(entry[0]) for entry in lines)
    middle = max(len(entry[1]) for entry in lines)
    print(f'{"check":<{width}}  {"value":<{middle}}  {"target":<7} result')
    for check, value, target, result in lines:
        print(f'{check:<{width}}  {value:<{middle}}  {target:<7} {result}')


def print_eyes(eyes, radius):
    print(f'the eyes on a head of scalp radius {radius * 1000:.2f} mm (a model, with no reference to compare)')
    for name in ('leftCentre', 'rightCentre'):
        place = np.array(eyes[name]) * 1000
        share = np.linalg.norm(place) / (radius * 1000)
        print(f'  {name:<13} {place[0]:7.2f} left, {place[1]:7.2f} up, {place[2]:7.2f} forward mm, {share:.3f} of the scalp radius')
    for name in ('leftCanthus', 'rightCanthus', 'e1', 'e2'):
        polar, azimuth = to_angles(eyes[name])
        print(f'  {name:<13} {polar:7.2f} from the vertex, {azimuth:7.2f} round from the front toward the left')
    left = 1000 * np.linalg.norm(np.array(eyes['e1']) * radius - eyes['leftCentre'])
    right = 1000 * np.linalg.norm(np.array(eyes['e2']) * radius - eyes['rightCentre'])
    print(f'  E1 to the centre of the left eye {left:.1f} mm, E2 to the centre of the right eye {right:.1f} mm')


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--export', help='a file written by `node packages/engine/src/cli/head-export.ts sites`')
    arguments = parser.parse_args()
    mne.set_log_level('ERROR')

    data = load_export('sites', arguments.export)
    conventions = {key: {name: np.array(value) for name, value in sites.items()} for key, sites in data['conventions'].items()}
    model = conventions['112.5']
    names = list(model)

    spherical = montage_points(mne.channels.make_standard_montage('spherical_1005'))
    spherical = {name: place / np.linalg.norm(place) for name, place in spherical.items()}
    easycap = montage_points(mne.channels.make_standard_montage('easycap-M1'))
    template_points = {
        'colin27_1005': montage_points(colin27()),
        'fsaverage_1005': montage_points(mne.channels.make_standard_montage('fsaverage_1005')),
    }
    templates = {label: realistic(points, model) for label, points in template_points.items()}

    same = {name: angle(conventions['90'][name], spherical[name]) for name in names if name in spherical}
    stretched = {name: angle(model[name], stretch(spherical[name], 112.5 / 90)) for name in names if name in spherical}
    cap = {name: angle(model[name], easycap[name]) for name in names if name in easycap}
    cap_same = {name: angle(conventions['115'][name], easycap[name]) for name in names if name in easycap}

    print(f'MNE {mne.__version__}, numpy {np.__version__}. Angular error of each site in degrees. A dash: the reference has no such site.')
    print('  A  the construction run in the convention of spherical_1005, against spherical_1005')
    print('  B  the model against spherical_1005 stretched to the convention of the model')
    print('  C  the model against easycap-M1')
    print('  D  the model against colin27_1005, projected on its fitted sphere and turned')
    print('  E  the model against fsaverage_1005, projected on its fitted sphere and turned')
    print()
    tables = [same, stretched, cap, templates['colin27_1005']['turned'], templates['fsaverage_1005']['turned']]
    print(f'{"site":<6}' + ''.join(f'{column:>10}' for column in 'ABCDE'))
    for name in names:
        print(f'{name:<6}' + ''.join(f'{table[name]:>10.4f}' if name in table else f'{"-":>10}' for table in tables))

    lines = []
    for check, errors in (
        (f'construction in the convention of spherical_1005, {len(same)} sites', same),
        (f'model against spherical_1005 stretched to its convention, {len(stretched)} sites', stretched),
    ):
        worst = max(errors, key=errors.get)
        result = 'PASS' if errors[worst] <= TARGET_DEGREES else 'FAIL'
        lines.append((check, f'max {errors[worst]:.4f} ({worst})', f'{TARGET_DEGREES:g}', result))
    for what, value in definition_errors(model).items():
        result = 'PASS' if value <= DEFINITION_TARGET_DEGREES else 'FAIL'
        lines.append((f'model against its definition: {what}', f'{value:.1e}', f'{DEFINITION_TARGET_DEGREES:g}', result))
    lines.append((f'model against easycap-M1, {len(cap)} sites', summary(cap, names), '', 'INFO'))
    lines.append(('construction with 23 degrees to a tenth against easycap-M1', summary(cap_same, names), '', 'INFO'))
    for label, template in templates.items():
        centre = template['centre'] * 1000
        where = f'centre {centre[0]:.1f} left, {centre[1]:.1f} up, {centre[2]:.1f} forward mm; radius {template["radius"] * 1000:.1f} mm'
        lines.append((f'{label}: sphere fitted to {len(template["electrodes"])} sites', where, '', 'INFO'))
        lines.append((f'{label}: sites on and above the ring, as is', summary(template['as_is'], UPPER), '', 'INFO'))
        lines.append((f'{label}: the same, turned by {template["turn"]:.1f} degrees', summary(template['turned'], UPPER), '', 'INFO'))
        lines.append((f'{label}: lower ring and inion, turned', summary(template['turned'], LOWER), '', 'INFO'))
        lines.append((f'{label}: nasion and preauricular points, turned', summary(template['turned'], ['Nz', 'LPA', 'RPA']), '', 'INFO'))
        if 'M1' in template['turned']:
            lines.append((f'{label}: mastoids, turned', summary(template['turned'], ['M1', 'M2']), '', 'INFO'))
        # The same template against the construction in the other two conventions, to show which fits a head.
        for key, tenth in (('115', 23), ('90', 18)):
            other = realistic(template_points[label], conventions[key])
            check = f'{label}: on and above the ring, turned, {tenth} degrees to a tenth'
            lines.append((check, summary(other['turned'], UPPER), '', 'INFO'))
    print()
    print_table(lines)
    print()
    print_eyes(data['eyes'], data['scalpRadius'])

    failed = [entry for entry in lines if entry[3] == 'FAIL']
    print()
    print('FAIL' if failed else 'PASS')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
