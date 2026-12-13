import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FfmpegAudioEncoder } from '../src/media/ffmpeg-audio-encoder';
import { FsAudioCatalog } from '../src/media/fs-audio-catalog';
import { FsAudioIndex } from '../src/media/fs-audio-index';
import { MusicMetadataProbe } from '../src/media/music-metadata-probe';
import { tempDir } from './helpers';

/** A real, silent 16-bit mono WAV: the header alone states its length. */
const wav = (seconds: number, rate = 8000) => {
  const data = seconds * rate * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + data, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(data, 40);
  return b;
};

describe('MusicMetadataProbe', () => {
  it('reads a real file header', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'a.wav'), wav(2));
    expect(await new MusicMetadataProbe().durationSeconds(join(dir, 'a.wav'))).toBe(2);
  });

  it('scans the file only when the header has no length, and rounds to milliseconds', async () => {
    const calls: boolean[] = [];
    const probe = new MusicMetadataProbe((_path, options) => {
      calls.push(options.duration);
      return Promise.resolve({ format: options.duration ? { duration: 61.23456 } : {} });
    });
    expect(await probe.durationSeconds('x.mp3')).toBe(61.235);
    expect(calls).toEqual([false, true]);
  });

  it('fails loudly when no length can be found', async () => {
    const probe = new MusicMetadataProbe(() => Promise.resolve({ format: {} }));
    await expect(probe.durationSeconds('x.mp3')).rejects.toThrow(
      'x.mp3: audio length could not be read',
    );
  });
});

describe('FsAudioCatalog', () => {
  it('lists audio files in natural order with their lengths', async () => {
    const dir = await tempDir();
    for (const name of ['10-09-b.mp3', '2-01-a.m4b', 'cover.jpg'])
      await writeFile(join(dir, name), '');
    const catalog = new FsAudioCatalog({ durationSeconds: (path) => Promise.resolve(path.length) });
    expect((await catalog.list(dir)).map((t) => t.file)).toEqual(['2-01-a.m4b', '10-09-b.mp3']);
    expect(new FsAudioCatalog()).toBeInstanceOf(FsAudioCatalog);
  });
});

describe('FsAudioIndex', () => {
  it('round-trips the committed index, and says when there is none', async () => {
    const root = await tempDir();
    const index = new FsAudioIndex(root);
    expect(await index.read('b')).toBeUndefined();
    await index.write('b', [{ file: '01-00-a.mp3', durationSeconds: 12.5 }]);
    expect(await index.read('b')).toEqual([{ file: '01-00-a.mp3', durationSeconds: 12.5 }]);
    expect(await readFile(join(root, 'b/audio-index.json'), 'utf8')).toContain(
      '"contract": "arcadia.audio-index/v1"',
    );
  });

  it('rethrows read errors other than a missing file, and rejects a malformed index', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'dir/audio-index.json'), { recursive: true });
    await expect(new FsAudioIndex(root).read('dir')).rejects.toThrow(/EISDIR/);
    await mkdir(join(root, 'bad'));
    await writeFile(join(root, 'bad/audio-index.json'), '{"contract":"other","tracks":[]}');
    await expect(new FsAudioIndex(root).read('bad')).rejects.toThrow();
  });
});

describe('FfmpegAudioEncoder', () => {
  const recorder = () => {
    const calls: [string, readonly string[]][] = [];
    return {
      calls,
      run: (command: string, args: readonly string[]) => {
        calls.push([command, args]);
        return Promise.resolve('');
      },
    };
  };

  it('cuts the opening clip with a fade-out, as mono 64k AAC, creating the folder', async () => {
    const dir = await tempDir();
    const runner = recorder();
    await new FfmpegAudioEncoder(runner).encode({
      input: '/in.mp3',
      output: join(dir, 'b/intro.m4a'),
      start: 0,
      seconds: 300,
    });
    expect(runner.calls[0]?.[0]).toBe('ffmpeg');
    expect(runner.calls[0]?.[1]).toEqual([
      '-y',
      '-v',
      'error',
      '-i',
      '/in.mp3',
      '-t',
      '300',
      '-af',
      'afade=t=out:st=298:d=2',
      '-vn',
      '-ac',
      '1',
      '-c:a',
      'aac',
      '-b:a',
      '64k',
      '-movflags',
      '+faststart',
      join(dir, 'b/intro.m4a'),
    ]);
  });

  it('seeks to a clip inside the track and fades it in, never fading before zero', async () => {
    const dir = await tempDir();
    const runner = recorder();
    const encoder = new FfmpegAudioEncoder(runner, '/opt/ffmpeg');
    await encoder.encode({ input: 'a', output: join(dir, 'a.m4a'), start: 298.5, seconds: 120 });
    await encoder.encode({ input: 'b', output: join(dir, 'b.m4a'), start: 0, seconds: 1 });
    expect(runner.calls[0]?.[1].slice(3, 7)).toEqual(['-ss', '298.5', '-i', 'a']);
    expect(runner.calls[0]?.[1]).toContain('afade=t=in:d=0.5,afade=t=out:st=118:d=2');
    expect(runner.calls[1]?.[1]).toContain('afade=t=out:st=0:d=2');
    expect(runner.calls[0]?.[0]).toBe('/opt/ffmpeg');
  });
});
