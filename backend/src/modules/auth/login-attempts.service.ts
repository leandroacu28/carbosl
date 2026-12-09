import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const MAX_FAILURES = 5;
const WINDOW_MS = 60_000;

interface Entry {
  count: number;
  expiresAt: number;
}

/**
 * Limits failed logins per account, independently of the client address, which
 * can be forged through X-Forwarded-For. Expects an already normalized and
 * validated username.
 */
@Injectable()
export class LoginAttemptsService {
  /** Windows have a fixed length, so insertion order is expiration order. */
  private readonly entries = new Map<string, Entry>();

  /**
   * Counts the attempt up front, so parallel requests cannot slip past the
   * limit while passwords are being verified. Call `reset` after a success and
   * `release` when the attempt could not be evaluated.
   */
  begin(username: string): { reset: () => void; release: () => void } {
    this.dropExpired();
    let entry = this.entries.get(username);
    if (!entry) {
      entry = { count: 0, expiresAt: Date.now() + WINDOW_MS };
      this.entries.set(username, entry);
    }
    if (entry.count >= MAX_FAILURES) {
      throw new HttpException(
        'Demasiados intentos. Espere un minuto y vuelva a intentarlo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const current = entry;
    current.count += 1;
    return {
      reset: () => this.entries.delete(username),
      release: () => {
        current.count -= 1;
      },
    };
  }

  private dropExpired(): void {
    const now = Date.now();
    for (const [username, entry] of this.entries) {
      if (entry.expiresAt > now) {
        return;
      }
      this.entries.delete(username);
    }
  }
}
