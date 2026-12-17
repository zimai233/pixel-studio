import { describe, expect, it } from 'vitest';
import {
  createProjectEntry,
  formatProjectTime,
  removeProjectFromList,
  renameProjectInList,
} from './projectHistory';

describe('projectHistory', () => {
  it('creates, renames, and removes project entries', () => {
    const p1 = createProjectEntry('品牌海报', 'design');
    const p2 = createProjectEntry('产品精修', 'ps');
    const list = [p1, p2];

    const renamed = renameProjectInList(list, p1.id, '官网首屏');
    expect(renamed[0].name).toBe('官网首屏');

    const removed = removeProjectFromList(renamed, p2.id);
    expect(removed).toHaveLength(1);
    expect(removed[0].id).toBe(p1.id);
  });

  it('formats relative Chinese timestamps cleanly', () => {
    const now = 1_700_000_000_000;
    expect(formatProjectTime(now - 20_000, now)).toBe('刚刚');
    expect(formatProjectTime(now - 5 * 60_000, now)).toBe('5 分钟前');
    expect(formatProjectTime(now - 3 * 3600_000, now)).toBe('3 小时前');
    expect(formatProjectTime(now - 2 * 86400_000, now)).toBe('2 天前');
  });
});
