import assert from 'node:assert/strict';
import test from 'node:test';
import { generateInitialMockEvents, isSampleEvent, MOCK_CALENDARS } from '../src/services/mockData.ts';

test('new demo events are generic and identified as samples', () => {
  const events = generateInitialMockEvents();
  assert.equal(events.length, 8);
  assert.ok(events.every(event => event.summary.includes('サンプル') && isSampleEvent(event)));
  assert.doesNotMatch(JSON.stringify(events), /https?:\/\//);
  assert.equal(MOCK_CALENDARS.find(c => c.id === 'project_hub')?.summary, 'チームの予定');
});

test('sample IDs remain identifiable when previously saved rows have been edited', () => {
  const sample = generateInitialMockEvents()[0];
  const edited = { ...sample, summary: '変更した予定' };
  assert.equal(isSampleEvent(edited), true);
  assert.equal(isSampleEvent({ ...edited, id: 'ev-real-123' }), false);
});

test('shared-calendar sample guard excludes seeded rows but preserves real events', () => {
  const sample = generateInitialMockEvents();
  const real = { ...sample[0], id: 'ev-real-123' };
  assert.deepEqual([...sample, real].filter(event => !isSampleEvent(event)), [real]);
});
