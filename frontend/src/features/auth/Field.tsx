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
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        {...inputProps}
      />
    </div>
  );
}
