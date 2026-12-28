import { useEffect, useRef, useState, type FormEvent } from 'react';
import { askConfirm } from '../../components/NativeDialog';
import { Icon } from '../../components/Icon';
import { TestimonialCard } from '../../components/Testimonials';
import { adminAction, adminView } from '../../lib/adminApi';
import { operatorToken, supabase } from '../../lib/supabase';
import { MEDIA, QUOTE_MAX, mediaError, type MediaKind, type Testimonial } from '../../shared/community';

async function upload(kind: MediaKind, file: File): Promise<string> {
  const problem = mediaError(kind, file.type, file.size);
  if (problem) throw new Error(problem);
  const { path, token } = await adminAction<{ path: string; token: string }>(await operatorToken(), { action: 'testimonialUpload', kind, type: file.type, bytes: file.size });
  const { error } = await supabase!.storage.from('testimonials').uploadToSignedUrl(path, token, file, { contentType: file.type });
  if (error) throw new Error(`The ${kind === 'image' ? 'photo' : 'video'} didn’t upload. Try again.`);
  return path;
}

export function TestimonialsTab({ notify }: { notify: (m: string) => void }) {
  const [list, setList] = useState<Testimonial[] | null>(null);
  const [name, setName] = useState('');
  const [detail, setDetail] = useState('');
  const [quote, setQuote] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    (async () => {
      try {
        setList((await adminView<{ testimonials: Testimonial[] }>(await operatorToken(), { view: 'testimonials' })).testimonials);
      } catch (e) {
        setErr((e as Error).message);
      }
    })();
  }, []);

  const act = async (body: Record<string, unknown>, done: string) => {
    setList((await adminAction<{ testimonials: Testimonial[] }>(await operatorToken(), body)).testimonials);
    notify(done);
  };
  const guard = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setErr(null);
    try {
      await work();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    guard(image || video ? 'Uploading…' : 'Saving…', async () => {
      const files = { image: image && (await upload('image', image)), video: video && (await upload('video', video)) };
      await act({ action: 'createTestimonial', name, detail, quote, consent, ...files }, 'Testimonial posted');
      setName('');
      setDetail('');
      setQuote('');
      setImage(null);
      setVideo(null);
      setConsent(false);
      form.current?.reset();
    });
  };

  return (
    <div className="adm-split">
      <form ref={form} className="adm-card adm-form" onSubmit={submit}>
        <header className="adm-card-head">
          <h2>Add a testimonial</h2>
        </header>
        <label className="field">
          <span>Customer’s name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} />
        </label>
        <label className="field">
          <span>
            Line under the name <small className="muted">(optional)</small>
          </span>
          <input value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={60} placeholder="e.g. Playing since 2025" />
        </label>
        <label className="field">
          <span>
            What they said <small className="muted">(optional with a video)</small>
          </span>
          <textarea rows={4} value={quote} onChange={(e) => setQuote(e.target.value)} maxLength={QUOTE_MAX} required={!video} />
        </label>
        <label className="field">
          <span>
            Photo <small className="muted">(JPG, PNG or WebP, up to {MEDIA.image.maxMb} MB)</small>
          </span>
          <input type="file" accept={Object.keys(MEDIA.image.types).join(',')} onChange={(e) => setImage(e.target.files?.[0] ?? null)} />
        </label>
        <label className="field">
          <span>
            Video <small className="muted">(MP4 or WebM, up to {MEDIA.video.maxMb} MB)</small>
          </span>
          <input type="file" accept={Object.keys(MEDIA.video.types).join(',')} onChange={(e) => setVideo(e.target.files?.[0] ?? null)} />
        </label>
        <label className="tm-consent">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
          <span>This is a real customer’s own opinion, and they agreed to it being shown here.</span>
        </label>
        {err && <p className="ticket-error">{err}</p>}
        <button type="submit" className="cta" disabled={!!busy || !consent}>
          <span>{busy ?? 'Post to the home page'}</span>
          <Icon name="plus" size={18} strokeWidth={2.5} />
        </button>
      </form>

      <section className="adm-card">
        <header className="adm-card-head">
          <h2>Testimonials</h2>
          <span className="muted">{list?.length ?? 0}</span>
        </header>
        {!list ? (
          !err && <p className="muted">Loading…</p>
        ) : list.length === 0 ? (
          <p className="adm-empty">None yet. The home page section appears with your first one.</p>
        ) : (
          <ul className="tm-admin">
            {list.map((t) => (
              <li key={t.id} className={t.active ? '' : 'inactive'}>
                <TestimonialCard t={t} />
                <div className="adm-row-actions">
                  <span className="muted small">{t.active ? 'Showing' : 'Hidden'}</span>
                  <button type="button" className="ghost-sm" disabled={!!busy} onClick={() => guard('Saving…', () => act({ action: 'updateTestimonial', id: t.id, active: !t.active }, t.active ? 'Hidden from the home page' : 'Showing on the home page'))}>
                    {t.active ? 'Hide' : 'Show'}
                  </button>
                  <button
                    type="button"
                    className="ghost-sm"
                    disabled={!!busy}
                    onClick={async () => {
                      if (await askConfirm({ title: `Delete ${t.name}’s testimonial?`, message: 'Its photo and video are deleted too. This can’t be undone.', confirmLabel: 'Delete', destructive: true }))
                        guard('Deleting…', () => act({ action: 'deleteTestimonial', id: t.id }, 'Testimonial deleted'));
                    }}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
