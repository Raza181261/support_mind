"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";

type Props = {
  onSend: (text: string) => Promise<void>;
  onTyping?: (isTyping: boolean) => void;
  placeholder?: string;
};

export function MessageInput({
  onSend,
  onTyping,
  placeholder = "Type a message…",
}: Props) {
  const [value, setValue] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isTyping = useRef(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const onTypingRef = useRef(onTyping);

  useEffect(() => {
    onTypingRef.current = onTyping;
  });

  // If this input disappears while "typing…" is on, switch it off
  useEffect(
    () => () => {
      clearTimeout(idleTimer.current);
      if (isTyping.current) onTypingRef.current?.(false);
    },
    [],
  );

  function setTyping(next: boolean) {
    if (isTyping.current === next) return;
    isTyping.current = next;
    onTypingRef.current?.(next);
  }

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const text = event.target.value;
    setValue(text);
    clearTimeout(idleTimer.current);
    if (text.trim()) {
      setTyping(true);
      idleTimer.current = setTimeout(() => setTyping(false), 2000); // stopped typing for 2s
    } else {
      setTyping(false);
    }
  }

  async function submit() {
    const text = value.trim();
    if (!text || sending) return;

    clearTimeout(idleTimer.current);
    setTyping(false);
    setSending(true);
    setError(null);
    try {
      await onSend(text);
      setValue("");
    } catch (err) {
      setError((err as Error).message || "Could not send the message"); // the draft stays
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="border-t border-slate-200 p-3"
    >
      {error && (
        <p role="alert" className="mb-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <textarea
          aria-label="Message"
          rows={2}
          value={value}
          placeholder={placeholder}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          className="flex-1 resize-none rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !value.trim()}
          className="self-end rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Send
        </button>
      </div>
    </form>
  );
}
