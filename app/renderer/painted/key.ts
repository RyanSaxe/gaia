// Opens the dialog for the OpenRouter key over the painted world, with what Jev
// has cost the open project and what he may cost it.

import { type WorldService } from "../service.ts";
import { openKeySlip } from "../wait/key-slip.ts";
import "../wait/wait.css";

export function offerKey(service: WorldService): void {
  let project: { says: string | null; usd: number | null } | undefined;
  service.on((message) => {
    if (message.type !== "world.jev") return;
    project = { says: message.says, usd: message.limitUsd };
  });
  const open = async (): Promise<void> => {
    const isChanged = await openKeySlip(
      document.body,
      project && {
        ...project,
        set: (usd): void => {
          if (project !== undefined) project.usd = usd;
          service.send({ type: "world.limit", usd });
        },
      },
    );
    // With another key Jev may judge what he could not before.
    if (isChanged) window.location.reload();
  };
  window.gaiaShell?.onOpenKeyDialog(() => void open());
}
