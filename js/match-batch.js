import { ApiError } from './api.js';
import { buildQuery, chooseMatch } from './spotify-match.js';
/**
 * Lotto di abbinamento: una ricerca alla volta, nell'ordine dato. Non decide nulla da solo (non ricomincia mai)
 * e non tocca il DOM: la ricerca, il salvataggio e i controlli di arresto arrivano da fuori, così si prova in Node.
 *
 * run({ batch, search, save, shouldStop, onProgress })
 *   batch        [{ uid, track: { title, artist } }] (da pickBatch)
 *   search(q)    Promise<[{ id, title, channel }]>, lancia ApiError
 *   save(uid, query, outcome)  salva l'esito subito; restituisce { ok: true } oppure { ok: false, reason }
 *   shouldStop() true se l'utente ha fermato (o ha lasciato la pagina): si controlla prima di ogni ricerca
 *   onProgress(done, total, entry)  dopo ogni brano salvato
 * Esito: { status, done, total, results: { matched, unmatched } }
 *   status: 'completed' | 'stopped' | 'quota' | 'invalid-key' | 'no-key' | 'network' | 'error' | 'storage-full'
 * Il brano la cui ricerca fallisce resta "mai cercato"; un brano tolto dalla playlist durante il lotto si salta. La richiesta in corso quando si ferma finisce e si salva.
 */
export async function runMatchBatch({ batch, search, save, shouldStop, onProgress = () => {} }) {
  const results = { matched: 0, unmatched: 0 };
  let done = 0;
  const finish = (status) => ({ status, done, total: batch.length, results });
  for (const entry of batch) {
    if (shouldStop()) return finish('stopped');
    const query = buildQuery(entry.track);
    let found;
    try {
      found = await search(query);
    } catch (error) {
      return finish(statusOf(error));
    }
    const outcome = chooseMatch(entry.track, found);
    const saved = save(entry.uid, query, outcome);
    if (!saved.ok && saved.reason === 'not-found') continue; // il brano è stato tolto nel frattempo
    if (!saved.ok) return finish(saved.reason === 'storage-full' ? 'storage-full' : 'error');
    done += 1;
    if (outcome.state === 'da-confermare') results.matched += 1;
    else results.unmatched += 1;
    onProgress(done, batch.length, entry);
  }
  return finish('completed');
}
function statusOf(error) {
  if (!(error instanceof ApiError)) return 'error';
  switch (error.kind) {
    case 'quota':
      return 'quota';
    case 'invalid-key':
    case 'forbidden':
      return 'invalid-key';
    case 'no-key':
      return 'no-key';
    case 'network':
      return 'network';
    default:
      return 'error';
  }
}
