const API_BASE = "/api";

export async function getDataInfo() {
  const res = await fetch(`${API_BASE}/data-info`);
  if (!res.ok) return null;
  return res.json();
}

export async function runBacktestOnServer(params) {
  const res = await fetch(`${API_BASE}/backtest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (res.status === 404) throw new Error("No stock data available. Fetch data first.");
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || "Backtest failed");
  }
  return res.json();
}

export async function startFetch({ years = 26, universe = "all_nse", force = false } = {}) {
  const res = await fetch(`${API_BASE}/fetch-data`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ years, force, universe }),
  });
  if (res.status === 409) throw new Error("A fetch is already in progress");
  if (res.status === 400) {
    const data = await res.json();
    throw new Error(data.detail || "Bad request");
  }
  if (!res.ok) throw new Error("Failed to start fetch");
  return res.json();
}

export function subscribeFetchProgress(onEvent, onComplete, onError) {
  const es = new EventSource(`${API_BASE}/fetch-status`);

  es.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      onEvent(data);
      if (data.phase === "complete") {
        onComplete(data);
        es.close();
      }
      if (data.phase === "error" && data.fatal) {
        onError(data.message);
        es.close();
      }
    } catch (err) {
      onError(err.message);
    }
  };

  es.onerror = () => {
    onError("Connection to server lost");
    es.close();
  };

  return () => es.close();
}
