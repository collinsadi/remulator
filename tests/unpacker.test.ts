import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { basisFile, glueWithoutText } from '../app/unpacker.ts';

describe('the worker that unpacks KTX2 pictures', () => {
  const glue = readFileSync(basisFile('basis_transcoder.js'), 'utf8');

  it('runs no text as script: the two makers that did are replaced, and nothing else is touched', () => {
    // As the 3D library ships it, the glue writes functions out as text and has them run.
    expect(glue).toMatch(/newFunc\(Function/);
    const made = glueWithoutText(glue);
    expect(made).not.toMatch(/newFunc\(Function|new Function\(|\beval\(/);
    // Each maker is still there, once, under its own name, and makes what it made by ordinary means.
    expect(made.match(/function craftInvokerFunction\(/g)).toHaveLength(1);
    expect(made.match(/var __emval_get_method_caller=/g)).toHaveLength(1);
    expect(made).toContain('cppInvokerFunc.apply(null,[cppTargetFunc].concat(wired))');
    expect(made).toContain('reflectConstruct(func,list)');
    // The glue before the first maker and after the second is as it was.
    expect(made.slice(0, 2000)).toBe(glue.slice(0, 2000));
    expect(made.slice(-2000)).toBe(glue.slice(-2000));
  });

  it('stops the build where the glue has changed and a maker is not found', () => {
    expect(() => glueWithoutText(glue.replace('function craftInvokerFunction(', 'function madeOtherwise('))).toThrow(/has changed/);
    expect(() => glueWithoutText(`${glue};new Function("return 1")`)).toThrow(/still runs text/);
  });
});
