export function GroupSystemMessage({ message }) {
  return (
    <div className="my-1.5 flex w-full justify-center">
      <div className="max-w-[85%] rounded-full border border-border bg-surface/70 px-3 py-1 text-center text-[11px] font-medium text-muted">
        <span>{message.text}</span>
        {message.time ? <span className="ml-1.5 opacity-70">{message.time}</span> : null}
      </div>
    </div>
  );
}
