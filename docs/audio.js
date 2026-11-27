// Encode a short microphone capture in the exact format accepted by whisper.cpp.
export async function waveFile(samples, sourceRate) {
  const output = new OfflineAudioContext(
    1,
    Math.max(1, Math.floor((samples.length * 16000) / sourceRate)),
    16000,
  );
  const buffer = output.createBuffer(1, samples.length, sourceRate);
  buffer.copyToChannel(samples, 0);
  const source = output.createBufferSource();
  source.buffer = buffer;
  source.connect(output.destination);
  source.start();
  const pcm = (await output.startRendering()).getChannelData(0);
  const data = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(data);
  function tag(offset, text) {
    Array.from(text).forEach((char, i) =>
      view.setUint8(offset + i, char.charCodeAt(0)),
    );
  }
  tag(0, "RIFF");
  view.setUint32(4, data.byteLength - 8, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  pcm.forEach((v, i) =>
    view.setInt16(
      44 + i * 2,
      Math.round(Math.max(-1, Math.min(1, v)) * (v < 0 ? 32768 : 32767)),
      true,
    ),
  );
  return new Blob([data], { type: "audio/wav" });
}

export async function startCapture() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true },
  });
  let context;
  try {
    context = new AudioContext();
    await context.resume();
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    const silent = context.createGain();
    silent.gain.value = 0;
    source.connect(processor);
    processor.connect(silent);
    silent.connect(context.destination);
    const chunks = [];
    let length = 0;
    processor.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      const part = input.slice(
        0,
        Math.max(0, context.sampleRate * 19 - length),
      );
      if (part.length) {
        chunks.push(part);
        length += part.length;
      }
    };
    return async () => {
      stream.getTracks().forEach((t) => t.stop());
      processor.disconnect();
      source.disconnect();
      silent.disconnect();
      const rate = context.sampleRate;
      await context.close();
      if (length < rate / 4)
        throw Error("That was too short. Tap, speak, then tap again.");
      const samples = new Float32Array(length);
      let offset = 0;
      for (const part of chunks) {
        samples.set(part, offset);
        offset += part.length;
      }
      return waveFile(samples, rate);
    };
  } catch (error) {
    stream.getTracks().forEach((t) => t.stop());
    if (context && context.state !== "closed") await context.close();
    throw error;
  }
}
