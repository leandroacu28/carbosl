import { parseEnv } from './env';

const valid = {
  NODE_ENV: 'development',
  DATABASE_URL: 'mysql://user:secret-pass@localhost:3310/db',
  JWT_SECRET: 'x'.repeat(32),
};

describe('parseEnv', () => {
  it('applies defaults', () => {
    expect(parseEnv(valid)).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3001,
      JWT_EXPIRES_IN_SECONDS: 28800,
      INIT_MASTER_USERNAME: 'lacuna',
      INIT_MASTER_PASSWORD: 'demo',
    });
  });

  it('lowercases the master username', () => {
    expect(
      parseEnv({ ...valid, INIT_MASTER_USERNAME: ' Lacuna ' })
        .INIT_MASTER_USERNAME,
    ).toBe('lacuna');
  });

  it.each(['lacuná', 'ｌａｃｕｎａ', 'la cuna', '', 'a'.repeat(65)])(
    'rejects the master username %j',
    (username) => {
      expect(() =>
        parseEnv({ ...valid, INIT_MASTER_USERNAME: username }),
      ).toThrow(/INIT_MASTER_USERNAME/);
    },
  );

  it('names every missing variable', () => {
    expect(() => parseEnv({})).toThrow(/NODE_ENV[\s\S]*DATABASE_URL[\s\S]*JWT_SECRET/);
  });

  it('rejects a short secret without echoing it', () => {
    const parse = () => parseEnv({ ...valid, JWT_SECRET: 'tiny-secret' });
    expect(parse).toThrow(/JWT_SECRET: must be at least 32/);
    expect(parse).not.toThrow(/tiny-secret/);
  });
});
