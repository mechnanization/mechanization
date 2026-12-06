import { isSchedulerEnabled, validateEnv } from './env.schema';

/** The operator realm's two secrets, which a production environment must carry (docs/platform-admin-plan.md §11.5). */
const PLATFORM_REALM = { PLATFORM_JWT_SECRET: 'p'.repeat(40), PLATFORM_TOTP_KEY: Buffer.alloc(32, 7).toString('base64') };

/**
 * Who owns the `@Cron` schedule.
 *
 * This used to be `!process.env.VERCEL` inline in `AppModule` — a decision made
 * by a variable the platform injects and this repository never sets, which
 * meant that on any host that is not Vercel the answer was "every process that
 * boots, including a developer's laptop pointed at staging" and there was
 * nowhere to look it up.
 *
 * The tests that matter here are the *defaults*. A flag like this is introduced
 * to stop something from running in one place, and the way that goes wrong is
 * that it stops running everywhere — so the unset case is pinned first and
 * hardest.
 */
describe('isSchedulerEnabled', () => {
  it('runs the schedule when nothing is set — the pre-flag behaviour', () => {
    expect(isSchedulerEnabled({})).toBe(true);
  });

  it('runs it whatever VERCEL says, now that the Vercel runtime is gone (DEAD-09)', () => {
    /*
      The default used to be `!VERCEL`, and a serverless instance answered the
      jobs through `InternalCronController` instead. Both went; a host that
      still injects VERCEL must not silently stop billing.
    */
    expect(isSchedulerEnabled({ VERCEL: '1' })).toBe(true);
  });

  it('treats an empty string as unset rather than as false', () => {
    // A blank value in a dotenv file (`SCHEDULER_ENABLED=`) is someone who
    // has not decided, not someone who decided "no".
    expect(isSchedulerEnabled({ SCHEDULER_ENABLED: '' })).toBe(true);
    expect(isSchedulerEnabled({ SCHEDULER_ENABLED: '   ' })).toBe(true);
  });

  it('lets an explicit value decide in both directions', () => {
    expect(isSchedulerEnabled({ SCHEDULER_ENABLED: 'true' })).toBe(true);
    expect(isSchedulerEnabled({ SCHEDULER_ENABLED: 'false' })).toBe(false);
  });

  it.each([
    ['true', true],
    ['TRUE', true],
    [' 1 ', true],
    ['yes', true],
    ['on', true],
    ['false', false],
    ['0', false],
    ['no', false],
    ['OFF', false],
  ])('reads %s as %s', (raw, expected) => {
    expect(isSchedulerEnabled({ SCHEDULER_ENABLED: raw as string })).toBe(expected);
  });

  it('throws on a value it does not recognise instead of guessing', () => {
    /*
      Neither default is safe on a typo. Guessing `true` gives a second
      scheduler nobody asked for; guessing `false` stops billing. Both are
      invisible, so the boot fails and names the variable.
    */
    expect(() => isSchedulerEnabled({ SCHEDULER_ENABLED: 'ture' })).toThrow(
      /SCHEDULER_ENABLED/,
    );
  });
});

describe('validateEnv — SCHEDULER_ENABLED', () => {
  const base = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
    DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_SECRET: 'y'.repeat(40),
  };

  it('accepts the variable being absent', () => {
    expect(validateEnv({ ...base }).SCHEDULER_ENABLED).toBeUndefined();
  });

  it('rejects a misspelt value at boot, alongside every other problem', () => {
    expect(() => validateEnv({ ...base, SCHEDULER_ENABLED: 'ture' })).toThrow(
      /SCHEDULER_ENABLED/,
    );
  });
});

describe('validateEnv — METRICS_TOKEN', () => {
  const base = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
    DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_SECRET: 'y'.repeat(40),
  };

  it('accepts the variable being absent — that is metrics switched off', () => {
    expect(validateEnv({ ...base }).METRICS_TOKEN).toBeUndefined();
  });

  it('rejects a token short enough to have been typed rather than generated', () => {
    expect(() => validateEnv({ ...base, METRICS_TOKEN: 'prometheus' })).toThrow(/METRICS_TOKEN/);
  });

  it('accepts a generated one', () => {
    const token = 'a1'.repeat(32);
    expect(validateEnv({ ...base, METRICS_TOKEN: token }).METRICS_TOKEN).toBe(token);
  });
});

