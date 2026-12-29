import { TRASH_RETENTION_DAYS } from './limits';
import { timestampMs } from './dates';
import type { Project } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * DAY_MS;

export function isTrashed(project: Project): boolean {
  return typeof project.deletedAt === 'string' && project.deletedAt !== '';
}

/** 一起处理的 id 集合：文件夹连同它里面的工程 */
export function withChildrenIds(projects: Project[], id: string): string[] {
  const ids = [id];
  for (const project of projects) {
    if (project.folderId === id && !ids.includes(project.id)) ids.push(project.id);
  }
  return ids;
}

/** 删除时间无效的条目不过期，避免误删 */
export function isExpired(project: Project, now: number = Date.now()): boolean {
  if (!isTrashed(project)) return false;
  const at = timestampMs(project.deletedAt ?? '');
  if (!at) return false;
  return now - at >= TRASH_RETENTION_MS;
}

export function expiredIds(projects: Project[], now: number = Date.now()): string[] {
  return projects.filter((project) => isExpired(project, now)).map((project) => project.id);
}

/** 剩余保留天数：刚删除是 7，满 7 天是 0 */
export function daysLeft(deletedAt: string | undefined, now: number = Date.now()): number {
  const at = timestampMs(deletedAt ?? '');
  if (!at) return TRASH_RETENTION_DAYS;
  return Math.max(0, Math.ceil((TRASH_RETENTION_MS - (now - at)) / DAY_MS));
}
