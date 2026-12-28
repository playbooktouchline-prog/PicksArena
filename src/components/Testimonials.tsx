import { useEffect, useState } from 'react';
import { REAL_MONEY, getTestimonials } from '../lib/supabase';
import type { Testimonial } from '../shared/community';

export function TestimonialCard({ t }: { t: Testimonial }) {
  return (
    <figure className="tm-card">
      {t.video && <video src={t.video} controls playsInline preload="metadata" aria-label={`Video from ${t.name}`} />}
      {t.quote && <blockquote>{t.quote}</blockquote>}
      <figcaption>
        {t.image && <img src={t.image} alt="" width={48} height={48} loading="lazy" />}
        <span>
          <strong>{t.name}</strong>
          {t.detail && <small>{t.detail}</small>}
        </span>
      </figcaption>
    </figure>
  );
}

/** Customer testimonials on the home page. Hidden until the house has posted one. */
export function Testimonials() {
  const [list, setList] = useState<Testimonial[]>([]);
  useEffect(() => {
    if (!REAL_MONEY) return;
    getTestimonials().then(
      (r) => setList(r.testimonials),
      () => undefined,
    );
  }, []);
  if (!list.length) return null;
  return (
    <section className="tm" aria-labelledby="tm-title">
      <h2 id="tm-title">What players say</h2>
      <div className="tm-list">
        {list.map((t) => (
          <TestimonialCard key={t.id} t={t} />
        ))}
      </div>
      <p className="tm-note">Individual experiences. Results vary, and winning is never guaranteed.</p>
    </section>
  );
}
