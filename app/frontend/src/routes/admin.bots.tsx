import { createFileRoute } from "@tanstack/react-router";
import { BotManager } from "@/components/Dashboard/BotManager";

export const Route = createFileRoute("/admin/bots")({
  head: () => ({ meta: [{ title: "Bot管理 | システム管理" }] }),
  component: BotManager,
});
