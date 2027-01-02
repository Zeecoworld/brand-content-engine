// 09:00 and 16:00 Lagos daily. Off until DISTRIBUTE_AUTO=on. One article a day unless DISTRIBUTE_PER_DAY=2.
import { callBackground } from "../lib/bg.mjs";

export default async () => {
  const skip = process.env.DISTRIBUTE_PER_DAY !== "2" && new Date().getUTCHours() >= 12;
  if (process.env.DISTRIBUTE_AUTO === "on" && !skip) await callBackground("distribute-background", {});
  return new Response("ok");
};
export const config = { schedule: "0 8,15 * * *" };
