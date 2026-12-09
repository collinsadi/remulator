// Writes the page of the groups of neurons: what each is, what it changes of a night, where that
// was read, and what the model leaves out. Printed as Markdown on standard output:
//
//   node packages/engine/src/cli/mechanisms.ts > docs/science/mechanisms.md

import { mechanismsPage } from '../model/mechanisms-page.ts';

process.stdout.write(mechanismsPage());
