"use client";

import React, { useState } from "react";
import YouTube, { type YouTubeEvent } from "react-youtube";
import { parseYoutubeVideoId } from "@/lib/videoLinks";

interface SecureYouTubePlayerProps {
    /** The stored 11-character id. Preferred over the URL. */
    youtubeVideoId?: string | null;
    /** Kept for lessons saved before the id was stored. */
    youtubeUrl?: string | null;
}

/**
 * YouTube player with no download link and no way out to youtube.com from the title bar.
 * When YouTube refuses to play the video (made private, removed, or embedding turned off),
 * it shows "temporarily unavailable" instead of a broken player.
 */
export default function SecureYouTubePlayer({ youtubeVideoId, youtubeUrl }: SecureYouTubePlayerProps) {
    // Some early lessons stored the bare id in youtubeUrl.
    const bareId = /^[A-Za-z0-9_-]{11}$/.test(youtubeUrl ?? "") ? youtubeUrl : null;
    const videoId = youtubeVideoId || parseYoutubeVideoId(youtubeUrl ?? "") || bareId;
    const [failed, setFailed] = useState(false);

    if (!videoId || failed) {
        return (
            <div
                role="status"
                className="w-full aspect-video bg-gray-900 rounded-xl flex flex-col items-center justify-center gap-1 text-white text-center p-6"
            >
                <p className="font-medium">This lesson is temporarily unavailable.</p>
                <p className="text-sm text-gray-300" lang="ar" dir="rtl">الدرس ده غير متاح مؤقتًا.</p>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4 w-full">
            <div
                className="relative w-full aspect-video overflow-hidden rounded-xl bg-black"
                onContextMenu={(e) => e.preventDefault()}
            >
                <YouTube
                    videoId={videoId}
                    title="Course video"
                    className="absolute inset-0 w-full h-full"
                    iframeClassName="w-full h-full border-0"
                    opts={{
                        host: "https://www.youtube-nocookie.com",
                        playerVars: { controls: 1, rel: 0, modestbranding: 1, playsinline: 1 },
                    }}
                    // 2 bad id, 5 HTML5 error, 100 removed or private, 101/150 embedding not allowed
                    onError={(e: YouTubeEvent<number>) => {
                        if ([2, 5, 100, 101, 150].includes(e.data)) setFailed(true);
                    }}
                />
                {/* Covers the title bar so it can't open the video on youtube.com */}
                <div
                    className="absolute top-0 left-0 w-full h-1/5 z-10 pointer-events-auto"
                    aria-hidden="true"
                    onContextMenu={(e) => e.preventDefault()}
                />
            </div>
        </div>
    );
}
