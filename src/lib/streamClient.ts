// Browser-side WebRTC glue for channel live streaming. All SFU calls go
// through our own API (which holds the Cloudflare secret); this module only
// does getDisplayMedia + RTCPeerConnection wiring.

import { errorMessage } from "@/lib/apiError";

// A signed-out request is answered by Clerk with an HTML 404 page; turn that
// (and any other non-text error) into a short message instead of raw markup.
async function streamError(res: Response, fallback: string): Promise<Error> {
  const html = !(res.headers.get("content-type") ?? "").match(/text\/plain|application\/json/);
  if (html && (res.status === 404 || res.status === 401)) {
    return new Error("You've been signed out. Sign in again, then try once more.");
  }
  return new Error(await errorMessage(res, fallback));
}

// Screen-share is a static-ish trading screen: cap it hard for cost + clarity.
// `surfaceSwitching: include` lets the broadcaster change what they're sharing
// without dropping the track (so the stream doesn't end on a switch).
const SCREEN_CONSTRAINTS = {
  video: { frameRate: { ideal: 15, max: 15 } },
  audio: true,
  surfaceSwitching: "include",
  selfBrowserSurface: "include",
  systemAudio: "include",
} as DisplayMediaStreamOptions;

export interface Broadcast {
  pc: RTCPeerConnection;
  stream: MediaStream;
  streamId: string;
  stop: () => void;
}

async function iceServers(): Promise<RTCIceServer[]> {
  try {
    const r = await fetch("/api/stream/ice");
    if (!r.ok) return [{ urls: "stun:stun.cloudflare.com:3478" }];
    const j = await r.json();
    return Array.isArray(j.iceServers) ? j.iceServers : j.iceServers ? [j.iceServers] : [];
  } catch {
    return [{ urls: "stun:stun.cloudflare.com:3478" }];
  }
}

/**
 * Capture the screen and publish it as a live stream for a channel.
 * `micTrack` (if given) must already be acquired on its own user gesture —
 * Safari requires getDisplayMedia to be the FIRST call in this gesture.
 */
export async function startBroadcast(
  channelId: string,
  opts: { title?: string; micTrack?: MediaStreamTrack | null },
  onEnded?: () => void
): Promise<Broadcast> {
  // MUST be first — Safari rejects getDisplayMedia after any awaited prompt.
  const display = await navigator.mediaDevices.getDisplayMedia(SCREEN_CONSTRAINTS);
  const micTrack = opts.micTrack ?? undefined;
  const videoTrack = display.getVideoTracks()[0];
  // Sharpness over smoothness for text/charts.
  try {
    (videoTrack as MediaStreamTrack & { contentHint?: string }).contentHint = "text";
  } catch {}

  const outbound = new MediaStream([videoTrack]);
  if (micTrack) {
    outbound.addTrack(micTrack);
  } else {
    const sysAudio = display.getAudioTracks()[0];
    if (sysAudio) outbound.addTrack(sysAudio);
  }

  const pc = new RTCPeerConnection({ iceServers: await iceServers(), bundlePolicy: "max-bundle" });
  const vSender = pc.addTransceiver(videoTrack, { direction: "sendonly" }).sender;
  try {
    const p = vSender.getParameters();
    p.encodings = [{ maxBitrate: 1_000_000, maxFramerate: 15 }];
    await vSender.setParameters(p);
  } catch {}
  const audioOut = outbound.getAudioTracks()[0];
  if (audioOut) pc.addTransceiver(audioOut, { direction: "sendonly" });

  await pc.setLocalDescription(await pc.createOffer());
  await waitForIce(pc);

  const transceivers = pc.getTransceivers();
  const videoMid = transceivers.find((t) => t.sender.track?.kind === "video")?.mid ?? undefined;
  const audioMid = transceivers.find((t) => t.sender.track?.kind === "audio")?.mid ?? undefined;

  const res = await fetch(`/api/channels/${channelId}/stream/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      offer: pc.localDescription?.sdp,
      videoMid,
      audioMid,
      title: opts.title,
      day: localDay(),
    }),
  });
  if (!res.ok) {
    pc.close();
    outbound.getTracks().forEach((t) => t.stop());
    throw await streamError(res, "Could not start the stream.");
  }
  const { streamId, answer } = await res.json();
  await pc.setRemoteDescription({ type: "answer", sdp: answer });

  let ended = false;
  const cleanup = () => {
    pc.close();
    display.getTracks().forEach((t) => t.stop());
    micTrack?.stop();
  };
  // If the user hits the browser's native "Stop sharing" (or the track dies
  // any other way), end the stream everywhere.
  const endEverywhere = () => {
    if (ended) return;
    ended = true;
    fetch(`/api/channels/${channelId}/stream`, { method: "DELETE" }).catch(() => {});
    cleanup();
    onEnded?.();
  };
  // Any of the shared tracks ending (native "Stop sharing", closed window,
  // revoked permission) tears the whole stream down.
  display.getTracks().forEach((t) => t.addEventListener("ended", endEverywhere));
  micTrack?.addEventListener("ended", endEverywhere);
  pc.addEventListener("connectionstatechange", () => {
    if (pc.connectionState === "failed" || pc.connectionState === "closed") endEverywhere();
  });

  return { pc, stream: outbound, streamId, stop: () => { ended = true; cleanup(); } };
}

/** Subscribe to a live channel stream and get a MediaStream to play. */
export async function watchStream(streamId: string): Promise<{ pc: RTCPeerConnection; stream: MediaStream }> {
  const start = await fetch(`/api/stream/${streamId}/watch`, { method: "POST" });
  if (!start.ok) throw await streamError(start, "Couldn't connect to the stream.");
  const { viewerSessionId, offer } = await start.json();

  const pc = new RTCPeerConnection({ iceServers: await iceServers(), bundlePolicy: "max-bundle" });
  const remote = new MediaStream();
  pc.addEventListener("track", (e) => remote.addTrack(e.track));

  await pc.setRemoteDescription({ type: "offer", sdp: offer });
  await pc.setLocalDescription(await pc.createAnswer());
  await waitForIce(pc);

  const done = await fetch(`/api/stream/${streamId}/watch`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ viewerSessionId, answer: pc.localDescription?.sdp }),
  });
  if (!done.ok) {
    pc.close();
    throw await streamError(done, "Couldn't connect to the stream.");
  }
  return { pc, stream: remote };
}

export function localDay(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function waitForIce(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, 2000); // don't block forever on trickle
    pc.addEventListener("icegatheringstatechange", () => {
      if (pc.iceGatheringState === "complete") {
        clearTimeout(t);
        resolve();
      }
    });
  });
}
