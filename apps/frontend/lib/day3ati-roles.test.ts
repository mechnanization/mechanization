import { describe, expect, it } from 'vitest';
import type { Day3atiRoleOption, Day3atiRolesAnswer } from '@mechanization/shared-schemas';
import {
  day3atiBlock,
  day3atiChange,
  day3atiPayload,
  day3atiProblem,
  day3atiRoleName,
  initialDay3atiChoice,
  mayHoldDay3atiRole,
  screensOpenedBy,
} from './day3ati-roles';

/** The staff form's «حساب دعيتي» (decision of 2026-12-02), as plain rules. */

const news: Day3atiRoleOption = {
  key: 'news_editor',
  name: { ar: 'محرر الأخبار', en: 'News editor', fr: null },
  description: { ar: 'يكتب الأخبار وينشرها', en: null, fr: null },
  permissions: ['dashboard.access', 'news.publish', 'news.write'],
};
const complaints: Day3atiRoleOption = {
  key: 'complaints_officer',
  name: { ar: 'مسؤول الشكاوى', en: '', fr: null },
  description: null,
  permissions: ['complaints.manage', 'complaints.view', 'dashboard.access'],
};
const ready: Day3atiRolesAnswer = { status: 'READY', roles: [complaints, news] };

describe('the starting point', () => {
  it('ticks news_editor for a new administrator or administrative officer, when Day3ati lists it', () => {
    for (const staffRole of ['SUPER_ADMIN', 'ADMINISTRATIVE_OFFICER']) {
      expect(initialDay3atiChoice({ isEditing: false, editingRole: null, staffRole, answer: ready })).toEqual({
        on: true,
        role: 'news_editor',
      });
    }
  });

  it('leaves the box unticked for any other role, while the list is unread, or when Day3ati does not list it', () => {
    expect(initialDay3atiChoice({ isEditing: false, editingRole: null, staffRole: 'FIELD_INSPECTOR', answer: ready })).toEqual({
      on: false,
      role: '',
    });
    expect(initialDay3atiChoice({ isEditing: false, editingRole: null, staffRole: 'SUPER_ADMIN', answer: undefined }).on).toBe(false);
    const onlyComplaints: Day3atiRolesAnswer = { status: 'READY', roles: [complaints] };
    expect(initialDay3atiChoice({ isEditing: false, editingRole: null, staffRole: 'SUPER_ADMIN', answer: onlyComplaints }).on).toBe(
      false,
    );
    expect(
      initialDay3atiChoice({ isEditing: false, editingRole: null, staffRole: 'SUPER_ADMIN', answer: { status: 'NOT_LINKED', roles: [] } })
        .on,
    ).toBe(false);
  });

  it('starts an edit as the account stands, whatever Day3ati lists', () => {
    expect(initialDay3atiChoice({ isEditing: true, editingRole: 'mayor', staffRole: 'COLLECTOR', answer: ready })).toEqual({
      on: true,
      role: 'mayor',
    });
    expect(initialDay3atiChoice({ isEditing: true, editingRole: null, staffRole: 'SUPER_ADMIN', answer: ready })).toEqual({
      on: false,
      role: '',
    });
  });
});

describe('why the section cannot be used', () => {
  const block = (staffRole: string, answer: Day3atiRolesAnswer | undefined, failed = false) =>
    day3atiBlock({ staffRole, answer, loading: !answer && !failed, failed });

  it('never for «مشاهد فقط»', () => {
    expect(block('VIEWER', ready)).toBe('viewer');
    expect(mayHoldDay3atiRole('VIEWER')).toBe(false);
    expect(mayHoldDay3atiRole('COLLECTOR')).toBe(true);
  });

  it('says loading, a failed read, an unconnected municipality and an empty list apart', () => {
    expect(block('COLLECTOR', undefined)).toBe('loading');
    expect(block('COLLECTOR', undefined, true)).toBe('failed');
    expect(block('COLLECTOR', { status: 'NOT_CONFIGURED', roles: [] })).toBe('NOT_CONFIGURED');
    expect(block('COLLECTOR', { status: 'NOT_LINKED', roles: [] })).toBe('NOT_LINKED');
    expect(block('COLLECTOR', { status: 'UNAVAILABLE', roles: [] })).toBe('UNAVAILABLE');
    expect(block('COLLECTOR', { status: 'READY', roles: [] })).toBe('noRoles');
    expect(block('COLLECTOR', ready)).toBeNull();
  });
});

