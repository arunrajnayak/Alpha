import { NextRequest } from 'next/server';
import { ingestZerodhaTradesWithProgress } from '@/lib/import-service';
import { revalidateApp } from '@/app/actions';

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const encoder = new TextEncoder();
  let disconnected = false;
  const stream = new ReadableStream({
    cancel() {
      disconnected = true;
    },
    async start(controller) {
      const send = (event: Record<string, unknown>) => {
        if (!disconnected) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      let committed = false;
      try {
        const result = await ingestZerodhaTradesWithProgress(
          formData,
          (message, progress) => send({ message, progress }),
          (count) => {
            committed = true;
            send({ committed, count });
          }
        );
        send({ message: 'Done', progress: 100, done: true, count: result.count });
      } catch (error) {
        console.error('Import API error', error);
        if (committed) await revalidateApp().catch(console.error);
        send({ error: committed ? 'Portfolio refresh failed' : 'Could not import the selected trades' });
      } finally {
        if (!disconnected) controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } });
}
