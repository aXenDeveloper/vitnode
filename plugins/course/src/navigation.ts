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
