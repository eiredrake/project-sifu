import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { achievementKey } from '../../achievements';
import { AchievementList } from './AchievementPresentation';

test('earned artwork uses the shared image trigger while unearned hidden entries stay absent', () => {
  const catalog = { scope: 'module', entries: [
    { id: 'earned', name: 'Earned', description: 'Done', artwork: { src: '/badge.png', alt: 'Badge artwork' } },
    { id: 'visible', name: 'Progress', description: 'In progress', target: 3 },
    { id: 'hidden', name: 'Secret', description: 'Keep hidden', hidden: true },
  ] };
  const markup = renderToStaticMarkup(<AchievementList catalog={catalog} history={{
    [achievementKey(catalog, 'earned')]: { progress: 1, credited: [], unlockDate: '2026-12-21T00:00:00Z' },
    [achievementKey(catalog, 'visible')]: { progress: 2, credited: [] },
  }} />);
  expect(markup).toContain('class="shared-image-trigger"');
  expect(markup).toContain('alt="Badge artwork"');
  expect(markup).toContain('dateTime="2026-12-21T00:00:00Z"');
  expect(markup).toContain('2 / 3');
  expect(markup).not.toContain('Secret');
});

test('the sheet lists only earned records and preserves the award description and missing-date label', () => {
  const catalog = { scope: 'test', entries: [
    { id: 'legacy', name: 'Legacy award', description: 'Original goal.', target: 1 },
    { id: 'updated', name: 'Updated award', description: 'Current goal.', shortDescription: 'Updated wording.' },
    { id: 'unfinished', name: 'Unfinished goal', description: 'Keep exploring.', target: 3 },
  ] };
  const result = renderToStaticMarkup(<AchievementList catalog={catalog} earnedOnly history={{
    [achievementKey(catalog, 'legacy')]: { progress: 1, credited: ['legacy'] },
    [achievementKey(catalog, 'updated')]: { progress: 0, credited: ['award'],
      earned: true, unlockDate: '2026-12-21T00:00:00Z', shortDescription: 'Saved wording.' },
  }} />);
  expect(result).toContain('Legacy award');
  expect(result).toContain('Date unavailable');
  expect(result).toContain('Saved wording.');
  expect(result).not.toContain('Updated wording.');
  expect(result).not.toContain('Unfinished goal');
});
