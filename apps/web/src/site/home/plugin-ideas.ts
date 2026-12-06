import type { LucideIcon } from 'lucide-react'

import {
  BarChart3,
  BookOpen,
  Briefcase,
  CalendarDays,
  Images,
  Mail,
  Megaphone,
  PenLine,
  ShoppingBag,
  Star,
  Ticket,
  Trophy,
} from 'lucide-react'

export const PLUGIN_IDEAS: { Icon: LucideIcon; label: string }[] = [
  { Icon: PenLine, label: 'Blog' },
  { Icon: Star, label: 'Reviews' },
  { Icon: Images, label: 'Gallery' },
  { Icon: ShoppingBag, label: 'Shop' },
  { Icon: CalendarDays, label: 'Events' },
  { Icon: Mail, label: 'Newsletter' },
  { Icon: BookOpen, label: 'Knowledge base' },
  { Icon: Briefcase, label: 'Job board' },
  { Icon: BarChart3, label: 'Polls' },
  { Icon: Trophy, label: 'Leaderboard' },
  { Icon: Ticket, label: 'Support desk' },
  { Icon: Megaphone, label: 'Announcements' },
]
