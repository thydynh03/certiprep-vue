export const TASKS_VISION_VERSION = '1.3.0';
export interface FaceMonitorDetector {
  observe(video: HTMLVideoElement, at: number): { count: number; offCenter: boolean };
  close(): void;
}
export async function createFaceDetector(): Promise<FaceMonitorDetector> {
  const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');
  const files = await FilesetResolver.forVisionTasks(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`);
  const detector = await FaceDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite' },
    runningMode: 'VIDEO', minDetectionConfidence: 0.6,
  });
  return {
    observe(video, at) {
      const faces = detector.detectForVideo(video, at).detections;
      const box = faces[0]?.boundingBox;
      return { count: faces.length, offCenter: !!box && (Math.abs((box.originX + box.width / 2) / video.videoWidth - 0.5) > 0.25 || Math.abs((box.originY + box.height / 2) / video.videoHeight - 0.5) > 0.25) };
    },
    close: () => detector.close(),
  };
}
