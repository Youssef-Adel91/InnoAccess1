/**
 * Server-side link validation for lesson videos. Pure, so the tests can run it.
 * Every function parses the URL properly (no regex over the whole string) and accepts
 * only known hosts, so a look-alike host or a link to a channel or playlist is refused.
 */

const YOUTUBE_HOSTS = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'youtube-nocookie.com',
    'www.youtube-nocookie.com',
]);
const YOUTUBE_SHORT_HOSTS = new Set(['youtu.be', 'www.youtu.be']);
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

function parseHttpUrl(raw: unknown): URL | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 2048) return null;
    let url: URL;
    try {
        // Accept links pasted without a scheme ("youtu.be/abc...").
        url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    } catch {
        return null;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password || url.port) return null;
    return url;
}

/**
 * The 11-character video id of a single YouTube video, or null.
 * Accepts watch, embed, shorts, live and youtu.be links. Refuses playlists without a
 * video, channels, search pages and anything on another host.
 */
export function parseYoutubeVideoId(raw: unknown): string | null {
    const url = parseHttpUrl(raw);
    if (!url) return null;
    const host = url.hostname.toLowerCase();
    const parts = url.pathname.split('/').filter(Boolean);

    let id: string | null = null;
    if (YOUTUBE_SHORT_HOSTS.has(host)) {
        id = parts.length === 1 ? parts[0] : null;
    } else if (YOUTUBE_HOSTS.has(host)) {
        if (parts.length === 1 && parts[0] === 'watch') {
            id = url.searchParams.get('v');
        } else if (parts.length === 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
            id = parts[1];
        }
    }
    return id && YOUTUBE_ID.test(id) ? id : null;
}

/** The canonical watch link we store for a video id. */
export function youtubeWatchUrl(videoId: string): string {
    return `https://www.youtube.com/watch?v=${videoId}`;
}

const DRIVE_FILE_ID = /^[A-Za-z0-9_-]{10,200}$/;

/**
 * The file id of a Google Drive file link, or null.
 * Accepts drive.google.com/file/d/{id}/..., /open?id={id} and /uc?id={id}. Refuses folders
 * and every other host, so the admin queue only ever links to drive.google.com.
 */
export function parseDriveFileId(raw: unknown): string | null {
    const url = parseHttpUrl(raw);
    if (!url || url.protocol !== 'https:') return null;
    if (url.hostname.toLowerCase() !== 'drive.google.com') return null;
    const parts = url.pathname.split('/').filter(Boolean);
    let id: string | null = null;
    if (parts[0] === 'file' && parts[1] === 'd' && parts[2]) id = parts[2];
    else if (parts.length === 1 && (parts[0] === 'open' || parts[0] === 'uc')) id = url.searchParams.get('id');
    return id && DRIVE_FILE_ID.test(id) ? id : null;
}

/** The canonical Drive link we store for a file id (no tracking or sharing parameters). */
export function driveFileUrl(fileId: string): string {
    return `https://drive.google.com/file/d/${fileId}/view`;
}

/** A plain https link (for an edited-video link kept for the admin's own records), or null. */
export function normalizeHttpsUrl(raw: unknown): string | null {
    const url = parseHttpUrl(raw);
    if (!url || url.protocol !== 'https:') return null;
    return url.toString();
}
