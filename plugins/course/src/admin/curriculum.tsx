import { PlusIcon } from "@phosphor-icons/react/ssr";
import { Alert } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { Editor } from "@vitnode/core/components/ui/editor";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { useId, useMemo, useState } from "react";
import { useTranslations } from "use-intl";

import type { Block, CourseDraft, Item, Question } from "@/contracts";

import { Formula } from "@/expression";
import { blockDocument } from "@/rich-text";

import { Choice, Quantity, Text, Toggle, useBuilder } from "./fields";
import { copyItem, newBlock, newItem } from "./model";
import { Reorder } from "./reorder";

interface Update<T> {
  value: T;
  change: (value: T) => void;
}
interface Questions {
  bank: Question[];
  create: () => void;
}

const QuestionPicker = ({
  bank,
  create,
  value,
  change,
}: Questions & Update<string>) => {
  const t = useBuilder();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-auto">
        <Choice
          label={t("question")}
          value={value}
          options={[
            ["", t("choose")],
            ...bank.map(q => [q.id, q.prompt || t("newQuestion")] as const),
          ]}
          onChange={change}
        />
      </div>
      <Button variant="outline" type="button" onClick={create}>
        <PlusIcon aria-hidden />
        {t("newQuestion")}
      </Button>
    </div>
  );
};

const BlockEditor = ({
  value,
  change,
  bank,
  create,
}: Update<Block> & Questions) => {
  const t = useBuilder();
  const math = useTranslations("@vitnode/course.math");
  const id = useId();
  const set = (patch: Partial<Block>) => change({ ...value, ...patch });
  const document = useMemo(
    () =>
      value.type === "text" || value.type === "summary"
        ? blockDocument(value.text)
        : undefined,
    [value.type, value.text],
  );
  if (document)
    return (
      <div className="flex flex-col gap-2">
        <span className="sr-only" id={id}>
          {t(value.type)}
        </span>
        <Editor
          aria-labelledby={id}
          format="json"
          value={document}
          mentions={false}
          uploads={false}
          onChange={doc => set({ text: JSON.stringify(doc) })}
        />
      </div>
    );
  if (value.type === "practice")
    return (
      <>
        <QuestionPicker
          bank={bank.filter(q => q.type !== "open")}
          create={create}
          value={value.questionId}
          change={questionId => set({ questionId })}
        />
        <Toggle
          label={t("blockRequired")}
          value={value.required}
          onChange={required => set({ required })}
        />
      </>
    );
  return (
    <>
      {value.type === "image" && (
        <Text
          label={t("url")}
          value={value.url}
          maxLength={2000}
          onChange={url => set({ url })}
        />
      )}
      <Text
        label={t(value.type === "image" ? "alt" : value.type)}
        multiline={value.type === "example"}
        value={value.text}
        maxLength={50000}
        onChange={text => set({ text })}
      />
      {value.type === "formula" && (
        <>
          <p className="text-muted-foreground text-sm">{math("syntax")}</p>
          <p className="bg-muted text-foreground rounded-lg p-4 text-center text-xl">
            <Formula source={value.text} />
          </p>
        </>
      )}
      {value.type === "example" && (
        <Text
          label={t("exampleSteps")}
          multiline
          value={value.steps.join("\n")}
          onChange={text => set({ steps: text.split("\n") })}
        />
      )}
    </>
  );
};

