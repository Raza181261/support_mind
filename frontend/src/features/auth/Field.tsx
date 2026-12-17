import type { InputHTMLAttributes } from "react";

type Props = {
  id: string;
  label: string;
} & InputHTMLAttributes<HTMLInputElement>;

export function Field({ id, label, ...inputProps }: Props) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1 block text-sm font-medium text-slate-700"
      >
        {label}
      </label>
      <input
        id={id}
        className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
        {...inputProps}
      />
    </div>
  );
}
