
const fs = require("fs");

const API_KEY = process.env.YOUTUBE_API_KEY;

const videos = JSON.parse(
    fs.readFileSync("videos.json", "utf8")
);

const HOUR = 3600000;
const DAY = 86400000;
const KST_OFFSET = 9 * HOUR;
const TOLERANCE = 15 * 60000;

// =====================================
// AUTOMATIC HISTORY OPTIMISATION
// =====================================

function optimiseHistory(history) {

    const now = Date.now();

    const sorted = history
        .filter(item =>
            Number.isFinite(Date.parse(item.timestamp))
        )
        .sort((a, b) =>
            Date.parse(a.timestamp) -
            Date.parse(b.timestamp)
        );

    const retained = new Set();
    const hourly = new Map();
    const midnight = new Map();
    const daily = new Map();

    for (const snapshot of sorted) {

        const time = Date.parse(snapshot.timestamp);
        const age = now - time;

        const koreaTime = time + KST_OFFSET;

        const day = Math.floor(koreaTime / DAY);

        const hour = Math.floor(koreaTime / HOUR);

        const timeSinceMidnight = koreaTime % DAY;

        for (const id of Object.keys(snapshot.videos || {})) {

            const hourKey = id + ":" + hour;
            const dayKey = id + ":" + day;

            // Preserve the first available
            // recording of every Korean day.

            if (!daily.has(dayKey)) {
                daily.set(dayKey, snapshot);
            }

            // Preserve midnight KST baselines.

            if (timeSinceMidnight <= TOLERANCE) {

                if (!midnight.has(dayKey)) {
                    midnight.set(dayKey, snapshot);
                }

            }

            // Last 48 hours:
            // Keep every snapshot.

            if (age <= 2 * DAY) {

                retained.add(snapshot);

            }

            // Last 31 days:
            // Keep one snapshot per hour.
            // Extra day supports rolling 30-day growth.

            else if (age <= 180 * DAY) {

                if (!hourly.has(hourKey)) {
                    hourly.set(hourKey, snapshot);
                }

            }

        }

    }

    for (const snapshot of hourly.values()) {
        retained.add(snapshot);
    }

    for (const snapshot of midnight.values()) {
        retained.add(snapshot);
    }

    for (const snapshot of daily.values()) {
        retained.add(snapshot);
    }

    // Always preserve the latest available
    // recording for every video.

    const latestByVideo = new Map();

    for (const snapshot of sorted) {

        for (const id of Object.keys(snapshot.videos || {})) {

            latestByVideo.set(id, snapshot);

        }

    }

    for (const snapshot of latestByVideo.values()) {
        retained.add(snapshot);
    }

    return sorted.filter(snapshot =>
        retained.has(snapshot)
    );

}

// =====================================
// RECORD YOUTUBE STATISTICS
// =====================================

async function trackViews() {

    if (!API_KEY) {
        throw new Error("YouTube API key is missing.");
    }

    if (!videos.length) {
        throw new Error("No videos configured.");
    }

    const snapshot = {
        timestamp: new Date().toISOString(),
        videos: {}
    };

    // YouTube allows up to 50 video IDs
    // per statistics request.

    for (let i = 0; i < videos.length; i += 50) {

        const batch = videos.slice(i, i + 50);

        const ids = batch.map(v => v.id).join(",");

        const url = new URL(
            "https://www.googleapis.com/youtube/v3/videos"
        );

        url.searchParams.set("part", "snippet,statistics");
        url.searchParams.set("id", ids);
        url.searchParams.set("key", API_KEY);

        const response = await fetch(url, {
            signal: AbortSignal.timeout(30000)
        });

        if (!response.ok) {

            throw new Error(
                "YouTube API error: " + response.status
            );

        }

        const data = await response.json();

        for (const video of batch) {

            const item = data.items.find(
                v => v.id === video.id
            );

            if (!item ||
                item.statistics.viewCount == null) {

                console.warn(
                    "Unavailable:", video.name
                );

                continue;

            }

            snapshot.videos[video.id] = {

                name: item.snippet?.title || video.name,

                views: Number(
                    item.statistics.viewCount
                ),

                likes: item.statistics.likeCount == null
                    ? null
                    : Number(item.statistics.likeCount),

                comments: item.statistics.commentCount == null
                    ? null
                    : Number(item.statistics.commentCount)

            };

            console.log(
                video.name + ": " +
                snapshot.videos[video.id].views
            );

        }

    }

    if (!Object.keys(snapshot.videos).length) {

        throw new Error(
            "No video statistics retrieved."
        );

    }

    const history = JSON.parse(
        fs.readFileSync("history.json", "utf8")
    );

    if (!Array.isArray(history)) {
        throw new Error("Invalid history format.");
    }

    history.push(snapshot);

    // =====================================
    // OPTIMISE AND SAVE HISTORY
    // =====================================

    const before = history.length;

    const optimised = optimiseHistory(history);

    const after = optimised.length;

    // Compact JSON reduces file size further.

    fs.writeFileSync(
        "history.json",
        JSON.stringify(optimised)
    );

    const sizeKB = (
        fs.statSync("history.json").size / 1024
    ).toFixed(2);

    console.log("View counts saved successfully.");

    console.log("Snapshots before:", before);
    console.log("Snapshots retained:", after);
    console.log("Snapshots removed:", before - after);
    console.log("History file size:", sizeKB + " KB");

}

trackViews().catch(error => {

    console.error(error.message);

    process.exitCode = 1;

});
