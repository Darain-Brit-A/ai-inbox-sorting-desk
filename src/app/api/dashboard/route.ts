import { dashboard } from "@/lib/insights";
import { mailFor } from "@/lib/mail";
import { route } from "@/lib/server/http";
import { cachedThreads } from "@/lib/server/store";

export const GET = route(async (_req, user) => dashboard(cachedThreads(user.id), await mailFor(user).unreadCount()));
