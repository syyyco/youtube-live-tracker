
const fs = require("fs");

const API_KEY = process.env.YOUTUBE_API_KEY;

const videos = JSON.parse(
    fs.readFileSync("videos.json", "utf8")
);

async function trackViews() {

    if (!API_KEY) {
        throw new Error("YouTube API key is missing.");
    }

    const ids = videos.map(v => v.id).join(",");

    const url = new URL(
        "https://www.googleapis.com/youtube/v3/videos"
    );

    url.searchParams.set("part", "statistics");
    url.searchParams.set("id", ids);
    url.searchParams.set("key", API_KEY);

    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(
            "YouTube API error: " + response.status
        );
    }

    const data = await response.json();

    const snapshot = {
        timestamp: new Date().toISOString(),
        videos: {}
    };

    for (const video of videos) {

        const item = data.items.find(
            v => v.id === video.id
        );

        if (!item || item.statistics.viewCount == null) {
            console.warn("Unavailable:", video.name);
            continue;
        }

        snapshot.videos[video.id] = {
            name: video.name,
            views: Number(item.statistics.viewCount),
            likes: item.statistics.likeCount == null
                ? null : Number(item.statistics.likeCount),
            comments: item.statistics.commentCount == null
                ? null : Number(item.statistics.commentCount)
        };

        console.log(
            video.name + ": " +
            snapshot.videos[video.id].views
        );
    }

    if (!Object.keys(snapshot.videos).length) {
        throw new Error("No video statistics retrieved.");
    }

    const history = JSON.parse(
        fs.readFileSync("history.json", "utf8")
    );

    history.push(snapshot);

    fs.writeFileSync(
        "history.json",
        JSON.stringify(history, null, 2)
    );

    console.log("View counts saved successfully.");
}

trackViews().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
