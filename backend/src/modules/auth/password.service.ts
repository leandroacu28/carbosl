import { Injectable, OnModuleInit } from '@nestjs/common';
import * as argon2 from 'argon2';

@Injectable()
export class PasswordService implements OnModuleInit {
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  verify(hash: string, password: string): Promise<boolean> {
    return argon2.verify(hash, password);
  }

  /**
   * Spends the same work as a real verification so response times do not
   * reveal whether a username exists.
   */
  async verifyDummy(password: string): Promise<void> {
    await this.verify(await this.getDummyHash(), password);
  }

  /** Precomputes the dummy hash so the first unknown user is not slower. */
  async onModuleInit(): Promise<void> {
    await this.getDummyHash();
  }

  private getDummyHash(): Promise<string> {
    return (this.dummyHash ??= this.hash('not-a-real-password'));
  }
}
