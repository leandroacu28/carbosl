import { LoginAttemptsService } from './login-attempts.service';

describe('LoginAttemptsService', () => {
  let attempts: LoginAttemptsService;
  const fail = (times: number, username = 'lacuna') => {
    for (let i = 0; i < times; i++) attempts.begin(username);
  };

  beforeEach(() => {
    jest.useFakeTimers();
    attempts = new LoginAttemptsService();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('blocks the sixth attempt and only for that account', () => {
    fail(5);
    expect(() => attempts.begin('lacuna')).toThrow(/Demasiados intentos/);
    expect(() => attempts.begin('other')).not.toThrow();
  });

  it('forgets failures after a success', () => {
    fail(4);
    attempts.begin('lacuna').reset();
    expect(() => fail(5)).not.toThrow();
  });

  it('does not count an attempt that could not be evaluated', () => {
    for (let i = 0; i < 10; i++) attempts.begin('lacuna').release();
    expect(() => fail(5)).not.toThrow();
  });

  it('unblocks when the window ends', () => {
    fail(5);
    jest.advanceTimersByTime(60_000);
    expect(() => attempts.begin('lacuna')).not.toThrow();
  });
});
