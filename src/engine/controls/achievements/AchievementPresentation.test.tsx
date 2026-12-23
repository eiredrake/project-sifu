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
