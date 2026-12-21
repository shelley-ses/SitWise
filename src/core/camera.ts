// Opening the webcam. Kept apart from pose.ts so the side panel preview doesn't load MediaPipe.

export type CameraError = "permission" | "no-camera" | "in-use" | "other";

export class CameraStartError extends Error {
  kind: CameraError;

  constructor(kind: CameraError, message: string) {
    super(message);
    this.kind = kind;
  }
}

const VIDEO: MediaTrackConstraints = { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" };

/** Opens the webcam, turning browser errors into a CameraError kind. */
export async function openCamera(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({ video: VIDEO, audio: false });
  } catch (err) {
    const name = (err as DOMException).name;
    if (name === "NotAllowedError" || name === "SecurityError") throw new CameraStartError("permission", name);
    if (name === "NotFoundError" || name === "OverconstrainedError") throw new CameraStartError("no-camera", name);
    if (name === "NotReadableError") throw new CameraStartError("in-use", name);
    throw new CameraStartError("other", String(err));
  }
}
