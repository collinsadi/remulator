// What each kind of electrode is, and what that means for a night: said in the Band sheet, and
// to anyone who asks what a device is.
import type { Device } from '@remulator/engine';

/** What a device's electrodes are, and what that means for a night. Each line is a property the engine's tests hold it to. */
export const ELECTRODES: Readonly<Record<Device['electrode'], string>> = {
  'gel-cup':
    'Cups of gel, glued on by a technologist. They touch the skin well and stay as they were placed all night, so nothing about how a band is worn applies.',
  hydrogel: 'Sticky patches of gel on bare skin. They touch well from the first minute and hold through the night.',
  'saline-felt':
    'Felts wet with salt water. They touch well while they are wet, and they dry: within the hour less well, and by morning not at all.',
  'dry-fabric':
    'Dry fabric, with no gel. It needs some minutes for the skin to warm under it, settles again each time the sleeper turns over, and touches poorly through hair.',
  'dry-pins':
    'Dry, soft pins that reach between the hairs. They need some minutes to settle, and again each time the sleeper turns over; hair gets in their way less than it does with fabric.'
};
