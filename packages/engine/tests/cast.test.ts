import { describe, expect, it } from 'vitest';
import { CAST, castMember } from '../src/model/cast.ts';
import { sleeperModel } from '../src/model/sleeper.ts';

describe('the six sleepers a visitor can start from', () => {
  it('are six adults, each with a name and a line of their own', () => {
    expect(CAST.length).toBe(6);
    expect(new Set(CAST.map((member) => member.id)).size).toBe(6);
    for (const member of CAST) {
      expect(member.profile.age).toBeGreaterThanOrEqual(18);
      expect(member.profile.age).toBeLessThanOrEqual(85);
      expect(member.name.length).toBeGreaterThan(1);
      expect(member.about).toMatch(/\.$/);
      expect(member.id).toBe(member.name.toLowerCase());
    }
    // From the twenties to the seventies, both sexes.
    const ages = CAST.map((member) => member.profile.age);
    expect(Math.min(...ages)).toBeLessThan(30);
    expect(Math.max(...ages)).toBeGreaterThanOrEqual(70);
    expect(CAST.filter((member) => member.profile.sex === 'female').length).toBe(3);
  });

  it('say of each sleeper what the model then does', () => {
    const model = (id: string) => sleeperModel(castMember(id).profile);
    // Sam's alpha is strong and Noa's all but absent, as their lines say.
    expect(model('sam').alphaStrength).toBeGreaterThan(1.2);
    expect(model('noa').alphaStrength).toBeLessThan(0.3);
    // Slow waves shrink with age.
    expect(model('ada').slowWaveAmplitude).toBeLessThan(model('maya').slowWaveAmplitude);
    expect(model('kai').slowWaveAmplitude).toBeLessThan(model('leo').slowWaveAmplitude);
  });

  it('is found by id, and says who is known when asked for a stranger', () => {
    expect(castMember('kai').profile.age).toBe(74);
    expect(() => castMember('zed')).toThrow('There is no sleeper called "zed". Known: maya, sam, noa, leo, ada, kai.');
  });
});
