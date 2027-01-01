"use client";
// The message form: typed text and attached files, given to `onSubmit` together. Files can be dropped on it.
import { FileInput } from "@/components/ui/file-input";
import { InputGroup } from "@/components/ui/input-group";
import { useWords } from "@/lib/client";
import { cn } from "@/lib/utils";
import type { FileUIPart } from "ai";
import type { ChangeEventHandler, FormEvent, FormEventHandler, HTMLAttributes } from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  convertBlobUrlToDataUrl,
  LocalAttachmentsContext,
  useAttachmentList,
  type AttachmentLimits,
  type AttachmentsContext,
} from "./attachments";

export interface PromptInputMessage {
  text: string;
  files: FileUIPart[];
}

export type PromptInputProps = Omit<
  HTMLAttributes<HTMLFormElement>,
  "onSubmit" | "onError"
> &
  AttachmentLimits & {
    multiple?: boolean;
    onSubmit: (
      message: PromptInputMessage,
      event: FormEvent<HTMLFormElement>
    ) => void | Promise<void>;
  };

export const PromptInput = ({
  className,
  multiple,
  maxFileSize,
  onError,
  onSubmit,
  children,
  ...props
}: PromptInputProps) => {
  const t = useWords()?.t ?? ((key: string) => key);

  // Refs
  const inputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const tooLarge = t('A file is too large to attach. The limit is {size} MB.').replace('{size}', String(Math.round((maxFileSize ?? 0) / 1024 / 1024)));
  const { files, add, remove, clear } = useAttachmentList({ maxFileSize, onError, tooLarge });

  const openFileDialog = useCallback(() => {
    inputRef.current?.click();
  }, []);

  // Drops on the form
  useEffect(() => {
    const form = formRef.current;
    if (!form) {
      return;
    }

    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes("Files")) {
        e.preventDefault();
      }
    };
    const onDrop = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes("Files")) {
        e.preventDefault();
      }
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        add(e.dataTransfer.files);
      }
    };
    form.addEventListener("dragover", onDragOver);
    form.addEventListener("drop", onDrop);
    return () => {
      form.removeEventListener("dragover", onDragOver);
      form.removeEventListener("drop", onDrop);
    };
  }, [add]);

  const handleChange: ChangeEventHandler<HTMLInputElement> = useCallback(
    (event) => {
      if (event.currentTarget.files) {
        add(event.currentTarget.files);
      }
      // Reset input value to allow selecting files that were previously removed
      event.currentTarget.value = "";
    },
    [add]
  );

  const attachmentsCtx = useMemo<AttachmentsContext>(
    () => ({
      add,
      clear,
      fileInputRef: inputRef,
      files,
      openFileDialog,
      remove,
    }),
    [files, add, remove, clear, openFileDialog]
  );

  const handleSubmit: FormEventHandler<HTMLFormElement> = useCallback(
    async (event) => {
      event.preventDefault();

      const form = event.currentTarget;
      const formData = new FormData(form);
      const text = (formData.get("message") as string) || "";

      // Reset form immediately after capturing text to avoid race condition
      // where user input during async blob conversion would be lost
      form.reset();
      // A send that fails gives the text back, ahead of whatever was typed meanwhile: nothing typed is lost.
      const giveBack = () => {
        const box = form.elements.namedItem("message") as HTMLTextAreaElement | null;
        if (box && text) box.value = box.value ? `${text}\n${box.value}` : text;
      };

      try {
        // Convert blob URLs to data URLs asynchronously
        const convertedFiles: FileUIPart[] = await Promise.all(
          files.map(async ({ id: _id, ...item }) => {
            if (item.url?.startsWith("blob:")) {
              const dataUrl = await convertBlobUrlToDataUrl(item.url);
              // If conversion failed, keep the original blob URL
              return {
                ...item,
                url: dataUrl ?? item.url,
              };
            }
            return item;
          })
        );

        const result = onSubmit({ files: convertedFiles, text }, event);

        // Handle both sync and async onSubmit
        if (result instanceof Promise) {
          try {
            await result;
            clear();
          } catch {
            // Don't clear on error - user may want to retry
            giveBack();
          }
        } else {
          // Sync function completed without throwing, clear inputs
          clear();
        }
      } catch {
        // Don't clear on error - user may want to retry
        giveBack();
      }
    },
    [files, onSubmit, clear]
  );

  return (
    <LocalAttachmentsContext.Provider value={attachmentsCtx}>
      <FileInput
        aria-label={t('Upload files')}
        multiple={multiple}
        onChange={handleChange}
        ref={inputRef}
        title={t('Upload files')}
      />
      <form
        className={cn("w-full", className)}
        onSubmit={handleSubmit}
        ref={formRef}
        {...props}
      >
        <InputGroup className="overflow-hidden">{children}</InputGroup>
      </form>
    </LocalAttachmentsContext.Provider>
  );
};
