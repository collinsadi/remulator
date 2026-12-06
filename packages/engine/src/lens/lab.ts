// The sleep laboratory: the montage a full polysomnography records, as the AASM manual recommends
// it (restated in open sources; the manual itself was not read). Six EEG channels against the
// opposite mastoid, two eye channels, the chin, the heart, breathing four ways, oxygen, snoring,
// both legs and the position of the body.
//
// Amplifier settings are the usual ones of sleep recording: EEG and eye channels 0.3 to 35 Hz,
// muscle 10 to 100 Hz, heart 0.3 to 70 Hz, with the mains frequency taken out.

import type { Channel, Device } from './device.ts';

const CUP = 'AgAgCl cup electrode';
const head = (label: string, family: 'EEG' | 'EOG', plus: Channel['plus'], minus: Channel['minus']): Channel => ({
  label,
  fileLabel: `${family} ${label}`,
  kind: 'head',
  plus,
  minus,
  rate: 256,
  unit: 'uV',
  highPassHz: 0.3,
  lowPassHz: 35,
  notch: true,
  noise: 0.9,
  range: [-3200, 3200],
  transducer: CUP
});
const muscle = (label: string, fileLabel: string, which: Channel['muscle']): Channel => ({
  label,
  fileLabel,
  kind: 'muscle',
  muscle: which,
  rate: 256,
  unit: 'uV',
  highPassHz: 10,
  lowPassHz: 100,
  notch: true,
  noise: 0.6,
  range: [-3200, 3200],
  transducer: CUP
});

/** A channel of the laboratory the real nights were recorded in: against the left mastoid, with a slow high-pass and nothing else. */
const wide = (label: string, family: 'EEG' | 'EOG', plus: Channel['plus']): Channel => ({
  label,
  fileLabel: `${family} ${label}`,
  kind: 'head',
  plus,
  minus: 'M1',
  rate: 256,
  unit: 'uV',
  highPassHz: 0.15,
  // The recorder's own anti-alias filter.
  lowPassHz: 100,
  noise: 0.9,
  range: [-3200, 3200],
  transducer: CUP
});

/**
 * The laboratory of the real nights the engine is compared with (see tools/validate/reference):
 * six EEG channels and two eye channels, all against the left mastoid, and the chin. Recording a
 * simulated night with it lets the two be measured alike.
 */
export const REFERENCE_LAB: Device = {
  id: 'psg-m1',
  name: 'Sleep laboratory, left mastoid',
  electrode: 'gel-cup',
  whenOff: 'flat',
  mainsMicrovolts: 0.8,
  driftMicrovolts: 8,
  channels: [
    wide('F3-M1', 'EEG', 'F3'),
    wide('F4-M1', 'EEG', 'F4'),
    wide('C3-M1', 'EEG', 'C3'),
    wide('C4-M1', 'EEG', 'C4'),
    wide('O1-M1', 'EEG', 'O1'),
    wide('O2-M1', 'EEG', 'O2'),
    wide('E1-M1', 'EOG', 'E1'),
    wide('E2-M1', 'EOG', 'E2'),
    muscle('Chin', 'EMG chin', 'chin')
  ]
};

export const LAB: Device = {
  id: 'psg',
  name: 'Sleep laboratory',
  electrode: 'gel-cup',
  whenOff: 'flat',
  mainsMicrovolts: 0.8,
  driftMicrovolts: 8,
  channels: [
    head('F4-M1', 'EEG', 'F4', 'M1'),
    head('C4-M1', 'EEG', 'C4', 'M1'),
    head('O2-M1', 'EEG', 'O2', 'M1'),
    head('F3-M2', 'EEG', 'F3', 'M2'),
    head('C3-M2', 'EEG', 'C3', 'M2'),
    head('O1-M2', 'EEG', 'O1', 'M2'),
    head('E1-M2', 'EOG', 'E1', 'M2'),
    head('E2-M2', 'EOG', 'E2', 'M2'),
    muscle('Chin', 'EMG chin', 'chin'),
    {
      label: 'ECG',
      fileLabel: 'ECG II',
      kind: 'heart',
      rate: 256,
      unit: 'mV',
      highPassHz: 0.3,
      lowPassHz: 70,
      notch: true,
      noise: 0.004,
      range: [-6.4, 6.4],
      transducer: 'AgAgCl electrode'
    },
    {
      label: 'Airflow',
      fileLabel: 'Resp oro-nasal',
      kind: 'airflow',
      rate: 32,
      unit: 'mV',
      noise: 0.004,
      range: [-5, 5],
      transducer: 'Thermistor'
    },
    {
      label: 'Nasal pressure',
      fileLabel: 'Resp nasal',
      kind: 'nasal-pressure',
      rate: 32,
      unit: 'cmH2O',
      noise: 0.004,
      range: [-10, 10],
      transducer: 'Pressure cannula'
    },
    {
      label: 'Chest',
      fileLabel: 'Resp chest',
      kind: 'effort',
      belt: 'chest',
      rate: 32,
      unit: 'mV',
      noise: 0.003,
      range: [-5, 5],
      transducer: 'Inductance belt'
    },
    {
      label: 'Abdomen',
      fileLabel: 'Resp abdomen',
      kind: 'effort',
      belt: 'abdomen',
      rate: 32,
      unit: 'mV',
      noise: 0.003,
      range: [-5, 5],
      transducer: 'Inductance belt'
    },
    {
      label: 'SpO2',
      fileLabel: 'SaO2',
      kind: 'oximetry',
      rate: 16,
      unit: '%',
      noise: 0,
      range: [0, 100],
      transducer: 'Finger pulse oximeter'
    },
    {
      label: 'Snore',
      fileLabel: 'Snore',
      kind: 'snore',
      rate: 256,
      unit: 'mV',
      noise: 0.004,
      range: [-5, 5],
      transducer: 'Throat microphone'
    },
    muscle('Leg L', 'EMG leg L', 'left-leg'),
    muscle('Leg R', 'EMG leg R', 'right-leg'),
    {
      label: 'Position',
      fileLabel: 'Body position',
      kind: 'position',
      rate: 1,
      unit: '',
      noise: 0,
      range: [0, 8],
      transducer: 'Position sensor'
    }
  ]
};