describe('what the save sends', () => {
  const payload = (on: boolean, role: string, isEditing: boolean, editingRole: string | null, staffRole = 'COLLECTOR') =>
    day3atiPayload({ choice: { on, role }, isEditing, editingRole, staffRole });

  it('a new account sends the role it was given, and nothing without one', () => {
    expect(payload(true, 'news_editor', false, null)).toEqual({ day3atiRole: 'news_editor' });
    expect(payload(false, 'news_editor', false, null)).toEqual({});
    expect(payload(true, 'news_editor', false, null, 'VIEWER')).toEqual({});
  });

  it('an edit sends only a change: a key to give or replace, null to remove, nothing when it stands', () => {
    expect(payload(true, 'complaints_officer', true, null)).toEqual({ day3atiRole: 'complaints_officer' });
    expect(payload(true, 'complaints_officer', true, 'news_editor')).toEqual({ day3atiRole: 'complaints_officer' });
    expect(payload(false, 'news_editor', true, 'news_editor')).toEqual({ day3atiRole: null });
    expect(payload(true, 'news_editor', true, 'news_editor')).toEqual({});
    expect(payload(false, '', true, null)).toEqual({});
  });

  it('an account made «مشاهد فقط» loses its role with it', () => {
    expect(payload(true, 'news_editor', true, 'news_editor', 'VIEWER')).toEqual({ day3atiRole: null });
  });

  it('holds the save while the box is ticked with no role chosen', () => {
    expect(day3atiProblem({ on: true, role: '' })).toBe('chooseRole');
    expect(day3atiProblem({ on: true, role: 'news_editor' })).toBeNull();
    expect(day3atiProblem({ on: false, role: '' })).toBeNull();
  });

  it('names what an edit does on Day3ati', () => {
    const change = (on: boolean, role: string, editingRole: string | null) =>
      day3atiChange({ choice: { on, role }, editingRole, staffRole: 'COLLECTOR' });
    expect(change(true, 'news_editor', null)).toBe('create');
    expect(change(true, 'complaints_officer', 'news_editor')).toBe('replace');
    expect(change(false, 'news_editor', 'news_editor')).toBe('remove');
    expect(change(true, 'news_editor', 'news_editor')).toBeNull();
  });
});

describe('how a role is shown', () => {
  it('names it in the page’s language, Arabic where Day3ati gave none, and by its key once it is gone', () => {
    expect(day3atiRoleName(ready.roles, 'news_editor', 'en')).toBe('News editor');
    expect(day3atiRoleName(ready.roles, 'complaints_officer', 'en')).toBe('مسؤول الشكاوى');
    expect(day3atiRoleName(ready.roles, 'news_editor', 'ar')).toBe('محرر الأخبار');
    expect(day3atiRoleName(ready.roles, 'mayor', 'ar')).toBe('mayor');
  });

  it('says which of our screens a role opens, by its permissions and not its name', () => {
    expect(screensOpenedBy(news)).toEqual(['news']);
    expect(screensOpenedBy(complaints)).toEqual(['complaints']);
    expect(screensOpenedBy({ permissions: ['news.write', 'complaints.manage'] })).toEqual(['news', 'complaints']);
    expect(screensOpenedBy({ permissions: ['community.manage'] })).toEqual(['homeContent']);
    expect(screensOpenedBy({ permissions: ['dashboard.access', 'complaints.view'] })).toEqual([]);
  });
});
