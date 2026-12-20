import type { Context } from "hono";

type OkBody<T> = {
  readonly status: "ok";
  readonly code: 200;
  readonly data: T;
};

export const ok = <T>(
  c: Context,
  data: T,
): ReturnType<typeof c.json<OkBody<T>, 200>> => {
  return c.json<OkBody<T>, 200>(
    {
      status: "ok",
      code: 200,
      data,
    },
    200,
  );
};
