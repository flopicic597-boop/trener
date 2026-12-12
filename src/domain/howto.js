// Линк „Како се изводи“: сопствени видео тренера (YouTube, Instagram…) или, ако га нема,
// YouTube претрага по називу вјежбе (латиницом, уз „tehnika izvođenja“).
import { toLatin } from './business.js';

export const isHttpUrl = (u) => /^https?:\/\/[^\s]+\.[^\s]+$/i.test(String(u || '').trim());

/** { url, own } — own = тренер је упатио свој видео */
export function howTo(ex) {
  if (ex && isHttpUrl(ex.videoUrl)) return { url: ex.videoUrl.trim(), own: true };
  const q = toLatin(String(ex?.name || '').replace(/[()]/g, ' ')).replace(/\s+/g, ' ').trim();
  return { url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q + ' tehnika izvođenja')}`, own: false };
}
