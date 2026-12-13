import { api } from "../api";
import { useState } from "react";
import type { StateView, CardInfo } from "../App";

const CHEST_COST = 200; // ECONOMY.chestSpark

const RARITY_LABEL: Record<string, string> = {
  common: "Обычная",
  rare: "Редкая",
  epic: "Эпическая",
  legendary: "Легендарная",
  mythic: "Мифическая",
};

// Главный экран: шкатулка (выбор из 3 карт), печать ночи, кошелёк.
export function HomeScreen({ state, reload }: { state: StateView; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [rarity, setRarity] = useState<string | null>(null);

  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    setMsg(null);
    try {
      await api.post(path, body);
      reload();
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const openChest = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.post<{ rarity?: string }>("/api/chest/open", { kind: "spark" });
      setRarity(r.rarity ?? null);
      reload();
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const pickCard = async (cardId: string) => {
    if (!state.pendingOffer) return;
    await act("/api/chest/pick", { offerId: state.pendingOffer.id, cardId });
    setRarity(null);
  };

  const offer = state.pendingOffer;

  return (
    <section className="screen">
      <h2 className="screen-title">Ночной альбом</h2>
      <div className="wallet">
        <span>✦ {state.player.sparks} искр</span>
        <span>◈ {state.player.pigment} пигмента</span>
        <span>▣ {state.album.owned}/{state.album.total}</span>
      </div>

      {offer && (
        <div className="offer">
          {rarity && <div className="offer-rarity">{RARITY_LABEL[rarity] ?? rarity} — выбери одну</div>}
          <div className="offer-cards">
            {offer.cards.map((c: CardInfo) => (
              <button key={c.id} className="offer-card" disabled={busy} onClick={() => pickCard(c.id)}>
                <img src={c.art} alt={c.name} loading="lazy" />
                <span className="offer-name">{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <button
        className="card-btn"
        disabled={busy || state.player.sparks < CHEST_COST || Boolean(offer)}
        onClick={openChest}
      >
        {offer
          ? "Сначала выбери карту из шкатулки"
          : state.player.sparks < CHEST_COST
            ? `Шкатулка — не хватает ${CHEST_COST - state.player.sparks} искр`
            : `Открыть шкатулку (${CHEST_COST} искр)`}
      </button>

      <button className="card-btn" disabled={busy} onClick={() => act("/api/seal")}>
        {state.seal.available ? `Печать ночи +${state.seal.amount}` : "Печать уже стоит"}
      </button>

      {msg && <div className="note error">{msg}</div>}
      <div className="note">Тема ночи: {state.theme.title}. «{state.theme.line}»</div>
    </section>
  );
}
