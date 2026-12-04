import { uiCopy } from "../src/config/ui-copy.ts";

export const demoPath = "/minigames/star-trail/0000000001/index.html";

export function mockMinigamePage() {
  const copy = uiCopy.minigame;
  return `<!doctype html>
<html lang="zh-CN" data-theme="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${copy.demoTitle}</title>
  <link rel="stylesheet" href="/mock-minigame-tokens.css">
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; display: grid; place-items: center; min-height: 100dvh; padding: 64px 16px 24px; color: var(--color-text); font: 16px/1.6 system-ui, sans-serif; font-variant-numeric: tabular-nums; background: radial-gradient(ellipse at center, var(--color-surface-raised), var(--color-canvas) 70%); }
    main { width: min(100%, 480px); text-align: center; }
    h1 { margin: 0 0 12px; color: var(--color-text-strong); }
    p { color: var(--color-text-muted); }
    .stars { display: flex; justify-content: center; gap: clamp(12px, 4vw, 24px); margin: 32px 0; }
    button { border: 1px solid var(--color-border-strong); border-radius: var(--radius-round); color: var(--color-accent-text); background: var(--color-glass-card); min-height: 44px; padding: 0 16px; font: inherit; cursor: pointer; }
    .stars button { width: 72px; height: 72px; font-size: 24px; }
    .stars button[data-lit] { background: var(--color-accent); color: var(--color-on-accent); }
    button:disabled { opacity: .6; cursor: default; }
    button:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 3px; }
    [role="status"] { min-height: 26px; }
  </style>
</head>
<body>
  <main>
    <h1>${copy.demoTitle}</h1>
    <p>${copy.demoSequence}</p>
    <div class="stars">
      ${[1, 2, 3].map((n) => `<button aria-label="${copy.demoStar(n)}" disabled>${n}</button>`).join("")}
    </div>
    <p role="status">${copy.loading}</p>
    <button id="retry" hidden>${copy.retrySubmit}</button>
  </main>
  <script>
    const stars = Array.from(document.querySelectorAll('.stars button'));
    const status = document.querySelector('[role=status]');
    const retry = document.querySelector('#retry');
    const cooldownText = ${JSON.stringify(copy.cooldown(0).slice(1))};
    let port, sessionId, state, pending, offset = 0, index = 0, request = 0, started = performance.now();
    let closing = false;
    function sync(next) {
      state = next;
      offset = Date.parse(state.serverTime) - Date.now();
      render();
    }
    function render() {
      if (!state) return;
      const seconds = Math.max(0, Math.ceil((Date.parse(state.cooldownUntil || '') - Date.now() - offset) / 1000)) || 0;
      if (seconds > 0 && !closing) status.textContent = seconds + cooldownText;
      stars.forEach((star) => { star.disabled = !!pending || closing || state.locked || seconds > 0 || star.hasAttribute('data-lit'); });
    }
    function submit() {
      retry.hidden = true;
      port.postMessage({ type: 'game:submit', requestId: String(++request), payload: pending });
      render();
    }
    window.addEventListener('message', (event) => {
      if (event.source !== parent || event.data?.type !== 'starward:connect' || event.data.protocolVersion !== 1 || !event.ports[0]) return;
      if (sessionId === event.data.sessionId) { event.ports[0].close(); return; }
      port?.close();
      sessionId = event.data.sessionId;
      port = event.ports[0];
      port.onmessage = ({data: message}) => {
        if (message.type === 'host:init' && message.payload.sessionId === sessionId) {
          const context = message.payload;
          document.documentElement.dataset.theme = context.theme;
          status.textContent = '';
          sync(context.state);
          port.postMessage({ type: 'game:ready', payload: { capabilities: { inGameCooldown: context.config.inGameCooldown !== false, inGameRetry: true } } });
        }
        if (message.type === 'host:contextUpdate') document.documentElement.dataset.theme = message.payload.theme;
        if (message.type === 'host:stateUpdate') {
          if (!message.payload.cooldownUntil) status.textContent = '';
          sync(message.payload);
        }
        if (message.type === 'host:response' && message.requestId === String(request)) {
          if (!message.ok) {
            status.textContent = message.error.message;
            retry.hidden = false;
            return;
          }
          closing = message.data.hostWillClose;
          status.textContent = message.data.result === 'incorrect' ? ${JSON.stringify(copy.demoWrong)} : ${JSON.stringify(copy.completed)};
          pending = undefined;
          index = 0;
          started = performance.now();
          stars.forEach((star) => star.removeAttribute('data-lit'));
          sync(message.data);
        }
      };
    });
    stars.forEach((star, i) => star.addEventListener('click', () => {
      const correct = i === [1, 0, 2][index];
      if (correct) { star.setAttribute('data-lit', ''); index++; }
      if (!correct || index === 3) {
        pending = { outcome: correct ? 'passed' : 'failed', score: correct ? 100 : 0, summary: correct ? ${JSON.stringify(copy.previewPassed)} : '', durationMs: Math.round(performance.now() - started), stats: { stars: index } };
        submit();
      } else render();
    }));
    retry.addEventListener('click', submit);
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !port) return;
      event.preventDefault();
      port.postMessage({ type: 'game:event', payload: { name: 'exit_requested' } });
    });
    setInterval(render, 200);
    parent.postMessage({ type: 'starward:boot', protocolVersion: 1 }, '*');
  </script>
</body>
</html>`;
}
