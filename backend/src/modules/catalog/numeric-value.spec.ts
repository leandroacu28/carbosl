import {
  NumericValueError,
  parseNumericValue,
  type ParsedNumber,
} from './numeric-value';

describe('parseNumericValue', () => {
  it.each<[string, ParsedNumber]>([
    ['71', { qualifier: 'EQ', min: '71', max: '71' }],
    ['2.90', { qualifier: 'EQ', min: '2.90', max: '2.90' }],
    ['2,90', { qualifier: 'EQ', min: '2.90', max: '2.90' }],
    ['-0.2', { qualifier: 'EQ', min: '-0.2', max: '-0.2' }],
    ['+5', { qualifier: 'EQ', min: '5', max: '5' }],
    ['-0', { qualifier: 'EQ', min: '0', max: '0' }],
    ['  1870 ', { qualifier: 'EQ', min: '1870', max: '1870' }],
    ['> 99', { qualifier: 'GT', min: '99', max: null }],
    ['>99', { qualifier: 'GT', min: '99', max: null }],
    ['< 0.5', { qualifier: 'LT', min: null, max: '0.5' }],
    ['< 0,5', { qualifier: 'LT', min: null, max: '0.5' }],
    ['--', { qualifier: 'NOT_APPLICABLE', min: null, max: null }],
    ['5.0 - 6.5', { qualifier: 'RANGE', min: '5.0', max: '6.5' }],
    ['5.0-6.5', { qualifier: 'RANGE', min: '5.0', max: '6.5' }],
    ['0 / -0.1', { qualifier: 'RANGE', min: '-0.1', max: '0' }],
    ['0/-1.0', { qualifier: 'RANGE', min: '-1.0', max: '0' }],
    ['6.5 - 5', { qualifier: 'RANGE', min: '5', max: '6.5' }],
    // Unicode minus and dashes pasted from PDFs.
    ['−0.2', { qualifier: 'EQ', min: '-0.2', max: '-0.2' }],
    ['0 / −0.1', { qualifier: 'RANGE', min: '-0.1', max: '0' }],
    ['5.0 – 6.5', { qualifier: 'RANGE', min: '5.0', max: '6.5' }],
    ['5.0—6.5', { qualifier: 'RANGE', min: '5.0', max: '6.5' }],
    ['.5', { qualifier: 'EQ', min: '0.5', max: '0.5' }],
    ['< .5', { qualifier: 'LT', min: null, max: '0.5' }],
    ['-.5', { qualifier: 'EQ', min: '-0.5', max: '-0.5' }],
    // Comma is the decimal separator, never thousands.
    ['1,500', { qualifier: 'EQ', min: '1.500', max: '1.500' }],
    ['9999999999.9999', { qualifier: 'EQ', min: '9999999999.9999', max: '9999999999.9999' }],
  ])('reads "%s"', (input, expected) => {
    expect(parseNumericValue(input)).toEqual(expected);
  });

  it.each([
    '',
    'abc',
    '71 MPa',
    '>= 5',
    '≥ 5',
    '1.000,5',
    '≤ 5',
    '- 6',
    '1 - 2 - 3',
    '1..2',
    '5.',
    '---',
    '1.23456',
    '12345678901',
  ])('rejects "%s"', (input) => {
    expect(() => parseNumericValue(input)).toThrow(NumericValueError);
  });
});
