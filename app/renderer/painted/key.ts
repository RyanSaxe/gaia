// Opens the dialog for the OpenRouter key over the painted world, with what Jev
// did for the open project and what he may cost it.

import { type WorldService } from "../service.ts";
import { type ProjectLimit, openKeySlip } from "../wait/key-slip.ts";
import "../wait/wait.css";

export function offerKey(service: WorldService): void {
  let project: Pick<ProjectLimit, "says" | "usd"> | undefined;
  service.on((message) => {
    if (message.type !== "world.jev") return;
    const { says, limitUsd: usd } = message;
    project = { says, ...(usd !== undefined && { usd }) };
  });
  const open = async (): Promise<void> => {
    const isChanged = await openKeySlip(
      document.body,
      project && {
        ...project,
        set: (usd): void => {
          if (project !== undefined) project = { ...project, usd };
          service.send({ type: "world.limit", usd });
        },
      },
    );
    // With another key Jev may judge what he could not before.
    if (isChanged) window.location.reload();
  };
  window.gaiaShell?.onOpenKeyDialog(() => void open());
}
