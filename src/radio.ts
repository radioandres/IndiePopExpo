export const STREAM_URL = 'https://indiepopradio.com.uy/stream';
export const LIVE_INFO_URL = 'https://radio.indiepopradio.com.uy/api/live-info/';
export const ART_BASE_URL = 'https://radio.indiepopradio.com.uy/';
export const PRIVACY_URL = 'https://indiepopradio.com.uy/privacidad.html';
export const INSTAGRAM_URL = 'https://www.instagram.com/indiepopradio/';
export const CONTACT_EMAIL = 'contacto@indiepopradio.com.uy';

export type Song = { title: string; artist: string; genre?: string; art?: string; id?: string };
export type StationInfo = { current?: Song; previous: Song[]; online?: boolean };

const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const fields = (song: Record<string, unknown>, keys: string[]) =>
  keys.map((key) => text(song[key])).find((value) => value && value !== 'null' && !value.startsWith('{')) ?? '';

export function parseSong(value: unknown): Song | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const row = value as Record<string, unknown>;
  const title = fields(row, ['track_title', 'songtitle', 'title', 'nowplaying', 'current_song', 'song', 'name']);
  const artist = fields(row, ['artist', 'performer', 'artist_name', 'creator']);
  if (!title || /^(offline|off air|fuera del aire|unknown|desconocido)$/i.test(title)) return;
  const rawArt = fields(row, ['artwork_url', 'image_url', 'imageurl', 'album_image', 'cover_url', 'art', 'artwork', 'image', 'cover']);
  const art = rawArt ? (rawArt.startsWith('http') ? rawArt : `${ART_BASE_URL}${rawArt.replace(/^\//, '')}`) : undefined;
  return {
    title: cleanTrack(title), artist: cleanTrack(artist),
    genre: fields(row, ['genre', 'style', 'category']) || undefined,
    art, id: fields(row, ['id', 'track_id', 'timestamp']) || undefined,
  };
}

export function cleanTrack(value: string): string {
  const withoutAfterBreak = value.split(/<br\b[^>]*>/i)[0];
  return withoutAfterBreak.replace(/&amp;/gi, '&').replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/<[^>]*>/g, ' ').replace(/^\s*(?:#?\d{1,3}[.)\]:-]+|\[\d{1,3}\]|\d{2})(?=\s|$)\s*/, '')
    .replace(/\s+/g, ' ').trim();
}

function isSame(a: Song, b?: Song) {
  if (!b) return false;
  return a.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() ===
    b.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export async function fetchStationInfo(): Promise<StationInfo> {
  const response = await fetch(`${LIVE_INFO_URL}${LIVE_INFO_URL.includes('?') ? '&' : '?'}_=${Date.now()}`, {
    headers: { Pragma: 'no-cache', 'Cache-Control': 'no-cache' },
  });
  if (!response.ok) throw new Error(`Radio API respondió ${response.status}`);
  const root: unknown = await response.json();
  if (!root || typeof root !== 'object') throw new Error('Respuesta de radio inválida');
  const data = root as Record<string, unknown>;
  const now = (data.now_playing ?? data.current_track ?? data.current ?? data.song ?? data.track) as Record<string, unknown> | undefined;
  const current = parseSong(now?.song ?? now?.track ?? now?.metadata ?? now) ?? parseSong(data);
  const previous: Song[] = [];
  const visited = new Set<string>();
  const add = (input: unknown) => {
    const song = parseSong(input);
    if (!song || isSame(song, current)) return;
    const key = `${song.title}|${song.artist}`.toLowerCase();
    if (visited.has(key)) return;
    visited.add(key); previous.push(song);
  };
  const findHistory = (obj: unknown, depth = 0) => {
    if (!obj || depth > 4) return;
    if (Array.isArray(obj)) { obj.forEach(add); return; }
    if (typeof obj !== 'object') return;
    if (parseSong(obj)) add(obj);
    const row = obj as Record<string, unknown>;
    for (const key of ['previous', 'history', 'song_history', 'recently_played', 'recenttracks', 'tracks', 'songs', 'data']) {
      if (row[key] !== undefined) findHistory(row[key], depth + 1);
    }
    if (row.track || row.song) add(row.track ?? row.song);
  };
  findHistory(data);
  return { current, previous: previous.slice(0, 5), online: data.status === 'online' || data.online === true };
}

export async function fetchStreamQuality(): Promise<string | undefined> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(STREAM_URL, { method: 'GET', headers: { 'Icy-MetaData': '0' }, signal: controller.signal });
    const bitrate = response.headers.get('icy-br') ?? response.headers.get('x-audio-bitrate');
    const mime = (response.headers.get('content-type') ?? '').split(';')[0];
    controller.abort();
    const kbps = bitrate ? `${bitrate} kb/s` : '';
    const format = /aac/i.test(mime) ? 'AAC' : /mpeg|mp3/i.test(mime) ? 'MP3' : '';
    return [format, kbps].filter(Boolean).join(' · ') || undefined;
  } catch { return; }
  finally { clearTimeout(timeout); controller.abort(); }
}
