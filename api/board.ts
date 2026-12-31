import { boardGET } from '../server/handlers.js';
import { scoresGET } from '../server/feed.js';
import { supportGET, supportPOST, testimonialsGET } from '../server/community.js';
import { payTypesGET } from '../server/payments.js';
import { pushGET, pushPOST } from '../server/push.js';

// These share one function: the Vercel Hobby plan allows 12 functions.
export function GET(request: Request) {
  const view = new URL(request.url).searchParams.get('view');
  if (view === 'scores') return scoresGET();
  if (view === 'support') return supportGET(request);
  if (view === 'testimonials') return testimonialsGET();
  if (view === 'paytypes') return payTypesGET();
  if (view === 'push') return pushGET();
  return boardGET();
}

export function POST(request: Request) {
  const view = new URL(request.url).searchParams.get('view');
  if (view === 'support') return supportPOST(request);
  if (view === 'push') return pushPOST(request);
  return new Response('Not found', { status: 404 });
}
