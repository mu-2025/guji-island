import { useLayoutEffect, useRef } from "react";
import { ArrowLeft, X } from "lucide-react";
import { silence } from "../bridge/reader";

export function Sheet({
  title,
  close,
  children,
  keepReading = false,
  back,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  keepReading?: boolean;
  back?: () => void;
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
        {back && (
          <button type="button" onClick={back} aria-label="返回" title="返回">
            <ArrowLeft size={20} />
          </button>
        )}
        <h2>{title}</h2>
        <button type="button" onClick={close} aria-label="关闭" autoFocus>
          <X size={20} />
        </button>
      </div>
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}
