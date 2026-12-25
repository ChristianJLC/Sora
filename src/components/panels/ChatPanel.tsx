import { useEffect, useLayoutEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { cardStyle, Glow } from './common';
import { contentIn } from '../presets';
import { DocGlyph } from '../FileIcon';
import { sendChatMessage } from '../../api';
import { bridge } from '../../bridge';
import { CHAT_CARD, CHAT_INPUT, CHAT_SPOT } from '../../layout';
import { island, useIsland } from '../../state/store';
import type { ChatMessage } from '../../state/machine';
import { CHAT, GLOW, SPRING, TIMING } from '../../tokens';

/** El campo de texto empieza a la derecha del personaje. */
const INPUT_LEFT = CHAT_SPOT.x + CHAT_SPOT.size / 2 + 10 - CHAT_CARD.x;

function Bubble({ message, last, streaming }: { message: ChatMessage; last: boolean; streaming: boolean }) {
  if (message.role === 'user') {
    // Nace pequeña desde su esquina y crece con un resorte.
    return (
      <motion.div
        className="bubble"
        initial={{ scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ ...CHAT.bubbleSpring, opacity: { duration: 0.12 } }}
      >
        {message.text}
      </motion.div>
    );
  }
  return (
    <div className="reply">
      {message.text}
      {last && streaming && <span className="caret" />}
    </div>
  );
}

/** Tres puntos que laten mientras Sora piensa. */
function Dots() {
  return (
    <motion.div className="dots" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1, 0.8] }}
          transition={{ duration: 1, repeat: Infinity, delay: i * 0.16, ease: 'easeInOut' }}
        />
      ))}
    </motion.div>
  );
}

/**
 * Escena F — Chat. La isla crece a 640x235 con un resplandor lila; Sora (pequeño) se
 * sienta junto al campo de texto. Enter envía; la respuesta llega palabra por palabra.
 */
export function ChatPanel({ delay }: { delay: number }) {
  const { chat, file } = useIsland();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const busy = chat.waiting || chat.streaming;

  // Toma el foco del teclado solo para escribir aquí. Si el chat lo abrió la voz, no:
  // le quitaría el teclado a lo que estés usando.
  useEffect(() => {
    if (island.getState().voice.toChat) {
      island.send({ type: 'VOICE', voice: { toChat: false } });
      return;
    }
    bridge.requestFocus();
    const t = window.setTimeout(() => input.current?.focus(), (delay + TIMING.contentIn) * 1000);
    return () => window.clearTimeout(t);
  }, [delay]);

  // Siempre muestra lo último.
  const lastText = chat.messages[chat.messages.length - 1]?.text;
  useLayoutEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.messages.length, lastText, chat.waiting]);

  const send = () => void sendChatMessage();

  return (
    <motion.div className="card chat" style={cardStyle(CHAT_CARD)} {...contentIn(delay + TIMING.stagger)}>
      <Glow color={GLOW.chat} delay={delay} at="50% 120%" />

      <div
        className="chat-list"
        ref={list}
        style={{ bottom: CHAT_CARD.y + CHAT_CARD.h - CHAT_INPUT.y + 4, paddingLeft: INPUT_LEFT + 2 }}
      >
        {file && (
          <div className="file-chip">
            <DocGlyph width={11} />
            <span className="ellipsis">{file.name}</span>
          </div>
        )}
        {chat.messages.length === 0 && !file && <div className="chat-empty">Pregúntame lo que quieras.</div>}
        {chat.messages.map((m, i) => (
          <Bubble key={m.id} message={m} last={i === chat.messages.length - 1} streaming={chat.streaming} />
        ))}
        <AnimatePresence>{chat.waiting && <Dots key="dots" />}</AnimatePresence>
      </div>

      <form
        className="chat-input"
        style={{ left: INPUT_LEFT, top: CHAT_INPUT.y - CHAT_CARD.y, height: CHAT_INPUT.h }}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          ref={input}
          value={chat.draft}
          onChange={(e) => island.send({ type: 'CHAT_DRAFT', text: e.target.value })}
          placeholder={file ? `Pregunta sobre ${file.name}…` : 'Escribe un mensaje…'}
          aria-label="Mensaje para Sora"
          spellCheck={false}
          autoComplete="off"
        />
        <motion.button
          type="submit"
          className="send"
          aria-label="Enviar"
          disabled={busy || !chat.draft.trim()}
          whileTap={{ scale: 0.9 }}
          transition={SPRING.press}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <path d="M7 11.5V2.8M3.2 6.4 7 2.6l3.8 3.8" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </motion.button>
      </form>
    </motion.div>
  );
}
