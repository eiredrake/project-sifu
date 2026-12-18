import { expect, test } from 'vitest';
import { applyModuleRequests } from '../../applyModuleRequests';
import { isNarration, narrationRange, type Narration } from './narration';

const page = [{ kind: 'text', text: 'Reading text', align: 'justify' }] as const;
const cover = [{ kind: 'image', source: '/sifu-192.png', alt: 'Example cover' }] as const;

test('narration accepts ordered blocks in each mode and rejects invalid images and incomplete pages', () => {
  expect(isNarration({ title: 'Intro', mode: 'scroll', blocks: [...page, ...cover] })).toBe(true);
  expect(isNarration({ title: 'Slides', mode: 'slideshow', pages: [page, cover] })).toBe(true);
  expect(isNarration({ title: 'Book', mode: 'book', cover, pages: [page] })).toBe(true);
  expect(isNarration({ title: 'Book', mode: 'book', pages: [] })).toBe(false);
  expect(isNarration({ title: 'Slides', mode: 'slideshow',
    pages: [[{ kind: 'image', source: '/cover.png' }]] })).toBe(false);
});

test('book spreads reserve the cover and never skip the last unpaired page', () => {
  expect(narrationRange(0, 6, true, true)).toEqual({ start: 0, end: 1 });
  expect(narrationRange(1, 6, true, true)).toEqual({ start: 1, end: 3 });
  expect(narrationRange(3, 6, true, true)).toEqual({ start: 3, end: 5 });
  expect(narrationRange(5, 6, true, true)).toEqual({ start: 5, end: 6 });
  expect(narrationRange(4, 6, false, true)).toEqual({ start: 4, end: 5 });
  expect(narrationRange(0, 5, true, false)).toEqual({ start: 0, end: 2 });
});

test('requestNarration emits a reading event without changing gameplay state', () => {
  const narration: Narration = { title: 'Book', mode: 'book', cover, pages: [page] };
  const state = { currentRoomId: 'library', pendingRoll: null };
  const result = applyModuleRequests({ state, events: [] }, [{ type: 'requestNarration', narration }]);
  expect(result.state).toBe(state);
  expect(result.events).toEqual([{ type: 'narrationRequested', narration }]);
});
