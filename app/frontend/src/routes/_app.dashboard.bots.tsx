import { createFileRoute } from "@tanstack/react-router";
import { BotManager } from "@/components/Dashboard/BotManager";

export const Route = createFileRoute("/_app/dashboard/bots")({
  head: () => ({ meta: [{ title: "Bot管理" }] }),
  component: BotManager,
});
