import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { ConfigService } from "./config/config.service.js";

async function bootstrap() {
  // rawBody keeps the exact bytes Express received on `request.rawBody`. The
  // GitHub webhook signature covers those bytes, not a re-serialization of the
  // parsed body, so verification is impossible without this.
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Enable CORS for dashboard (port 5173 is Vite dev server)
  app.enableCors({
    origin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
    credentials: true,
  });

  const config = app.get(ConfigService);
  if (!config.githubWebhookSecret) {
    console.warn(
      "WARNING: GITHUB_WEBHOOK_SECRET is not set. " +
        "POST /api/github/webhook accepts UNSIGNED requests — anyone who can reach " +
        "this port can enqueue builds. Set the secret before exposing the API.",
    );
  }

  await app.listen(3001);
  console.log("API listening on port 3001");
}
bootstrap();
