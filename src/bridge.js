// inject.js から届いたMessagePortを、アバターを描画する拡張のiframeへ渡す。
let frame;

function openFrame() {
  frame = document.createElement('iframe');
  frame.src = chrome.runtime.getURL('avatar.html');
  frame.tabIndex = -1;
  frame.ariaHidden = 'true';
  frame.style.cssText =
    'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
  frame.ready = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
  document.documentElement.append(frame);
}

window.addEventListener('message', async (event) => {
  if (event.source !== window || event.data !== 'karin-cam:port') return;
  event.stopImmediatePropagation();
  if (!frame?.isConnected) openFrame();
  await frame.ready;
  frame.contentWindow.postMessage('karin-cam:port', chrome.runtime.getURL('').slice(0, -1), [event.ports[0]]);
});