const ItemEditor = ({
  value,
  change,
  bank,
  create,
}: Update<Item> & Questions) => {
  const t = useBuilder();
  const set = (patch: Partial<Item>) => change({ ...value, ...patch });
  const points = value.questions.reduce((total, row) => total + row.points, 0);
  const seconds =
    value.type === "exam"
      ? value.seconds
      : value.questions.reduce((total, row) => total + row.seconds, 0);
  return (
    <>
      <Text
        label={t("title")}
        value={value.title}
        maxLength={200}
        onChange={title => set({ title })}
      />
      <Toggle
        label={t("required")}
        value={value.required}
        onChange={required => set({ required })}
      />
      {value.type === "lesson" ? (
        <>
          <Reorder
            rows={value.blocks}
            idOf={block => block.id}
            label={(block, index) => `${index + 1}. ${t(block.type)}`}
            duplicate={block => ({ ...block, id: crypto.randomUUID() })}
            onChange={blocks => set({ blocks })}
            render={(block, update) => (
              <BlockEditor
                value={block}
                change={update}
                bank={bank}
                create={create}
              />
            )}
          />
          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-medium">{t("addBlock")}</h4>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  "text",
                  "example",
                  "practice",
                  "formula",
                  "image",
                  "summary",
                ] as const
              ).map(type => (
                <Button
                  key={type}
                  variant="outline"
                  type="button"
                  onClick={() =>
                    set({ blocks: [...value.blocks, newBlock(type)] })
                  }
                >
                  <PlusIcon aria-hidden />
                  {t(type)}
                </Button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t(value.type === "exam" ? "examLimit" : "limit")}
          </p>
          <div className="grid gap-3 @xl:grid-cols-2">
            <Quantity
              label={t("pass")}
              value={value.pass}
              max={100}
              onChange={pass => set({ pass })}
            />
            <Quantity
              label={t("attempts")}
              value={value.maxAttempts}
              max={1000}
              onChange={maxAttempts => set({ maxAttempts })}
            />
            {value.type === "exam" && (
              <Quantity
                label={t("time")}
                value={value.seconds}
                min={1}
                max={86400}
                onChange={seconds => set({ seconds })}
              />
            )}
          </div>
          <Reorder
            rows={value.questions}
            idOf={q => q.questionId}
            label={(q, index) =>
              `${index + 1}. ${bank.find(row => row.id === q.questionId)?.prompt ?? t("question")}`
            }
            onChange={questions => set({ questions })}
            render={(q, update) => (
              <div className="grid gap-3 @xl:grid-cols-2">
                <Quantity
                  label={t("points")}
                  value={q.points}
                  min={1}
                  max={100}
                  onChange={next => update({ ...q, points: next })}
                />
                {value.type === "training" && (
                  <Quantity
                    label={t("time")}
                    value={q.seconds}
                    min={1}
                    max={86400}
                    onChange={next => update({ ...q, seconds: next })}
                  />
                )}
              </div>
            )}
          />
          <QuestionPicker
            bank={bank.filter(
              q => !value.questions.some(row => row.questionId === q.id),
            )}
            create={create}
            value=""
            change={questionId => {
              if (questionId)
                set({
                  questions: [
                    ...value.questions,
                    { questionId, points: 1, seconds: 60 },
                  ],
                });
            }}
          />
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {t("total")} <SlidingNumber value={points} />{" "}
            {t("points").toLocaleLowerCase()} ·{" "}
            <SlidingNumber value={seconds} /> s
          </div>
        </>
      )}
    </>
  );
};

export const Curriculum = ({
  value,
  change,
  create,
}: Update<CourseDraft> & { create: () => void }) => {
  const t = useBuilder();
  const [selected, select] = useState<string | undefined>(
    value.sections[0]?.items[0]?.id,
  );
  const items = value.sections.flatMap(section => section.items);
  const practice = new Set(
    items.flatMap(item => item.blocks.map(block => block.questionId)),
  );
  const reused = items.some(item =>
    item.questions.some(q => practice.has(q.questionId)),
  );
  return (
    <div className="@container flex min-w-0 flex-col gap-4">
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("sectionsTip")}
      </p>
      {reused && <Alert variant="warning">{t("reused")}</Alert>}
      <Reorder
        rows={value.sections}
        idOf={section => section.id}
        label={(section, index) =>
          `${index + 1}. ${section.title || t("section")}`
        }
        onChange={sections => change({ ...value, sections })}
        duplicate={section => ({
          ...section,
          id: crypto.randomUUID(),
          items: section.items.map(copyItem),
        })}
        render={(section, update) => {
          const add = (type: Item["type"], template = false) => {
            const item = newItem(type, template);
            update({ ...section, items: [...section.items, item] });
            select(item.id);
          };
          return (
            <>
              <Text
                label={t("section")}
                value={section.title}
                onChange={title => update({ ...section, title })}
                maxLength={200}
              />
              <Reorder
                rows={section.items}
                idOf={item => item.id}
                label={(item, index) => `${t(item.type)} ${index + 1}`}
                onChange={next => update({ ...section, items: next })}
                duplicate={copyItem}
                render={(item, edit) => (
                  <div className="flex flex-col gap-3">
                    <button
                      aria-expanded={selected === item.id}
                      className="bg-muted text-foreground flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-start font-semibold wrap-anywhere"
                      type="button"
                      onClick={() =>
                        select(selected === item.id ? undefined : item.id)
                      }
                    >
                      {item.title || t(item.type)}{" "}
                      <span aria-hidden>
                        {selected === item.id ? "−" : "+"}
                      </span>
                    </button>
                    {selected === item.id && (
                      <ItemEditor
                        value={item}
                        change={edit}
                        bank={value.questions}
                        create={create}
                      />
                    )}
                  </div>
                )}
              />
              <div className="flex flex-wrap gap-2">
                {(["lesson", "template", "training", "exam"] as const).map(
                  type => (
                    <Button
                      key={type}
                      type="button"
                      variant="outline"
                      onClick={() =>
                        add(
                          type === "template" ? "lesson" : type,
                          type === "template",
                        )
                      }
                    >
                      <PlusIcon aria-hidden />
                      {t(type)}
                    </Button>
                  ),
                )}
              </div>
            </>
          );
        }}
      />
      <Button
        type="button"
        className="self-start"
        onClick={() =>
          change({
            ...value,
            sections: [
              ...value.sections,
              { id: crypto.randomUUID(), title: "", items: [] },
            ],
          })
        }
      >
        <PlusIcon aria-hidden />
        {t("sectionAdd")}
      </Button>
    </div>
  );
};
