import {
  Play,
  Webhook,
  Clock,
  Globe,
  SlidersHorizontal,
  Filter,
  ArrowUpDown,
  GitMerge,
  Split,
  GitBranch,
  Route,
  Repeat,
  Timer,
  OctagonAlert,
  CircleDot,
  Braces,
  Database,
  Bot,
  BookOpen,
  Network,
  type LucideIcon,
} from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  play: Play,
  webhook: Webhook,
  clock: Clock,
  globe: Globe,
  sliders: SlidersHorizontal,
  filter: Filter,
  'arrow-up-down': ArrowUpDown,
  'git-merge': GitMerge,
  split: Split,
  'git-branch': GitBranch,
  route: Route,
  repeat: Repeat,
  timer: Timer,
  'octagon-alert': OctagonAlert,
  'circle-dot': CircleDot,
  braces: Braces,
  database: Database,
  bot: Bot,
  'book-open': BookOpen,
  network: Network,
};

export function getNodeIcon(iconName: string): LucideIcon {
  return ICON_MAP[iconName] ?? CircleDot;
}

export function getNodeBadgeClasses(colorToken: string): string {
  switch (colorToken) {
    case 'emerald':
      return 'bg-surface-variant text-primary';
    case 'amber':
      return 'bg-warning-container text-on-warning-container';
    case 'rose':
      return 'bg-error-container text-on-error-container';
    default:
      return 'bg-surface-container text-on-surface-variant';
  }
}