/**
 * The S3 configuration.
 *
 * Two different claims are under test here and they are worth keeping apart.
 * The production requirements are about *absence*: a deploy that reaches
 * production without a documents bucket cannot serve a citizen's identity
 * documents at all, and the only place left to catch that is boot. The
 * credential-pair rule is about *silence*: with one half of the pair the AWS
 * SDK does not fail, it signs as whatever identity the default provider chain
 * hands it — so that one is asserted in development too, where the early
 * return would otherwise have skipped it.
 *
 * The case pinned hardest is the one that must keep working: a laptop and CI
 * with no AWS configuration at all still boot.
 */
describe('validateEnv — S3', () => {
  const base = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
    DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_SECRET: 'y'.repeat(40),
  };

  const s3 = {
    AWS_REGION: 'eu-west-3',
    S3_DOCUMENTS_BUCKET: 'municipality-documents',
    S3_CADASTRE_BUCKET: 'municipality-cadastre',
  };

  const credentials = {
    AWS_ACCESS_KEY_ID: 'A'.repeat(20),
    AWS_SECRET_ACCESS_KEY: 'z'.repeat(40),
  };

  describe('in development', () => {
    it('boots with no AWS configuration at all', () => {
      // The whole reason these are optional at the base level. A developer
      // machine and the test suite never call S3; making them carry
      // credentials to start the process is how a guard gets worked around.
      const env = validateEnv({ ...base });

      expect(env.AWS_REGION).toBeUndefined();
      expect(env.S3_DOCUMENTS_BUCKET).toBeUndefined();
      expect(env.AWS_ACCESS_KEY_ID).toBeUndefined();
    });

    it('accepts a complete configuration', () => {
      const env = validateEnv({ ...base, ...s3, ...credentials });

      expect(env.AWS_REGION).toBe('eu-west-3');
      expect(env.S3_DOCUMENTS_BUCKET).toBe('municipality-documents');
      expect(env.S3_CADASTRE_BUCKET).toBe('municipality-cadastre');
    });

    it('does not require the buckets outside production', () => {
      expect(() => validateEnv({ ...base, AWS_REGION: 'eu-west-3' })).not.toThrow();
    });

    it('still rejects a half-set credential pair — the early return is below this check', () => {
      expect(() => validateEnv({ ...base, AWS_ACCESS_KEY_ID: 'A'.repeat(20) })).toThrow(
        /AWS_SECRET_ACCESS_KEY/,
      );
      expect(() => validateEnv({ ...base, AWS_SECRET_ACCESS_KEY: 'z'.repeat(40) })).toThrow(
        /AWS_ACCESS_KEY_ID/,
      );
    });

    it('rejects a truncated access key id before it becomes an AccessDenied', () => {
      // An access key id is 20 characters; four is half a paste, and the SDK
      // would report it as a permissions problem rather than a typo.
      expect(() => validateEnv({ ...base, ...credentials, AWS_ACCESS_KEY_ID: 'AKIA' })).toThrow(
        /AWS_ACCESS_KEY_ID/,
      );
    });
  });

  describe('in production', () => {
    // The portal's origin is required in production since S18; set here so these cases test S3 alone.
    const productionBase = { ...base, ...PLATFORM_REALM, NODE_ENV: 'production', CORS_ORIGINS: 'https://portal.example.invalid' };

    it('names all three missing variables in one failure, not one per deploy', () => {
      let message = '';
      try {
        validateEnv({ ...productionBase });
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toMatch(/AWS_REGION/);
      expect(message).toMatch(/S3_DOCUMENTS_BUCKET/);
      expect(message).toMatch(/S3_CADASTRE_BUCKET/);
    });

    it.each(['AWS_REGION', 'S3_DOCUMENTS_BUCKET', 'S3_CADASTRE_BUCKET'])(
      'refuses to boot when %s alone is missing',
      (missing) => {
        const partial: Record<string, unknown> = { ...productionBase, ...s3 };
        delete partial[missing];

        expect(() => validateEnv(partial)).toThrow(new RegExp(missing));
      },
    );

    it('says what breaks rather than that a variable is unset', () => {
      // The message is the only thing the person reading a failed deploy has.
      expect(() => validateEnv({ ...productionBase, AWS_REGION: 'eu-west-3' })).toThrow(
        /identity documents/,
      );
    });

    it('passes once region and both buckets are set', () => {
      expect(() => validateEnv({ ...productionBase, ...s3 })).not.toThrow();
    });

    it('does not demand the credential pair — an instance role supplies neither variable', () => {
      const env = validateEnv({ ...productionBase, ...s3 });

      expect(env.AWS_ACCESS_KEY_ID).toBeUndefined();
      expect(env.AWS_SECRET_ACCESS_KEY).toBeUndefined();
    });

    it('rejects a half-set credential pair here too', () => {
      expect(() =>
        validateEnv({ ...productionBase, ...s3, AWS_ACCESS_KEY_ID: 'A'.repeat(20) }),
      ).toThrow(/AWS_SECRET_ACCESS_KEY/);
    });
  });
});

