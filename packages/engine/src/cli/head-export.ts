// Writes what the Python checks read, as JSON on standard output. Run with Node 24 or later:
//
//   node packages/engine/src/cli/head-export.ts sites     the generated sites in three spherical conventions, and the eyes
//   node packages/engine/src/cli/head-export.ts sphere    the potentials of a grid of dipoles at the generated sites
//   node packages/engine/src/cli/head-export.ts golden    a few of those potentials, to be pinned once verified
//
// This is a tool, not part of the engine: it uses Node. Everything it writes is in the frame of
// the model: +X toward the left ear, +Y up, +Z forward.

import { eyes, NASION_ANGLE, SITE_NAMES, siteDirection, siteDirections, siteWithOffset } from '../head/sites.ts';
import type { SiteName } from '../head/sites.ts';
import { createHead, homogeneousPotential, leadField, seriesOrders, shellPotential } from '../head/sphere.ts';
import type { Conductor, Dipole, Head } from '../head/sphere.ts';
import { cross, scale, unit } from '../head/vector.ts';
import type { Vec3 } from '../head/vector.ts';

// The head of the checks: 57 cm round.
const CIRCUMFERENCE = 0.57;

// Depths of the dipoles of the shell series, as fractions of the radius of the innermost shell.
const SHELL_DEPTHS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95];

// Depths of the dipoles of the one-conductivity sphere, as fractions of the scalp radius.
const HOMOGENEOUS_DEPTHS = [0, 0.3, 0.6, 0.8, 0.9, 0.95, 0.98, 0.99];

// Where the dipoles lie, seen from the centre. Only the first is straight under an electrode.
const TOWARDS: readonly (readonly [string, Vec3])[] = [
  ['vertex', [0, 1, 0]],
  ['left frontal', unit([0.4, 0.5, 0.75])],
  ['left temporal', unit([0.9, 0.1, 0.2])],
  ['right occipital', unit([-0.35, 0.3, -0.9])],
  ['right parietal', unit([-0.6, 0.7, -0.3])],
  ['frontal base', unit([0.3, -0.4, 0.6])]
];

interface GridDipole extends Dipole {
  readonly towards: string;
  readonly depth: number;
  readonly kind: string;
}

// Dipoles at each depth times `radius`, in each direction: one radial and two tangential.
function dipoleGrid(depths: readonly number[], radius: number): GridDipole[] {
  const dipoles: GridDipole[] = [];
  for (const depth of depths) {
    for (const [towards, outward] of TOWARDS) {
      const level: Vec3 = Math.abs(outward[1]) < 0.999 ? unit(cross([0, 1, 0], outward)) : [1, 0, 0];
      const position = scale(outward, depth * radius);
      dipoles.push({ towards, depth, kind: 'radial', position, orientation: outward });
      dipoles.push({ towards, depth, kind: 'tangential 1', position, orientation: level });
      dipoles.push({ towards, depth, kind: 'tangential 2', position, orientation: cross(outward, level) });
    }
  }
  return dipoles;
}

// One row a dipole, one column an electrode.
function rows(head: Head, dipoles: readonly Dipole[], directions: readonly Vec3[], conductor: Conductor): number[][] {
  const field = leadField(head, dipoles, directions, conductor);
  return dipoles.map((_, d) => directions.map((__, e) => field.values[e * field.dipoles + d]!));
}

function sitesExport(): unknown {
  const head = createHead(CIRCUMFERENCE);
  return {
    frame: '+X left, +Y up, +Z forward',
    nasionAngle: NASION_ANGLE,
    conventions: { '112.5': siteDirections(), '90': siteDirections(90), '115': siteDirections(115) },
    scalpRadius: head.scalpRadius,
    eyes: eyes(head.scalpRadius),
    offsets: {
      'Fpz right 10 mm': siteWithOffset('Fpz', 10, 0, head.scalpRadius),
      'Fpz up 10 mm': siteWithOffset('Fpz', 0, 10, head.scalpRadius),
      'TP9 right 10 mm': siteWithOffset('TP9', 10, 0, head.scalpRadius)
    }
  };
}

