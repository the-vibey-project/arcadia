// Use case: narration for every lesson, one file each. A lesson the audiobook covers gets its
// stretch of the chapter's track (planned at import, already cut to the RightsPolicy's
// allowance); any other lesson is spoken by the narrator, a generated voice. Free and Pro
// chapters are built alike: the files go to the private media bucket, and the media route
// links a Pro chapter's file only for a Pro listener (GetMediaLink, AccessPolicy).
import type { LessonClip } from '@arcadia/domain';
import { audioKey } from './get-media-link';
import type {
  AudioEncoderInterface,
  AudioSampleTargetInterface,
  BuildAudioSamplesInterface,
  BuildAudioSamplesRequest,
  BuildAudioSamplesResult,
  EncodedSample,
  NarratorInterface,
} from './interfaces/audio-sample-ports.interface';

export class BuildAudioSamples implements BuildAudioSamplesInterface {
  constructor(
    private readonly encoder: AudioEncoderInterface,
    private readonly target: AudioSampleTargetInterface,
    private readonly narrator: NarratorInterface,
  ) {}

  async run(request: BuildAudioSamplesRequest): Promise<BuildAudioSamplesResult> {
    const clips = new Map<string, { track: string; clip: LessonClip }>();
    for (const audio of request.audio) {
      for (const clip of audio.clips) clips.set(clip.lessonId, { track: audio.track, clip });
    }
    const texts = new Map(request.texts.map((t) => [t.lessonId, t]));
    const written: EncodedSample[] = [];
    const narrated: string[] = [];
    const skipped: string[] = [];
    for (const chapter of request.chapters) {
      for (const { id } of chapter.lessons) {
        const output = this.target.samplePath(id);
        const cut = clips.get(id);
        const lesson = texts.get(id);
        let seconds: number;
        if (cut) {
          const { track, clip } = cut;
          const input = this.target.trackPath(track);
          await this.encoder.encode({ input, output, start: clip.start, seconds: clip.seconds });
          seconds = clip.seconds;
        } else if (lesson) {
          seconds = await this.narrator.narrate({ lesson, output });
          narrated.push(id);
        } else {
          skipped.push(id);
          continue;
        }
        written.push({
          lessonId: id,
          chapterIndex: chapter.index,
          ...(request.allFree ? { free: true } : {}),
          key: audioKey(id),
          path: output,
          seconds,
        });
      }
    }
    return { written, narrated, skipped };
  }
}
