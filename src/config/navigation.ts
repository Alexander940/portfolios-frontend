import {
  Bell,
  Target,
  TrendingUp,
  Filter,
  PieChart,
  Award,
  Blocks,
  Sparkles,
  Layers,
  Home,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Activo sólo en la ruta exacta (Home: `/dashboard` es prefijo de todas). */
  end?: boolean;
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    label: 'Workspace',
    items: [
      { path: '/dashboard', label: 'Home', icon: Home, end: true },
      { path: '/dashboard/analysis', label: 'Portfolios', icon: PieChart },
      { path: '/dashboard/assistant', label: 'Assistant', icon: Sparkles },
      { path: '/dashboard/strategy', label: 'Strategy Tracker', icon: Target },
      { path: '/dashboard/alerts', label: 'Alerts', icon: Bell },
    ],
  },
  {
    label: 'Research',
    items: [
      { path: '/dashboard/markets', label: 'Markets', icon: TrendingUp },
      { path: '/dashboard/screening', label: 'Screener', icon: Filter },
      { path: '/dashboard/baskets', label: 'Baskets', icon: Layers },
      { path: '/dashboard/builder', label: 'Strategy Builder', icon: Blocks },
      { path: '/dashboard/rank', label: 'Rank', icon: Award },
    ],
  },
];

/**
 * Flat list of all nav items, kept for any consumer that still needs it.
 */
export const NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((s) => s.items);
