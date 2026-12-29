/* Photos on a task, a project, something remembered or a job (Dec 26: out of the task screen, so everything can have them). */
import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../lib/db";
import * as H from "../head/store";
import { toast } from "../lib/toast";
import { I, Icon } from "./Icon";
import { Layer } from "./Layer";

export function Lightbox({ id, onClose, onRemove }: { id: string; onClose: () => void; onRemove?: () => void }) {
  const p = useLiveQuery(() => db.photos.get(id), [id]);
  if (!p) return null;
  return (
    <Layer><div className="lightbox" onClick={onClose} role="dialog" aria-label="Photo">
      <img src={p.data} alt="" />
      <div className="lb-bar">
        {onRemove && <button aria-label="Remove photo" className="btn sm" onClick={(e) => { e.stopPropagation(); onRemove(); }}><I n="trash" /></button>}
        <button aria-label="Close" className="btn sm" onClick={onClose}><I n="close" /></button>
      </div>
    </div></Layer>
  );
}
export function PhotoStrip({ owner, photos: ids, big }: { owner: H.PhotoOwner; photos: string[]; big?: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const photos = useLiveQuery(() => db.photos.bulkGet(ids), [ids.join(",")], []);
  return (
    <div className={"photos" + (big ? " big" : "")}>
      {photos.map((p, i) => p ? (
        <button key={p.id} className="photo" aria-label="See the photo" onClick={() => setOpen(p.id)}><img src={big ? p.data : p.thumb || p.data} alt="" /></button>
      ) : <div key={i} className="photo missing">?</div>)}
      <button className="photo add" aria-label="Add photo" disabled={busy} onClick={() => file.current?.click()}>{busy ? "…" : <Icon n="camera" size={22} tone={false} />}</button>
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={async (e) => {
        const files = [...(e.target.files || [])];
        e.target.value = "";
        setBusy(true);
        try { for (const f of files) await H.addPhoto(owner, f); } catch (err) { toast("✕ " + (err as Error).message); }
        setBusy(false);
      }} />
      {open && <Lightbox id={open} onClose={() => setOpen(null)} onRemove={async () => { const id = open; setOpen(null); toast("Photo removed", await H.removePhoto(owner, id)); }} />}
    </div>
  );
}
/** One small picture (a row in a list, an answer in Talk). Tap: big. */
export function Snap({ id, size = 44 }: { id: string; size?: number }) {
  const [open, setOpen] = useState(false);
  const p = useLiveQuery(() => db.photos.get(id), [id]);
  if (!p) return null;
  return <><button className="snap" aria-label="See the photo" style={{ width: size, height: size }} onClick={(e) => { e.stopPropagation(); setOpen(true); }}><img src={size > 90 ? p.data : p.thumb || p.data} alt="" /></button>{open && <Lightbox id={id} onClose={() => setOpen(false)} />}</>;
}
/** The picture alone, inside something that's already a button. */
export function Thumb({ id, size = 44 }: { id: string; size?: number }) {
  const p = useLiveQuery(() => db.photos.get(id), [id]);
  return <span className="snap" style={{ width: size, height: size }}>{p && <img src={p.thumb || p.data} alt="" />}</span>;
}