/**
 * The portal's origins (task S18). Credentialed — the staff refresh cookie
 * crosses to the API — so production takes https origins only, each exactly as
 * a browser sends it. A laptop keeps its localhost default.
 */
describe('validateEnv — CORS_ORIGINS', () => {
  const base = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
    DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_SECRET: 'y'.repeat(40),
  };
  const production = {
    ...base,
    ...PLATFORM_REALM,
    NODE_ENV: 'production',
    AWS_REGION: 'eu-west-3',
    S3_DOCUMENTS_BUCKET: 'municipality-documents',
    S3_CADASTRE_BUCKET: 'municipality-cadastre',
  };

  it('keeps the localhost default on a developer machine', () => {
    expect(validateEnv(base).CORS_ORIGINS).toEqual(['http://localhost:3000']);
  });

  it('refuses the localhost default in production: the variable must be set', () => {
    expect(() => validateEnv(production)).toThrow('refused: http://localhost:3000');
  });

  it.each([
    ['an http origin', 'http://portal.example.invalid'],
    ['a trailing slash', 'https://portal.example.invalid/'],
    ['a path', 'https://portal.example.invalid/albazourieh'],
    ['a wildcard', '*'],
  ])('refuses %s in production, naming it', (_label, origin) => {
    expect(() =>
      validateEnv({ ...production, CORS_ORIGINS: `https://staff.example.invalid,${origin}` }),
    ).toThrow(`CORS_ORIGINS must list the portal's https origins in production (scheme, host and port, no path or wildcard) — refused: ${origin}`);
  });

  it('accepts https origins, with a port', () => {
    const env = validateEnv({ ...production, CORS_ORIGINS: 'https://portal.example.invalid, https://staff.example.invalid:8443' });
    expect(env.CORS_ORIGINS).toEqual(['https://portal.example.invalid', 'https://staff.example.invalid:8443']);
  });
});

/**
 * `WHISH_*` are declared (task S18) so a value in a deployed `.env` reaches the
 * gateway; `validate` copies only the keys the schema returns. No pair rule
 * yet: the provider call is not written, and a boot refusal over it would
 * enforce nothing but an outage (§8.7).
 */
describe('validateEnv — WHISH_*', () => {
  const base = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
    DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_SECRET: 'y'.repeat(40),
  };

  it('returns the three, so they reach the gateway', () => {
    const env = validateEnv({
      ...base,
      WHISH_API_URL: 'https://whish.example.invalid',
      WHISH_API_KEY: 'key',
      WHISH_WEBHOOK_SECRET: 'secret',
    });
    expect([env.WHISH_API_URL, env.WHISH_API_KEY, env.WHISH_WEBHOOK_SECRET]).toEqual([
      'https://whish.example.invalid',
      'key',
      'secret',
    ]);
  });

  it('boots with them absent or half-set while the provider call is not written', () => {
    expect(() => validateEnv(base)).not.toThrow();
    expect(() => validateEnv({ ...base, WHISH_API_KEY: 'key' })).not.toThrow();
  });
});

