import { UNDO_CLEAR_MS } from '../config.js';
import { el, icon } from './dom.js';
import { FOLLOW_MESSAGES, followErrorMessage, quoted } from './messages.js';
/**
 * Pulsante "Segui" / "Segui già" per una serie (`item` = { id, title, channel, thumb }), con aria-pressed.
 * Il testo visibile e il nome accessibile cambiano insieme ("Segui «Titolo»" / "Segui già «Titolo»").
 * Nessuna richiesta di rete. Il focus resta sul pulsante; l'esito sta in un toast (un solo canale):
 * seguendo "Ora segui «Titolo»…", smettendo "Non segui più «Titolo»" con Annulla.
 */
export function createFollowButton(ctx, item) {
  const store = ctx.followed;
  const button = el('button', { class: 'btn follow-toggle', attrs: { type: 'button', 'data-focus': `${item.id}:follow` } });
  function paint() {
    const on = store.isFollowing(item.id);
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', `${on ? 'Segui già' : 'Segui'} ${quoted(item.title)}`);
    button.replaceChildren(...(on ? [icon('check'), el('span', { text: 'Segui già' })] : [el('span', { text: 'Segui' })]));
  }
  function reportSave(result) {
    if (result.saved === false) ctx.toast(FOLLOW_MESSAGES.notSaved, { urgent: true });
  }
  function unfollow() {
    const result = store.unfollow(item.id);
    if (!result.ok) {
      ctx.toast(followErrorMessage(result.reason), { urgent: true });
      paint();
      return;
    }
    paint();
    reportSave(result);
    ctx.toast(FOLLOW_MESSAGES.unfollowed(item.title), {
      durationMs: UNDO_CLEAR_MS,
      action: {
        label: 'Annulla',
        onAction() {
          const restored = result.undo();
          if (!restored.ok) ctx.toast(followErrorMessage(restored.reason), { urgent: true });
          paint();
          if (button.isConnected) button.focus();
        },
      },
    });
  }
  button.addEventListener('click', () => {
    if (store.isFollowing(item.id)) {
      unfollow();
      return;
    }
    const result = store.follow({ id: item.id, title: item.title, channel: item.channel, thumb: item.thumb ?? null });
    paint();
    if (!result.ok) {
      ctx.toast(followErrorMessage(result.reason), { urgent: true });
      return;
    }
    reportSave(result);
    ctx.toast(FOLLOW_MESSAGES.following(item.title));
  });
  paint();
  return button;
}
