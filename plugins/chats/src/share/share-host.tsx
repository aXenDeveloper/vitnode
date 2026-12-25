import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import React from "react";
import { useTranslations } from "use-intl";

import type { ThreadTarget } from "@/client/drafts";

import { openConversation, openMember } from "@/client/dock-store";
import { readDraft, writeDraft } from "@/client/drafts";
import { useViewerId } from "@/client/viewer";
import { textToBody } from "@/ui/composer/body";
import { ContactList } from "@/ui/contact-list";
import { SearchInput } from "@/ui/inbox/search-input";
import { useDelayed } from "@/ui/use-delayed";

import type { SharedPage } from "./share-store";

import { RecentChats } from "./recent-chats";
import { shareInChat, useSharedPage } from "./share-store";

const PICKER_NAMESPACES = ["@vitnode/chats.group", "@vitnode/chats.inbox"];

/** Puts the page into what the member is writing there; they send it themselves. */
const addToDraft = (target: ThreadTarget, page: SharedPage): void => {
  const draft = readDraft(target);
  if (page.content) {
    writeDraft(target, { body: null, ...draft, context: page.content });

    return;
  }
  writeDraft(target, {
    ...draft,
    body: {
      content: [
        ...(draft?.body?.content ?? []),
        // The space keeps what they write next out of the address.
        ...(textToBody(`${page.url} `)?.content ?? []),
      ],
      type: "doc",
    },
  });
};

const Picker = ({
  onDone,
  page,
  viewerId,
}: {
  onDone: () => void;
  page: SharedPage;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.share");
  const [text, setText] = React.useState("");
  const search = useDelayed(text.trim());

  return (
    <>
      <SearchInput
        label={t("search")}
        onChange={setText}
        placeholder={t("search")}
        value={text}
      />
      <div className="-mx-2 flex h-80 max-h-[50dvh] flex-col gap-3 overflow-y-auto overscroll-contain">
        <section className="flex flex-col gap-1">
          <h3 className="text-muted-foreground px-2 text-xs font-medium">
            {t("chats")}
          </h3>
          <RecentChats
            onPick={conversationId => {
              addToDraft({ conversationId }, page);
              onDone();
              openConversation(conversationId);
            }}
            search={search}
            viewerId={viewerId}
          />
        </section>
        {search ? (
          <section className="flex flex-col gap-1">
            <h3 className="text-muted-foreground px-2 text-xs font-medium">
              {t("members")}
            </h3>
            <ContactList
              onPick={person => {
                addToDraft({ memberId: person.id }, page);
                onDone();
                openMember(person.id, { person });
              }}
              search={search}
              viewerId={viewerId}
            />
          </section>
        ) : null}
      </div>
    </>
  );
};

/**
 * Asks where to send a shared page, then opens that chat with it attached.
 * Mounted once by the overlay, inside the `@vitnode/chats.share` messages.
 */
const ShareHost = () => {
  const t = useTranslations("@vitnode/chats.share");
  const viewerId = useViewerId();
  const page = useSharedPage();
  const close = () => {
    shareInChat(null);
  };
  if (!page || viewerId === null) return null;

  return (
    <Dialog
      onOpenChange={isOpen => {
        if (!isOpen) close();
      }}
      open
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("desc")}</DialogDescription>
        </DialogHeader>
        {page.title ? (
          <p className="bg-muted line-clamp-2 rounded-md px-3 py-2 text-sm font-medium wrap-anywhere">
            {page.title}
          </p>
        ) : null}
        <React.Suspense fallback={<Skeleton className="h-80 max-h-[50dvh]" />}>
          <RouteMessages inherit namespaces={PICKER_NAMESPACES}>
            <Picker onDone={close} page={page} viewerId={viewerId} />
          </RouteMessages>
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};

export default ShareHost;
