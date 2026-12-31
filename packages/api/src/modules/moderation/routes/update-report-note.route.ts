import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_moderation_report_events } from "@/database/moderation";
import { moderationReportNoteUpdatedEvent } from "@/events/moderation";
import { requireModerator } from "@/lib/moderation/access";
import { jsonBody } from "@/modules/openapi";

import { recordReportAudit } from "../lib/audit";
import { canChangeNote, loadReportNote } from "../lib/notes";
import {
  appendReportEvent,
  authorizeReport,
  reportError,
} from "../lib/reports";
import { richNoteSchema } from "../moderation.schema";
import { noteParams, noteResponses } from "../report-notes.schema";

export const editReportNoteRoute = buildRoute({
  route: {
    method: "post",
    path: "/reports/{id}/notes/{noteId}/edit",
    description:
      "Change an internal note. Authors edit their own notes; can_edit_notes edits anyone's",
    request: {
      params: noteParams,
      body: jsonBody(z.object({ body: richNoteSchema })),
    },
    responses: noteResponses,
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    const { id, noteId } = c.req.valid("param");
    const { body } = c.req.valid("json");
    const { report } = await authorizeReport(c, moderator, id);
    const note = await loadReportNote(c, report.id, noteId);
    if (!canChangeNote(c, moderator, report, note, "edit")) {
      throw reportError(403, { error: "forbidden" });
    }

    await c.get("db").transaction(async tx => {
      const [edited] = await tx
        .update(core_moderation_report_events)
        .set({
          data: {
            ...note.data,
            body,
            editedAt: new Date().toISOString(),
            editedById: moderator.user.id,
          },
        })
        .where(eq(core_moderation_report_events.id, note.id))
        .returning({ id: core_moderation_report_events.id });
      if (!edited) throw reportError(404, { error: "note_not_found" });

      await appendReportEvent(tx, {
        actorId: moderator.user.id,
        data: { after: body, before: note.data.body ?? null, noteId: note.id },
        reportId: report.id,
        type: "note_edited",
      });
      await recordReportAudit(c, tx, report, {
        action: "note_edited",
        metadata: { noteAuthorId: note.actorId, noteId: note.id },
      });
    });

    await c.get("events").emit(moderationReportNoteUpdatedEvent, {
      noteId: note.id,
      reportId: report.id,
    });

    return c.json({ ok: true }, 200);
  },
});
