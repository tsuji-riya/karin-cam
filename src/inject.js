// サイトに渡るカメラ映像をアバター映像に差し替える。どの失敗でも実写は返さない。
(() => {
  const WIDTH = 1280;
  const HEIGHT = 720;
  const REPLY_TIMEOUT = 1000;
  const realGetUserMedia = MediaDevices.prototype.getUserMedia;

  const placeholder = new OffscreenCanvas(WIDTH, HEIGHT);
  const ctx = placeholder.getContext('2d');
  ctx.fillStyle = '#3b4252';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // マイクの音量。音声そのものは描画側へ渡さない。
  let squares = 0;
  let samples = 0;
  let volume = 0;
  function takeVolume() {
    if (samples) volume = Math.sqrt(squares / samples);
    squares = samples = 0;
    return volume;
  }

  // サイトが受け取るトラックをそのまま読む。複製すると、サイトが止めてもマイクが切れない。
  async function listen(track) {
    const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
    let buffer = new Float32Array(0);
    for (;;) {
      const { value: audio, done } = await reader.read();
      if (done) break;
      if (buffer.length < audio.numberOfFrames) buffer = new Float32Array(audio.numberOfFrames);
      audio.copyTo(buffer, { planeIndex: 0, format: 'f32-planar' });
      for (let i = 0; i < audio.numberOfFrames; i++) squares += buffer[i] ** 2;
      samples += audio.numberOfFrames;
      audio.close();
    }
    volume = 0;
  }

  function avatarTrack(camera) {
    const { port1: port, port2 } = new MessageChannel();
    window.postMessage('karin-cam:port', '*', [port2]);

    const output = new MediaStreamTrackGenerator({ kind: 'video' });
    const writer = output.writable.getWriter();
    const reader = new MediaStreamTrackProcessor({ track: camera, maxBufferSize: 1 }).readable.getReader();

    const small = new OffscreenCanvas(960, 540).getContext('2d', { willReadFrequently: true });

    let timestamp = 0;
    let pending = 0; // 返信待ちの枚数。2枚まで並行させないと30fpsに届かない
    let repliedAt = performance.now();
    const show = (image) => {
      const frame = new VideoFrame(image, { timestamp });
      writer.write(frame).catch(() => frame.close());
    };

    // ImageBitmapをプロセスをまたいで送るとページが固まるので（Chrome 154）、生のピクセルで受け渡す。
    port.onmessage = ({ data: pixels }) => {
      pending--;
      repliedAt = performance.now();
      if (!pixels) return show(placeholder);
      const frame = new VideoFrame(pixels, { format: 'RGBX', codedWidth: WIDTH, codedHeight: HEIGHT, timestamp });
      writer.write(frame).catch(() => frame.close());
    };

    // rAFは別タブの表示中に止まるので、カメラのフレーム到着で駆動する。
    (async () => {
      show(placeholder);
      for (;;) {
        const { value: frame, done } = await reader.read();
        if (done) break;
        timestamp = frame.timestamp;
        if (pending === 2) {
          frame.close();
          if (performance.now() - repliedAt > REPLY_TIMEOUT) show(placeholder);
          continue;
        }
        pending++;
        try {
          // 手は画面内で小さく映るので、粗くしすぎると指を見分けられない。
          const width = Math.min(960, frame.displayWidth);
          const height = Math.round((width * frame.displayHeight) / frame.displayWidth);
          if (small.canvas.width !== width) small.canvas.width = width;
          if (small.canvas.height !== height) small.canvas.height = height;
          small.drawImage(frame, 0, 0, width, height);
          const image = small.getImageData(0, 0, width, height);
          port.postMessage({ image, volume: takeVolume() }, [image.data.buffer]);
        } finally {
          frame.close();
        }
      }
    })()
      .catch((error) => console.error('[karin-cam]', error))
      .finally(() => {
        camera.stop();
        port.postMessage('close');
        port.close();
        writer.close().catch(() => {});
      });

    // サイトがclone()した分も含め、全部止まったら実カメラを止める。
    let live = 0;
    const disguise = (track) => {
      live++;
      let stopped = false;
      const { stop, clone, getSettings } = MediaStreamTrack.prototype;
      const define = (name, value) => Object.defineProperty(track, name, { value, configurable: true });
      define('stop', () => {
        stop.call(track);
        if (stopped) return;
        stopped = true;
        if (--live === 0) camera.stop();
      });
      define('clone', () => disguise(clone.call(track)));
      define('getSettings', () => ({
        ...getSettings.call(camera),
        width: WIDTH,
        height: HEIGHT,
        aspectRatio: WIDTH / HEIGHT,
      }));
      define('getCapabilities', () => camera.getCapabilities());
      define('getConstraints', () => camera.getConstraints());
      define('applyConstraints', (constraints) => camera.applyConstraints(constraints));
      define('label', camera.label);
      return track;
    };
    return disguise(output);
  }

  function replaceVideo(stream) {
    try {
      for (const camera of stream.getVideoTracks()) {
        stream.removeTrack(camera);
        stream.addTrack(avatarTrack(camera));
      }
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      throw new DOMException(`karin-cam: ${error.message}`, 'NotReadableError');
    }
    return stream;
  }

  MediaDevices.prototype.getUserMedia = async function (constraints) {
    const stream = await realGetUserMedia.call(this, constraints);
    // 音量が読めなくても、通話の音声には影響させない。
    for (const track of stream.getAudioTracks()) listen(track).catch((error) => console.error('[karin-cam]', error));
    return replaceVideo(stream);
  };

  // <usermedia>（stream）と<camera>（track）は、getUserMediaを通らずに映像を渡す。
  const replacements = new WeakMap();
  const wrapGetter = (elementName, property, replace) => {
    const prototype = window[elementName]?.prototype;
    const original = prototype && Object.getOwnPropertyDescriptor(prototype, property);
    if (!original) return;
    Object.defineProperty(prototype, property, {
      ...original,
      get() {
        const value = original.get.call(this);
        if (!value) return value;
        if (!replacements.has(value)) replacements.set(value, replace(value));
        return replacements.get(value);
      },
    });
  };
  wrapGetter('HTMLUserMediaElement', 'stream', replaceVideo);
  wrapGetter('HTMLCameraElement', 'track', avatarTrack);

  // 標準のclone()は差し替えたtrack.clone()を呼ばず、停止の数え方が狂う。
  MediaStream.prototype.clone = function () {
    return new MediaStream(this.getTracks().map((track) => track.clone()));
  };

  // 旧APIも塞がないと、そこから実写が出る。
  const legacy = function (constraints, onSuccess, onError) {
    navigator.mediaDevices.getUserMedia(constraints).then(onSuccess, onError);
  };
  for (const name of ['getUserMedia', 'webkitGetUserMedia']) {
    if (name in Navigator.prototype) Navigator.prototype[name] = legacy;
  }
})();
