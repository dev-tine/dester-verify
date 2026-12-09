import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, csvToRecords } from '../src/csv.mjs';

test('quoted commas, doubled quotes, newlines and CRLF', () => {
  const rows = parseCsv('a,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n');
  assert.deepEqual(rows, [['a', 'b', 'c'], ['x, y', 'say "hi"', 'line1\nline2']]);
});

test('BOM and blank lines are ignored, header trimmed', () => {
  const { header, records } = csvToRecords('﻿ ID , Status \n\nTC-1,Pass\n');
  assert.deepEqual(header, ['ID', 'Status']);
  assert.equal(records.length, 1);
  assert.equal(records[0].Status, 'Pass');
});

test('last line without newline and trailing empty field', () => {
  assert.deepEqual(parseCsv('a,b\n1,'), [['a', 'b'], ['1', '']]);
});
