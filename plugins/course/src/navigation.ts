import { GraduationCapIcon } from "@phosphor-icons/react/ssr";
import { defineNavItem } from "@vitnode/core/lib/plugin";

/** Link to the public catalog, available in the site's navigation builder. */
export const coursesNavItem = defineNavItem({
  description: "@vitnode/course.nav.courses_desc",
  href: "/courses",
  icon: GraduationCapIcon,
  id: "courses",
  title: "@vitnode/course.nav.courses",
});

/** Teaching workspace shortcut for the navigation builder. */
export const teachingNavItem = defineNavItem({
  description: "@vitnode/course.instructors.description",
  href: "/courses/me/teaching",
  icon: GraduationCapIcon,
  id: "teaching",
  title: "@vitnode/course.instructors.title",
});
