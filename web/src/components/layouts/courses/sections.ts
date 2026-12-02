import {
  BookOpenIcon,
  CalendarDaysIcon,
  ChartNoAxesColumnIcon,
  GraduationCapIcon,
} from "lucide-react"

export const COURSES_SECTIONS = [
  { to: "/courses", label: "My Courses", icon: BookOpenIcon, exact: true },
  {
    to: "/courses/stats",
    label: "Statistics",
    icon: ChartNoAxesColumnIcon,
    exact: false,
  },
  {
    to: "/courses/planner",
    label: "Schedule Builder",
    icon: CalendarDaysIcon,
    exact: false,
  },
  {
    to: "/courses/audit",
    label: "Degree Audit",
    icon: GraduationCapIcon,
    exact: false,
  },
] as const
