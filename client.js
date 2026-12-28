window.__ModuleLoader__.load({
  id: 'dsh-tokmeter',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const CSS =
      ".dsh-tokmeter-pill{box-sizing:border-box;border-radius:var(--dsw-radius-sm);max-width:100%;color:var(--dsw-alias-label-secondary);font:inherit;font-variant-numeric:tabular-nums;white-space:nowrap;background:0 0;align-items:center;gap:6px;padding:1px 8px;display:inline-flex;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px))}" +
      ".dsh-tokmeter-pill svg{flex:none;width:14px;height:14px;color:#e8b339}";

    function installStyle() {
      if (typeof document === 'undefined') return;
      const tagId = 'dsh-tokmeter/pill.css';
      if (document.querySelector('style[data-plugin-css="' + tagId + '"]') !== null) return;
      const tag = document.createElement('style');
      tag.dataset.plugin = 'dsh-tokmeter';
      tag.dataset.pluginCss = tagId;
      tag.textContent = CSS;
      document.head.appendChild(tag);
    }

    /** Sum the visible character volume of a live partial's blocks. */
    function blockChars(partial) {
      let chars = 0;
      const blocks = partial && partial.blocks;
      if (!Array.isArray(blocks)) return 0;
      for (const block of blocks) {
        if (block === null || typeof block !== 'object') continue;
        if (block.kind === 'text' || block.kind === 'reasoning') {
          if (typeof block.text === 'string') chars += block.text.length;
        } else if (block.kind === 'tool-call') {
          if (typeof block.argsRaw === 'string') chars += block.argsRaw.length;
        }
      }
      return chars;
    }

    const LIGHTNING = 'M13 2 3 14h9l-1 8 10-12h-9l1-8z';

    /** Upper bound for one interval: real decode is far below this; a jump above it means the UI pre-filled blocks. */
    const MAX_RATE = 400;

    /**
     * Live decode speed pill. `useChat` (injected per session by ui-chat)
     * re-renders this component on every stream delta; the effect below
     * turns the growing stream text into a smoothed tokens/second rate
     * (characters / 4 ≈ tokens). The sample resets on every turn/step
     * boundary, the instantaneous rate is clamped (a new step can start
     * with pre-filled blocks), and the reading lingers ~2.5 s after text
     * growth stops (stream end or a thinking/tool phase), then the pill
     * hides.
     */
    /**
     * Pick the live (running) assistant step out of a chat snapshot.
     * DSH < 0.4 exposed it directly as `snapshot.legacy.partial`; 0.4.0
     * removed that field and the live step is now the trailing
     * `assistant-step` node of the latest turn, whose data carries
     * {status, turn, step, blocks} with the same block shapes
     * (text/reasoning `text`, tool-call `argsRaw`).
     */
    function liveStep(snapshot) {
      if (snapshot == null) return null;
      // DSH < 0.4.0 path.
      if (snapshot.legacy != null && snapshot.legacy.partial !== undefined) {
        return snapshot.legacy.partial;
      }
      // DSH >= 0.4.0 path: scan the latest turn backwards for the running step.
      const { timeline, locations, nodes } = snapshot;
      if (!timeline || !locations || !nodes) return null;
      const order = timeline.turnOrder;
      if (!order || order.length === 0) return null;
      const keys = locations.getTurn(order[order.length - 1]);
      if (!keys || keys.length === 0) return null;
      for (let i = keys.length - 1; i >= 0; i--) {
        const node = nodes.get(keys[i]);
        if (node == null || node.kind !== 'assistant-step') continue;
        const data = node.data;
        return data != null && data.status === 'running' ? data : null;
      }
      return null;
    }

    const TokmeterPill = React.memo(function TokmeterPill({ useChat }) {
      const partial = useChat ? useChat(liveStep) : null;
      const [rate, setRate] = React.useState(null);
      const sample = React.useRef(null);
      const hideTimer = React.useRef(null);

      React.useEffect(() => {
        installStyle();
        return () => {
          if (hideTimer.current !== null) clearTimeout(hideTimer.current);
        };
      }, []);

      React.useEffect(() => {
        if (hideTimer.current !== null) {
          clearTimeout(hideTimer.current);
          hideTimer.current = null;
        }
        const now = Date.now();
        const st = sample.current;
        if (partial === null) {
          if (st === null || now - st.time > 2500) {
            setRate(null);
            sample.current = null;
          } else if (hideTimer.current === null) {
            hideTimer.current = setTimeout(() => {
              setRate(null);
              sample.current = null;
              hideTimer.current = null;
            }, 2500 - (now - st.time));
          }
          return;
        }
        // New turn/step, or a block sequence that shrank (replay after a
        // gap): reset the baseline so the pre-filled volume is never
        // counted as generated tokens.
        if (st === null || st.turn !== partial.turn || st.step !== partial.step || blockChars(partial) < st.chars) {
          sample.current = { turn: partial.turn, step: partial.step, chars: blockChars(partial), time: now, ema: 0 };
          return;
        }
        const chars = blockChars(partial);
        const dt = (now - st.time) / 1000;
        let inst = 0;
        if (dt >= 0.05) {
          if (chars > st.chars) {
            inst = (chars - st.chars) / 4 / dt;
            if (inst > MAX_RATE) inst = MAX_RATE;
          }
          st.ema = st.ema === 0 ? inst : st.ema * 0.7 + inst * 0.3;
          setRate(st.ema);
        }
        st.chars = chars;
        st.time = now;
        // Arm the hide-once timer only after growth stops (or at the last
        // snapshot), and never re-arm while the stream keeps growing.
        if (inst === 0 && hideTimer.current === null) {
          hideTimer.current = setTimeout(() => {
            setRate(null);
            sample.current = null;
            hideTimer.current = null;
          }, 2500);
        }
      }, [partial]);

      if (rate === null || rate < 0.5) return null;
      return h('span', { className: 'dsh-tokmeter-pill', title: 'Live decode speed (estimated from stream text growth)' },
        h('svg', { viewBox: '0 0 24 24', width: '14', height: '14', 'aria-hidden': 'true', fill: 'currentColor' },
          h('path', { d: LIGHTNING })),
        h('span', { children: rate.toFixed(1) + ' tok/s' }));
    });

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register({ name: 'conversation.composer.dock', id: 'tokmeter', order: 2 }, TokmeterPill)
        );
      },
    };
  },
});
