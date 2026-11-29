import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import compression from 'compression';
import helmet from 'helmet';
import { AppModule } from '../app.module';
import { APP_CONFIG } from '../application/common/app.config';
import { AppLogger } from './config/app-logger';
import { METRICS_ROUTE, useHttpMetrics } from './metrics.module';

/**
 * Builds the configured application without starting a listener.
 *
 * Split out of `main.ts` so that every entry builds the same app. `main.ts` is
 * the one that runs: a long-lived process that calls `listen()` (pm2 on the
 * Lightsail box, Docker, `pnpm dev`). `serverless.ts`, the retired Vercel
 * function that only calls `init()` and hands the Express instance to the
 * platform, still builds through here until its files go (DEAD-09). Duplicating
 * the setup is how two entries would quietly drift, and the drift that costs the
 * most is a CORS or helmet difference that only appears in production.
 */
export async function createApiApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: false,
    logger: new AppLogger(),
    /**
     * Keeps the untouched request bytes on `request.rawBody`.
     *
     * The Whish callback is authenticated by an HMAC over exactly what the
     * provider sent. Re-serialising the parsed object changes key order and
     * whitespace, so a signature computed over the bytes would never match one
     * computed over `JSON.stringify(req.body)` — this is the difference between
     * a verified webhook and one that always fails.
     */
    rawBody: true,
  });
  const config = app.get(ConfigService);

  // Before anything reads `request.ip`: the throttle buckets and the sign-in
  // audit rows take the client nginx saw, not nginx. See `APP_CONFIG.http.trustProxy`.
  app.set('trust proxy', APP_CONFIG.http.trustProxy);

  // First, so the request clock covers every layer below and a request any of
  // them rejects is still counted. See `useHttpMetrics`.
  useHttpMetrics(app);

  // `/metrics` is the one route outside the prefix. See `APP_CONFIG.metricsPath`.
  app.setGlobalPrefix(APP_CONFIG.apiPrefix, { exclude: [METRICS_ROUTE] });
  app.use(helmet());
  app.use(compression());

  /**
   * Body limit, raised from body-parser's 100 KB default.
   *
   * The citizen import posts a batch of spreadsheet rows as JSON, and Arabic
   * text is two bytes a character in UTF-8 — a couple of hundred rows across
   * twenty-nine columns clears 100 KB comfortably, which surfaced as a 500
   * (`PayloadTooLargeError`) rather than as anything the clerk could act on.
   *
   * 1 MB rather than the "just make it big" 50 MB: the client sends the file
   * in fixed-size batches, so no single request needs more than a few hundred
   * KB, and an unbounded limit on every other route is a memory-exhaustion
   * surface bought for no benefit. `useBodyParser` is Nest's own API — reaching
   * for `express.json()` directly would mean importing a package this app does
   * not declare, which pnpm's strict linking is right to refuse.
   */
  app.useBodyParser('json', { limit: APP_CONFIG.http.bodyLimit });

  /*
    `credentials: true` stays (reviewed by task S18, 2026-11-16). A Bearer call
    needs none, but the staff refresh cookie does: the portal posts
    `auth/staff/refresh` and `auth/staff/logout` with `credentials: 'include'`,
    and without this header the browser drops the cross-origin `Set-Cookie` and
    hides the answer. What makes it safe is the list: exact origins, https in
    production (`envSchema`), never a wildcard.
  */
  app.enableCors({
    origin: config.get<string[]>('CORS_ORIGINS') ?? ['http://localhost:3000'],
    credentials: true,
  });

  /**
   * No global ValidationPipe: validation is Zod's job, through
   * `ZodValidationPipe` with schemas shared with the frontend. Running
   * class-validator alongside it would mean two sources of truth for what a
   * valid submission is.
   */

  // Lets Prisma clients and the tenant client cache close cleanly on SIGTERM.
  app.enableShutdownHooks();

  return app;
}
