import { createApp } from "./app.js";
import { server } from "./config.js";
import { db } from "./db.js";

const listener = createApp().listen(server.port, server.host, () =>
  console.log(`HIMS API listening on port ${server.port}`),
);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () =>
    listener.close(async () => {
      await db.$disconnect();
    }),
  );
}
