import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Chevron } from "./Atlas";

export function GuideGroup({
  id,
  icon: Icon,
  title,
  children,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="setting-group" aria-labelledby={id}>
      <div className="setting-group-head">
        <i className="setting-group-icon">
          <Icon size={14} aria-hidden />
        </i>
        <h3 id={id}>{title}</h3>
      </div>
      <div className="setting-card">{children}</div>
    </section>
  );
}

export function GuideItem({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="setting-row">
      <div className="setting-main">
        <b>{title}</b>
        <p>{children}</p>
      </div>
    </div>
  );
}

export function GuideEntry({
  icon: Icon,
  title,
  note,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  note: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="setting-row guide-entry" onClick={onClick}>
      <i className="setting-group-icon">
        <Icon size={15} aria-hidden />
      </i>
      <span className="setting-main">
        <b>{title}</b>
        <small>{note}</small>
      </span>
      <Chevron />
    </button>
  );
}
