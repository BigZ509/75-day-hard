import { BookOpen, BriefcaseBusiness, Dumbbell, Footprints, GlassWater, NotebookPen, Salad, Sprout, type LucideIcon } from "lucide-react"

/**
 * One icon per concept across the app: screens import the concept, not the drawing. All decorative (aria-hidden), next
 * to a text label.
 */
export {
  Archive as ArchiveIcon,
  Bell as NotificationsIcon,
  CalendarCheck as PerfectDayIcon,
  CalendarClock as UpcomingIcon,
  CalendarCog as ChallengeDatesIcon,
  CalendarDays as JourneyIcon,
  CalendarX as MissedDayIcon,
  CircleAlert as OverdueIcon,
  CircleUser as YouIcon,
  ClipboardCheck as ApprovalsIcon,
  Clock as ProvisionalIcon,
  FileUp as ImportIcon,
  Flag as CheckInIcon,
  Flame as StreakIcon,
  House as TodayIcon,
  KeyRound as CodeIcon,
  ListChecks as SetupIcon,
  ListTodo as DueTodayIcon,
  Lock as FinalIcon,
  LogOut as SignOutIcon,
  Mail as EmailIcon,
  Map as RoadmapIcon,
  Milestone as RoadmapMilestoneIcon,
  Palette as AppearanceIcon,
  Pencil as EditIcon,
  Plus as AddIcon,
  ScrollText as RulesIcon,
  Settings as SettingsIcon,
  Sparkle as XpIcon,
  Target as GoalsIcon,
  Trophy as RanksIcon,
  UserPlus as JoinIcon,
  Users as SquadIcon,
} from "lucide-react"

/** One icon per scoring slot (Today's task rows and the Friends feed). */
export const SLOT_ICONS: Record<string, LucideIcon> = {
  workout: Dumbbell,
  movement: Footprints,
  nutrition: Salad,
  reading: BookOpen,
  hydration: GlassWater,
  reflection: NotebookPen,
  career: BriefcaseBusiness,
  personal_growth: Sprout,
}