function sphereExport(): unknown {
  const head = createHead(CIRCUMFERENCE);
  const eye = eyes(head.scalpRadius);
  // The scalp points of the checks: every named site, then E1 and E2.
  const names = [...SITE_NAMES, 'E1', 'E2'];
  const directions = [...SITE_NAMES.map((name) => siteDirection(name)), eye.e1, eye.e2];
  const shellDipoles = dipoleGrid(SHELL_DEPTHS, head.brainRadius);
  const axes: readonly (readonly [string, Vec3])[] = [
    ['left', [1, 0, 0]],
    ['up', [0, 1, 0]],
    ['forward', [0, 0, 1]]
  ];
  const eyeDipoles: GridDipole[] = [
    ...axes.map(([kind, orientation]) => ({ towards: 'left eye', depth: 0, kind, position: eye.leftCentre, orientation })),
    ...axes.map(([kind, orientation]) => ({ towards: 'right eye', depth: 0, kind, position: eye.rightCentre, orientation }))
  ];
  const homogeneousDipoles = [...dipoleGrid(HOMOGENEOUS_DEPTHS, head.scalpRadius), ...eyeDipoles];
  const innermost = head.shells[0]!.relativeRadius;
  return {
    frame: '+X left, +Y up, +Z forward',
    units: 'metres, siemens per metre, volts per ampere-metre',
    head: {
      circumference: CIRCUMFERENCE,
      scalpRadius: head.scalpRadius,
      brainRadius: head.brainRadius,
      shells: head.shells,
      tolerance: head.tolerance,
      orders: head.orders,
      coefficients: Array.from(head.coefficients.subarray(1))
    },
    electrodes: { names, directions },
    shells: {
      dipoles: shellDipoles.map((dipole) => ({ ...dipole, orders: seriesOrders(head, dipole.depth * innermost) })),
      potentials: rows(head, shellDipoles, directions, 'shells')
    },
    homogeneous: {
      conductivity: head.scalpConductivity,
      dipoles: homogeneousDipoles,
      potentials: rows(head, homogeneousDipoles, directions, 'homogeneous')
    }
  };
}

// A few potentials across depths, orientations and sites, each written out whole so that it can
// be recomputed from its own numbers.
function goldenExport(): unknown {
  const head = createHead(CIRCUMFERENCE);
  const eye = eyes(head.scalpRadius);
  const grid = dipoleGrid([0.3, 0.7, 0.95], head.brainRadius);
  const picks: readonly (readonly [number, SiteName])[] = [
    [0, 'Cz'],
    [1, 'C3'],
    [5, 'F3'],
    [18, 'Cz'],
    [22, 'Fp1'],
    [26, 'T7'],
    [28, 'O2'],
    [36, 'Cz'],
    [39, 'F3'],
    [43, 'M1'],
    [47, 'O2'],
    [50, 'P4'],
    [52, 'Fpz']
  ];
  const shellCases = picks.map(([index, site]) => {
    const dipole = grid[index]!;
    const direction = siteDirection(site);
    return {
      conductor: 'shells',
      site,
      position: dipole.position,
      moment: dipole.orientation,
      direction,
      potential: shellPotential(head, dipole.position, dipole.orientation, direction)
    };
  });
  const eyePicks: readonly (readonly [string, Vec3, Vec3, Vec3])[] = [
    ['E1', eye.e1, eye.leftCentre, [0, 0, 1]],
    ['E2', eye.e2, eye.rightCentre, [1, 0, 0]],
    ['Fp1', siteDirection('Fp1'), eye.leftCentre, [0, 1, 0]],
    ['M2', siteDirection('M2'), eye.rightCentre, [0, 0, 1]]
  ];
  const eyeCases = eyePicks.map(([site, direction, position, moment]) => ({
    conductor: 'homogeneous',
    site,
    position,
    moment,
    direction,
    potential: homogeneousPotential(head.scalpRadius, head.scalpConductivity, position, moment, direction)
  }));
  return {
    frame: '+X left, +Y up, +Z forward',
    units: 'metres, ampere-metres, volts',
    circumference: CIRCUMFERENCE,
    scalpRadius: head.scalpRadius,
    shells: head.shells,
    cases: [...shellCases, ...eyeCases]
  };
}

const MODES: Readonly<Record<string, () => unknown>> = { sites: sitesExport, sphere: sphereExport, golden: goldenExport };
const mode = MODES[process.argv[2] ?? ''];
if (mode === undefined) {
  process.stderr.write('usage: node packages/engine/src/cli/head-export.ts sites | sphere | golden\n');
  process.exitCode = 2;
} else {
  process.stdout.write(`${JSON.stringify(mode(), null, 1)}\n`);
}
