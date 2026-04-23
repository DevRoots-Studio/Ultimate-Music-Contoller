type JsonViewProps = {
  value: unknown;
};

export function JsonView({ value }: JsonViewProps) {
  const content =
    typeof value === "string" ? value : JSON.stringify(value, null, 2);

  return (
    <pre className="max-h-[28rem] overflow-auto rounded-3xl border border-white/10 bg-black/40 p-4 text-xs leading-6 text-stone-200">
      {content}
    </pre>
  );
}

