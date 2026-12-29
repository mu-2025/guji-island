import { useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { silence } from "../bridge/reader";

export function Sheet({
  title,
  close,
  children,
  keepReading = false,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  keepReading?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    if (!keepReading) silence();
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      className="island-sheet"
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            close();
        }
      }}
    >
      <div className="sheet-heading">
        <h2>{title}</h2>
        <button type="button" onClick={close} aria-label="关闭" autoFocus>
          <X size={20} />
        </button>
      </div>
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}
