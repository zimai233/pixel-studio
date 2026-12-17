export type ProjectKind = 'design' | 'ps' | 'mockup';

export interface ProjectEntry {
  id: string;
  name: string;
  kind: ProjectKind;
  updatedAt: number;
}

const STORAGE_KEY = 'pixel_studio_projects_v1';

export function loadProjects(): ProjectEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (item): item is ProjectEntry =>
            item &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            (item.kind === 'design' || item.kind === 'ps' || item.kind === 'mockup') &&
            typeof item.updatedAt === 'number'
        );
      }
    }
  } catch {
    // Ignore storage error
  }
  return [
    {
      id: 'default-design',
      name: '未命名设计稿',
      kind: 'design',
      updatedAt: Date.now(),
    },
  ];
}

export function saveProjects(list: ProjectEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // Ignore quota errors
  }
}

export function createProjectEntry(name: string, kind: ProjectKind): ProjectEntry {
  return {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || '未命名项目',
    kind,
    updatedAt: Date.now(),
  };
}

export function renameProjectInList(
  list: ProjectEntry[],
  id: string,
  nextName: string
): ProjectEntry[] {
  const trimmed = nextName.trim();
  if (!trimmed) return list;
  return list.map((p) => (p.id === id ? { ...p, name: trimmed, updatedAt: Date.now() } : p));
}

export function removeProjectFromList(list: ProjectEntry[], id: string): ProjectEntry[] {
  return list.filter((p) => p.id !== id);
}

export function formatProjectTime(ts: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays} 天前`;
}
