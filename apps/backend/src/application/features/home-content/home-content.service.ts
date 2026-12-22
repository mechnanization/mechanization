import type {
  HomeNoticeInput,
  HomePollInput,
  HomePollView,
  NewsLanguage,
  UsefulNumberInput,
} from '@mechanization/shared-schemas';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ConflictError, NotFoundError } from '../../../domain/errors/domain-error';
import {
  DAY3ATI_HOME_CONTENT,
  type Day3atiHomeContent,
} from '../../../domain/interfaces/day3ati-home-content.interface';
import type { StaffActor } from '../../common/actor';
import { EVENTS, publish } from '../../common/events';
import { readAll } from '../day3ati/day3ati-reading';
import { HOME_POLLS, type HomeResource } from './home-content.resources';

/** The staff member asking, their municipality, and the language of the page they ask from. */
export interface HomeContentActor extends StaffActor {
  tenantSlug: string;
  language: NewsLanguage;
}

type HomeInput = HomeNoticeInput | UsefulNumberInput | HomePollInput;
/** A resource whose items are not read here: a removal, an audit row. */
type AnyResource = Pick<HomeResource<never>, 'path' | 'entity' | 'action'>;

/**
 * The Home content of Day3ati's residents' app — urgent notices, useful numbers
 * and polls — managed here as the signed-in user (D3-496, D3-503, D3-509).
 *
 * Nothing is stored on our side. Each call goes to Day3ati through
 * `DAY3ATI_HOME_CONTENT`, which adds the user's token, village and language and
 * turns a refusal into a coded `HOME_CONTENT_*` error. The three lists take the
 * same calls, so what differs is data (`home-content.resources.ts`). A `PUT`
 * replaces the whole item. A change Day3ati accepted leaves an audit row
 * (`home-content.changed`, Tier 2).
 */
@Injectable()
export class HomeContentService {
  private readonly logger = new Logger(HomeContentService.name);
  /** The last of our writes to each item, by its path: the next one waits for it (`oneAtATime`). */
  private readonly writing = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(DAY3ATI_HOME_CONTENT) private readonly day3ati: Day3atiHomeContent,
    private readonly events: EventEmitter2,
  ) {}

  /** Every item, in Day3ati's order. */
  async list<View extends { id: string }>(resource: HomeResource<View>, who: HomeContentActor): Promise<View[]> {
    const body = await this.day3ati.request({ ...call(who), method: 'GET', path: resource.path });
    return this.readable(readAll(body, resource.read), `${resource.entity} list`);
  }

  async create<View extends { id: string }>(
    resource: HomeResource<View>,
    input: HomeInput,
    who: HomeContentActor,
  ): Promise<View> {
    const body = await this.day3ati.request({ ...call(who), method: 'POST', path: resource.path, body: input });
    const created = this.readable(resource.read(body), resource.entity);
    this.changed(resource, 'CREATED', created.id, who, resource.after(created));
    return created;
  }

  async update<View extends { id: string }>(
    resource: HomeResource<View>,
    id: string,
    input: HomeInput,
    who: HomeContentActor,
  ): Promise<View> {
    const updated = await this.oneAtATime(itemPath(resource, id), () => this.put(resource, id, input, who));
    this.changed(resource, 'UPDATED', id, who, resource.after(updated));
    return updated;
  }

  async remove(resource: AnyResource, id: string, who: HomeContentActor): Promise<void> {
    await this.day3ati.request({ ...call(who), method: 'DELETE', path: itemPath(resource, id) });
    this.changed(resource, 'DELETED', id, who);
  }

  /**
   * Closes a poll early (D3-514). Day3ati has no call for it: the poll goes back
   * with its end set to now. The poll is read here first, so the question and the
   * answers sent are the ones on file and «now» is the server's clock.
   */
  async closePoll(id: string, who: HomeContentActor): Promise<HomePollView> {
    return this.oneAtATime(itemPath(HOME_POLLS, id), () => this.closeNow(id, who));
  }

  /**
   * shortcut: Day3ati takes neither a version (no ETag, no If-Match) nor a null for «keep» (it refuses a null
   * question, staging 2026-12-22), so a change saved between this read and the PUT is replaced by what was read.
   * `oneAtATime` closes that gap for edits made through this API in this process; an edit from Day3ati's own
   * dashboard, or through a second API instance, can still land in it. Upgrade when Day3ati offers a close call
   * or If-Match. Answers with votes are safe either way: Day3ati refuses to change them.
   */
  private async closeNow(id: string, who: HomeContentActor): Promise<HomePollView> {
    const poll = (await this.list(HOME_POLLS, who)).find((candidate) => candidate.id === id);
    if (!poll) throw new NotFoundError({ code: 'HOME_CONTENT_NOT_FOUND', message: 'The poll is not on Day3ati' });
    // Closed meanwhile (its end came, or someone else closed it): moving its end to now would rewrite when it closed.
    if (!poll.isOpen) return poll;

    const input: HomePollInput = {
      question: poll.question,
      endsAt: new Date().toISOString(),
      options: poll.options.map((option) => option.label),
    };
    const closed = await this.put(HOME_POLLS, id, input, who);
    this.changed(HOME_POLLS, 'CLOSED', id, who, HOME_POLLS.after(closed));
    return closed;
  }

  /** Runs `work` once this process's earlier write to the same item has settled, so two never interleave. */
  private oneAtATime<T>(key: string, work: () => Promise<T>): Promise<T> {
    const run = (this.writing.get(key) ?? Promise.resolve()).catch(() => undefined).then(work);
    const settled = run.catch(() => undefined);
    this.writing.set(key, settled);
    void settled.then(() => {
      if (this.writing.get(key) === settled) this.writing.delete(key);
    });
    return run;
  }

  private async put<View extends { id: string }>(
    resource: HomeResource<View>,
    id: string,
    input: HomeInput,
    who: HomeContentActor,
  ): Promise<View> {
    const body = await this.day3ati.request({ ...call(who), method: 'PUT', path: itemPath(resource, id), body: input });
    return this.readable(resource.read(body), resource.entity);
  }

  /** An answer that is not what the contract says is the service being unavailable, never a half-read list. */
  private readable<T>(value: T | null, what: string): T {
    if (value !== null) return value;
    this.logger.error(`Day3ati answered a ${what} in a form this build does not read`);
    throw new ConflictError({
      code: 'HOME_CONTENT_UNAVAILABLE',
      message: `Day3ati answered a ${what} in an unreadable form`,
    });
  }

  /** Called after Day3ati answered, so a refused change leaves no row. */
  private changed(
    resource: AnyResource,
    verb: 'CREATED' | 'UPDATED' | 'DELETED' | 'CLOSED',
    entityId: string,
    who: HomeContentActor,
    after?: Record<string, unknown>,
  ): void {
    publish(this.events, EVENTS.HOME_CONTENT_CHANGED, {
      tenantSlug: who.tenantSlug,
      action: `${resource.action}_${verb}`,
      entityType: resource.entity,
      entityId,
      after,
      actorId: who.id,
      actorRole: who.role,
    });
  }
}

const call = (who: HomeContentActor) => ({ tenantSlug: who.tenantSlug, userId: who.id, language: who.language });

const itemPath = (resource: AnyResource, id: string): string => `${resource.path}/${encodeURIComponent(id)}`;
