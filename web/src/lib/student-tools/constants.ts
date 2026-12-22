import type { StudentTool } from "./types"

const PLANNER_KEYWORDS = [
  "course planning",
  "schedule planner",
  "schedule builder",
  "class schedules",
  "semester planner",
] as const

const COURSE_REQUIREMENT_KEYWORDS = [
  "prerequisite",
  "prerequisites",
  "corequisite",
  "corequisites",
  "antirequisite",
  "antirequisites",
  "credits",
] as const

const CALENDAR_EXPORT_KEYWORDS = [
  "calendar export",
  "ical",
  "icalendar",
  "ics",
] as const

export const TOOL_CATEGORIES = [
  "Course planning",
  "Registration",
  "Academic resources",
] as const

export const STUDENT_TOOLS: readonly StudentTool[] = [
  {
    name: "Course Planner",
    category: "Course planning",
    creators: [
      {
        name: "@cerebrum101",
        href: "https://github.com/cerebrum101/courseplanner",
      },
    ],
    screenshot: new URL(
      "../../assets/student-tools/course-planner.webp",
      import.meta.url
    ).href,
    href: "https://courseplan.vercel.app/",
    logo: new URL(
      "../../assets/student-tools/course-planner.png",
      import.meta.url
    ).href,
    description:
      "Visually organize courses and explore prerequisites, corequisites and credits.",
    keywords: [
      ...PLANNER_KEYWORDS,
      "courseplan",
      "visual planner",
      ...COURSE_REQUIREMENT_KEYWORDS,
    ],
  },
  {
    name: "sabaq",
    category: "Course planning",
    creators: [
      { name: "@ieraasyl", href: "https://github.com/ieraasyl/sabaq" },
    ],
    screenshot: new URL(
      "../../assets/student-tools/sabaq.webp",
      import.meta.url
    ).href,
    href: "https://sabaq.ieraasyl.workers.dev/",
    logo: new URL("../../assets/student-tools/sabaq.png", import.meta.url).href,
    description:
      "Compare sections, check registration priorities and generate a conflict-free timetable. Share it or export it as iCal or PNG.",
    keywords: [
      ...PLANNER_KEYWORDS,
      ...CALENDAR_EXPORT_KEYWORDS,
      ...COURSE_REQUIREMENT_KEYWORDS,
      "course catalog",
      "past semesters",
      "compare instructors",
      "class times",
      "registration rules",
      "registration priorities",
      "registration priority",
      "requirements",
      "ECTS",
      "catalog changes",
      "registrar updates",
      "free days",
      "fewest gaps",
      "time preferences",
      "overlaps",
      "Google Calendar",
      "PNG image",
      "weekly schedules",
      "schedule generator",
      "generate",
      "compare sections",
      "time conflicts",
      "conflict-free",
      "share timetable",
      "timetables",
    ],
  },
  {
    name: "crashed.nu",
    category: "Course planning",
    creators: [
      {
        name: "@superhooman",
        href: "https://github.com/superhooman/crashed.nu",
      },
    ],
    screenshot: new URL(
      "../../assets/student-tools/crashed.webp",
      import.meta.url
    ).href,
    href: "https://crashed.nu/",
    logo: new URL("../../assets/student-tools/crashed.png", import.meta.url)
      .href,
    description:
      "Build a timetable and save your section choices as text. Sync your Registrar schedule, share it or export it as iCal or PDF.",
    keywords: [
      ...PLANNER_KEYWORDS,
      "timetable",
      "share",
      ...CALENDAR_EXPORT_KEYWORDS,
      "pdf",
      "print",
      "TXT text file",
      "section choices",
      "registrar sync",
      "resync",
      "course search",
      "credits",
    ],
  },
  {
    name: "Dormy",
    category: "Registration",
    creators: [],
    href: "https://dormy-two.vercel.app/registrar/course-registration",
    logo: new URL("../../assets/student-tools/dormy.svg", import.meta.url).href,
    description:
      "Practice course registration in a simulation of the NU Registrar.",
    keywords: [
      "NU registrar",
      "course registration",
      "practice",
      "simulation",
      "simulator",
      "mock registration",
    ],
  },
  {
    name: "MOE Syllabi",
    screenshot: new URL("../../assets/student-tools/moe.webp", import.meta.url)
      .href,
    category: "Academic resources",
    creators: [{ name: "Student Government Ministry of Education" }],
    href: "https://docs.google.com/spreadsheets/d/1R9a86iwqr7oDo60hZt6WQLPm0EDRXNTu5-r7vt0IKgU/edit?usp=sharing",
    logo: new URL("../../assets/student-tools/moe.png", import.meta.url).href,
    description:
      "Browse course syllabi collected by the Student Government Ministry of Education across semesters.",
    keywords: [
      "course syllabus",
      "syllabi database",
      "SG MOE",
      "student government",
      "ministry of education",
      "Google Sheets",
      "semesters",
    ],
  },
  {
    name: "SeatWatch",
    category: "Registration",
    creators: [
      { name: "@dovyjonz", href: "https://github.com/dovyjonz/seatwatch" },
    ],
    screenshot: new URL(
      "../../assets/student-tools/seatwatch.webp",
      import.meta.url
    ).href,
    href: "https://seatwatch.fyi/",
    logo: new URL("../../assets/student-tools/seatwatch.svg", import.meta.url)
      .href,
    description:
      "Check open seats, enrollment history and your registration round. Get Telegram alerts for courses or sections you follow.",
    keywords: [
      "seat watch",
      "course seats",
      "open seats",
      "availability",
      "seat tracker",
      "historical registration data",
      "registration history",
      "enrollment",
      "capacity",
      "course section",
      "courses sections",
      "seat openings",
      "registration priority",
      "registration priorities",
      "registration rounds",
      "registration round",
      "registration slot",
      "Telegram bot",
      "alerts",
      "alert",
      "notifications",
      "watchlist",
    ],
  },
] as const
