import { Transform } from 'class-transformer';

/** Trims string input and leaves any other type to the validators. */
export const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
