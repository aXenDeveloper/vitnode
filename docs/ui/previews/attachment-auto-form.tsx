import type {
  AutoFormFileValue,
  FileUploadOptions,
} from "@vitnode/core/components/form/fields/file";

import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormFile } from "@vitnode/core/components/form/fields/file";
import { AutoFormFiles } from "@vitnode/core/components/form/fields/files";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { z } from "zod";

const MAX_BYTES = 5 * 1024 * 1024;
const UPLOAD_STEPS = 20;
const STEP_MS = 120;

export default function AttachmentAutoFormExample() {
  const nextId = useRef(1);
  const previews = useRef(new Set<string>());
  const failed = useRef(new WeakSet<File>());

  useEffect(() => {
    const urls = previews.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const fakeUpload = async (
    file: File,
    { onProgress, signal }: FileUploadOptions,
  ): Promise<AutoFormFileValue> => {
    for (let step = 1; step <= UPLOAD_STEPS; step++) {
      await new Promise((resolve, reject) => {
        signal.throwIfAborted();
        const timer = setTimeout(() => {
          signal.removeEventListener("abort", cancel);
          resolve(undefined);
        }, STEP_MS);
        const cancel = () => {
          clearTimeout(timer);
          reject(new Error("Upload cancelled"));
        };
        signal.addEventListener("abort", cancel, { once: true });
      });
      onProgress(step / UPLOAD_STEPS);
      if (
        step === 12 &&
        file.name.toLowerCase().endsWith(".xlsx") &&
        !failed.current.has(file)
      ) {
        failed.current.add(file);
        throw new Error("Demo upload interrupted");
      }
    }

    const url = file.type.startsWith("image/") ? URL.createObjectURL(file) : "";
    if (url) previews.current.add(url);
    return {
      id: nextId.current++,
      mimeType: file.type,
      name: file.name,
      size: file.size,
      url,
    };
  };

  const formSchema = z.object({
    avatar: z.number().nullable().default(null),
    gallery: z.array(z.number()).max(4).default([]),
  });

  return (
    <AutoForm
      className="w-full max-w-lg"
      fields={[
        {
          id: "gallery",
          component: props => (
            <AutoFormFiles
              {...props}
              allowedExtensions={[".pdf", ".png", ".jpg", ".xlsx"]}
              label="Attachments"
              maxBytes={MAX_BYTES}
              maxItems={4}
              onUpload={fakeUpload}
            />
          ),
        },
        {
          id: "avatar",
          component: props => (
            <AutoFormFile
              {...props}
              allowedExtensions={[".png", ".jpg", ".webp"]}
              label="Avatar"
              maxBytes={MAX_BYTES}
              onUpload={fakeUpload}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      onSubmit={values => {
        toast.success("Preview completed", {
          description: `You selected ${values.gallery.length} ${values.gallery.length === 1 ? "attachment" : "attachments"}${values.avatar ? " and an avatar" : ""}.`,
        });
      }}
    />
  );
}
