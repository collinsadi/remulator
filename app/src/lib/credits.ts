// What the site is made with that came from somewhere else, and the credit each is owed. It says
// what the assets ledger says (docs/assets-ledger.md), in the ledger's order: a test holds the
// two together, so that nothing is used without its line and nothing is credited that is not there.

export interface Credit {
  /** What it is, in a few words. */
  what: string;
  /** Its licence, by name. */
  licence: string;
  /** The credit it is owed, as its makers ask for it. */
  credit: string;
}

export const CREDITS: readonly Credit[] = [
  { what: 'Liquid Glass UI, the glass controls', licence: 'MIT', credit: 'Liquid Glass UI © 2026 Bilal Abdullah Gürşen' },
  { what: 'UI SDK, the behaviour under the glass controls', licence: 'Apache-2.0', credit: 'UI SDK, Vercel Labs' },
  { what: 'Inter Tight, the typeface', licence: 'SIL Open Font License 1.1', credit: 'Inter Tight © 2022 The Inter Project Authors' },
  { what: 'Lucide, the icons', licence: 'ISC', credit: 'Lucide Icons and Contributors; Feather © 2013-present Cole Bemis' },
  { what: 'three.js, the 3D renderer', licence: 'MIT', credit: 'three.js authors' },
  { what: "meshoptimizer's decoder, which unpacks the sleepers' meshes", licence: 'MIT', credit: 'Arseny Kapoulkine' },
  { what: "Basis Universal's transcoder, which unpacks KTX2 pictures", licence: 'Apache-2.0', credit: 'Binomial LLC' },
  { what: 'ktx-parse, which reads what a KTX2 picture holds', licence: 'MIT', credit: 'Don McCurdy' },
  {
    what: 'zstddec, which unpacks a KTX2 picture packed with Zstandard',
    licence: 'MIT',
    credit: 'Don McCurdy; Zstandard © 2016-present Yann Collet, Facebook, Inc.'
  },
  { what: 'React', licence: 'MIT', credit: 'Meta Platforms, Inc. and affiliates' },
  { what: 'Tailwind CSS, which writes the stylesheet', licence: 'MIT', credit: 'Tailwind Labs, Inc.' },
  {
    what: "Anthropic's TypeScript library, which the Copilot reaches Anthropic's models through",
    licence: 'Apache-2.0',
    credit: 'Anthropic, PBC'
  },
  { what: "OpenTelemetry's API, which that library carries", licence: 'Apache-2.0', credit: 'The OpenTelemetry Authors' },
  {
    what: 'Measurements of eight recorded nights of sleep, which the simulated nights are checked against',
    licence: 'CC0',
    credit: 'The Bitbrain Open Access Sleep dataset, Bitbrain and OpenNeuro'
  },
  {
    what: "Twenty pages of one recorded night of sleep, which Real or Remulator shows beside the engine's",
    licence: 'CC0',
    credit: 'The Bitbrain Open Access Sleep dataset, Bitbrain and OpenNeuro'
  },
  {
    what: 'Measurements of three recorded days of laboratory rats, which the simulated rat is checked against',
    licence: 'CC BY 4.0',
    credit:
      'Ellen JG and Dash MB, EEG/LFP/EMG data from freely-behaving rats across the sleep/wake cycle, Zenodo, doi 10.5281/zenodo.5227351, under https://creativecommons.org/licenses/by/4.0/'
  },
  { what: "The sleepers' heads", licence: 'Apache-2.0', credit: 'GNM Head, © 2026 Google LLC, Apache License 2.0' },
  {
    what: "The numbers of each sleeper's head",
    licence: 'Apache-2.0',
    credit: 'GNM semantic sampler, © 2026 Google LLC; genome, © 2026 The Genome Authors; Apache License 2.0'
  },
  { what: "The sleepers' bodies", licence: 'CC0 1.0', credit: 'MakeHuman, by the MakeHuman team' },
  { what: 'What the sleepers wear', licence: 'CC0 1.0', credit: 'MakeHuman, by the MakeHuman team' },
  {
    what: 'The laboratory rat',
    licence: 'Apache-2.0',
    credit: "dm_control's virtual rodent, © 2020 The dm_control Authors, Apache License 2.0"
  }
];
