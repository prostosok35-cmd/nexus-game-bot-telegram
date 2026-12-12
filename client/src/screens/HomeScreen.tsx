import { api } from "../api";
import { useState } from "react";
import type { StateView } from "../App";

// Экран-заглушка v1: главный экран со шкатулкой и печатью. Полная версия — итерация 2.
export function HomeScreen({ state, reload }: { state: StateView; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const act = async (path: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await api.post(path);
      reload();
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="screen">
      <h2 className="screen-title">Ночной альбом</h2>
      <div className="wallet">
        <span>✦ {state.player.sparks} искр</span>
        <span>◈ {state.player.pigment} пигмента</span>
        <span>▣ {state.album.owned}/{state.album.total}</span>
      </div>
      <button className="card-btn" disabled={busy} onClick={() => act("/api/seal")}>
        {state.seal.available ? `Печать ночи +${state.seal.amount}` : "Печать уже стоит"}
      </button>
      {state.pendingOffer && (
        <div className="note">Шкатулка открыта — выбор карточек появится в полной версии экрана.</div>
      )}
      {msg && <div className="note error">{msg}</div>}
      <div className="note">Тема ночи: {state.theme.title}. «{state.theme.line}»</div>
    </section>
  );
}
