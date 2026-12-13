// Writes the page of the devices: what each records, and where every figure in its description
// was found. Printed as Markdown on standard output:
//
//   node packages/engine/src/cli/devices.ts > docs/science/devices.md

import { CATALOGUE, PAIRED_BAND, REFERENCE_LAB } from '../devices.ts';
import { devicesPage } from '../lens/device-page.ts';
import { RAT_IMPLANTS } from '../rat/implant.ts';

process.stdout.write(devicesPage(CATALOGUE, [REFERENCE_LAB, PAIRED_BAND], Object.values(RAT_IMPLANTS)));
