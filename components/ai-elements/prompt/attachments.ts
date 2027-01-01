"use client";
// The files attached to the message being written: held as object URLs, revoked when taken off, sent or unmounted.
import type { FileUIPart } from "ai";
import { nanoid } from "nanoid";
import type { RefObject } from "react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export interface AttachmentsContext {
  files: (FileUIPart & { id: string })[];
  add: (files: File[] | FileList) => void;
  remove: (id: string) => void;
  clear: () => void;
  openFileDialog: () => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
}

export const LocalAttachmentsContext = createContext<AttachmentsContext | null>(null);

export const usePromptInputAttachments = () => {
  const context = useContext(LocalAttachmentsContext);
  if (!context) {
    throw new Error("usePromptInputAttachments must be used within a PromptInput");
  }
  return context;
};

export const convertBlobUrlToDataUrl = async (url: string): Promise<string | null> => {
  try {
    const response = await fetch(url);
    const blob = await response.blob();
    // FileReader uses callback-based API, wrapping in Promise is necessary
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

export interface AttachmentLimits {
  /** bytes */
  maxFileSize?: number;
  onError?: (err: { code: "max_file_size"; message: string }) => void;
  /** What to say when a file is left out for its size. */
  tooLarge?: string;
}

export function useAttachmentList({ maxFileSize, onError, tooLarge = "" }: AttachmentLimits) {
  const [files, setFiles] = useState<(FileUIPart & { id: string })[]>([]);

  // Keep a ref to files for cleanup on unmount (avoids stale closure)
  const filesRef = useRef(files);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  const add = useCallback(
    (fileList: File[] | FileList) => {
      const incoming = [...fileList];
      const withinSize = (f: File) =>
        maxFileSize ? f.size <= maxFileSize : true;
      const sized = incoming.filter(withinSize);
      // Say so for every file left out, not only when none is left.
      if (sized.length < incoming.length) {
        onError?.({ code: "max_file_size", message: tooLarge });
      }
      if (sized.length === 0) {
        return;
      }

      setFiles((prev) => [
        ...prev,
        ...sized.map((file) => ({
          filename: file.name,
          id: nanoid(),
          mediaType: file.type,
          type: "file" as const,
          url: URL.createObjectURL(file),
        })),
      ]);
    },
    [maxFileSize, onError, tooLarge]
  );

  const remove = useCallback(
    (id: string) =>
      setFiles((prev) => {
        const found = prev.find((file) => file.id === id);
        if (found?.url) {
          URL.revokeObjectURL(found.url);
        }
        return prev.filter((file) => file.id !== id);
      }),
    []
  );

  const clear = useCallback(
    () =>
      setFiles((prev) => {
        for (const file of prev) {
          if (file.url) {
            URL.revokeObjectURL(file.url);
          }
        }
        return [];
      }),
    []
  );

  useEffect(
    () => () => {
      for (const f of filesRef.current) {
        if (f.url) {
          URL.revokeObjectURL(f.url);
        }
      }
    },
    []
  );

  return { files, add, remove, clear };
}
