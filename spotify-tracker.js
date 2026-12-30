
const fs = require("fs");

const tracks = JSON.parse(
    fs.readFileSync("spotify-tracks.json", "utf8")
);

async function getStreams(track) {

    const url =
        "https://livecounts.nl/spotify-stream-counter/?id=" +
        encodeURIComponent(track.id);

    const response = await fetch(url, {
        headers: {
            "Accept": "text/html",
            "User-Agent": "SpotifyGoalTracker/1.0"
        },
        signal: AbortSignal.timeout(30000)
    });

    if (!response.ok) {
        throw new Error(
            "HTTP " + response.status
        );
    }

    const html = await response.text();

    console.log("HTTP status:", response.status);
    console.log("Response length:", html.length);
    
    console.log(
        "Count found:",
        html.match(/Spotify['’]s own count:\s*([\d,]+)/i)
    );

    console.log("HTML preview:", html.slice(0, 2000));
    
    const text = html
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;|&#160;/g, " ")
        .replace(/&apos;|&#39;|&#x27;/gi, "'")
        .replace(/&rsquo;/g, "’")
        .replace(/\s+/g, " ");

    // Extract Spotify's reported count,
    // not the animated live estimate.

    const match = text.match(
        /Spotify['’]s own count:\s*([\d,]+)/i
    );

    if (!match) {
        throw new Error(
            "Reported stream count unavailable"
        );
    }

    const streams = Number(
        match[1].replace(/,/g, "")
    );

    if (!Number.isSafeInteger(streams) ||
        streams < 0) {
        throw new Error("Invalid stream count");
    }

    return streams;
}

async function trackStreams() {

    const snapshot = {
        timestamp: new Date().toISOString(),
        tracks: {}
    };

    for (const track of tracks) {

        if (!/^[a-zA-Z0-9]{22}$/.test(track.id)) {
            console.warn(
                "Skipping invalid ID:", track.name
            );
            continue;
        }

        try {

            const streams =
                await getStreams(track);

            snapshot.tracks[track.id] = {
                name: track.name,
                streams
            };

            console.log(
                track.name + ": " +
                streams.toLocaleString()
            );

        } catch (error) {

            console.error(
                track.name + ": " +
                error.message
            );

        }

        await new Promise(
            resolve => setTimeout(resolve, 3000)
        );
    }

    if (!Object.keys(snapshot.tracks).length) {
        throw new Error(
            "No Spotify statistics retrieved"
        );
    }

    const history = JSON.parse(
        fs.readFileSync(
            "spotify-history.json", "utf8"
        )
    );

    history.push(snapshot);

    fs.writeFileSync(
        "spotify-history.json",
        JSON.stringify(history, null, 2)
    );

    console.log(
        "Spotify stream counts saved."
    );
}

trackStreams().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
