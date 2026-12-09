// What each condition does to a night, in numbers.
//
// A condition changes parameters of the engine and does nothing else (see ../model/causes.ts,
// where the changes are listed by name). How large each change is at the condition's most severe
// is a parameter like any other, and is registered here with where it comes from.

import { p, read, tuned } from './registry.ts';

const INDEX = tuned('the index a scorer counts from a recording, in each class of severity (rows conditions.apnea.index_*)');
const BRADLEY = read(
  'Bradley TD, Logan AG, Kimoff RJ, et al. 2005. Continuous positive airway pressure for central sleep apnea and heart failure. N Engl J Med 353(19):2025–2033',
  'Abstract, as Europe PMC gives it: in 258 people with heart failure and central sleep apnea (40 ± 16 events an hour), three months of the mask took 21 ± 16 events an hour off, against 2 ± 18 without it',
  'https://europepmc.org/article/MED/16282177'
);

export const conditions = {
  obstructive: {
    perHour: p(
      'condition.obstructive_apnea.per_hour',
      80,
      'per hour',
      'Obstructive sleep apnea at its most severe: how often the throat closes or narrows in an hour of breathing freely in light NREM sleep on a side.',
      INDEX
    ),
    snores: p('condition.obstructive_apnea.snores', 0.75, '0–1', 'And how loudly the sleeper snores between, on the back.', INDEX)
  },
  central: {
    perHour: p(
      'condition.central_apnea.per_hour',
      112,
      'per hour',
      'Central sleep apnea at its most severe: how often the effort to breathe stops or wanes in an hour of breathing freely in light NREM sleep on a side.',
      INDEX
    )
  },
  pressure: {
    central: p(
      'condition.pressure.central',
      0.33,
      'times',
      'How often the effort to breathe still stops under a mask with air under pressure, against without it. Set so that the events counted in severe central sleep apnea come to about half, as the source found: the fewer there are, the more room each has. A closed throat the mask holds open.',
      BRADLEY
    )
  }
};
