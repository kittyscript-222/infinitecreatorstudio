import { Input, ALL_FORMATS, BlobSource, AudioSampleSink } from "mediabunny";
self.onmessage = async ({
  data,
}: {
  data: { file: File; duration: number };
}) => {
  const input = new Input({
    source: new BlobSource(data.file),
    formats: ALL_FORMATS,
  });
  try {
    const levels = new Float32Array(Math.ceil(data.duration * 4));
    const track = await input.getPrimaryAudioTrack();
    if (track) {
      let last = 0;
      for await (const sample of new AudioSampleSink(track).samples(
        0,
        data.duration,
      )) {
        try {
          const values = new Float32Array(sample.numberOfFrames);
          sample.copyTo(values, { format: "f32-planar", planeIndex: 0 });
          let sum = 0;
          for (let i = 0; i < values.length; i += 4) sum += values[i] ** 2;
          const bin = Math.floor(sample.timestamp * 4);
          if (bin >= 0 && bin < levels.length)
            levels[bin] = Math.max(
              levels[bin],
              Math.sqrt(sum / Math.ceil(values.length / 4)),
            );
          if (bin - last >= 40) {
            last = bin;
            postMessage({ progress: bin / levels.length });
          }
        } finally {
          sample.close();
        }
      }
    }
    postMessage({ levels });
  } catch {
    postMessage({ failed: true });
  } finally {
    input.dispose();
  }
};
