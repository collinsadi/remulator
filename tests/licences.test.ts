import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { licenceTexts } from '../app/licences.ts';
import { CREDITS } from '../app/src/lib/credits.ts';

const root = join(import.meta.dirname, '..');

// The site goes out with one file of the licences of what it is made with (`/licences.txt`),
// put together when it is built.
describe('the licences the site goes out with', () => {
  const text = licenceTexts(root);

  it('name everything the credits name, with the credit each is owed', () => {
    for (const { what, licence, credit } of CREDITS) {
      expect(text).toContain(`  - ${what}. ${licence}. ${credit.replace(/\.$/, '')}.`);
    }
  });

  it('hold the licence file of every package the site is built with, by its name and version', () => {
    const { dependencies } = JSON.parse(readFileSync(join(root, 'app/package.json'), 'utf8')) as { dependencies: Record<string, string> };
    const built = Object.keys(dependencies).filter((name) => !name.startsWith('@remulator/'));
    expect(built.length).toBeGreaterThanOrEqual(7);
    for (const name of built) {
      const { version } = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')) as { version: string };
      expect(text).toContain(`\n${name} ${version}\n`);
    }
  });

  it('hold each kind of licence in full, and the notice of what is copied in or carried inside a package', () => {
    for (const words of [
      // The licences themselves: MIT, ISC, Apache 2.0, the Open Font License, and BSD.
      'Permission is hereby granted, free of charge, to any person obtaining a copy',
      'Permission to use, copy, modify, and/or distribute this software',
      'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION',
      'SIL OPEN FONT LICENSE Version 1.1',
      'Redistribution and use in source and binary forms, with or without modification',
      // Whose each is: the glass kit and what it carries, the icons, what three carries, the heads, and the project itself.
      'Copyright (c) 2026 Bilal Abdullah Gürşen',
      'Copyright (c) 2026 Jakub Antalik',
      'Copyright (c) 2013-present Cole Bemis',
      'Copyright (c) 2020 Don McCurdy',
      'Copyright (c) 2016-present, Yann Collet, Facebook, Inc.',
      'Copyright (C) 2016-2026, by Arseny Kapoulkine',
      'Copyright 2026 Google LLC',
      'Copyright 2023 Anthropic, PBC.',
      'Copyright (c) 2026 Collins Adi'
    ])
      expect(text).toContain(words);
  });

  it('carry the licence a package had before it changed it, beside the one it has now', () => {
    const at = text.indexOf('\n@anthropic-ai/sdk ');
    expect(at).toBeGreaterThan(0);
    const own = text.slice(at, text.indexOf(`\n${'-'.repeat(78)}\n`, at + 100));
    expect(own).toContain('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION');
    expect(own).toContain('Permission is hereby granted, free of charge');
  });

  it('give the Apache License from the copy the repository keeps, once, before what is under it', () => {
    const kept = readFileSync(join(root, 'app/licences/apache-2.0.txt'), 'utf8').trim();
    expect(kept.startsWith('Apache License')).toBe(true);
    expect(kept.endsWith('END OF TERMS AND CONDITIONS')).toBe(true);
    const at = text.indexOf(`\nApache License, Version 2.0\n${'-'.repeat(78)}\n\n${kept}\n`);
    expect(at).toBeGreaterThan(0);
    expect(text.indexOf('The sleepers’ heads')).toBeGreaterThan(at);
  });

  it('say what was changed of what is under the Apache License, as that licence asks', () => {
    expect(text).toMatch(/Basis Universal’s transcoder[^]*Changed when the site is built/);
    expect(text).toMatch(/The sleepers’ heads[^]*Changed: the model is read by this project’s own code/);
  });
});