/**
 * `NODE_ENV` has no default (security audit N-2). Unset, it used to read as
 * `development`: an OTP response carried `devCode`, `OTP_ENABLED=false` was
 * allowed and S3 was not demanded, on whatever host forgot to set it.
 */
describe('validateEnv — NODE_ENV', () => {
  const withoutNodeEnv = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
    DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_SECRET: 'y'.repeat(40),
  };

  it('refuses to boot when it is unset, and says what to do', () => {
    expect(() => validateEnv({ ...withoutNodeEnv })).toThrow(/NODE_ENV is required/);
  });

  it('refuses a value it does not know, rather than reading it as development', () => {
    expect(() => validateEnv({ ...withoutNodeEnv, NODE_ENV: 'prod' })).toThrow(
      /NODE_ENV must be one of/,
    );
  });

  it.each(['development', 'test'])('takes %s as it is', (value) => {
    expect(validateEnv({ ...withoutNodeEnv, NODE_ENV: value }).NODE_ENV).toBe(value);
  });
});

/**
 * The Day3ati partner API settings.
 *
 * All four or none. The case pinned hardest is "none": production holds no
 * Day3ati credentials yet, so demanding them would stop the next deploy from
 * booting over a feature that is not switched on. The case that must fail is
 * the half-set group, and it must name every missing variable at once.
 */
describe('validateEnv — Day3ati', () => {
  const base = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
    DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_SECRET: 'y'.repeat(40),
  };

  const production = {
    ...base,
    ...PLATFORM_REALM,
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://portal.example.invalid',
    AWS_REGION: 'eu-west-3',
    S3_DOCUMENTS_BUCKET: 'documents',
    S3_CADASTRE_BUCKET: 'cadastre',
  };

  const day3ati = {
    DAY3ATI_API_BASE_URL: 'https://api.example.test',
    DAY3ATI_TOKEN_URL: 'https://api.example.test/api/v1/oauth/token',
    DAY3ATI_CLIENT_ID: 'mechanization-staging',
    DAY3ATI_CLIENT_SECRET: 's'.repeat(32),
  };

  const names = Object.keys(day3ati);

  it.each([['development', base], ['production', production]])('boots with none of them set in %s', (_name, env) => {
    expect(validateEnv({ ...env }).DAY3ATI_CLIENT_SECRET).toBeUndefined();
  });

  it('reads all four when they are set together', () => {
    const env = validateEnv({ ...base, ...day3ati });

    expect(env.DAY3ATI_API_BASE_URL).toBe(day3ati.DAY3ATI_API_BASE_URL);
    expect(env.DAY3ATI_TOKEN_URL).toBe(day3ati.DAY3ATI_TOKEN_URL);
    expect(env.DAY3ATI_CLIENT_ID).toBe(day3ati.DAY3ATI_CLIENT_ID);
    expect(env.DAY3ATI_CLIENT_SECRET).toBe(day3ati.DAY3ATI_CLIENT_SECRET);
  });

  it.each(names)('refuses to boot when %s alone is missing', (missing) => {
    const partial: Record<string, unknown> = { ...base, ...day3ati };
    delete partial[missing];

    expect(() => validateEnv(partial)).toThrow(new RegExp(`${missing} is required`));
  });

  it('names every missing variable in one failure, not one per deploy', () => {
    let message = '';
    try {
      validateEnv({ ...base, DAY3ATI_CLIENT_ID: 'mechanization-staging' });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toMatch(/DAY3ATI_API_BASE_URL/);
    expect(message).toMatch(/DAY3ATI_TOKEN_URL/);
    expect(message).toMatch(/DAY3ATI_CLIENT_SECRET/);
  });

  it('applies the half-set rule in production too', () => {
    expect(() =>
      validateEnv({ ...production, DAY3ATI_CLIENT_ID: 'mechanization-staging' }),
    ).toThrow(/DAY3ATI_CLIENT_SECRET/);
  });

  it('treats a blank value as unset, so a bare NAME= line does not count as configured', () => {
    const blank = Object.fromEntries(names.map((name) => [name, '']));

    expect(() => validateEnv({ ...base, ...blank })).not.toThrow();
    expect(() => validateEnv({ ...base, ...day3ati, DAY3ATI_CLIENT_SECRET: '  ' })).toThrow(
      /DAY3ATI_CLIENT_SECRET/,
    );
  });

  it.each(['DAY3ATI_API_BASE_URL', 'DAY3ATI_TOKEN_URL'])('rejects a %s that is not a URL', (name) => {
    expect(() => validateEnv({ ...base, ...day3ati, [name]: 'not a url' })).toThrow(
      new RegExp(name),
    );
  });
});

