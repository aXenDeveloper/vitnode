# @vitnode/course

Publish interactive lessons and timed assessments in VitNode. The plugin includes a course editor, a per-course question bank, enrollment, learner progress, practice feedback, optional AI hints, manual grading and CSV reports. The interface ships in English and Polish.

Register `coursePlugin()` from `@vitnode/course/config` on the web and `courseApiPlugin()` from `@vitnode/course/config.api` on the API. Generate and migrate the database schema before starting the application.

In the VitNode repository, run `bun run dev:course` and open `/admin/courses`. Choose **Start from “Percentages”** to edit the Polish sample. A fresh copy uses public self-enrollment. Review the visibility and save a draft before publishing. Open `/courses` to learn and `/courses/me/enrolled` to resume.

[Installation](https://vitnode.com/docs/dev/plugins/course) · [Author guide](https://vitnode.com/docs/guides/course)
