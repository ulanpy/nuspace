import { createFileRoute } from "@tanstack/react-router"

import { COURSES_SECTIONS } from "@/components/layouts/courses/sections"

export const Route = createFileRoute("/_app/courses")({
  staticData: {
    shell: {
      sections: COURSES_SECTIONS,
      brand: "Courses",
      brandTo: "/courses",
      footerInRail: true,
    },
  },
})
