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
      className="border-t border-slate-200 bg-white p-3 sm:p-4"
    >
      {error && (
        <p role="alert" className="mb-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2 shadow-sm transition focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-600/15">
        <textarea
          aria-label="Message"
          rows={2}
          value={value}
          placeholder={placeholder}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          className="min-h-12 flex-1 resize-none bg-transparent px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !value.trim()}
          className="h-11 cursor-pointer self-end rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-900 active:bg-teal-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </div>
    </form>
  );
}
