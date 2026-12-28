import { describe, expect, it } from 'vitest';
import { signupDetails } from './rm';

const ok = { first_name: 'Ana', last_name: 'Diaz', terms: true };

describe('sign-up details', () => {
  it('trims and tidies names', () => {
    expect(signupDetails({ ...ok, first_name: '  Mary   Ann ', last_name: "O’Neil-Smith Jr." })).toEqual({ first: 'Mary Ann', last: 'O’Neil-Smith Jr.' });
    expect(signupDetails({ ...ok, first_name: 'Olúwáṣeun' })).toEqual({ first: 'Olúwáṣeun', last: 'Diaz' });
  });

  it('refuses missing or odd names', () => {
    for (const first_name of [undefined, '', '   ', '123', '<b>Ana</b>', 'x'.repeat(61), 7])
      expect(signupDetails({ ...ok, first_name })).toEqual({ error: 'Enter your legal first and last name.' });
  });

  it('needs a real yes to the terms', () => {
    for (const terms of [undefined, false, 'true', 1]) expect(signupDetails({ ...ok, terms })).toHaveProperty('error');
  });
});