/*
  DRY-07: a default lives in the schema and nowhere else, so the sender reads
  `SMTP_PORT` with `getOrThrow` and must be handed 587 when it is unset.
*/
describe('validateEnv — SMTP_PORT', () => {
  const base = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
    DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_SECRET: 'y'.repeat(40),
  };

  it('defaults to the submission port when none is configured', () => {
    expect(validateEnv({ ...base }).SMTP_PORT).toBe(587);
  });

  it('reads a configured port as a number', () => {
    expect(validateEnv({ ...base, SMTP_PORT: '465' }).SMTP_PORT).toBe(465);
  });
});

describe('validateEnv — the platform operator realm', () => {
  const base = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
    DIRECT_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_SECRET: 'y'.repeat(40),
  };
  const key = Buffer.alloc(32, 7).toString('base64');

  it('boots with neither secret: the realm is off, and its lifetimes take their defaults', () => {
    const env = validateEnv({ ...base });
    expect(env.PLATFORM_JWT_SECRET).toBeUndefined();
    expect(env.PLATFORM_TOTP_KEY).toBeUndefined();
    expect([env.PLATFORM_JWT_TTL, env.PLATFORM_SESSION_IDLE_TTL, env.PLATFORM_SESSION_TTL]).toEqual(['10m', '15m', '8h']);
  });

  it('boots with both', () => {
    expect(validateEnv({ ...base, PLATFORM_JWT_SECRET: 'p'.repeat(40), PLATFORM_TOTP_KEY: key }).PLATFORM_TOTP_KEY).toBe(key);
  });

  it('refuses one secret without the other, naming the missing one', () => {
    expect(() => validateEnv({ ...base, PLATFORM_JWT_SECRET: 'p'.repeat(40) })).toThrow(/PLATFORM_TOTP_KEY is required/);
    expect(() => validateEnv({ ...base, PLATFORM_TOTP_KEY: key })).toThrow(/PLATFORM_JWT_SECRET is required/);
  });

  it('refuses a production environment with neither, naming both', () => {
    const production = {
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://portal.example.invalid',
      AWS_REGION: 'eu-west-3',
      S3_DOCUMENTS_BUCKET: 'documents',
      S3_CADASTRE_BUCKET: 'cadastre',
    };
    let message = '';
    try {
      validateEnv(production);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/PLATFORM_JWT_SECRET is required in production/);
    expect(message).toMatch(/PLATFORM_TOTP_KEY is required in production/);
    expect(validateEnv({ ...production, PLATFORM_JWT_SECRET: 'p'.repeat(40), PLATFORM_TOTP_KEY: key }).PLATFORM_TOTP_KEY).toBe(key);
  });

  it('refuses the staff secret reused for the operator', () => {
    expect(() => validateEnv({ ...base, PLATFORM_JWT_SECRET: base.JWT_SECRET, PLATFORM_TOTP_KEY: key })).toThrow(
      /PLATFORM_JWT_SECRET must differ from JWT_SECRET/,
    );
  });

  it('refuses a key that is not 32 bytes of base64, and a lifetime it cannot read', () => {
    const secret = 'p'.repeat(40);
    expect(() => validateEnv({ ...base, PLATFORM_JWT_SECRET: secret, PLATFORM_TOTP_KEY: Buffer.alloc(16).toString('base64') })).toThrow(
      /PLATFORM_TOTP_KEY/,
    );
    expect(() => validateEnv({ ...base, PLATFORM_JWT_SECRET: secret, PLATFORM_TOTP_KEY: 'not base64!' })).toThrow(/PLATFORM_TOTP_KEY/);
    expect(() => validateEnv({ ...base, PLATFORM_SESSION_TTL: '8 hours' })).toThrow(/PLATFORM_SESSION_TTL/);
  });
});
