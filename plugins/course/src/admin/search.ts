export interface CourseSearch {
  course?: number | "new" | "sample";
}

/** Preserve an editor's location on reload without putting private draft content into the URL. */
export const adminCourseSearch = ({
  course,
}: Record<string, unknown>): CourseSearch => {
  if (course === "new" || course === "sample") return { course };
  const id =
    typeof course === "number" || typeof course === "string"
      ? Number(course)
      : 0;
  return Number.isSafeInteger(id) && id > 0 ? { course: id } : {};
};
