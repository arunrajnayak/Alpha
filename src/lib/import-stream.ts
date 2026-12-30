// A commit and a completed recalculation are separate server events.
// Once the commit is acknowledged, retrying the upload would duplicate trades.
export async function readImportResult(stream: ReadableStream<Uint8Array>, progress: (message: string) => void) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let count: number | undefined;
  let done = false;

  function receive(line: string) {
    if (!line.startsWith('data: ')) return;
    const event = JSON.parse(line.slice(6));
    if (event.error) throw new Error(event.error);
    if (event.message) progress(event.message);
    if (event.committed || event.done) count = event.count ?? count ?? 0;
    if (event.done) done = true;
  }

  try {
    while (!done) {
      const part = await reader.read();
      if (part.done) {
        receive(buffer + decoder.decode());
        break;
      }
      buffer += decoder.decode(part.value, { stream: true });
      const lines = buffer.split(/\r?\n\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) receive(line);
    }
  } catch (error) {
    if (count === undefined) throw error;
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (count === undefined) throw new Error('Import ended before confirmation');
  return { count, refreshed: done };
}
